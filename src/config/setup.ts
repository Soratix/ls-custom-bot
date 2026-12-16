/** /setup — vérification de la configuration (administrateurs). Ne modifie rien. */
import { EmbedBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits as P, SlashCommandBuilder, type Guild } from 'discord.js';
import type { Command } from '../core/types.js';
import { estPublic, missingBotPerms } from '../lib/channels.js';
import { isAdmin } from '../lib/members.js';
import { RESERVE_ADMIN, listeCourte, repondre } from '../lib/reply.js';
import { listTypes } from '../tickets/repo.js';
import { allGrades } from './grades.js';
import { MODULES, PANNEAUX, ROLES, SALONS, panelSettingKey, type Module, type RoleKey, type SalonKey } from './keys.js';
import { anyModuleOn, channelId, getSetting, isModuleOn, roleId } from './settings.js';

const PERMISSIONS: [bigint, string][] = [
  [P.ViewChannel, 'Voir les salons'],
  [P.SendMessages, 'Envoyer des messages'],
  [P.SendMessagesInThreads, 'Envoyer des messages dans les fils'],
  [P.EmbedLinks, 'Intégrer des liens'],
  [P.AttachFiles, 'Joindre des fichiers'],
  [P.ReadMessageHistory, 'Voir les anciens messages'],
  [P.ManageNicknames, 'Gérer les pseudos'],
  [P.ManageRoles, 'Gérer les rôles'],
  [P.ManageChannels, 'Gérer les salons'],
  [P.ManageThreads, 'Gérer les fils'],
];
/** Salons qui ne doivent pas être visibles par tout le monde. */
const PRIVES: SalonKey[] = ['service', 'suivi', 'absences', 'fiches', 'tickets_categorie', 'tickets_logs', 'partenaires_categorie', 'logs'];

interface Etape {
  titre: string;
  problemes: string[];
  /** Remarques qui n'empêchent pas le bot de fonctionner. */
  infos?: string[];
  ok: string;
  commande?: string;
}

