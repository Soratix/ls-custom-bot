/**
 * Fiches employés : un post par employé dans le forum de la direction.
 * Le premier message est un récapitulatif tenu à jour ; l'historique s'écrit à la suite.
 * Les tags « Actif » et « Archivé » du forum sont appliqués s'ils existent.
 */
import { and, count, desc, eq, ne } from 'drizzle-orm';
import { ChannelType, EmbedBuilder, type ForumChannel, type Guild, type GuildMember, type ThreadChannel } from 'discord.js';
import { accent, channelId, roleId } from '../config/settings.js';
import { db } from '../db/index.js';
import { absences, dossierEvents, dossiers, type Dossier, type DossierEventType } from '../db/schema.js';
import { formatDuree, formatFr, formatFrDateTime, todayParis } from '../lib/dates.js';
import { describeApiError, highestGrade, isStaff } from '../lib/members.js';
import { logger } from '../logger.js';
import { LogColor, sendLog } from '../logs/index.js';
import { heuresDe, serviceOuvert } from '../service/repo.js';
import { contexteGrade, suffixeMotif } from './contexte.js';
import { displayRpName } from './fiches.js';

export const EVENT_STYLE: Record<DossierEventType, { emoji: string; label: string; color: number }> = {
  embauche: { emoji: '🔧', label: 'Embauche', color: 0x22c55e },
  reintegration: { emoji: '🔁', label: 'Retour dans l’équipe', color: 0x22c55e },
  depart: { emoji: '🚪', label: 'Départ', color: 0x6b7280 },
  promotion: { emoji: '⬆️', label: 'Promotion', color: 0x22c55e },
  retrogradation: { emoji: '⬇️', label: 'Rétrogradation', color: 0xf97316 },
  absence: { emoji: '📅', label: 'Absence', color: 0xeab308 },
  avertissement: { emoji: '⚠️', label: 'Avertissement', color: 0xf59e0b },
  sanction: { emoji: '⛔', label: 'Sanction', color: 0xef4444 },
  note: { emoji: '📝', label: 'Note', color: 0x8b5cf6 },
};
const ARCHIVED_PREFIX = '🗄️ ';

/** Une seule opération à la fois par employé, pour ne jamais créer deux posts. */
const locks = new Map<string, Promise<unknown>>();
function serialize<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const next = (locks.get(userId) ?? Promise.resolve()).catch(() => {}).then(fn);
  locks.set(userId, next);
  const clean = () => {
    if (locks.get(userId) === next) locks.delete(userId);
  };
  next.then(clean, clean);
  return next;
}

export async function getDossier(userId: string): Promise<Dossier | undefined> {
  return (await db.select().from(dossiers).where(eq(dossiers.userId, userId)))[0];
}

async function getForum(guild: Guild): Promise<ForumChannel | null> {
  const id = channelId('fiches');
  const channel = id ? await guild.channels.fetch(id).catch(() => null) : null;
  return channel?.type === ChannelType.GuildForum ? channel : null;
}

function tagIds(forum: ForumChannel, archived: boolean): string[] {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const tag = forum.availableTags.find((t) => norm(t.name) === (archived ? 'archive' : 'actif'));
  return tag ? [tag.id] : [];
}

export async function countEvents(userId: string, type: DossierEventType): Promise<number> {
  const rows = await db.select({ n: count() }).from(dossierEvents).where(and(eq(dossierEvents.userId, userId), eq(dossierEvents.type, type)));
  return rows[0]?.n ?? 0;
}

