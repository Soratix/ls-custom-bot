/** Récapitulatif des heures : construction, envoi et programmation. */
import { EmbedBuilder, type Guild } from 'discord.js';
import { allGrades } from '../config/grades.js';
import { accent, channelId, getSetting, setSetting } from '../config/settings.js';
import { movePanelToBottom } from '../core/panels.js';
import { refreshDossier } from '../employes/dossiers.js';
import { displayRpName } from '../employes/fiches.js';
import { formatDuree, formatFrDateTime } from '../lib/dates.js';
import { describeApiError } from '../lib/members.js';
import { enBlocs, listeCourte } from '../lib/reply.js';
import { logger } from '../logger.js';
import { debutPeriode, servicesEntre } from '../service/repo.js';
import { listeAVerifier } from '../suivi/verifier.js';
import { calculerRecap, prochainDimanche, semaineSuivante } from './periode.js';

export function prochainRecap(): Date | null {
  const raw = getSetting('recap_prochain');
  return raw ? new Date(Number(raw)) : null;
}

export async function programmerRecap(date: Date, by?: string): Promise<void> {
  await setSetting('recap_prochain', String(date.getTime()), by);
}

export async function construireRecap(guild: Guild, now: Date): Promise<{ embeds: EmbedBuilder[]; userIds: string[] }> {
  const du = debutPeriode();
  const lignes = calculerRecap(await servicesEntre(du, now), du, now);
  const total = lignes.reduce((t, l) => t + l.duree, 0);
  const texte = await Promise.all(
    lignes.map(async (l, i) => `${i + 1}. **${await displayRpName(guild.members.cache.get(l.userId), l.userId)}** · ${formatDuree(l.duree)} (${l.services} service${l.services > 1 ? 's' : ''})`),
  );
  const blocs = enBlocs(texte, 3800);
  const embeds = (blocs.length ? blocs : ['_Aucun service sur cette période._']).slice(0, 5).map((bloc) => new EmbedBuilder().setColor(accent()).setDescription(bloc));
  embeds[0]!.setTitle('📊 Récap des heures de service');

  // Employés actuels sans aucun service sur la période.
  const grades = new Set(allGrades().map((g) => g.roleId));
  const presents = new Set(lignes.map((l) => l.userId));
  const absents: string[] = [];
  for (const m of guild.members.cache.values()) {
    if (!m.user.bot && !presents.has(m.id) && m.roles.cache.some((r) => grades.has(r.id))) absents.push(await displayRpName(m, m.id));
  }
  const aVerifier = await listeAVerifier();
  const dernier = embeds.at(-1)!;
  dernier.addFields(
    { name: 'Période', value: `${du.getTime() ? `Du ${formatFrDateTime(du)}` : 'Depuis le début'} au ${formatFrDateTime(now)}` },
    { name: 'Total', value: formatDuree(total), inline: true },
    { name: 'Employés en service', value: String(lignes.length), inline: true },
  );
  if (absents.length) dernier.addFields({ name: `Aucun service (${absents.length})`, value: listeCourte([absents.join(', ').slice(0, 900)], '—') });
  if (aVerifier.length) dernier.addFields({ name: `🔎 À vérifier (${aVerifier.length})`, value: listeCourte(aVerifier.map((x) => `• **${x.nom}** · ${x.detail}`), '—') });
  return { embeds, userIds: lignes.map((l) => l.userId) };
}

/**
 * Envoie le récap et ouvre une nouvelle période. Retourne l'erreur éventuelle : dans ce cas rien n'est perdu,
 * la période continue.
 */
export async function envoyerRecap(guild: Guild, now: Date, prochain: Date): Promise<string | null> {
  const id = channelId('suivi');
  const channel = id ? await guild.channels.fetch(id).catch(() => null) : null;
  if (!channel?.isSendable()) return 'Le salon suivi-service n’est pas relié ou le bot ne peut pas y écrire (`/setup`).';
  const { embeds, userIds } = await construireRecap(guild, now);
  try {
    // Un message par embed : Discord limite le total à 6000 caractères par message.
    for (const embed of embeds) await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  } catch (err) {
    logger.error('Envoi du récap impossible', err);
    return describeApiError(err, 'envoyer le récap');
  }
  await setSetting('recap_dernier', String(now.getTime()));
  await programmerRecap(prochain);
  await movePanelToBottom(guild, 'verifier').catch((err) => logger.error('Message « À vérifier » non déplacé', err));
  for (const userId of userIds) void refreshDossier(guild, userId);
  return null;
}

let prochainEssai = 0;

/** Appelé par l'horloge : envoie le récap si son heure est passée (y compris après un arrêt du bot). */
export async function verifierRecap(guild: Guild, now = new Date()): Promise<void> {
  const echeance = prochainRecap();
  if (!echeance) return programmerRecap(prochainDimanche(now));
  if (now < echeance || now.getTime() < prochainEssai) return;
  const erreur = await envoyerRecap(guild, now, semaineSuivante(echeance, now));
  if (erreur) {
    prochainEssai = now.getTime() + 3_600_000;
    logger.warn(`Récap non envoyé, nouvel essai dans une heure : ${erreur}`);
  } else logger.info('Récap des heures envoyé.');
}
