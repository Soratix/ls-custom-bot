/**
 * /partenaire — salons privés des partenaires (administrateurs).
 * Le bot ne crée jamais un de ces salons de lui-même.
 */
import {
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  OverwriteType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type OverwriteResolvable,
  type SlashCommandStringOption,
} from 'discord.js';
import { accent, channelId, isModuleOn, roleId } from '../config/settings.js';
import type { Command } from '../core/types.js';
import type { Partenaire } from '../db/schema.js';
import { describeApiError, isAdmin } from '../lib/members.js';
import { RESERVE_ADMIN, differer, enBlocs, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { slugify } from '../tickets/questions.js';
import { contactsDe, creerPartenaire, fermerAcces, getPartenaire, listPartenaires, majPartenaire, noterContact, oublierContact, ouvrirAcces, partenaireDuSalon } from './acces.js';

type Interaction = ChatInputCommandInteraction<'cached'>;

const contact = (o: SlashCommandStringOption) => o.setName('membre').setDescription('Mention ou identifiant Discord').setRequired(true).setMaxLength(40);
const choix = (o: SlashCommandStringOption) => o.setName('partenaire').setDescription('Partenaire (par défaut : celui de ce salon)').setAutocomplete(true);

export const partenaireCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('partenaire')
    .setDescription('Salons privés des partenaires (administrateurs)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s
        .setName('creer')
        .setDescription('Créer le salon privé d’un partenaire')
        .addStringOption((o) => o.setName('nom').setDescription('Nom du partenaire').setRequired(true).setMaxLength(60))
        .addStringOption(contact),
    )
    .addSubcommand((s) => s.setName('ajouter').setDescription('Donner l’accès à un contact de plus').addStringOption(contact).addStringOption(choix))
    .addSubcommand((s) => s.setName('retirer').setDescription('Retirer l’accès à un contact').addStringOption(contact).addStringOption(choix))
    .addSubcommand((s) => s.setName('archiver').setDescription('Fin du partenariat : le partenaire perd l’accès, la direction garde l’historique').addStringOption(choix))
    .addSubcommand((s) => s.setName('reactiver').setDescription('Reprendre un partenariat archivé').addStringOption(choix))
    .addSubcommand((s) => s.setName('liste').setDescription('Liste des partenaires et de leurs contacts')),

  async autocomplete(interaction) {
    if (!interaction.inCachedGuild() || !isAdmin(interaction.member)) return interaction.respond([]);
    const q = interaction.options.getFocused().toLowerCase();
    const archives = interaction.options.getSubcommand() === 'reactiver';
    const liste = (await listPartenaires()).filter((p) => p.archived === archives && p.name.toLowerCase().includes(q));
    await interaction.respond(liste.slice(0, 25).map((p) => ({ name: p.name, value: String(p.id) })));
  },

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isAdmin(interaction.member)) return repondre(interaction, RESERVE_ADMIN);
    if (!isModuleOn('partenaires')) return repondre(interaction, 'ℹ️ Le module Partenaires est désactivé (`/config module`).');
    await differer(interaction);
    const sub = interaction.options.getSubcommand();
    if (sub === 'creer') return creer(interaction);
    if (sub === 'liste') return liste(interaction);

    const choisi = interaction.options.getString('partenaire');
    const p = choisi ? await getPartenaire(Number(choisi)) : await partenaireDuSalon(interaction.channelId);
    if (!p) return repondre(interaction, '❌ Partenaire introuvable : choisis-le dans la liste, ou lance la commande dans son salon.');
    if (sub === 'ajouter') return ajouter(interaction, p);
    if (sub === 'retirer') return retirer(interaction, p);
    if (sub === 'archiver') return archiver(interaction, p);
    if (sub === 'reactiver') return reactiver(interaction, p);
  },
};

