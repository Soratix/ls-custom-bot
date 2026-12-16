/** /aide — un menu de thèmes, limité à ce que la personne a le droit de faire. Le contenu est dans aide-pages.ts. */
import { ActionRowBuilder, EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder, StringSelectMenuBuilder, type GuildMember } from 'discord.js';
import type { Command, ComponentHandler } from '../core/types.js';
import { isAdmin, isDirection, isStaff } from '../lib/members.js';
import { PAGES, type Page } from './aide-pages.js';
import { accent, isModuleOn } from './settings.js';
import { verifierConfiguration } from './setup.js';

const ids = new Map<string, string>();
/** Identifiants donnés par Discord : ils rendent les commandes cliquables dans l'aide. */
export function retenirCommandes(liste: Iterable<[string, { id: string; name: string }]>): void {
  for (const [, c] of liste) ids.set(c.name, c.id);
}
const lien = (commande: string) => {
  const id = ids.get(commande.split(' ')[0]!);
  return id ? `</${commande}:${id}>` : `\`/${commande}\``;
};

const DROITS = { tous: () => true, employe: isStaff, direction: isDirection, admin: isAdmin } satisfies Record<Page['pour'], (m: GuildMember) => boolean>;
const pagesDe = (m: GuildMember) => PAGES.filter((p) => DROITS[p.pour](m) && (!p.module || isModuleOn(p.module)));

const CLIC = 'Clique sur une commande bleue : elle s’écrit toute seule dans ta barre de message. Rien ne part avant que tu valides.';
const ACCUEIL = 'accueil';

async function etat(m: GuildMember) {
  const etapes = await verifierConfiguration(m.guild);
  return { total: etapes.length, pretes: etapes.filter((e) => !e.problemes.length).length, ok: (titre: string) => !etapes.find((e) => e.titre === titre)?.problemes.length };
}

async function accueil(m: GuildMember, pages: Page[]): Promise<EmbedBuilder> {
  const lignes = ['**Choisis ce que tu veux faire dans le menu ci-dessous.**'];
  if (isAdmin(m)) {
    const e = await etat(m);
    if (e.pretes < e.total) lignes.push(`\n🚧 **La configuration n’est pas terminée** (${e.pretes}/${e.total} points prêts) : commence par **Premiers pas**.`);
  }
  lignes.push('', ...pages.map((p) => `${p.emoji} **${p.titre}** : ${p.resume}`));
  return new EmbedBuilder().setTitle('📖 Aide du LS Custom').setColor(accent()).setDescription(lignes.join('\n'));
}

async function detail(m: GuildMember, page: Page): Promise<EmbedBuilder> {
  const verif = page.entrees().some((e) => e.etapes) ? await etat(m) : null;
  const embed = new EmbedBuilder().setTitle(`${page.emoji} ${page.titre}`).setColor(accent());
  const entrees = page.entrees().filter((e) => !e.module || isModuleOn(e.module));
  if (entrees.some((e) => e.commandes)) embed.setDescription(CLIC);
  for (const e of entrees) {
    const coche = verif && e.etapes ? (e.etapes.every(verif.ok) ? '✅ ' : '❌ ') : '';
    embed.addFields({
      name: `${coche}${e.but}`,
      value: [...(e.commandes ? [`➜ ${e.commandes.map(lien).join(' · ')}`] : []), e.texte, ...(e.exemple ? [`Exemple : \`/${e.exemple}\``] : [])].join('\n'),
    });
  }
  return embed;
}

/** Message d'aide pour ce membre. Une page inconnue ou interdite ramène à l'accueil. */
async function afficher(m: GuildMember, choix: string) {
  const pages = pagesDe(m);
  if (!pages.length) return { embeds: [new EmbedBuilder().setTitle('📖 Aide').setColor(accent()).setDescription('Aucune action disponible pour le moment.')], components: [] };
  // Un simple visiteur n'a qu'un thème : autant l'afficher directement.
  const page = pages.length === 1 ? pages[0] : pages.find((p) => p.id === choix);
  const embed = page ? await detail(m, page) : await accueil(m, pages);
  if (pages.length === 1) return { embeds: [embed], components: [] };
  const menu = new StringSelectMenuBuilder()
    .setCustomId('aide:page')
    .setPlaceholder('Que veux-tu faire ?')
    .addOptions(
      ...(page ? [{ label: 'Retour à l’accueil', value: ACCUEIL, emoji: '🏠' }] : []),
      ...pages.map((p) => ({ label: p.titre, description: p.resume, value: p.id, emoji: p.emoji, default: p === page })),
    );
  return { embeds: [embed], components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)] };
}

export const aideCommand: Command = {
  data: new SlashCommandBuilder().setName('aide').setDescription('Que faire avec le bot, et comment').setContexts(InteractionContextType.Guild),
  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    await interaction.reply({ ...(await afficher(interaction.member, ACCUEIL)), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  },
};

export const aideHandler: ComponentHandler = {
  prefix: 'aide',
  async select(interaction) {
    if (!interaction.inCachedGuild()) return;
    await interaction.update({ ...(await afficher(interaction.member, interaction.values[0]!)), allowedMentions: { parse: [] } });
  },
};
