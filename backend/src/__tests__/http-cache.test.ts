import { describe, expect, it, vi, afterEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { publicCache } from '../middleware/http-cache.middleware.js';
import { MemoryStore } from '../services/redis.service.js';

const app = express();
app.use(cookieParser());
app.get('/list', publicCache(60), (_req, res) => res.json({ ok: true }));
app.get('/item', publicCache(30, { personal: true }), (_req, res) => res.json({ ok: true }));
app.get('/broken', publicCache(60), (_req, res) => res.status(500).json({ ok: false }));

describe('browser caching of public answers', () => {
  it('lets anyone keep a public list for a while', async () => {
    const res = await request(app).get('/list').set('Cookie', 'accessToken=x');
    expect(res.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=300');
  });

  it('keeps an answer that may be personal private for signed-in people only', async () => {
    const guest = await request(app).get('/item');
    expect(guest.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=150');
    expect(guest.headers.vary).toMatch(/Authorization.*Cookie/);
    for (const signedIn of [{ Cookie: 'accessToken=x' }, { Cookie: 'refreshToken=y' }, { Authorization: 'Bearer z' }]) {
      const res = await request(app).get('/item').set(signedIn);
      expect(res.headers['cache-control']).toBe('private, no-cache');
    }
  });

  it('never keeps an error', async () => {
    const res = await request(app).get('/broken');
    expect(res.headers['cache-control']).toBeUndefined();
  });
});

describe('memory cache used without Redis', () => {
  afterEach(() => vi.useRealTimers());

  it('forgets entries when their time is up', () => {
    vi.useFakeTimers();
    const store = new MemoryStore();
    store.set('a', '1', 10);
    expect(store.get('a')).toBe('1');
    vi.advanceTimersByTime(10_001);
    expect(store.get('a')).toBeNull();
  });

  it('drops the least recently used entry when full', () => {
    const store = new MemoryStore(2);
    store.set('a', '1', 60);
    store.set('b', '2', 60);
    store.get('a'); // a is used again: b is now the oldest
    store.set('c', '3', 60);
    expect([store.get('a'), store.get('b'), store.get('c')]).toEqual(['1', null, '3']);
  });

  it('clears keys by pattern, treating other characters literally', () => {
    const store = new MemoryStore();
    for (const key of ['products:list:1', 'products:list:2', 'products:facets:x', 'productsXlist']) store.set(key, '1', 60);
    store.clearPattern('products:list:*');
    expect(['products:list:1', 'products:list:2', 'products:facets:x', 'productsXlist'].map((k) => store.get(k))).toEqual([null, null, '1', '1']);
  });
});
