/** Nom RP des employés et pseudo « [Préfixe] Prénom Nom ». */
import { eq } from 'drizzle-orm';
import type { GuildMember } from 'discord.js';
import { db } from '../db/index.js';
import { fiches, type Fiche } from '../db/schema.js';
import { highestGrade, safeSetNickname, type OpError } from '../lib/members.js';
import { buildNickname } from '../lib/names.js';

export async function getFiche(userId: string): Promise<Fiche | undefined> {
  return (await db.select().from(fiches).where(eq(fiches.userId, userId)))[0];
}

export async function saveFiche(userId: string, prenom: string, nom: string, by: string): Promise<void> {
  const values = { prenom, nom, updatedBy: by, updatedAt: new Date() };
  await db.insert(fiches).values({ userId, ...values }).onConflictDoUpdate({ target: fiches.userId, set: values });
}

/** « Prénom Nom » ou, à défaut, le nom affiché sur Discord. */
export async function displayRpName(member: GuildMember | null | undefined, userId: string): Promise<string> {
  const fiche = await getFiche(userId);
  return fiche ? `${fiche.prenom} ${fiche.nom}` : (member?.displayName ?? `<@${userId}>`);
}

/** Applique le pseudo attendu. `changed: false` si le membre n'a pas de fiche ou a déjà le bon pseudo. */
export async function syncNickname(member: GuildMember, reason: string): Promise<{ changed: false } | { changed: true; nick: string; error: OpError }> {
  const fiche = await getFiche(member.id);
  if (!fiche) return { changed: false };
  const nick = buildNickname(highestGrade(member)?.prefix || null, fiche.prenom, fiche.nom);
  if (member.nickname === nick) return { changed: false };
  return { changed: true, nick, error: await safeSetNickname(member, nick, reason) };
}