export async function verifierConfiguration(guild: Guild): Promise<Etape[]> {
  const me = guild.members.me!;
  const auDessus = (id: string) => (guild.roles.cache.get(id)?.comparePositionTo(me.roles.highest) ?? -1) >= 0;
  const etapes: Etape[] = [];

  const manquantes = PERMISSIONS.filter(([p]) => !me.permissions.has(p)).map(([, l]) => l);
  etapes.push({
    titre: 'Permissions du bot',
    problemes: manquantes.length ? [`Il manque au rôle ${me.roles.botRole ?? 'du bot'} : ${manquantes.join(', ')}.`] : [],
    infos: me.permissions.has(P.Administrator) ? ['Le bot est administrateur : ce n’est pas nécessaire, tu peux retirer cette permission.'] : [],
    ok: 'Toutes les permissions sont là.',
  });

  const grades = allGrades();
  const pGrades = grades.filter((g) => !guild.roles.cache.has(g.roleId)).map(() => 'Un grade pointe vers un rôle supprimé : `/config voir` puis `/config grade retirer`.');
  for (const g of grades) if (auDessus(g.roleId)) pGrades.push(`<@&${g.roleId}> est au-dessus du rôle du bot.`);
  if (!grades.length) pGrades.push('Aucun grade.');
  else if (!grades.some((g) => g.direction)) pGrades.push('Aucun grade n’a l’accès direction.');
  etapes.push({ titre: 'Grades', problemes: pGrades, ok: `${grades.length} grade(s).`, commande: '/config grade ajouter' });

  const pRoles: string[] = [];
  const iRoles: string[] = [];
  for (const [key, def] of Object.entries(ROLES) as [RoleKey, { label: string; modules?: Module[]; optional?: boolean }][]) {
    if (!anyModuleOn(def.modules)) continue;
    const id = roleId(key);
    if (!id) (def.optional ? iRoles : pRoles).push(`**${def.label}** n’est pas relié${def.optional ? ' (facultatif)' : ''}.`);
    else if (!guild.roles.cache.has(id)) pRoles.push(`Le rôle relié à **${def.label}** a été supprimé.`);
    else if (auDessus(id)) pRoles.push(`<@&${id}> est au-dessus du rôle du bot.`);
  }
  etapes.push({ titre: 'Rôles', problemes: pRoles, infos: iRoles, ok: 'Tous les rôles nécessaires sont reliés.', commande: '/config role' });

  const pSalons: string[] = [];
  const visibles: string[] = [];
  for (const [key, def] of Object.entries(SALONS) as [SalonKey, { label: string; modules?: Module[] }][]) {
    if (!anyModuleOn(def.modules)) continue;
    const id = channelId(key);
    const channel = id ? guild.channels.cache.get(id) : undefined;
    if (!channel) {
      pSalons.push(`**${def.label}** ${id ? 'a été supprimé' : 'n’est pas relié'}.`);
      continue;
    }
    const manque = missingBotPerms(channel, key === 'bienvenue' || key === 'tickets_logs');
    if (manque.length) pSalons.push(`${channel} : il manque au bot ${manque.join(', ')}.`);
    if (PRIVES.includes(key) && estPublic(channel)) visibles.push(`${channel} est visible par tout le monde.`);
  }
  etapes.push({ titre: 'Salons', problemes: pSalons, ok: 'Tous les salons sont reliés et accessibles au bot.', commande: '/config salon' });
  etapes.push({ titre: 'Confidentialité', problemes: visibles, ok: 'Aucun salon privé relié au bot n’est visible par tout le monde.' });

  const nonPublies = Object.entries(PANNEAUX).filter(([key, p]) => anyModuleOn(p.modules) && !getSetting(panelSettingKey(key)));
  etapes.push({ titre: 'Messages fixes', problemes: nonPublies.map(([, p]) => `**${p.label}** n’est pas publié.`), ok: 'Tous publiés.', commande: '/config publier' });

  if (isModuleOn('tickets')) {
    const types = await listTypes();
    etapes.push({ titre: 'Types de tickets', problemes: types.length ? [] : ['Aucun type de ticket actif.'], ok: types.map((t) => t.name).join(', '), commande: '/tickets type-creer' });
  }
  return etapes;
}

export const setupCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Vérifier ce qui est prêt et ce qui manque, sans rien modifier (administrateurs)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(P.Administrator),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isAdmin(interaction.member)) return repondre(interaction, RESERVE_ADMIN);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const etapes = await verifierConfiguration(interaction.guild);
    const pretes = etapes.filter((e) => !e.problemes.length).length;
    const coupes = (Object.keys(MODULES) as Module[]).filter((m) => !isModuleOn(m)).map((m) => MODULES[m]);
    const embed = new EmbedBuilder()
      .setTitle('🛠️ Vérification de la configuration')
      .setColor(pretes === etapes.length ? 0x22c55e : 0xf59e0b)
      .setDescription(
        `${pretes === etapes.length ? '✅ **Tout est prêt.**' : `**${pretes}/${etapes.length} points prêts.** Corrige dans l’ordre, puis relance \`/setup\`.`}` +
          (coupes.length ? `\nModules désactivés : ${coupes.join(', ')}.` : ''),
      )
      .addFields(
        etapes.map((e) => ({
          name: `${e.problemes.length ? '❌' : '✅'} ${e.titre}`,
          value: [
            listeCourte(e.problemes.map((p) => `• ${p}`), e.ok || '—', e.infos?.length ? 550 : 800),
            ...(e.infos?.length ? [listeCourte(e.infos.map((i) => `ℹ️ ${i}`), '', 400)] : []),
            ...(e.problemes.length && e.commande ? [`→ \`${e.commande}\``] : []),
          ]
            .join('\n')
            .slice(0, 1024),
        })),
      );
    await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};