/** Récapitulatif de la fiche (aussi utilisé par /employe voir). */
export async function ficheEmbed(guild: Guild, d: Dossier): Promise<EmbedBuilder> {
  const member = await guild.members.fetch(d.userId).catch(() => null);
  const nbAbsences = (await db.select({ n: count() }).from(absences).where(and(eq(absences.userId, d.userId), ne(absences.status, 'annulee'))))[0]?.n ?? 0;
  const heures = await heuresDe(d.userId);
  const absentId = roleId('absent');
  const statut = d.archived
    ? '🗄️ Archivé'
    : (await serviceOuvert(d.userId))
      ? '🟢 En service'
      : absentId && member?.roles.cache.has(absentId)
        ? '🟡 Absent'
        : '⚪ Hors service';
  const champ = (name: string, value: string | number) => ({ name, value: String(value), inline: true });
  return new EmbedBuilder()
    .setTitle(`📁 ${await displayRpName(member, d.userId)}`)
    .setColor(d.archived ? 0x6b7280 : accent())
    .setThumbnail(member?.displayAvatarURL() ?? null)
    .addFields(
      champ('Membre', `<@${d.userId}>`),
      champ('Grade', member ? (highestGrade(member)?.label ?? 'Aucun') : 'A quitté le serveur'),
      champ('Statut', statut),
      champ('Embauche', formatFr(d.hiredOn)),
      champ('Heures depuis le dernier récap', formatDuree(heures.periode)),
      champ('Heures au total', formatDuree(heures.total)),
      champ('Absences', nbAbsences),
      champ('Avertissements', await countEvents(d.userId, 'avertissement')),
      champ('Sanctions', await countEvents(d.userId, 'sanction')),
      champ('Promotions', await countEvents(d.userId, 'promotion')),
      champ('Rétrogradations', await countEvents(d.userId, 'retrogradation')),
      champ('Notes', await countEvents(d.userId, 'note')),
    )
    .setFooter({ text: `Mis à jour le ${formatFrDateTime(new Date())}` });
}

async function threadName(guild: Guild, d: Dossier): Promise<string> {
  const member = await guild.members.fetch(d.userId).catch(() => null);
  return `${d.archived ? ARCHIVED_PREFIX : ''}${await displayRpName(member, d.userId)}`.slice(0, 100);
}

async function ensureThread(guild: Guild, d: Dossier): Promise<ThreadChannel | null> {
  const forum = await getForum(guild);
  if (!forum) return null;
  if (d.threadId) {
    const existing = await guild.channels.fetch(d.threadId).catch(() => null);
    if (existing?.isThread()) return existing;
  }
  const thread = await forum.threads.create({
    name: await threadName(guild, d),
    message: { embeds: [await ficheEmbed(guild, d)], allowedMentions: { parse: [] } },
    appliedTags: tagIds(forum, d.archived),
  });
  await db.update(dossiers).set({ threadId: thread.id }).where(eq(dossiers.userId, d.userId));
  return thread;
}

/** Écrit dans le post (s'il y a lieu), puis remet récapitulatif, nom, tags et état d'archive à jour. */
async function updateThread(guild: Guild, d: Dossier, embed?: EmbedBuilder): Promise<string | null> {
  try {
    const thread = await ensureThread(guild, d);
    if (!thread) return null;
    if (thread.archived) await thread.setArchived(false);
    if (embed) await thread.send({ embeds: [embed], allowedMentions: { parse: [] } });
    const starter = await thread.fetchStarterMessage().catch(() => null);
    await starter?.edit({ embeds: [await ficheEmbed(guild, d)], allowedMentions: { parse: [] } });
    const name = await threadName(guild, d);
    if (thread.name !== name) await thread.setName(name);
    if (thread.parent?.type === ChannelType.GuildForum) {
      const tags = tagIds(thread.parent, d.archived);
      if (tags.length && tags.join() !== thread.appliedTags.join()) await thread.setAppliedTags(tags);
    }
    if (d.archived) {
      if (!thread.locked) await thread.setLocked(true);
      await thread.setArchived(true);
    } else if (thread.locked) {
      await thread.setLocked(false);
    }
    return thread.url;
  } catch (err) {
    logger.error(`Fiche de ${d.userId} : mise à jour impossible`, err);
    await sendLog(guild, {
      title: '⚠️ Fiche employé non mise à jour',
      description: `<@${d.userId}> : ${describeApiError(err, 'modifier le post')}\nVérifie les permissions du bot dans le forum (\`/setup\`).`,
      color: LogColor.warning,
    });
    return null;
  }
}

