/** Accès des partenaires à leur salon : base, permissions du salon et rôle Partenaire. */
import { and, eq } from 'drizzle-orm';
import type { Guild, GuildMember } from 'discord.js';
import { roleId } from '../config/settings.js';
import { db } from '../db/index.js';
import { partenaireMembres, partenaires, type Partenaire } from '../db/schema.js';
import { describeApiError, safeAddRole, safeRemoveRole } from '../lib/members.js';
import { LogColor, sendLog } from '../logs/index.js';

export const ACCES = { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true, EmbedLinks: true } as const;

export async function listPartenaires(): Promise<Partenaire[]> {
  return db.select().from(partenaires).orderBy(partenaires.name);
}
export async function getPartenaire(id: number): Promise<Partenaire | undefined> {
  return (await db.select().from(partenaires).where(eq(partenaires.id, id)))[0];
}
export async function partenaireDuSalon(channelId: string): Promise<Partenaire | undefined> {
  return (await db.select().from(partenaires).where(eq(partenaires.channelId, channelId)))[0];
}
export async function creerPartenaire(name: string, channelId: string, by: string): Promise<Partenaire> {
  return (await db.insert(partenaires).values({ name, channelId, createdBy: by }).returning())[0]!;
}
export async function majPartenaire(id: number, values: Partial<Partenaire>): Promise<void> {
  await db.update(partenaires).set(values).where(eq(partenaires.id, id));
}
export async function contactsDe(id: number): Promise<string[]> {
  return (await db.select().from(partenaireMembres).where(eq(partenaireMembres.partenaireId, id))).map((r) => r.userId);
}
export async function noterContact(id: number, userId: string): Promise<void> {
  await db.insert(partenaireMembres).values({ partenaireId: id, userId }).onConflictDoNothing();
}
export async function oublierContact(id: number, userId: string): Promise<void> {
  await db.delete(partenaireMembres).where(and(eq(partenaireMembres.partenaireId, id), eq(partenaireMembres.userId, userId)));
}

/** Salons de partenaires actifs auxquels cette personne a droit. */
async function actifsDe(userId: string): Promise<Partenaire[]> {
  const ids = new Set((await db.select().from(partenaireMembres).where(eq(partenaireMembres.userId, userId))).map((r) => r.partenaireId));
  return (await listPartenaires()).filter((p) => ids.has(p.id) && !p.archived);
}

/** Ouvre le salon à un membre présent sur le serveur. Retourne l'erreur éventuelle. */
export async function ouvrirAcces(guild: Guild, p: Partenaire, member: GuildMember): Promise<string | null> {
  const channel = p.channelId ? await guild.channels.fetch(p.channelId).catch(() => null) : null;
  if (!channel || channel.isThread()) return 'Le salon de ce partenaire n’existe plus.';
  try {
    await channel.permissionOverwrites.edit(member, ACCES, { reason: `Partenaire ${p.name}` });
  } catch (err) {
    return describeApiError(err, 'donner l’accès au salon');
  }
  return roleId('partenaire') ? safeAddRole(member, 'partenaire', `Partenaire ${p.name}`) : null;
}

/** Ferme le salon à une personne ; le rôle Partenaire est retiré si elle n'a plus aucun salon. */
export async function fermerAcces(guild: Guild, p: Partenaire, userId: string): Promise<string | null> {
  const channel = p.channelId ? await guild.channels.fetch(p.channelId).catch(() => null) : null;
  if (channel && !channel.isThread()) {
    try {
      if (channel.permissionOverwrites.cache.has(userId)) await channel.permissionOverwrites.delete(userId, `Partenaire ${p.name}`);
    } catch (err) {
      return describeApiError(err, 'retirer l’accès au salon');
    }
  }
  return majRolePartenaire(guild, userId);
}

export async function majRolePartenaire(guild: Guild, userId: string): Promise<string | null> {
  if (!roleId('partenaire') || (await actifsDe(userId)).length) return null;
  const member = await guild.members.fetch(userId).catch(() => null);
  return member ? safeRemoveRole(member, 'partenaire', 'Plus aucun partenariat actif') : null;
}

/** À l'arrivée sur le serveur : accès aux salons prévus pour cette personne. */
export async function rendreAcces(member: GuildMember): Promise<void> {
  for (const p of await actifsDe(member.id)) {
    const erreur = await ouvrirAcces(member.guild, p, member);
    await sendLog(member.guild, {
      title: erreur ? '⚠️ Accès partenaire non donné' : '🤝 Accès partenaire donné à l’arrivée',
      description: `Partenaire **${p.name}**${erreur ? `\n${erreur}` : ''}`,
      color: erreur ? LogColor.warning : LogColor.info,
      target: member.user,
    });
  }
}

/** Salon supprimé à la main : le partenariat est archivé. */
export async function salonPartenaireSupprime(guild: Guild, channelId: string): Promise<void> {
  const p = await partenaireDuSalon(channelId);
  if (!p) return;
  await majPartenaire(p.id, { channelId: null, archived: true });
  for (const userId of await contactsDe(p.id)) await majRolePartenaire(guild, userId);
  await sendLog(guild, { title: '🤝 Salon partenaire supprimé', description: `**${p.name}** est archivé.`, color: LogColor.warning });
}
