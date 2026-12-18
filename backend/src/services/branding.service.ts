import prisma from '../config/database.js';
import { config } from '../config/env.js';

/**
 * The platform's name and tagline, which the super admin can change in settings. Read
 * synchronously (email subjects, payment notes) from a copy kept in memory. The copy is
 * refreshed in the background at most once a minute, so every server picks up a change
 * within a minute, and at once on the server that saved it.
 */

const REFRESH_MS = 60_000;

/** Letters, digits and spaces, with . & ' ’ - inside; starts with a letter or digit. */
export const PLATFORM_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .&'’-]*$/u;
export const PLATFORM_NAME_MAX = 40;

/** A short phrase: letters, digits, spaces and everyday punctuation, no markup. */
export const PLATFORM_TAGLINE_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .,&'’!?:;/()+-]*$/u;
export const PLATFORM_TAGLINE_MAX = 60;

export interface Branding {
  name: string;
  tagline: string;
}

/** What the super admin saved; null: the APP_NAME / APP_TAGLINE setting is used */
let saved: { name: string | null; tagline: string | null } = { name: null, tagline: null };
let loadedAt = 0;
let loading: Promise<void> | null = null;

async function load(): Promise<void> {
  try {
    const row = await prisma.platformSettings.findUnique({
      where: { id: 'global' },
      select: { platformName: true, platformTagline: true },
    });
    saved = { name: row?.platformName?.trim() || null, tagline: row?.platformTagline?.trim() || null };
    loadedAt = Date.now();
  } catch (err) {
    // Keep the last known values; try again on a later call
    loadedAt = Date.now();
    console.warn(`Could not read the platform name: ${(err as Error).message}`);
  }
}

function refreshIfStale(): void {
  if (loading || Date.now() - loadedAt < REFRESH_MS) return;
  loading = load().finally(() => {
    loading = null;
  });
}

const current = (): Branding => ({ name: saved.name ?? config.appName, tagline: saved.tagline ?? config.appTagline });

/** The name to show: the one the super admin set, else the APP_NAME setting. */
export function platformName(): string {
  refreshIfStale();
  return current().name;
}

/** The tagline to show: the one the super admin set, else the APP_TAGLINE setting. */
export function platformTagline(): string {
  refreshIfStale();
  return current().tagline;
}

/** Loads the saved name and tagline, for answers that must be current. */
export async function loadBranding(): Promise<Branding> {
  await (loading ?? load());
  return current();
}

/** After the super admin saves (null: back to the APP_NAME / APP_TAGLINE setting). */
export function rememberBranding(values: { platformName: string | null; platformTagline: string | null }): void {
  saved = { name: values.platformName, tagline: values.platformTagline };
  loadedAt = Date.now();
}

/** Stable identifier of the platform's own store; its display name follows the platform name. */
export const PLATFORM_SELLER_SLUG = 'ghanamarket-official';

/** Display name of the platform's own store. */
export const officialStoreName = (name = platformName()) => `${name} Official`;
