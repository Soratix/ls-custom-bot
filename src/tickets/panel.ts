/**
 * Message fixe de #ouvrir-un-ticket : menu déroulant avec les types de tickets actifs.
 * Mis à jour automatiquement quand un type est ajouté, modifié ou retiré.
 */
import { ActionRowBuilder, EmbedBuilder, StringSelectMenuBuilder, type Guild } from 'discord.js';
import { accent } from '../config/settings.js';
import { listTypes } from './repo.js';

export async function ticketsPanel(_guild?: Guild) {
  const types = (await listTypes()).slice(0, 25);
  const embed = new EmbedBuilder()
    .setTitle('🎫 Ouvrir un ticket')
    .setColor(accent())
    .setDescription(
      [
        'Une plainte ou une demande de partenariat ? Choisis le type de demande dans le menu ci-dessous.',
        'Un salon privé sera créé avec la direction.',
        '',
        ...types.map((t) => `${t.emoji ? `${t.emoji} ` : '• '}**${t.name}**${t.description ? ` — ${t.description}` : ''}`),
        '',
        '_Un seul ticket ouvert par type et par personne._',
      ].join('\n'),
    );
  if (!types.length) {
    embed.setDescription('Aucun type de ticket n’est disponible pour le moment.');
    return { embeds: [embed], components: [] };
  }
  const menu = new StringSelectMenuBuilder()
    .setCustomId('tick:ouvrir')
    .setPlaceholder('Choisis le type de ticket…')
    .addOptions(
      types.map((t) => ({
        label: t.name,
        value: String(t.id),
        description: t.description ?? undefined,
        emoji: t.emoji ?? undefined,
      })),
    );
  return { embeds: [embed], components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)] };
}
