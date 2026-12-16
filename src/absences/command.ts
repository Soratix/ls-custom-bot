/**
 * /absences liste     : absences en cours et à venir (employés)
 * /absences reglages  : heure du rappel et délai avant « Retour non confirmé » (direction)
 */
import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';
import { setSetting } from '../config/settings.js';
import type { Command } from '../core/types.js';
import { formatFr, todayParis } from '../lib/dates.js';
import { isDirection, isStaff } from '../lib/members.js';
import { RESERVE_DIRECTION, RESERVE_EMPLOYES, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { displayRpName } from '../employes/fiches.js';
import { statusLabel } from './render.js';
import { listActive } from './repo.js';
import { heureRappel, joursSansReponse } from './scheduler.js';

export const absencesCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('absences')
    .setDescription('Absences des employés')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('liste').setDescription('Absences en cours et à venir'))
    .addSubcommand((s) =>
      s
        .setName('reglages')
        .setDescription('Heure du rappel et délai avant « Retour non confirmé » (direction)')
        .addIntegerOption((o) => o.setName('heure').setDescription('Heure du rappel, de 0 à 23').setMinValue(0).setMaxValue(23))
        .addIntegerOption((o) => o.setName('jours').setDescription('Jours sans réponse avant signalement').setMinValue(1).setMaxValue(30)),
    ),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    const sub = interaction.options.getSubcommand();
    if (sub === 'liste') return list(interaction);
    if (sub === 'reglages') return reglages(interaction);
  },
};

async function list(interaction: ChatInputCommandInteraction<'cached'>) {
  if (!isStaff(interaction.member) && !isDirection(interaction.member)) {
    await interaction.reply({ content: RESERVE_EMPLOYES, flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const today = todayParis();
  const rows = await listActive();
  const lines: string[] = [];
  for (const a of rows) {
    const name = await displayRpName(null, a.userId);
    const link = a.channelId && a.messageId ? ` — [fiche](https://discord.com/channels/${interaction.guild.id}/${a.channelId}/${a.messageId})` : '';
    lines.push(`${statusLabel(a, today).label} **${name}** (<@${a.userId}>) : ${formatFr(a.startDate)} → ${formatFr(a.endDate)}${link}`);
  }
  let description = lines.length ? lines.join('\n') : 'Aucune absence en cours ou à venir. 🎉';
  if (description.length > 4000) description = `${description.slice(0, 3990)}\n…`;
  const embed = new EmbedBuilder()
    .setTitle(`📅 Absences en cours et à venir (${rows.length})`)
    .setColor(0xeab308)
    .setDescription(description)
    .setFooter({ text: `Au ${formatFr(today)}` });
  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function reglages(interaction: ChatInputCommandInteraction<'cached'>) {
  if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
  const heure = interaction.options.getInteger('heure');
  const jours = interaction.options.getInteger('jours');
  if (heure !== null) await setSetting('absences_heure', String(heure), interaction.user.id);
  if (jours !== null) await setSetting('absences_jours', String(jours), interaction.user.id);
  const texte = `Rappel à **${heureRappel()} h** le jour du retour, signalement après **${joursSansReponse()} jour(s)** sans réponse.`;
  await repondre(interaction, heure === null && jours === null ? `ℹ️ ${texte}` : `✅ ${texte}`);
  if (heure !== null || jours !== null) await sendLog(interaction.guild, { title: '⚙️ Réglages des absences', description: texte, color: LogColor.neutral, actor: interaction.user });
}
