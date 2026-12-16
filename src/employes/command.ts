/**
 * /employe — gestion de l'équipe (direction).
 * Hors administrateurs, on ne peut agir que sur un grade inférieur au sien.
 * Pseudo, rôles Employé / Direction et fiche suivent automatiquement (voir events.ts).
 */
import { EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder, type ChatInputCommandInteraction, type GuildMember, type SlashCommandSubcommandBuilder } from 'discord.js';
import { allGrades, gradeRoleIds, highestGrade } from '../config/grades.js';
import type { Command } from '../core/types.js';
import { formatFrDateTime } from '../lib/dates.js';
import { describeApiError, isAdmin, isDirection, isStaff } from '../lib/members.js';
import { validateRpName } from '../lib/names.js';
import { RESERVE_DIRECTION, differer, listeCourte, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { noterContexteGrade } from './contexte.js';
import { EVENT_STYLE, addDossierEvent, countEvents, ficheEmbed, getDossier, recentEvents, refreshDossier } from './dossiers.js';
import { synchroniserMembre } from './events.js';
import { getFiche, saveFiche, syncNickname } from './fiches.js';

type Interaction = ChatInputCommandInteraction<'cached'>;

const membre = (s: SlashCommandSubcommandBuilder) => s.addUserOption((o) => o.setName('membre').setDescription('Membre concerné').setRequired(true));
const nomRp = (s: SlashCommandSubcommandBuilder) =>
  s
    .addStringOption((o) => o.setName('prenom').setDescription('Prénom RP').setRequired(true).setMaxLength(25))
    .addStringOption((o) => o.setName('nom').setDescription('Nom RP').setRequired(true).setMaxLength(25));
const grade = (s: SlashCommandSubcommandBuilder) =>
  s.addStringOption((o) => o.setName('grade').setDescription('Grade à donner').setRequired(true).setAutocomplete(true));
const texte = (s: SlashCommandSubcommandBuilder, name: string, description: string, required: boolean) =>
  s.addStringOption((o) => o.setName(name).setDescription(description).setRequired(required).setMaxLength(1500));

export const employeCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('employe')
    .setDescription('Gestion des employés (direction)')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => texte(grade(nomRp(membre(s.setName('embaucher').setDescription('Embaucher un membre : grade, pseudo et fiche')))), 'motif', 'Motif (inscrit sur la fiche)', false))
    .addSubcommand((s) => texte(grade(membre(s.setName('grade').setDescription('Promouvoir ou rétrograder un employé'))), 'motif', 'Motif (inscrit sur la fiche)', false))
    .addSubcommand((s) => texte(membre(s.setName('depart').setDescription('Départ : retire les grades et archive la fiche')), 'motif', 'Motif (inscrit sur la fiche)', false))
    .addSubcommand((s) => texte(membre(s.setName('avertir').setDescription('Ajouter un avertissement à la fiche')), 'raison', 'Raison', true))
    .addSubcommand((s) => texte(membre(s.setName('sanctionner').setDescription('Ajouter une sanction à la fiche')), 'raison', 'Raison et nature de la sanction', true))
    .addSubcommand((s) => texte(membre(s.setName('note').setDescription('Ajouter une note à la fiche')), 'texte', 'Contenu de la note', true))
    .addSubcommand((s) => nomRp(membre(s.setName('renommer').setDescription('Corriger le nom RP d’un employé'))))
    .addSubcommand((s) => membre(s.setName('voir').setDescription('Voir la fiche d’un employé')))
    .addSubcommand((s) => s.setName('synchroniser').setDescription('Remettre pseudos, rôles et fiches de tout le monde en accord avec les grades')),

  async autocomplete(interaction) {
    if (!interaction.inCachedGuild()) return;
    const query = interaction.options.getFocused().toLowerCase();
    const choices = allGrades()
      .map((g) => ({ g, role: interaction.guild.roles.cache.get(g.roleId) }))
      .filter(({ g, role }) => role?.name.toLowerCase().includes(query) && peutDonner(interaction.member, g.roleId))
      .sort((a, b) => b.role!.position - a.role!.position)
      .slice(0, 25);
    await interaction.respond(choices.map(({ g, role }) => ({ name: `${role!.name}${g.prefix ? ` ${g.prefix}` : ''}`.slice(0, 100), value: g.roleId })));
  },

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    switch (interaction.options.getSubcommand()) {
      case 'embaucher':
        return embaucher(interaction);
      case 'grade':
        return changerGrade(interaction);
      case 'depart':
        return depart(interaction);
      case 'avertir':
        return evenement(interaction, 'avertissement', 'raison');
      case 'sanctionner':
        return evenement(interaction, 'sanction', 'raison');
      case 'note':
        return evenement(interaction, 'note', 'texte');
      case 'renommer':
        return renommer(interaction);
      case 'voir':
        return voir(interaction);
      case 'synchroniser':
        return synchroniser(interaction);
    }
  },
};