/** Ajoute un événement à la fiche. null si la personne n'a pas de fiche. */
export function addDossierEvent(guild: Guild, userId: string, type: DossierEventType, details: string, byUserId?: string | null) {
  return serialize(userId, () => addEvent(guild, userId, type, details, byUserId));
}

async function addEvent(guild: Guild, userId: string, type: DossierEventType, details: string, byUserId?: string | null): Promise<{ url: string | null } | null> {
  const d = await getDossier(userId);
  if (!d) return null;
  const event = (await db.insert(dossierEvents).values({ userId, type, details, byUserId: byUserId ?? null }).returning())[0]!;
  const style = EVENT_STYLE[type];
  const embed = new EmbedBuilder()
    .setTitle(`${style.emoji} ${style.label}`)
    .setColor(style.color)
    .setDescription(details.slice(0, 4000))
    .setFooter({ text: `N°${event.id} • ${formatFrDateTime(event.createdAt)}` });
  if (byUserId) embed.addFields({ name: 'Par', value: `<@${byUserId}>`, inline: true });
  return { url: await updateThread(guild, d, embed) };
}

/** Met la fiche en accord avec les grades : un grade → fiche active, aucun grade → fiche archivée. */
export function reconcileDossier(member: GuildMember): Promise<'cree' | 'rouvert' | 'archive' | null> {
  return serialize(member.id, async () => {
    const d = await getDossier(member.id);
    const staff = isStaff(member);
    const grade = highestGrade(member)?.label;
    const ctx = contexteGrade(member.id);
    const noter = (type: DossierEventType, texte: string) => addEvent(member.guild, member.id, type, `${texte}${suffixeMotif(ctx)}`, ctx?.byUserId);

    if (staff && !d) {
      await db.insert(dossiers).values({ userId: member.id, hiredOn: todayParis() }).onConflictDoNothing();
      await noter('embauche', `Arrivée dans l’équipe, grade **${grade}**.`);
      return 'cree';
    }
    if (staff && d?.archived) {
      await db.update(dossiers).set({ archived: false, archivedAt: null }).where(eq(dossiers.userId, member.id));
      await noter('reintegration', `Retour dans l’équipe, grade **${grade}**.`);
      return 'rouvert';
    }
    if (!staff && d && !d.archived) {
      await db.update(dossiers).set({ archived: true, archivedAt: new Date() }).where(eq(dossiers.userId, member.id));
      await noter('depart', 'Plus aucun grade : fiche archivée.');
      return 'archive';
    }
    return null;
  });
}

/** Départ du serveur Discord : la fiche active est archivée. */
export function archiveOnLeave(guild: Guild, userId: string): Promise<boolean> {
  return serialize(userId, async () => {
    const d = await getDossier(userId);
    if (!d || d.archived) return false;
    await db.update(dossiers).set({ archived: true, archivedAt: new Date() }).where(eq(dossiers.userId, userId));
    await addEvent(guild, userId, 'depart', 'A quitté le serveur Discord : fiche archivée.');
    return true;
  });
}

/** Rafraîchit le récapitulatif. N'échoue jamais : peut être lancé sans attendre. */
export function refreshDossier(guild: Guild, userId: string): Promise<void> {
  return serialize(userId, async () => {
    const d = await getDossier(userId);
    // Une fiche archivée n'est pas rouverte pour un simple rafraîchissement.
    if (d && !d.archived) await updateThread(guild, d);
  }).catch((err) => logger.error(`Fiche de ${userId} : rafraîchissement impossible`, err));
}

export async function recentEvents(userId: string, limit = 10) {
  return db.select().from(dossierEvents).where(eq(dossierEvents.userId, userId)).orderBy(desc(dossierEvents.id)).limit(limit);
}
