/**
 * Messages fixes du bot. L'identifiant du message est mémorisé : publier à nouveau modifie le message existant.
 * Modifier un message n'envoie aucune notification.
 */
import { MessageFlags, type Guild, type Message, type MessageCreateOptions } from 'discord.js';
import { PANNEAUX, SALONS, panelSettingKey, type PanneauKey } from '../config/keys.js';
import { channelId, getSetting, setSetting } from '../config/settings.js';
import { missingBotPerms } from '../lib/channels.js';
import { logger } from '../logger.js';

export type PanelPayload = Pick<MessageCreateOptions, 'embeds' | 'components'>;
type Builder = (guild: Guild) => Promise<PanelPayload>;
export type PanelResult = { ok: true; url: string; created: boolean } | { ok: false; error: string };

const builders = new Map<PanneauKey, Builder>();
/** Chaque module déclare comment construire son message fixe. */
export function registerPanel(key: PanneauKey, build: Builder): void {
  builders.set(key, build);
}

async function findMessage(guild: Guild, key: PanneauKey): Promise<Message | null> {
  const [channel, message] = getSetting(panelSettingKey(key))?.split(':') ?? [];
  if (!channel || !message) return null;
  const c = await guild.channels.fetch(channel).catch(() => null);
  return c?.isTextBased() ? c.messages.fetch(message).catch(() => null) : null;
}

/** Publie le message fixe dans son salon, ou met à jour celui qui existe déjà. */
export async function publishPanel(guild: Guild, key: PanneauKey, by?: string): Promise<PanelResult> {
  const { salon } = PANNEAUX[key];
  const target = channelId(salon);
  if (!target) return { ok: false, error: `Le salon « ${SALONS[salon].label} » n’est pas relié (\`/config salon\`).` };
  const channel = await guild.channels.fetch(target).catch(() => null);
  if (!channel?.isSendable()) return { ok: false, error: `Le salon « ${SALONS[salon].label} » est introuvable ou le bot ne peut pas y écrire.` };
  const missing = missingBotPerms(channel);
  if (missing.length) return { ok: false, error: `Il manque au bot ces permissions dans ${channel} : **${missing.join(', ')}**.` };

  const payload = await builders.get(key)!(guild);
  const existing = await findMessage(guild, key);
  if (existing?.channelId === channel.id) {
    await existing.edit(payload);
    return { ok: true, url: existing.url, created: false };
  }
  const message = await channel.send({ ...payload, flags: MessageFlags.SuppressNotifications, allowedMentions: { parse: [] } });
  await setSetting(panelSettingKey(key), `${channel.id}:${message.id}`, by);
  await existing?.delete().catch(() => {});
  return { ok: true, url: message.url, created: true };
}

/** Remet le message fixe tout en bas de son salon, sans notification. */
export async function movePanelToBottom(guild: Guild, key: PanneauKey): Promise<void> {
  const old = await findMessage(guild, key);
  if (!old?.channel.isSendable()) return;
  const message = await old.channel.send({ ...(await builders.get(key)!(guild)), flags: MessageFlags.SuppressNotifications, allowedMentions: { parse: [] } });
  await setSetting(panelSettingKey(key), `${message.channelId}:${message.id}`);
  await old.delete().catch(() => {});
}

const running = new Map<PanneauKey, { again: boolean; done: Promise<void> }>();

/**
 * Met à jour un message fixe déjà publié. Les demandes rapprochées sont regroupées :
 * dix prises de service en même temps ne font que deux modifications.
 */
export function refreshPanel(guild: Guild, key: PanneauKey): Promise<void> {
  const current = running.get(key);
  if (current) {
    current.again = true;
    return current.done;
  }
  const state = { again: false, done: Promise.resolve() };
  running.set(key, state);
  state.done = (async () => {
    try {
      do {
        state.again = false;
        const message = await findMessage(guild, key);
        if (message) await message.edit({ ...(await builders.get(key)!(guild)), allowedMentions: { parse: [] } });
      } while (state.again);
    } catch (err) {
      logger.error(`Impossible de mettre à jour le message fixe « ${PANNEAUX[key].label} »`, err);
    } finally {
      running.delete(key);
    }
  })();
  return state.done;
}