/** Peut-on donner ce grade ? Strictement inférieur au sien, sauf administrateur. */
function peutDonner(actor: GuildMember, roleId: string): boolean {
  if (isAdmin(actor)) return true;
  const role = actor.guild.roles.cache.get(roleId);
  const sien = highestGrade(actor);
  return !!role && !!sien && role.position < sien.position;
}

/** Membre visé, si l'auteur a le droit d'agir dessus. Répond lui-même en cas de refus. */
async function cible(interaction: Interaction): Promise<GuildMember | null> {
  const target = interaction.options.getMember('membre');
  const actor = interaction.member;
  let refus: string | null = null;
  if (!target) refus = '❌ Cette personne n’est pas sur le serveur.';
  else if (target.user.bot) refus = '❌ Un bot ne peut pas être employé.';
  else if (!isAdmin(actor)) {
    const sien = highestGrade(actor)?.position ?? -1;
    if (target.id === actor.id) refus = '❌ Tu ne peux pas modifier ta propre fiche.';
    else if (isAdmin(target) || (highestGrade(target)?.position ?? -1) >= sien) refus = `❌ ${target} a un grade égal ou supérieur au tien.`;
  }
  if (refus) {
    await repondre(interaction, refus);
    return null;
  }
  return target;
}

/** Remplace tous les grades du membre par `roleId` (ou les retire si null). Retourne l'erreur éventuelle. */
async function appliquerGrade(interaction: Interaction, target: GuildMember, roleId: string | null, motif: string | null): Promise<string | null> {
  const me = interaction.guild.members.me!;
  const grades = new Set(gradeRoleIds());
  const concernes = [...target.roles.cache.values()].filter((r) => grades.has(r.id));
  const nouveau = roleId ? interaction.guild.roles.cache.get(roleId) : null;
  const bloquant = [...concernes, ...(nouveau ? [nouveau] : [])].find((r) => r.comparePositionTo(me.roles.highest) >= 0);
  if (bloquant) return `Le rôle ${bloquant} est au-dessus du rôle du bot : monte le rôle du bot dans la liste des rôles.`;
  const roles = [...target.roles.cache.keys()].filter((id) => id !== interaction.guildId && !grades.has(id));
  if (roleId) roles.push(roleId);
  noterContexteGrade(target.id, interaction.user.id, motif);
  try {
    await target.roles.set(roles, `Par ${interaction.user.tag}${motif ? ` : ${motif}` : ''}`.slice(0, 500));
    return null;
  } catch (err) {
    return describeApiError(err, 'changer le grade');
  }
}

/** Grade choisi dans la commande, s'il est valide et autorisé. Répond lui-même en cas de refus. */
async function gradeChoisi(interaction: Interaction) {
  const id = interaction.options.getString('grade', true);
  const role = allGrades().some((g) => g.roleId === id) ? interaction.guild.roles.cache.get(id) : undefined;
  if (!role) {
    await repondre(interaction, '❌ Grade inconnu : choisis-le dans la liste proposée. S’il n’y a aucun grade, un administrateur doit les ajouter avec `/config grade ajouter`.');
    return null;
  }
  if (!peutDonner(interaction.member, id)) {
    await repondre(interaction, '❌ Tu ne peux donner qu’un grade inférieur au tien.');
    return null;
  }
  return role;
}