/** Utilisateur désigné par une mention ou un identifiant. Répond lui-même s'il est introuvable. */
async function lireContact(interaction: Interaction) {
  const id = /\d{17,20}/.exec(interaction.options.getString('membre', true))?.[0];
  const user = id ? await interaction.client.users.fetch(id).catch(() => null) : null;
  if (!user || user.bot) {
    await repondre(interaction, '❌ Membre introuvable : mentionne-le ou colle son identifiant (mode développeur, clic droit > **Copier l’identifiant**).');
    return null;
  }
  return { user, member: await interaction.guild.members.fetch(user.id).catch(() => null) };
}

/** Salon invisible sauf pour la direction et le bot ; les contacts sont ajoutés un par un. */
function permissionsSalon(guild: Guild): OverwriteResolvable[] {
  const acces = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];
  const out: OverwriteResolvable[] = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel], type: OverwriteType.Role },
    { id: guild.members.me!.id, allow: [...acces, PermissionFlagsBits.ManageChannels], type: OverwriteType.Member },
  ];
  const direction = roleId('direction');
  if (direction && guild.roles.cache.has(direction)) out.push({ id: direction, allow: acces, type: OverwriteType.Role });
  return out;
}

async function creer(interaction: Interaction) {
  const { guild } = interaction;
  const name = interaction.options.getString('nom', true).trim();
  const categorie = guild.channels.cache.get(channelId('partenaires_categorie') ?? '');
  if (categorie?.type !== ChannelType.GuildCategory) return repondre(interaction, '❌ La catégorie PARTENAIRES n’est pas reliée : `/config salon cle:Catégorie PARTENAIRES`.');
  if ((await listPartenaires()).some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    return repondre(interaction, `❌ Un partenaire **${name}** existe déjà (actif ou archivé) : \`/partenaire liste\`.`);
  }
  const cible = await lireContact(interaction);
  if (!cible) return;

  let channel;
  try {
    channel = await guild.channels.create({
      name: `🤝・${slugify(name, 60)}`,
      type: ChannelType.GuildText,
      parent: categorie.id,
      topic: `Partenariat : ${name}`,
      permissionOverwrites: permissionsSalon(guild),
      reason: `Partenaire créé par ${interaction.user.tag}`,
    });
  } catch (err) {
    return repondre(interaction, `❌ ${describeApiError(err, 'créer le salon')}`);
  }
  const p = await creerPartenaire(name, channel.id, interaction.user.id);
  await noterContact(p.id, cible.user.id);
  const erreur = cible.member ? await ouvrirAcces(guild, p, cible.member) : null;
  await channel
    .send({
      embeds: [new EmbedBuilder().setTitle(`🤝 Partenariat : ${name}`).setColor(accent()).setDescription('Bienvenue dans votre salon privé avec la direction du **LS Custom**.\nSeuls vous et la direction y avez accès.')],
      content: cible.member ? `${cible.user}` : undefined,
      allowedMentions: { users: [cible.user.id] },
    })
    .catch(() => {});
  await repondre(
    interaction,
    `✅ Salon créé : ${channel}${cible.member ? '' : `\nℹ️ ${cible.user} n’est pas encore sur le serveur : l’accès sera donné automatiquement à son arrivée.`}${erreur ? `\n⚠️ ${erreur}` : ''}`,
  );
  await sendLog(guild, { title: '🤝 Partenaire créé', description: `**${name}** · ${channel}`, color: LogColor.success, target: cible.user, actor: interaction.user });
}

async function ajouter(interaction: Interaction, p: Partenaire) {
  if (p.archived) return repondre(interaction, `❌ **${p.name}** est archivé : \`/partenaire reactiver\` d’abord.`);
  const cible = await lireContact(interaction);
  if (!cible) return;
  await noterContact(p.id, cible.user.id);
  const erreur = cible.member ? await ouvrirAcces(interaction.guild, p, cible.member) : null;
  await repondre(interaction, erreur ? `⚠️ ${erreur}` : `✅ ${cible.user} ${cible.member ? 'a accès' : 'aura accès dès son arrivée'} au salon de **${p.name}**.`);
  await sendLog(interaction.guild, { title: '🤝 Contact ajouté', description: `**${p.name}**`, color: LogColor.info, target: cible.user, actor: interaction.user });
}

