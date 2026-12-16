/** Grades (rôle Discord + préfixe facultatif), avec cache mémoire. L'ordre est celui des rôles sur Discord. */
import { eq } from 'drizzle-orm';
import type { GuildMember } from 'discord.js';
import { db } from '../db/index.js';
import { grades, type GradeRow } from '../db/schema.js';

/** « [Méc.] Prénom Nom » doit tenir dans les 32 caractères d'un pseudo Discord. */
export const MAX_PREFIX_LENGTH = 6;

export interface Grade extends GradeRow {
  label: string;
  position: number;
}

const cache = new Map<string, GradeRow>();

export async function loadGrades(): Promise<void> {
  cache.clear();
  for (const row of await db.select().from(grades)) cache.set(row.roleId, row);
}

export async function upsertGrade(roleId: string, prefix: string, direction: boolean): Promise<void> {
  await db.insert(grades).values({ roleId, prefix, direction }).onConflictDoUpdate({ target: grades.roleId, set: { prefix, direction } });
  cache.set(roleId, { roleId, prefix, direction });
}

export async function removeGrade(roleId: string): Promise<boolean> {
  await db.delete(grades).where(eq(grades.roleId, roleId));
  return cache.delete(roleId);
}

export const allGrades = (): GradeRow[] => [...cache.values()];
export const gradeRoleIds = (): string[] => [...cache.keys()];

/** Grade le plus haut du membre dans la hiérarchie des rôles, ou null. */
export function highestGrade(member: GuildMember): Grade | null {
  let best: Grade | null = null;
  for (const row of cache.values()) {
    const role = member.roles.cache.get(row.roleId);
    if (role && (!best || role.position > best.position)) best = { ...row, label: role.name, position: role.position };
  }
  return best;
}

export function hasDirectionGrade(member: GuildMember): boolean {
  return [...cache.values()].some((g) => g.direction && member.roles.cache.has(g.roleId));
}