const motifDe = (interaction: Interaction) => interaction.options.getString('motif')?.trim() || null;

async function embaucher(interaction: Interaction) {
  const target = await cible(interaction);
  if (!target) return;
  if (isStaff(target)) return repondre(interaction, `ℹ️ ${target} fait déjà partie de l’équipe : utilise \`/employe grade\`.`);
  const role = await gradeChoisi(interaction);
  if (!role) return;
  const nom = validateRpName(interaction.options.getString('prenom', true), interaction.options.getString('nom', true));
  if (!nom.ok) return repondre(interaction, `❌ ${nom.error}`);
  const motif = motifDe(interaction);

  await differer(interaction);
  await saveFiche(target.id, nom.prenom, nom.nom, interaction.user.id);
  const erreur = await appliquerGrade(interaction, target, role.id, motif);
  if (erreur) return repondre(interaction, `❌ ${erreur}`);
  await repondre(interaction, `✅ **${nom.full}** (${target}) est embauché(e) : **${role.name}**.\nLe pseudo, les rôles et la fiche se mettent à jour automatiquement.`);
  await sendLog(interaction.guild, {
    title: '🔧 Embauche',
    color: LogColor.success,
    target: target.user,
    actor: interaction.user,
    fields: [{ name: 'Nom RP', value: nom.full, inline: true }, { name: 'Grade', value: role.name, inline: true }, ...(motif ? [{ name: 'Motif', value: motif.slice(0, 1024) }] : [])],
  });
}

async function changerGrade(interaction: Interaction) {
  const target = await cible(interaction);
  if (!target) return;
  const avant = highestGrade(target);
  if (!avant) return repondre(interaction, `❌ ${target} n’est pas employé(e) : utilise \`/employe embaucher\`.`);
  const role = await gradeChoisi(interaction);
  if (!role) return;
  const nbGrades = gradeRoleIds().filter((id) => target.roles.cache.has(id)).length;
  if (avant.roleId === role.id && nbGrades === 1) return repondre(interaction, `ℹ️ ${target} est déjà **${role.name}**.`);
  const motif = motifDe(interaction);

  await differer(interaction);
  const erreur = await appliquerGrade(interaction, target, role.id, motif);
  if (erreur) return repondre(interaction, `❌ ${erreur}`);
  const sens = role.position > avant.position ? '⬆️ Promotion' : role.position < avant.position ? '⬇️ Rétrogradation' : '🎖️ Grade';
  await repondre(interaction, `✅ ${sens} : ${target} passe de **${avant.label}** à **${role.name}**.`);
  await sendLog(interaction.guild, {
    title: sens,
    color: LogColor.info,
    target: target.user,
    actor: interaction.user,
    fields: [{ name: 'Avant', value: avant.label, inline: true }, { name: 'Après', value: role.name, inline: true }, ...(motif ? [{ name: 'Motif', value: motif.slice(0, 1024) }] : [])],
  });
}

async function depart(interaction: Interaction) {
  const target = await cible(interaction);
  if (!target) return;
  const avant = highestGrade(target);
  if (!avant) return repondre(interaction, `ℹ️ ${target} n’a aucun grade.`);
  const motif = motifDe(interaction);
  await differer(interaction);
  const erreur = await appliquerGrade(interaction, target, null, motif);
  if (erreur) return repondre(interaction, `❌ ${erreur}`);
  await repondre(interaction, `✅ ${target} (**${avant.label}**) ne fait plus partie de l’équipe. Sa fiche est archivée, pas supprimée.`);
  await sendLog(interaction.guild, {
    title: '🚪 Départ',
    color: LogColor.warning,
    target: target.user,
    actor: interaction.user,
    fields: [{ name: 'Ancien grade', value: avant.label, inline: true }, ...(motif ? [{ name: 'Motif', value: motif.slice(0, 1024) }] : [])],
  });
}

