/** Correction des heures par la direction. */
import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ModalSubmitInteraction } from 'discord.js';
import type { Service } from '../db/schema.js';
import { displayRpName } from '../employes/fiches.js';
import { formatDuree, formatSaisie, parseFrDateTime } from '../lib/dates.js';
import { isDirection } from '../lib/members.js';
import { RESERVE_DIRECTION, differer, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { apresFin, rafraichir } from './actions.js';
import { verifierHoraires } from './calcul.js';
import { chevauchement, getService, majService } from './repo.js';

const FINS = { bouton: 'bouton', rappel: 'réponse au rappel', auto: 'automatique', direction: 'direction', depart: 'départ' } as const;

/** « 05/03/2027 21:30 → 23:10 · 1 h 40 (automatique) » */
export function resumeService(s: Service): string {
  const debut = formatSaisie(s.startedAt);
  if (!s.endedAt) return `${debut} → en cours`;
  const fin = formatSaisie(s.endedAt);
  const memeJour = debut.slice(0, 10) === fin.slice(0, 10);
  return `${debut} → ${memeJour ? fin.slice(11) : fin} · ${formatDuree(s.endedAt.getTime() - s.startedAt.getTime())} (${FINS[s.endReason ?? 'bouton']})`;
}

export function modalHoraires(s: Service): ModalBuilder {
  const champ = (id: string, label: string, value: string) =>
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setValue(value).setMaxLength(20).setRequired(true),
    );
  return new ModalBuilder()
    .setCustomId(`svc:horaires:${s.id}`)
    .setTitle(`Corriger le service n°${s.id}`)
    .addComponents(
      champ('debut', 'Début (JJ/MM/AAAA HH:MM)', formatSaisie(s.startedAt)),
      champ('fin', 'Fin (JJ/MM/AAAA HH:MM)', formatSaisie(s.endedAt ?? s.askedAt ?? new Date())),
    );
}

/** Contrôle des horaires saisis. Retourne l'erreur à afficher, ou null. */
export async function controler(userId: string, debut: Date | null, fin: Date | null, saufId = 0): Promise<string | null> {
  const erreur = verifierHoraires(debut, fin, new Date());
  if (erreur) return erreur;
  const autre = await chevauchement(userId, debut!, fin!, saufId);
  return autre ? `Ces horaires chevauchent un autre service : ${resumeService(autre)}.` : null;
}

export async function enregistrerHoraires(interaction: ModalSubmitInteraction, id: number): Promise<void> {
  if (!interaction.inCachedGuild()) return;
  if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
  const s = await getService(id);
  if (!s) return repondre(interaction, '❌ Ce service n’existe plus.');
  const debut = parseFrDateTime(interaction.fields.getTextInputValue('debut'));
  const fin = parseFrDateTime(interaction.fields.getTextInputValue('fin'));
  const erreur = await controler(s.userId, debut, fin, s.id);
  if (erreur) return repondre(interaction, `❌ ${erreur}`);

  await differer(interaction);
  const maj = await majService(s.id, {
    startedAt: debut!,
    endedAt: fin!,
    endReason: s.endReason ?? 'direction',
    askedAt: null,
    review: false,
    editedBy: interaction.user.id,
  });
  if (!maj) return repondre(interaction, '❌ Ce service n’existe plus.');
  if (s.endedAt) rafraichir(interaction.guild, s.userId);
  else await apresFin(interaction.guild, s);
  const nom = await displayRpName(null, s.userId);
  await repondre(interaction, `✅ Heures de **${nom}** corrigées :\n${resumeService(maj)}`);
  await sendLog(interaction.guild, {
    title: '✏️ Heures corrigées',
    description: `**${nom}** (<@${s.userId}>)\nAvant : ${resumeService(s)}\nAprès : ${resumeService(maj)}`,
    color: LogColor.neutral,
    actor: interaction.user,
  });
}
