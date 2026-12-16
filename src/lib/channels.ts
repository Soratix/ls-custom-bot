/** Permissions du bot et confidentialité des salons. */
import { ChannelType, PermissionFlagsBits as P, type GuildBasedChannel } from 'discord.js';

const BASE: [bigint, string][] = [
  [P.ViewChannel, 'Voir le salon'],
  [P.SendMessages, 'Envoyer des messages'],
  [P.EmbedLinks, 'Intégrer des liens'],
  [P.ReadMessageHistory, 'Voir les anciens messages'],
];
const FICHIERS: [bigint, string][] = [[P.AttachFiles, 'Joindre des fichiers']];
const FORUM: [bigint, string][] = [
  [P.SendMessagesInThreads, 'Envoyer des messages dans les fils'],
  [P.ManageThreads, 'Gérer les fils'],
];
const CATEGORIE: [bigint, string][] = [[P.ManageChannels, 'Gérer les salons'], ...FICHIERS];

/** Permissions qui manquent au bot dans ce salon (liste vide = tout va bien). */
export function missingBotPerms(channel: GuildBasedChannel, fichiers = false): string[] {
  const me = channel.guild.members.me;
  if (!me) return ['bot non prêt'];
  const perms = channel.permissionsFor(me);
  const extra = channel.type === ChannelType.GuildForum ? FORUM : channel.type === ChannelType.GuildCategory ? CATEGORIE : fichiers ? FICHIERS : [];
  return [...BASE, ...extra].filter(([flag]) => !perms.has(flag)).map(([, label]) => label);
}

/** Le salon est-il visible par tout le monde ? */
export const estPublic = (channel: GuildBasedChannel) => channel.permissionsFor(channel.guild.roles.everyone).has(P.ViewChannel);