async function evenement(interaction: Interaction, type: 'avertissement' | 'sanction' | 'note', option: string) {
  const target = await cible(interaction);
  if (!target) return;
  const details = interaction.options.getString(option, true).trim();
  if (!details) return repondre(interaction, '❌ Le texte est vide.');
  await differer(interaction);
  const result = await addDossierEvent(interaction.guild, target.id, type, details, interaction.user.id);
  if (!result) return repondre(interaction, `❌ ${target} n’a pas de fiche : seules les personnes embauchées en ont une. Rien n’a été enregistré.`);
  const style = EVENT_STYLE[type];
  await repondre(
    interaction,
    `${style.emoji} ${style.label} : enregistré sur la fiche de ${target} (${await countEvents(target.id, type)} au total).` +
      (result.url ? `\n${result.url}` : '\n⚠️ Le forum des fiches n’est pas relié ou inaccessible : c’est enregistré, mais pas affiché (`/setup`).'),
  );
  await sendLog(interaction.guild, { title: `${style.emoji} ${style.label}`, description: details, color: style.color, target: target.user, actor: interaction.user });
}

async function renommer(interaction: Interaction) {
  const target = await cible(interaction);
  if (!target) return;
  const nom = validateRpName(interaction.options.getString('prenom', true), interaction.options.getString('nom', true));
  if (!nom.ok) return repondre(interaction, `❌ ${nom.error}`);
  if (!isStaff(target)) return repondre(interaction, `❌ ${target} n’est pas employé(e).`);
  await differer(interaction);
  const avant = await getFiche(target.id);
  await saveFiche(target.id, nom.prenom, nom.nom, interaction.user.id);
  const pseudo = await syncNickname(target, `Nom RP corrigé par ${interaction.user.tag}`);
  await refreshDossier(interaction.guild, target.id);
  await repondre(interaction, `✅ Nom RP : **${nom.full}**.${pseudo.changed && pseudo.error ? `\n⚠️ Pseudo non modifié : ${pseudo.error}` : ''}`);
  await sendLog(interaction.guild, {
    title: '✏️ Nom RP modifié',
    description: `${avant ? `${avant.prenom} ${avant.nom}` : '—'} → **${nom.full}**`,
    color: LogColor.neutral,
    target: target.user,
    actor: interaction.user,
  });
}

async function voir(interaction: Interaction) {
  const user = interaction.options.getUser('membre', true);
  const d = await getDossier(user.id);
  if (!d) return repondre(interaction, `ℹ️ ${user} n’a pas de fiche : seules les personnes embauchées en ont une.`);
  await differer(interaction);
  const lignes = (await recentEvents(user.id)).map((e) => {
    const t = e.details.replace(/\s+/g, ' ');
    return `${EVENT_STYLE[e.type].emoji} ${formatFrDateTime(e.createdAt)} : ${t.length > 90 ? `${t.slice(0, 89)}…` : t}`;
  });
  const embed: EmbedBuilder = await ficheEmbed(interaction.guild, d);
  embed.addFields({ name: 'Derniers événements', value: listeCourte(lignes, '—') });
  if (d.threadId) embed.addFields({ name: 'Fiche complète', value: `<#${d.threadId}>` });
  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function synchroniser(interaction: Interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const erreurs: string[] = [];
  let modifies = 0;
  for (const member of (await interaction.guild.members.fetch()).values()) {
    if (member.user.bot) continue;
    const r = await synchroniserMembre(member, 'Synchronisation');
    if (r.modifie) modifies++;
    erreurs.push(...r.erreurs.map((e) => `${member} : ${e}`));
  }
  await repondre(interaction, `✅ Synchronisation terminée : ${modifies} membre(s) mis à jour.${erreurs.length ? `\n⚠️ Problèmes :\n${listeCourte(erreurs, '', 1600)}` : ''}`);
  await sendLog(interaction.guild, { title: '🔄 Synchronisation', description: `${modifies} membre(s) mis à jour, ${erreurs.length} problème(s).`, color: LogColor.info, actor: interaction.user });
}