async function retirer(interaction: Interaction, p: Partenaire) {
  const cible = await lireContact(interaction);
  if (!cible) return;
  if (!(await contactsDe(p.id)).includes(cible.user.id)) return repondre(interaction, `ℹ️ ${cible.user} n’est pas un contact de **${p.name}**.`);
  await oublierContact(p.id, cible.user.id);
  const erreur = await fermerAcces(interaction.guild, p, cible.user.id);
  await repondre(interaction, erreur ? `⚠️ ${erreur}` : `✅ ${cible.user} n’a plus accès au salon de **${p.name}**.`);
  await sendLog(interaction.guild, { title: '🤝 Contact retiré', description: `**${p.name}**`, color: LogColor.info, target: cible.user, actor: interaction.user });
}

async function renommer(guild: Guild, p: Partenaire, prefixe: string): Promise<string | null> {
  const channel = p.channelId ? await guild.channels.fetch(p.channelId).catch(() => null) : null;
  if (!channel) return 'Le salon n’existe plus.';
  return channel.setName(`${prefixe}・${slugify(p.name, 60)}`).then(() => null, (err) => describeApiError(err, 'renommer le salon'));
}

async function archiver(interaction: Interaction, p: Partenaire) {
  if (p.archived) return repondre(interaction, `ℹ️ **${p.name}** est déjà archivé.`);
  await majPartenaire(p.id, { archived: true });
  const erreurs: (string | null)[] = [];
  for (const userId of await contactsDe(p.id)) erreurs.push(await fermerAcces(interaction.guild, p, userId));
  erreurs.push(await renommer(interaction.guild, p, '🗄️'));
  const texte = erreurs.filter(Boolean).join('\n');
  await repondre(interaction, `✅ **${p.name}** est archivé : le partenaire n’a plus accès, le salon et son historique sont conservés.${texte ? `\n⚠️ ${texte}` : ''}`);
  await sendLog(interaction.guild, { title: '🗄️ Partenaire archivé', description: `**${p.name}**`, color: LogColor.warning, actor: interaction.user });
}

async function reactiver(interaction: Interaction, p: Partenaire) {
  if (!p.archived) return repondre(interaction, `ℹ️ **${p.name}** est déjà actif.`);
  if (!p.channelId) return repondre(interaction, `❌ Le salon de **${p.name}** a été supprimé : impossible de le réactiver. Crée un partenaire avec un nom légèrement différent.`);
  await majPartenaire(p.id, { archived: false });
  const erreurs: (string | null)[] = [];
  for (const userId of await contactsDe(p.id)) {
    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    if (member) erreurs.push(await ouvrirAcces(interaction.guild, p, member));
  }
  erreurs.push(await renommer(interaction.guild, p, '🤝'));
  const texte = erreurs.filter(Boolean).join('\n');
  await repondre(interaction, `✅ **${p.name}** est de nouveau actif.${texte ? `\n⚠️ ${texte}` : ''}`);
  await sendLog(interaction.guild, { title: '🤝 Partenaire réactivé', description: `**${p.name}**`, color: LogColor.success, actor: interaction.user });
}

async function liste(interaction: Interaction) {
  const tous = await listPartenaires();
  if (!tous.length) return repondre(interaction, 'ℹ️ Aucun partenaire. Crée le premier avec `/partenaire creer`.');
  const lignes = await Promise.all(
    tous.map(async (p) => `${p.archived ? '🗄️' : '🤝'} **${p.name}** ${p.channelId ? `<#${p.channelId}>` : ''} · ${(await contactsDe(p.id)).map((id) => `<@${id}>`).join(', ') || 'aucun contact'}`),
  );
  const embed = new EmbedBuilder().setTitle('🤝 Partenaires').setColor(accent()).setDescription(enBlocs(lignes, 4000)[0]!);
  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
