/** Boutons, menus et formulaires du module service. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type ButtonInteraction, type ModalSubmitInteraction } from 'discord.js';
import { isModuleOn, setSetting } from '../config/settings.js';
import type { ComponentHandler } from '../core/types.js';
import type { Service } from '../db/schema.js';
import { displayRpName } from '../employes/fiches.js';
import { env } from '../env.js';
import { formatDuree, tsDiscord } from '../lib/dates.js';
import { isDirection, isStaff } from '../lib/members.js';
import { RESERVE_DIRECTION, RESERVE_EMPLOYES, differer, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { apresFin, confirmerPresence, finirService, prendreService, rafraichir } from './actions.js';
import { enregistrerHoraires, modalHoraires, resumeService } from './edition.js';
import { decrireReglages, lireMinutes } from './reglages.js';
import { getService, lireReglages, majOuvert, serviceOuvert, supprimerService } from './repo.js';

const INTROUVABLE = '❌ Ce service n’existe plus.';
const duree = (s: Service) => formatDuree(s.endedAt!.getTime() - s.startedAt.getTime());

export const serviceHandler: ComponentHandler = {
  prefix: 'svc',
  async button(interaction, action, arg) {
    if (action === 'prise') return prise(interaction);
    if (action === 'fin') return fin(interaction);
    const id = Number(arg);
    if (action === 'oui' || action === 'quitter') return repondreQuestion(interaction, id, action === 'oui');
    if (action === 'modifier') return modifier(interaction, id);
    if (action === 'supprimer') return supprimer(interaction, id);
  },
  async select(interaction, action) {
    if (action !== 'choisir' || !interaction.inCachedGuild()) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    const s = await getService(Number(interaction.values[0]));
    if (!s) return repondre(interaction, INTROUVABLE);
    await interaction.update({
      content: `**${await displayRpName(null, s.userId)}** : ${resumeService(s)}`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`svc:modifier:${s.id}`).setLabel('Modifier les heures').setEmoji('✏️').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`svc:supprimer:${s.id}`).setLabel('Supprimer ce service').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
        ),
      ],
    });
  },
  async modal(interaction, action, arg) {
    if (action === 'horaires') return enregistrerHoraires(interaction, Number(arg));
    if (action === 'reglages') return enregistrerReglages(interaction);
  },
};

async function prise(interaction: ButtonInteraction) {
  if (!interaction.inCachedGuild()) return;
  if (!isModuleOn('service')) return repondre(interaction, 'ℹ️ La prise de service est désactivée pour le moment.');
  if (!isStaff(interaction.member)) return repondre(interaction, RESERVE_EMPLOYES);
  await differer(interaction);
  const s = await prendreService(interaction.member);
  if (!s) {
    const ouvert = await serviceOuvert(interaction.user.id);
    return repondre(interaction, `ℹ️ Tu es déjà en service${ouvert ? ` depuis ${tsDiscord(ouvert.startedAt)}` : ''}.`);
  }
  await repondre(interaction, `🟢 Bon service ! Commencé à ${tsDiscord(s.startedAt, 't')}.`);
}

async function fin(interaction: ButtonInteraction) {
  if (!interaction.inCachedGuild()) return;
  await differer(interaction);
  const s = await serviceOuvert(interaction.user.id);
  const fini = s && (await finirService(interaction.guild, s, new Date(), 'bouton'));
  if (!fini) return repondre(interaction, 'ℹ️ Tu n’es pas en service.');
  await repondre(interaction, `🔴 Service terminé : **${duree(fini)}**. À bientôt !`);
}

/** Réponse à « Toujours en service ? », en MP ou dans le salon. */
async function repondreQuestion(interaction: ButtonInteraction, id: number, oui: boolean) {
  const guild = interaction.guild ?? interaction.client.guilds.cache.get(env.GUILD_ID);
  const s = await getService(id);
  if (!guild || !s) return repondre(interaction, INTROUVABLE);
  if (s.userId !== interaction.user.id) return repondre(interaction, '⛔ Cette question ne s’adresse pas à toi.');
  await interaction.deferUpdate();

  let texte = 'ℹ️ Ce service est déjà terminé. Reprends ton service dans le salon prévu si besoin.';
  if (oui) {
    if (await confirmerPresence(guild, s)) texte = '✅ C’est noté, bon service !';
  } else {
    // Ce message va afficher la réponse : il ne doit pas être effacé par la fin de service.
    await majOuvert(s.id, { askChannelId: null, askMessageId: null });
    const fini = await finirService(guild, s, new Date(), 'rappel');
    if (fini) texte = `🔴 Service terminé : **${duree(fini)}**.`;
  }
  if (interaction.inGuild()) {
    await interaction.deleteReply().catch(() => {});
    await interaction.followUp({ content: texte, flags: MessageFlags.Ephemeral });
  } else {
    await interaction.editReply({ content: texte, embeds: [], components: [] });
  }
}

async function modifier(interaction: ButtonInteraction, id: number) {
  if (!interaction.inCachedGuild()) return;
  if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
  const s = await getService(id);
  if (!s) return repondre(interaction, INTROUVABLE);
  await interaction.showModal(modalHoraires(s));
}

async function supprimer(interaction: ButtonInteraction, id: number) {
  if (!interaction.inCachedGuild()) return;
  if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
  const s = await getService(id);
  if (!s) return repondre(interaction, INTROUVABLE);
  await interaction.deferUpdate();
  await supprimerService(id);
  if (s.endedAt) rafraichir(interaction.guild, s.userId);
  else await apresFin(interaction.guild, s);
  await interaction.editReply({ content: `🗑️ Service supprimé : ${resumeService(s)}`, components: [] });
  await sendLog(interaction.guild, {
    title: '🗑️ Service supprimé',
    description: `**${await displayRpName(null, s.userId)}** (<@${s.userId}>) : ${resumeService(s)}`,
    color: LogColor.warning,
    actor: interaction.user,
  });
}

async function enregistrerReglages(interaction: ModalSubmitInteraction) {
  if (!interaction.inCachedGuild()) return;
  if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
  const valeurs = ['question', 'relance', 'cloture'].map((k) => [k, lireMinutes(interaction.fields.getTextInputValue(k))] as const);
  if (valeurs.some(([, v]) => v === null)) {
    return repondre(interaction, '❌ Durée invalide. Exemples : `3h`, `2h30`, `20 min`, `20`, ou `0` pour désactiver (24 h au maximum).');
  }
  for (const [k, v] of valeurs) await setSetting(`service_${k}`, String(v), interaction.user.id);
  const texte = decrireReglages(lireReglages());
  await repondre(interaction, `✅ Réglages enregistrés.\n${texte}`);
  await sendLog(interaction.guild, { title: '⚙️ Réglages du service', description: texte, color: LogColor.neutral, actor: interaction.user });
}
