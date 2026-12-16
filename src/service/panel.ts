/** Message fixe de prise-de-service : deux boutons et la liste des personnes en service. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type Guild } from 'discord.js';
import { accent } from '../config/settings.js';
import { displayRpName } from '../employes/fiches.js';
import { tsDiscord } from '../lib/dates.js';
import { highestGrade } from '../lib/members.js';
import { listeCourte } from '../lib/reply.js';
import { servicesOuverts } from './repo.js';

export async function servicePanel(guild: Guild) {
  const ouverts = await servicesOuverts();
  const lignes = await Promise.all(
    ouverts.map(async (s) => {
      const member = guild.members.cache.get(s.userId);
      const grade = member && highestGrade(member)?.label;
      return `🟢 **${await displayRpName(member, s.userId)}**${grade ? ` · ${grade}` : ''} · depuis ${tsDiscord(s.startedAt, 't')} (${tsDiscord(s.startedAt, 'R')})`;
    }),
  );
  const embed = new EmbedBuilder()
    .setTitle('🔧 Prise de service')
    .setColor(accent())
    .setDescription('Clique sur **Prise de service** en arrivant au garage et sur **Fin de service** en partant.')
    .addFields({ name: `En service (${ouverts.length})`, value: listeCourte(lignes, '_Personne pour le moment_') });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('svc:prise').setLabel('Prise de service').setEmoji('🟢').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('svc:fin').setLabel('Fin de service').setEmoji('🔴').setStyle(ButtonStyle.Danger),
  );
  return { embeds: [embed], components: [row] };
}
