/** /config — réglages du bot (administrateurs). La commande est masquée pour les autres. */
import {
  ActionRowBuilder,
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
  type Role,
} from 'discord.js';
import { POSITIONS, type Position } from '../accueil/image.js';
import { TEXTE_DEFAUT, TITRE_DEFAUT, changerBanniere, messageArrivee, positionAvatar } from '../accueil/message.js';
import { publishPanel, refreshPanel } from '../core/panels.js';
import type { Command, ComponentHandler } from '../core/types.js';
import { missingBotPerms } from '../lib/channels.js';
import { isAdmin } from '../lib/members.js';
import { RESERVE_ADMIN, differer, listeCourte, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { terminerTout } from '../service/actions.js';
import { MAX_PREFIX_LENGTH, allGrades, gradeRoleIds, removeGrade, upsertGrade } from './grades.js';
import { MODULES, PANNEAUX, ROLES, SALONS, channelSettingKey, moduleSettingKey, roleSettingKey, type Module, type PanneauKey, type RoleKey, type SalonKey } from './keys.js';
import { accent, anyModuleOn, channelId, deleteSetting, getSetting, isModuleOn, roleId, setSetting } from './settings.js';

type Interaction = ChatInputCommandInteraction<'cached'>;
const TYPES = { texte: ChannelType.GuildText, forum: ChannelType.GuildForum, categorie: ChannelType.GuildCategory } as const;
const choix = (rec: Record<string, { label: string } | string>) => Object.entries(rec).map(([value, v]) => ({ name: typeof v === 'string' ? v : v.label, value }));

export const configCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Réglages du bot (administrateurs)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommandGroup((g) =>
      g
        .setName('grade')
        .setDescription('Grades de l’équipe')
        .addSubcommand((s) =>
          s
            .setName('ajouter')
            .setDescription('Déclarer un rôle comme grade, ou modifier un grade existant')
            .addRoleOption((o) => o.setName('role').setDescription('Rôle Discord du grade').setRequired(true))
            .addBooleanOption((o) => o.setName('direction').setDescription('Ce grade a-t-il accès aux commandes de direction ?').setRequired(true))
            .addStringOption((o) => o.setName('prefixe').setDescription(`Préfixe du pseudo, facultatif (ex. [Méc.], ${MAX_PREFIX_LENGTH} caractères au maximum)`).setMaxLength(MAX_PREFIX_LENGTH)),
        )
        .addSubcommand((s) =>
          s
            .setName('retirer')
            .setDescription('Ne plus traiter ce rôle comme un grade (le rôle Discord n’est pas supprimé)')
            .addStringOption((o) => o.setName('grade').setDescription('Grade').setRequired(true).setAutocomplete(true)),
        ),
    )
    .addSubcommandGroup((g) =>
      g
        .setName('accueil')
        .setDescription('Message d’arrivée')
        .addSubcommand((s) => s.setName('texte').setDescription('Modifier le titre et le texte'))
        .addSubcommand((s) =>
          s
            .setName('banniere')
            .setDescription('Changer la bannière et la place de l’avatar (sans option : bannière d’origine)')
            .addAttachmentOption((o) => o.setName('image').setDescription('Image PNG, de préférence large (ex. 1200 × 480)'))
            .addStringOption((o) => o.setName('avatar').setDescription('Place de l’avatar').addChoices(...choix(POSITIONS))),
        )
        .addSubcommand((s) => s.setName('tester').setDescription('Voir le message avec ton propre avatar (visible par toi seul)')),
    )
    .addSubcommand((s) =>
      s
        .setName('role')
        .setDescription('Relier un rôle du serveur au bot')
        .addStringOption((o) => o.setName('cle').setDescription('À quoi sert ce rôle').setRequired(true).addChoices(...choix(ROLES)))
        .addRoleOption((o) => o.setName('role').setDescription('Rôle Discord (vide = ne plus relier)')),
    )
    .addSubcommand((s) =>
      s
        .setName('salon')
        .setDescription('Relier un salon du serveur au bot')
        .addStringOption((o) => o.setName('cle').setDescription('À quoi sert ce salon').setRequired(true).addChoices(...choix(SALONS)))
        .addChannelOption((o) => o.setName('salon').setDescription('Salon, forum ou catégorie').setRequired(true).addChannelTypes(...Object.values(TYPES))),
    )
    .addSubcommand((s) =>
      s
        .setName('module')
        .setDescription('Activer ou désactiver une partie du bot')
        .addStringOption((o) => o.setName('module').setDescription('Module').setRequired(true).addChoices(...choix(MODULES)))
        .addBooleanOption((o) => o.setName('actif').setDescription('Actif ?').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('publier')
        .setDescription('Publier un message fixe, ou le mettre à jour')
        .addStringOption((o) => o.setName('message').setDescription('Message').setRequired(true).addChoices({ name: 'Tous', value: 'tous' }, ...choix(PANNEAUX))),
    )
    .addSubcommand((s) =>
      s
        .setName('couleur')
        .setDescription('Couleur des messages du bot')
        .addStringOption((o) => o.setName('code').setDescription('Code hexadécimal, ex. #FF7A12').setRequired(true).setMaxLength(7)),
    )
    .addSubcommand((s) => s.setName('voir').setDescription('Afficher tous les réglages')),

  async autocomplete(interaction) {
    if (!interaction.inCachedGuild()) return;
    const q = interaction.options.getFocused().toLowerCase();
    const liste = allGrades().map((g) => ({ name: interaction.guild.roles.cache.get(g.roleId)?.name ?? `Rôle supprimé ${g.prefix}`.trim(), value: g.roleId }));
    await interaction.respond(liste.filter((x) => x.name.toLowerCase().includes(q)).slice(0, 25));
  },

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isAdmin(interaction.member)) return repondre(interaction, RESERVE_ADMIN);
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    if (group === 'grade') return sub === 'ajouter' ? ajouterGrade(interaction) : retirerGrade(interaction);
    if (group === 'accueil') return sub === 'texte' ? texteAccueil(interaction) : sub === 'banniere' ? banniere(interaction) : tester(interaction);
    if (sub === 'role') return relierRole(interaction);
    if (sub === 'salon') return relierSalon(interaction);
    if (sub === 'module') return activerModule(interaction);
    if (sub === 'publier') return publier(interaction);
    if (sub === 'couleur') return couleur(interaction);
    if (sub === 'voir') return voir(interaction);
  },
};

