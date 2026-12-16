/** /service — réglages et correction des heures (direction). */
import {
  ActionRowBuilder,
  InteractionContextType,
  ModalBuilder,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ChatInputCommandInteraction,
} from 'discord.js';
import type { Command } from '../core/types.js';
import { getDossier, refreshDossier } from '../employes/dossiers.js';
import { displayRpName } from '../employes/fiches.js';
import { formatDuree, parseFrDateTime } from '../lib/dates.js';
import { isDirection } from '../lib/members.js';
import { RESERVE_DIRECTION, differer, repondre } from '../lib/reply.js';
import { LogColor, sendLog } from '../logs/index.js';
import { finirService } from './actions.js';
import { controler, resumeService } from './edition.js';
import { ecrireMinutes } from './reglages.js';
import { ajouterService, derniersServices, lireReglages, serviceOuvert } from './repo.js';

type Interaction = ChatInputCommandInteraction<'cached'>;
const FORMAT = 'JJ/MM/AAAA HH:MM';

export const serviceCommand: Command = {
  data: new SlashCommandBuilder()
    .setName('service')
    .setDescription('Heures de service (direction)')
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((s) => s.setName('reglages').setDescription('Durées avant question, relance et fin automatique'))
    .addSubcommand((s) =>
      s
        .setName('corriger')
        .setDescription('Modifier ou supprimer un service')
        .addUserOption((o) => o.setName('membre').setDescription('Employé').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('ajouter')
        .setDescription('Ajouter un service oublié')
        .addUserOption((o) => o.setName('membre').setDescription('Employé').setRequired(true))
        .addStringOption((o) => o.setName('debut').setDescription(FORMAT).setRequired(true).setMaxLength(20))
        .addStringOption((o) => o.setName('fin').setDescription(FORMAT).setRequired(true).setMaxLength(20)),
    )
    .addSubcommand((s) =>
      s
        .setName('terminer')
        .setDescription('Terminer maintenant le service d’un employé')
        .addUserOption((o) => o.setName('membre').setDescription('Employé').setRequired(true)),
    ),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!isDirection(interaction.member)) return repondre(interaction, RESERVE_DIRECTION);
    const sub = interaction.options.getSubcommand();
    if (sub === 'reglages') return reglages(interaction);
    if (sub === 'corriger') return corriger(interaction);
    if (sub === 'ajouter') return ajouter(interaction);
    if (sub === 'terminer') return terminer(interaction);
  },
};

async function reglages(interaction: Interaction) {
  const r = lireReglages();
  const champ = (id: string, label: string, value: number) =>
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setPlaceholder('Ex. : 3h, 2h30, 20 min, 0')
        .setStyle(TextInputStyle.Short)
        .setValue(ecrireMinutes(value))
        .setMaxLength(10)
        .setRequired(true),
    );
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId('svc:reglages')
      .setTitle('Oublis de fin de service')
      .addComponents(
        champ('question', 'Demander après (0 = tout désactiver)', r.question),
        champ('relance', 'Relancer toutes les (0 = désactiver)', r.relance),
        champ('cloture', 'Terminer sans réponse après (0 = jamais)', r.cloture),
      ),
  );
}

async function corriger(interaction: Interaction) {
  const user = interaction.options.getUser('membre', true);
  const liste = await derniersServices(user.id);
  if (!liste.length) return repondre(interaction, `ℹ️ Aucun service enregistré pour ${user}.`);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('svc:choisir')
    .setPlaceholder('Choisis le service à corriger…')
    .addOptions(liste.map((s) => ({ label: `${s.review ? '🔎 ' : ''}${resumeService(s)}`.slice(0, 100), value: String(s.id) })));
  await differer(interaction);
  await interaction.editReply({
    content: `Derniers services de **${await displayRpName(null, user.id)}** :`,
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
    allowedMentions: { parse: [] },
  });
}

async function ajouter(interaction: Interaction) {
  const user = interaction.options.getUser('membre', true);
  if (!(await getDossier(user.id))) return repondre(interaction, `❌ ${user} n’a jamais fait partie de l’équipe.`);
  const debut = parseFrDateTime(interaction.options.getString('debut', true));
  const fin = parseFrDateTime(interaction.options.getString('fin', true));
  const erreur = await controler(user.id, debut, fin);
  if (erreur) return repondre(interaction, `❌ ${erreur}`);
  await differer(interaction);
  const s = await ajouterService(user.id, debut!, fin!, interaction.user.id);
  void refreshDossier(interaction.guild, user.id);
  await repondre(interaction, `✅ Service ajouté pour **${await displayRpName(null, user.id)}** : ${resumeService(s)}`);
  await sendLog(interaction.guild, { title: '➕ Service ajouté', description: resumeService(s), color: LogColor.neutral, target: user, actor: interaction.user });
}

async function terminer(interaction: Interaction) {
  const user = interaction.options.getUser('membre', true);
  await differer(interaction);
  const s = await serviceOuvert(user.id);
  const fini = s && (await finirService(interaction.guild, s, new Date(), 'direction'));
  if (!fini) return repondre(interaction, `ℹ️ ${user} n’est pas en service.`);
  const duree = formatDuree(fini.endedAt!.getTime() - fini.startedAt.getTime());
  await repondre(interaction, `🔴 Service de **${await displayRpName(null, user.id)}** terminé : **${duree}**.`);
  await sendLog(interaction.guild, { title: '🔴 Service terminé par la direction', description: resumeService(fini), color: LogColor.neutral, target: user, actor: interaction.user });
}
