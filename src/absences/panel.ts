/**
 * Message fixe du salon #absences : bouton « Déclarer une absence »
 * + liste des membres actuellement absents et des absences à venir, tenue à jour automatiquement.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type Guild } from 'discord.js';
import { formatFr, formatFrDateTime, todayParis } from '../lib/dates.js';
import { listeCourte } from '../lib/reply.js';
import { displayRpName } from '../employes/fiches.js';
import { listActive } from './repo.js';

export async function absencesPanel(guild: Guild) {
  const today = todayParis();
  const active = await listActive();
  const current: string[] = [];
  const upcoming: string[] = [];
  for (const a of active) {
    const name = await displayRpName(guild.members.cache.get(a.userId) ?? null, a.userId);
    if (a.startDate > today) {
      upcoming.push(`**${name}** → du ${formatFr(a.startDate)} au ${formatFr(a.endDate)}`);
    } else {
      const flag = a.status === 'non_confirmee' ? ' 🔴 _retour non confirmé_' : '';
      current.push(`**${name}** → jusqu’au ${formatFr(a.endDate)}${flag}`);
    }
  }

  const embed = new EmbedBuilder()
    .setTitle('📅 Absences')
    .setColor(0xeab308)
    .setDescription(
      [
        'Tu vas être absent ? Préviens l’équipe en cliquant sur **Déclarer une absence**.',
        '• Dates au format **JJ/MM/AAAA** · rôle **Absent** pendant l’absence.',
        '• Le jour de ta date de fin, je t’envoie un message pour confirmer ton retour.',
        '_Réservé aux employés._',
      ].join('\n'),
    )
    .addFields(
      { name: `🟡 Actuellement absent (${current.length})`, value: listeCourte(current, '_Personne_') },
      { name: `🔵 À venir (${upcoming.length})`, value: listeCourte(upcoming, '_Aucune absence prévue_') },
    )
    .setFooter({ text: `Mis à jour le ${formatFrDateTime(new Date())}` });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('abs:declarer').setLabel('Déclarer une absence').setEmoji('📅').setStyle(ButtonStyle.Primary),
  );
  return { embeds: [embed], components: [row] };
}
