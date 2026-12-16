/** Question « Toujours en service ? » : MP, ou mention dans prise-de-service si les MP sont fermés. */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, type Guild, type Message } from 'discord.js';
import { accent, channelId } from '../config/settings.js';
import type { Service } from '../db/schema.js';
import { tsDiscord } from '../lib/dates.js';
import { logger } from '../logger.js';
import { MINUTE } from './calcul.js';
import { lireReglages, majOuvert } from './repo.js';

function messageQuestion(s: Service) {
  const { cloture } = lireReglages();
  const limite = cloture > 0 ? new Date((s.waitingSince ?? s.askedAt ?? new Date()).getTime() + cloture * MINUTE) : null;
  const embed = new EmbedBuilder()
    .setTitle('🕐 Toujours en service ?')
    .setColor(accent())
    .setDescription(
      [
        `Tu es en service au LS Custom depuis ${tsDiscord(s.startedAt)}.`,
        limite ? `Sans réponse, ton service sera terminé automatiquement ${tsDiscord(limite, 'R')}.` : 'Réponds avec un des boutons ci-dessous.',
      ].join('\n'),
    );
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`svc:oui:${s.id}`).setLabel('Oui').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`svc:quitter:${s.id}`).setLabel('Fin de service').setEmoji('🔴').setStyle(ButtonStyle.Danger),
  );
  return { embeds: [embed], components: [row] };
}

/** Envoie la question (ou une relance) et efface la précédente. */
export async function envoyerQuestion(guild: Guild, s: Service): Promise<void> {
  await effacerQuestion(guild, s);
  const payload = messageQuestion(s);
  let message: Message | null = null;
  try {
    message = await (await guild.client.users.fetch(s.userId)).send(payload);
  } catch {
    const id = channelId('service');
    const channel = id ? await guild.channels.fetch(id).catch(() => null) : null;
    if (channel?.isSendable()) {
      message = await channel.send({ content: `<@${s.userId}>, tes messages privés sont fermés :`, ...payload, allowedMentions: { users: [s.userId] } }).catch(() => null);
    }
  }
  if (!message) {
    logger.warn(`Service n°${s.id} : question impossible à envoyer (MP fermés et salon prise-de-service inaccessible).`);
    return;
  }
  // Le service a pu se terminer pendant l'envoi : la question n'a alors plus lieu d'être.
  const suivi = await majOuvert(s.id, { askChannelId: message.channelId, askMessageId: message.id });
  if (!suivi) await message.delete().catch(() => {});
}

export async function effacerQuestion(guild: Guild, s: Service): Promise<void> {
  if (!s.askChannelId || !s.askMessageId) return;
  const channel = await guild.client.channels.fetch(s.askChannelId).catch(() => null);
  if (channel?.isTextBased()) await channel.messages.delete(s.askMessageId).catch(() => {});
}