export const configHandler: ComponentHandler = {
  prefix: 'cfg',
  async modal(interaction, action) {
    if (action !== 'accueil' || !interaction.inCachedGuild()) return;
    if (!isAdmin(interaction.member)) return repondre(interaction, RESERVE_ADMIN);
    for (const [champ, defaut] of [['titre', TITRE_DEFAUT], ['texte', TEXTE_DEFAUT]] as const) {
      const valeur = interaction.fields.getTextInputValue(champ).trim();
      if (valeur && valeur !== defaut) await setSetting(`accueil_${champ}`, valeur, interaction.user.id);
      else await deleteSetting(`accueil_${champ}`);
    }
    await repondre(interaction, '✅ Message d’arrivée modifié. Regarde le résultat avec `/config accueil tester`.');
    await sendLog(interaction.guild, { title: '⚙️ Message d’arrivée modifié', color: LogColor.neutral, actor: interaction.user });
  },
};

const journal = (interaction: Interaction, description: string) =>
  sendLog(interaction.guild, { title: '⚙️ Réglage modifié', description, color: LogColor.neutral, actor: interaction.user });

/** Avertissement si le bot ne peut pas donner ce rôle. */
function alerteHierarchie(interaction: Interaction, role: Role): string {
  const me = interaction.guild.members.me;
  return me && role.comparePositionTo(me.roles.highest) >= 0 ? '\n⚠️ Ce rôle est au-dessus du rôle du bot : monte le rôle du bot dans *Paramètres du serveur → Rôles*, sinon il ne pourra pas le gérer.' : '';
}

const inutilisable = (interaction: Interaction, role: Role) => role.managed || role.id === interaction.guildId;

async function ajouterGrade(interaction: Interaction) {
  const role = interaction.options.getRole('role', true);
  const direction = interaction.options.getBoolean('direction', true);
  const prefix = interaction.options.getString('prefixe')?.trim() ?? '';
  if (inutilisable(interaction, role)) return repondre(interaction, '❌ Ce rôle ne peut pas être un grade (rôle d’un bot ou @everyone).');
  const deja = (Object.keys(ROLES) as RoleKey[]).find((k) => roleId(k) === role.id);
  if (deja) return repondre(interaction, `❌ ${role} est déjà relié à **${ROLES[deja].label}** : un grade doit être un rôle différent.`);
  await upsertGrade(role.id, prefix, direction);
  const resume = `Grade ${role}${prefix ? `, préfixe **${prefix}**` : ', sans préfixe'}${direction ? ', accès direction' : ''}`;
  const porteurs = role.members.size ? `\nℹ️ ${role.members.size} membre(s) ont déjà ce rôle : lance \`/employe synchroniser\` pour mettre à jour leurs rôles et leurs fiches.` : '';
  await repondre(interaction, `✅ ${resume}.${alerteHierarchie(interaction, role)}${porteurs}`);
  await journal(interaction, resume);
}

