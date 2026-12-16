/**
 * « À vérifier » : un seul message dans suivi-service, modifié au fil de l'eau (donc sans notification).
 * Contient les services terminés automatiquement, ceux restés sans réponse et les retours d'absence non confirmés.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder, type ButtonInteraction, type Guild } from 'discord.js';
import { formulaireProlonger } from '../absences/handlers.js';
import { getAbsence, isActive, listActive } from '../absences/repo.js';
import { markReturned } from '../absences/service.js';
import { accent } from '../config/settings.js';
import { refreshPanel } from '../core/panels.js';
import type { ComponentHandler } from '../core/types.js';
import { displayRpName } from '../employes/fiches.js';
import { formatFr } from '../lib/dates.js';
import { isDirection } from '../lib/members.js';
import { RESERVE_DIRECTION, differer, listeCourte, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { confirmerPresence } from '../service/actions.js';
import { MAX_RELANCES_SANS_CLOTURE } from '../service/calcul.js';
import { modalHoraires, resumeService } from '../service/edition.js';
import { effacerQuestion } from '../service/question.js';
import { getService, lireReglages, majService, servicesAVerifier, servicesOuverts } from '../service/repo.js';

export interface AVerifier {
  /** s12 = service n°12, a5 = absence n°5. */
  cle: string;
  nom: string;
  detail: string;
}

export async function listeAVerifier(): Promise<AVerifier[]> {
  const out: AVerifier[] = [];
  for (const s of await servicesAVerifier()) {
    out.push({ cle: `s${s.id}`, nom: await displayRpName(null, s.userId), detail: `Service ${resumeService(s)}` });
  }
  const { relance, cloture } = lireReglages();
  if (cloture <= 0) {
    for (const s of await servicesOuverts()) {
      if (s.askedAt && (relance <= 0 || s.reminders >= MAX_RELANCES_SANS_CLOTURE)) {
        out.push({ cle: `s${s.id}`, nom: await displayRpName(null, s.userId), detail: `Sans réponse : ${resumeService(s)}` });
      }
    }
  }
  for (const a of await listActive()) {
    if (a.status === 'non_confirmee') out.push({ cle: `a${a.id}`, nom: await displayRpName(null, a.userId), detail: `Absence : retour prévu le ${formatFr(a.endDate)}, non confirmé` });
  }
  return out;
}

export async function verifierPanel(_guild: Guild) {
  const liste = await listeAVerifier();
  const embed = new EmbedBuilder()
    .setTitle(`🔎 À vérifier (${liste.length})`)
    .setColor(liste.length ? accent() : 0x22c55e)
    .setDescription(liste.length ? listeCourte(liste.map((x) => `• **${x.nom}** · ${x.detail}`), '', 3800) : '✅ Rien à vérifier.');
  if (!liste.length) return { embeds: [embed], components: [] };
  const menu = new StringSelectMenuBuilder()
    .setCustomId('avf:choisir')
    .setPlaceholder('Choisis une ligne à traiter…')
    .addOptions(liste.slice(0, 25).map((x) => ({ label: x.nom.slice(0, 100), description: x.detail.slice(0, 100), value: x.cle })));
  return { embeds: [embed], components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)] };
}

const DEJA = 'ℹ️ Cette ligne a déjà été traitée.';

export const verifierHandler: ComponentHandler = {
  prefix: 'avf',
  async select(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    await differer(interaction);
    // Remet le menu à zéro, sinon la même ligne ne pourrait pas être choisie deux fois de suite.
    void refreshPanel(interaction.guild, 'verifier');
    const ligne = (await listeAVerifier()).find((x) => x.cle === interaction.values[0]);
    if (!ligne) return repondre(interaction, DEJA);
    await interaction.editReply({
      content: `**${ligne.nom}**\n${ligne.detail}`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`avf:corriger:${ligne.cle}`).setLabel(ligne.cle.startsWith('a') ? 'Prolonger l’absence' : 'Corriger').setEmoji('✏️').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`avf:ok:${ligne.cle}`).setLabel(ligne.cle.startsWith('a') ? 'Il est revenu' : 'C’est bon').setEmoji('✅').setStyle(ButtonStyle.Success),
        ),
      ],
    });
  },
  async button(interaction, action, cle) {
    if (!interaction.inCachedGuild() || !cle) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    const id = Number(cle.slice(1));
    if (action === 'corriger') return corriger(interaction, cle, id);
    if (action === 'ok') return valider(interaction, cle, id);
  },
};

async function corriger(interaction: ButtonInteraction<'cached'>, cle: string, id: number) {
  if (cle.startsWith('a')) {
    const a = await getAbsence(id);
    return a && isActive(a) ? interaction.showModal(formulaireProlonger(a)).then(() => {}) : repondre(interaction, DEJA);
  }
  const s = await getService(id);
  return s ? interaction.showModal(modalHoraires(s)).then(() => {}) : repondre(interaction, DEJA);
}

async function valider(interaction: ButtonInteraction<'cached'>, cle: string, id: number) {
  await interaction.deferUpdate();
  let fait = false;
  if (cle.startsWith('a')) {
    const a = await getAbsence(id);
    if (a && isActive(a)) {
      await markReturned(interaction.guild, a, interaction.user);
      fait = true;
    }
  } else {
    const s = await getService(id);
    if (s && !s.endedAt) {
      await effacerQuestion(interaction.guild, s);
      fait = !!(await confirmerPresence(interaction.guild, s));
    } else if (s?.review) {
      await majService(id, { review: false });
      fait = true;
    }
  }
  void refreshPanel(interaction.guild, 'verifier');
  await interaction.editReply({ content: fait ? '✅ Ligne validée.' : DEJA, components: [] });
  if (fait) await sendLog(interaction.guild, { title: '🔎 Ligne vérifiée', description: cle.startsWith('a') ? `Absence n°${id}` : `Service n°${id}`, color: LogColor.neutral, actor: interaction.user });
}
