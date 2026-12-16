/**
 * Suivi quotidien des absences (heure de Paris), appelé par l'horloge.
 *  - À chaque changement de jour : rôle Absent et fiches.
 *  - À l'heure choisie : rappel le jour du retour, puis « Retour non confirmé » après quelques jours sans réponse.
 */
import { EmbedBuilder, type Guild } from 'discord.js';
import { channelId, getNumber, getSetting, setSetting } from '../config/settings.js';
import { refreshPanel } from '../core/panels.js';
import type { Absence } from '../db/schema.js';
import { addDossierEvent } from '../employes/dossiers.js';
import { displayRpName } from '../employes/fiches.js';
import { daysBetween, formatFr, heureParis, todayParis } from '../lib/dates.js';
import { logger } from '../logger.js';
import { LogColor, sendLog } from '../logs/index.js';
import { absenceButtons, refreshAbsenceMessage } from './render.js';
import { listActive, updateAbsence } from './repo.js';
import { syncAbsentRole } from './service.js';

/** Heure des rappels (9 h par défaut). */
export const heureRappel = () => getNumber('absences_heure', 9);
/** Jours sans réponse avant « Retour non confirmé » (2 par défaut). */
export const joursSansReponse = () => getNumber('absences_jours', 2);

export async function verifierAbsences(guild: Guild, now = new Date()): Promise<void> {
  const today = todayParis(now);
  const rappels = heureParis(now).hour >= heureRappel() && getSetting('absences_rappel_jour') !== today;
  const nouveauJour = getSetting('absences_jour') !== today;
  if (!rappels && !nouveauJour) return;

  for (let absence of await listActive()) {
    try {
      const member = await guild.members.fetch(absence.userId).catch(() => null);
      if (member) await syncAbsentRole(member, 'Suivi des absences');
      if (rappels && member && absence.status === 'en_cours') {
        if (!absence.remindedOn && absence.endDate <= today) {
          absence = await updateAbsence(absence.id, { remindedOn: today });
          await envoyerRappel(guild, absence);
        } else if (absence.remindedOn && daysBetween(absence.remindedOn, today) >= joursSansReponse()) {
          absence = await updateAbsence(absence.id, { status: 'non_confirmee' });
          await signalerNonConfirme(guild, absence);
        }
      }
      await refreshAbsenceMessage(guild, absence);
    } catch (err) {
      logger.error(`Absence n°${absence.id} : suivi impossible`, err);
    }
  }
  await refreshPanel(guild, 'absences');
  await setSetting('absences_jour', today);
  if (rappels) await setSetting('absences_rappel_jour', today);
}

/** MP, ou mention dans le salon des absences si les MP sont fermés. */
async function envoyerRappel(guild: Guild, a: Absence): Promise<void> {
  const embed = new EmbedBuilder()
    .setTitle('⏰ Ton absence se termine')
    .setColor(0xeab308)
    .setDescription(`Ton absence au LS Custom était prévue du **${formatFr(a.startDate)}** au **${formatFr(a.endDate)}**.\n\n**Es-tu de retour ?**`)
    .setFooter({ text: `Absence n°${a.id}` });
  const payload = { embeds: [embed], components: [absenceButtons(a, { cancel: false })] };
  const user = await guild.client.users.fetch(a.userId);
  try {
    await user.send(payload);
    return;
  } catch {
    // MP fermés : on passe par le salon.
  }
  const id = channelId('absences');
  const channel = id ? await guild.channels.fetch(id).catch(() => null) : null;
  if (channel?.isSendable()) {
    await channel.send({ content: `${user}, tes messages privés sont fermés :`, ...payload, allowedMentions: { users: [user.id] } });
  } else {
    await sendLog(guild, { title: '⚠️ Rappel d’absence impossible', description: 'MP fermés et salon des absences inaccessible.', color: LogColor.warning, target: user });
  }
}

/** La direction le voit dans « À vérifier », sans notification. */
async function signalerNonConfirme(guild: Guild, a: Absence): Promise<void> {
  await addDossierEvent(guild, a.userId, 'absence', `🔴 Retour non confirmé : fin prévue le **${formatFr(a.endDate)}**, pas de réponse au rappel.`);
  void refreshPanel(guild, 'verifier');
  await sendLog(guild, {
    title: '🔴 Retour d’absence non confirmé',
    description: `**${await displayRpName(null, a.userId)}** devait revenir le **${formatFr(a.endDate)}**.`,
    color: LogColor.warning,
  });
}