async function retirerGrade(interaction: Interaction) {
  const id = interaction.options.getString('grade', true);
  if (!(await removeGrade(id))) return repondre(interaction, '❌ Grade inconnu : choisis-le dans la liste proposée.');
  await repondre(interaction, `✅ <@&${id}> n’est plus un grade. Le rôle Discord existe toujours.\nℹ️ Lance \`/employe synchroniser\` : les membres qui n’ont plus aucun grade quitteront l’équipe et leur fiche sera archivée.`);
  await journal(interaction, `<@&${id}> n’est plus un grade`);
}

async function relierRole(interaction: Interaction) {
  const key = interaction.options.getString('cle', true) as RoleKey;
  const role = interaction.options.getRole('role');
  const { label } = ROLES[key];
  if (!role) {
    await deleteSetting(roleSettingKey(key));
    await repondre(interaction, `✅ **${label}** n’est plus relié.`);
    return journal(interaction, `Rôle **${label}** : plus relié`);
  }
  if (inutilisable(interaction, role)) return repondre(interaction, '❌ Ce rôle ne peut pas être utilisé (rôle d’un bot ou @everyone).');
  if (gradeRoleIds().includes(role.id)) return repondre(interaction, `❌ ${role} est un grade : choisis un rôle différent.`);
  const deja = (Object.keys(ROLES) as RoleKey[]).find((k) => k !== key && roleId(k) === role.id);
  if (deja) return repondre(interaction, `❌ ${role} est déjà relié à **${ROLES[deja].label}**.`);
  await setSetting(roleSettingKey(key), role.id, interaction.user.id);
  const rattrapage = key.startsWith('separateur_') ? '\nℹ️ Pour le donner aussi aux membres déjà présents : `/employe synchroniser`.' : '';
  await repondre(interaction, `✅ **${label}** → ${role}${alerteHierarchie(interaction, role)}${rattrapage}`);
  await journal(interaction, `Rôle **${label}** → ${role}`);
}

async function relierSalon(interaction: Interaction) {
  const key = interaction.options.getString('cle', true) as SalonKey;
  const salon = interaction.options.getChannel('salon', true, Object.values(TYPES));
  const { label, type } = SALONS[key];
  if (salon.type !== TYPES[type]) {
    return repondre(interaction, `❌ Il faut ici ${{ texte: 'un **salon textuel**', forum: 'un **forum**', categorie: 'une **catégorie**' }[type]}.`);
  }
  await setSetting(channelSettingKey(key), salon.id, interaction.user.id);
  const manque = missingBotPerms(salon, key === 'bienvenue' || key === 'tickets_logs');
  const panneau = (Object.keys(PANNEAUX) as PanneauKey[]).find((p) => PANNEAUX[p].salon === key);
  await repondre(
    interaction,
    `✅ **${label}** → ${salon}${manque.length ? `\n⚠️ Il manque au bot dans ce salon : ${manque.join(', ')}.` : ''}${panneau ? `\n→ Ensuite : \`/config publier message:${PANNEAUX[panneau].label}\`` : ''}`,
  );
  await journal(interaction, `Salon **${label}** → ${salon}`);
}

async function activerModule(interaction: Interaction) {
  const module = interaction.options.getString('module', true) as Module;
  const actif = interaction.options.getBoolean('actif', true);
  await differer(interaction);
  await setSetting(moduleSettingKey(module), actif ? '1' : '0', interaction.user.id);
  const arretes = module === 'service' && !actif ? await terminerTout(interaction.guild) : 0;
  const texte = `**${MODULES[module]}** : ${actif ? 'activé' : 'désactivé'}`;
  await repondre(interaction, `✅ ${texte}.${actif ? '\nVérifie ce qu’il lui faut avec `/setup`.' : '\nLes données sont conservées. Tu peux supprimer son message fixe ou masquer ses salons.'}${arretes ? `\n${arretes} service(s) en cours ont été terminés.` : ''}`);
  await journal(interaction, texte);
}

async function publier(interaction: Interaction) {
  const voulu = interaction.options.getString('message', true);
  const cles = (Object.keys(PANNEAUX) as PanneauKey[]).filter((k) => (voulu === 'tous' ? anyModuleOn(PANNEAUX[k].modules) : k === voulu));
  await differer(interaction);
  const lignes: string[] = [];
  for (const k of cles) {
    const r = await publishPanel(interaction.guild, k, interaction.user.id);
    lignes.push(r.ok ? `✅ **${PANNEAUX[k].label}** ${r.created ? 'publié' : 'mis à jour'} : ${r.url}` : `❌ **${PANNEAUX[k].label}** : ${r.error}`);
  }
  await repondre(interaction, lignes.join('\n') || 'ℹ️ Rien à publier : tous les modules concernés sont désactivés.');
}

async function couleur(interaction: Interaction) {
  const m = /^#?([0-9a-f]{6})$/i.exec(interaction.options.getString('code', true).trim());
  if (!m) return repondre(interaction, '❌ Code invalide. Exemple : `#FF7A12`.');
  await setSetting('couleur', String(Number.parseInt(m[1]!, 16)), interaction.user.id);
  await interaction.reply({ embeds: [new EmbedBuilder().setColor(accent()).setDescription('✅ Nouvelle couleur des messages du bot.')], flags: MessageFlags.Ephemeral });
  for (const k of Object.keys(PANNEAUX) as PanneauKey[]) void refreshPanel(interaction.guild, k);
  await journal(interaction, `Couleur : #${m[1]!.toUpperCase()}`);
}

