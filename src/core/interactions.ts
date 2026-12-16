/** Aiguillage des commandes, boutons, menus et formulaires. Aucune erreur ne doit arrêter le bot. */
import { DiscordAPIError, type Interaction } from 'discord.js';
import { absencesCommand } from '../absences/command.js';
import { absencesHandler } from '../absences/handlers.js';
import { absencesPanel } from '../absences/panel.js';
import { embedCommand, embedHandler } from '../annonces/embed.js';
import { aideCommand, aideHandler } from '../config/aide.js';
import { configCommand, configHandler } from '../config/command.js';
import { setupCommand } from '../config/setup.js';
import { employeCommand } from '../employes/command.js';
import { env } from '../env.js';
import { repondre } from '../lib/reply.js';
import { logger } from '../logger.js';
import { LogColor, sendLog } from '../logs/index.js';
import { partenaireCommand } from '../partenaires/command.js';
import { recapCommand } from '../recap/command.js';
import { serviceCommand } from '../service/command.js';
import { serviceHandler } from '../service/handlers.js';
import { servicePanel } from '../service/panel.js';
import { verifierHandler, verifierPanel } from '../suivi/verifier.js';
import { ticketsAdminHandler, ticketsCommand } from '../tickets/command.js';
import { ticketsHandler } from '../tickets/handlers.js';
import { ticketsPanel } from '../tickets/panel.js';
import { registerPanel } from './panels.js';
import type { Command, ComponentHandler } from './types.js';

export const commands: Command[] = [setupCommand, configCommand, employeCommand, serviceCommand, recapCommand, absencesCommand, partenaireCommand, ticketsCommand, embedCommand, aideCommand];
const commandMap = new Map(commands.map((c) => [c.data.name, c]));
const handlers = new Map<string, ComponentHandler>(
  [aideHandler, configHandler, serviceHandler, verifierHandler, absencesHandler, embedHandler, ticketsHandler, ticketsAdminHandler].map((h) => [h.prefix, h]),
);

registerPanel('service', servicePanel);
registerPanel('verifier', verifierPanel);
registerPanel('absences', absencesPanel);
registerPanel('tickets', ticketsPanel);

export async function handleInteraction(interaction: Interaction): Promise<void> {
  // Le bot ne sert qu'un seul serveur (les messages privés n'ont pas de serveur).
  if (interaction.guildId && interaction.guildId !== env.GUILD_ID) return;
  try {
    if (interaction.isAutocomplete()) await commandMap.get(interaction.commandName)?.autocomplete?.(interaction);
    else if (interaction.isChatInputCommand()) await commandMap.get(interaction.commandName)?.execute(interaction);
    else if (interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) {
      const [prefix = '', action = '', arg] = interaction.customId.split(':');
      const handler = handlers.get(prefix);
      if (interaction.isButton()) await handler?.button?.(interaction, action, arg);
      else if (interaction.isStringSelectMenu()) await handler?.select?.(interaction, action, arg);
      else await handler?.modal?.(interaction, action, arg);
    }
  } catch (err) {
    const label = interaction.isCommand() || interaction.isAutocomplete() ? `/${interaction.commandName}` : interaction.customId;
    logger.error(`Interaction ${label} (${interaction.user.tag})`, err);
    // 10062 : Discord n'attend que 3 secondes ; la personne peut simplement recommencer.
    if (err instanceof DiscordAPIError && err.code === 10062) return;
    if (interaction.guild) {
      await sendLog(interaction.guild, {
        title: '❌ Erreur inattendue',
        description: `Action : \`${label}\`\n${err instanceof Error ? err.message.slice(0, 500) : 'erreur inconnue'}`,
        color: LogColor.error,
        actor: interaction.user,
      });
    }
    if (interaction.isAutocomplete() || !interaction.isRepliable()) return;
    if (interaction.isChatInputCommand() || interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) {
      await repondre(interaction, '❌ Une erreur inattendue est survenue. Elle est notée dans le journal du bot.').catch(() => {});
    }
  }
}
