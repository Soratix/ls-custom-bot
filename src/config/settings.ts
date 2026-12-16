/** Réglages stockés en base, avec cache mémoire. */
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { channelSettingKey, moduleSettingKey, roleSettingKey, type Module, type RoleKey, type SalonKey } from './keys.js';

const cache = new Map<string, string>();

export async function loadSettings(): Promise<void> {
  cache.clear();
  for (const row of await db.select().from(settings)) cache.set(row.key, row.value);
}

export function getSetting(key: string): string | undefined {
  return cache.get(key);
}

/** Réglage numérique, ou `fallback` s'il est absent ou illisible. */
export function getNumber(key: string, fallback: number): number {
  const raw = cache.get(key);
  const n = raw === undefined ? Number.NaN : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export async function setSetting(key: string, value: string, by?: string): Promise<void> {
  const updatedBy = by ?? null;
  await db
    .insert(settings)
    .values({ key, value, updatedBy })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedBy, updatedAt: new Date() } });
  cache.set(key, value);
}

export async function deleteSetting(key: string): Promise<void> {
  await db.delete(settings).where(eq(settings.key, key));
  cache.delete(key);
}

export const roleId = (key: RoleKey) => getSetting(roleSettingKey(key));
export const channelId = (key: SalonKey) => getSetting(channelSettingKey(key));

/** Les modules sont actifs tant qu'on ne les coupe pas. */
export const isModuleOn = (module: Module) => getSetting(moduleSettingKey(module)) !== '0';
export const anyModuleOn = (modules?: readonly Module[]) => !modules || modules.some(isModuleOn);

export const COULEUR_DEFAUT = 0xff7a12;
/** Couleur principale des embeds (/config couleur). */
export const accent = () => getNumber('couleur', COULEUR_DEFAUT);