async function texteAccueil(interaction: Interaction) {
  const champ = (id: string, label: string, value: string, style: TextInputStyle, max: number) =>
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setValue(value).setMaxLength(max).setRequired(false));
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId('cfg:accueil')
      .setTitle('Message d’arrivée (vide = d’origine)')
      .addComponents(
        champ('titre', 'Titre', getSetting('accueil_titre') ?? TITRE_DEFAUT, TextInputStyle.Short, 200),
        champ('texte', '{membre} {pseudo} {nombre} {serveur}', getSetting('accueil_texte') ?? TEXTE_DEFAUT, TextInputStyle.Paragraph, 2000),
      ),
  );
}

async function banniere(interaction: Interaction) {
  const image = interaction.options.getAttachment('image');
  const avatar = interaction.options.getString('avatar') as Position | null;
  await differer(interaction);
  if (image) {
    if (image.size > 8 * 1024 * 1024) return repondre(interaction, '❌ Image trop lourde (8 Mo au maximum).');
    const data = await fetch(image.url, { signal: AbortSignal.timeout(15_000) }).then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null), () => null);
    const erreur = data ? changerBanniere(data) : 'Téléchargement de l’image impossible, réessaie.';
    if (erreur) return repondre(interaction, `❌ ${erreur}`);
  } else if (!avatar) changerBanniere(null);
  if (avatar) await setSetting('accueil_avatar', avatar, interaction.user.id);
  else if (!image) await deleteSetting('accueil_avatar');
  await interaction.editReply({ content: '✅ Enregistré. Voici le rendu :', ...(await messageArrivee(interaction.member)) });
  await journal(interaction, `Bannière d’arrivée : ${image ? 'nouvelle image' : avatar ? 'inchangée' : 'image d’origine'}, avatar : ${POSITIONS[positionAvatar()].toLowerCase()}`);
}

async function tester(interaction: Interaction) {
  await differer(interaction);
  await interaction.editReply(await messageArrivee(interaction.member));
}

async function voir(interaction: Interaction) {
  const { guild } = interaction;
  const grades = allGrades()
    .map((g) => ({ g, role: guild.roles.cache.get(g.roleId) }))
    .sort((a, b) => (b.role?.position ?? -1) - (a.role?.position ?? -1))
    .map(({ g, role }) => `${role ?? '⚠️ rôle supprimé'}${g.prefix ? ` · ${g.prefix}` : ''}${g.direction ? ' · 👑 direction' : ''}`);
  const roles = (Object.keys(ROLES) as RoleKey[]).map((k) => `**${ROLES[k].label}** : ${roleId(k) ? `<@&${roleId(k)}>` : '—'}`);
  const salons = (Object.keys(SALONS) as SalonKey[]).map((k) => `**${SALONS[k].label}** : ${channelId(k) ? `<#${channelId(k)}>` : '—'}`);
  const modules = (Object.keys(MODULES) as Module[]).map((m) => `${isModuleOn(m) ? '🟢' : '⚫'} ${MODULES[m]}`);
  const embed = new EmbedBuilder()
    .setTitle('⚙️ Réglages du bot')
    .setColor(accent())
    .addFields(
      { name: 'Modules', value: modules.join('\n') },
      { name: 'Grades (du plus haut au plus bas)', value: listeCourte(grades, '—') },
      { name: 'Rôles', value: roles.join('\n') },
      { name: 'Salons', value: salons.join('\n') },
    )
    .setFooter({ text: 'Pour savoir ce qui manque : /setup' });
  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
}
