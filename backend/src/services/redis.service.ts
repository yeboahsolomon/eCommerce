import { createClient, RedisClientType } from 'redis';
import { config } from '../config/env.js';

/** Entries kept in memory when there is no Redis: the least recently used go first */
const MEMORY_MAX_ENTRIES = 10_000;

/**
 * Cache in this process, used when Redis isn't there. Values are kept as JSON text, as Redis
 * keeps them, so a caller that changes what it read can't change the cached copy.
 */
export class MemoryStore {
  private entries = new Map<string, { value: string; expires: number }>();

  constructor(private readonly maxEntries = MEMORY_MAX_ENTRIES) {}

  get(key: string): string | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expires <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    // Most recently used goes to the back of the line
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: string, ttlSeconds: number) {
    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  }

  del(key: string) {
    this.entries.delete(key);
  }

  /** Redis-style pattern: * is any run of characters */
  clearPattern(pattern: string) {
    const escaped = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(`^${escaped.join('.*')}$`);
    for (const key of [...this.entries.keys()]) if (re.test(key)) this.entries.delete(key);
  }

  get size() {
    return this.entries.size;
  }
}

class RedisService {
  private client: RedisClientType | null = null;
  private isConnected: boolean = false;
  /** Where values go when Redis is unavailable, so caching (and guest carts) still work */
  readonly memory = new MemoryStore();

  constructor() {
    // Defer connection to an async init method
    this.init();
  }

  private async init() {
    try {
      const client = createClient({
        url: config.redisUrl,
        socket: {
          connectTimeout: 3000,   // Fail fast: 3 seconds
          reconnectStrategy: false // Do NOT retry automatically
        }
      });

      // Suppress noisy error events — we handle errors via try/catch
      client.on('error', () => {});

      await client.connect();

      this.client = client as any;
      this.isConnected = true;
      console.log('✅ Redis connected');
    } catch {
      console.warn('⚠️  Redis unavailable: caching in memory instead. Fine for one server; use Redis when running several.');
      this.client = null;
      this.isConnected = false;
    }
  }

  private get redis() {
    return this.isConnected ? this.client : null;
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    try {
      const value = this.redis ? await this.redis.get(key) : this.memory.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      console.error('Redis Get Error:', error);
      return null;
    }
  }

  /**
   * Set value in cache
   */
  async set(key: string, value: any, ttl: number = 3600): Promise<void> {
    try {
      const text = JSON.stringify(value);
      if (this.redis) await this.redis.set(key, text, { EX: ttl });
      else this.memory.set(key, text, ttl);
    } catch (error) {
      console.error('Redis Set Error:', error);
    }
  }

  /**
   * Delete value from cache
   */
  async del(key: string): Promise<void> {
    try {
      if (this.redis) await this.redis.del(key);
      else this.memory.del(key);
    } catch (error) {
      console.error('Redis Del Error:', error);
    }
  }

  /**
   * Clear all keys matching a pattern. SCAN, not KEYS: KEYS blocks Redis while it reads every key.
   */
  async clearPattern(pattern: string): Promise<void> {
    try {
      if (!this.redis) return this.memory.clearPattern(pattern);
      const keys: string[] = [];
      for await (const batch of this.redis.scanIterator({ MATCH: pattern, COUNT: 500 })) {
        keys.push(...(Array.isArray(batch) ? batch : [batch]));
      }
      if (keys.length > 0) await this.redis.del(keys);
    } catch (error) {
      console.error('Redis ClearPattern Error:', error);
    }
  }
}

export const redisService = new RedisService();
