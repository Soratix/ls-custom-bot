/** /recap — récapitulatif des heures (direction). */
import { InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { Command } from '../core/types.js';
import { parseFrDateTime, tsDiscord } from '../lib/dates.js';
import { isDirection } from '../lib/members.js';
import { RESERVE_DIRECTION, differer, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { semaineSuivante } from './periode.js';
import { construireRecap, envoyerRecap, prochainRecap, programmerRecap } from './service.js';

export const recapCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('recap')
    .setDescription('Récapitulatif des heures de service (direction)')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('apercu').setDescription('Voir les heures en cours, sans rien envoyer ni remettre à zéro'))
    .addSubcommand((s) => s.setName('envoyer').setDescription('Envoyer le récap maintenant : les 7 jours repartent de cet envoi'))
    .addSubcommand((s) =>
      s
        .setName('programmer')
        .setDescription('Choisir la date du prochain récap (ensuite : tous les 7 jours à la même heure)')
        .addStringOption((o) => o.setName('date').setDescription('JJ/MM/AAAA').setRequired(true).setMaxLength(10))
        .addStringOption((o) => o.setName('heure').setDescription('Ex. : 20:00 ou 20h').setRequired(true).setMaxLength(6)),
    ),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    const sub = interaction.options.getSubcommand();
    const now = new Date();

    if (sub === 'apercu') {
      await differer(interaction);
      const { embeds } = await construireRecap(interaction.guild, now);
      const prochain = prochainRecap();
      await interaction.editReply({ content: prochain ? `Prochain envoi : ${tsDiscord(prochain)}` : undefined, embeds: [embeds[0]!], allowedMentions: { parse: [] } });
      for (const embed of embeds.slice(1)) await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }

    if (sub === 'envoyer') {
      await differer(interaction);
      const prochain = semaineSuivante(now, now);
      const erreur = await envoyerRecap(interaction.guild, now, prochain);
      if (erreur) return repondre(interaction, `❌ ${erreur}`);
      await repondre(interaction, `✅ Récap envoyé. Prochain envoi : ${tsDiscord(prochain)}.`);
      await sendLog(interaction.guild, { title: '📊 Récap envoyé à la main', description: `Prochain envoi : ${tsDiscord(prochain)}`, color: LogColor.neutral, actor: interaction.user });
      return;
    }

    const date = parseFrDateTime(`${interaction.options.getString('date', true).trim()} ${interaction.options.getString('heure', true).trim()}`);
    if (!date) return repondre(interaction, '❌ Date ou heure invalide. Exemple : date `20/12/2026`, heure `20:00`.');
    if (date <= now) return repondre(interaction, '❌ Cette date est déjà passée.');
    await programmerRecap(date, interaction.user.id);
    await repondre(interaction, `✅ Prochain récap : ${tsDiscord(date)}, puis tous les 7 jours à la même heure.`);
    await sendLog(interaction.guild, { title: '⚙️ Récap programmé', description: tsDiscord(date), color: LogColor.neutral, actor: interaction.user });
  },
};
