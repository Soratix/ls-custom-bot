/** Point d'entrée du bot du LS Custom. */
import { Client, DiscordjsError, DiscordjsErrorCodes, Events, GatewayIntentBits, OAuth2Scopes, PermissionFlagsBits as P } from 'discord.js';
import { retenirCommandes } from './config/aide.js';
import { loadGrades } from './config/grades.js';
import { loadSettings } from './config/settings.js';
import { commands, handleInteraction } from './core/interactions.js';
import { closeDatabase, initDatabase } from './db/index.js';
import { onMemberJoin, onMemberLeave, onMemberUpdate } from './employes/events.js';
import { env } from './env.js';
import { demarrerHorloge } from './horloge.js';
import { logger } from './logger.js';
import { salonPartenaireSupprime } from './partenaires/acces.js';
import { creerTypesParDefaut } from './tickets/defaut.js';
import { onChannelDelete } from './tickets/events.js';

const PERMISSIONS = [P.ViewChannel, P.SendMessages, P.SendMessagesInThreads, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory, P.ManageNicknames, P.ManageRoles, P.ManageChannels, P.ManageThreads];

const client = new Client({
  // GuildMembers : arrivées et changements de rôles. MessageContent : copie des conversations de tickets.
  // Les deux sont à activer dans le Developer Portal.
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.MessageContent],
});
let horloge: NodeJS.Timeout | undefined;

client.once(Events.ClientReady, async (c) => {
  logger.info(`Connecté en tant que ${c.user.tag}.`);
  const guild = c.guilds.cache.get(env.GUILD_ID);
  if (!guild) {
    const lien = c.generateInvite({ scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands], permissions: PERMISSIONS });
    logger.error(`Le bot n’est pas sur le serveur ${env.GUILD_ID}. Invite-le avec ce lien, puis redémarre-le : ${lien}`);
    return;
  }
  try {
    retenirCommandes(await guild.commands.set(commands.map((cmd) => cmd.data.toJSON())));
    // Tous les membres en mémoire : nécessaire pour suivre les changements de rôles.
    await guild.members.fetch();
    horloge = await demarrerHorloge(guild);
    logger.info(`Prêt sur « ${guild.name} ». Vérifie la configuration avec /setup.`);
  } catch (err) {
    logger.error('Démarrage incomplet', err);
  }
});

const suivre = (nom: string, p: Promise<unknown>) => void p.catch((err) => logger.error(`Événement ${nom}`, err));
client.on(Events.InteractionCreate, (i) => void handleInteraction(i));
client.on(Events.GuildMemberAdd, (m) => suivre('arrivée', onMemberJoin(m)));
client.on(Events.GuildMemberRemove, (m) => suivre('départ', onMemberLeave(m)));
client.on(Events.GuildMemberUpdate, (avant, apres) => suivre('membre modifié', onMemberUpdate(avant, apres)));
client.on(Events.ChannelDelete, (channel) => {
  if (channel.isDMBased() || channel.guildId !== env.GUILD_ID) return;
  suivre('salon supprimé', onChannelDelete(channel));
  suivre('salon supprimé', salonPartenaireSupprime(channel.guild, channel.id));
});
client.on(Events.Error, (err) => logger.error('Erreur Discord', err));
client.on(Events.Warn, (msg) => logger.warn(msg));
process.on('unhandledRejection', (err) => logger.error('Erreur non gérée', err));

let arret = false;
async function arreter(signal: string): Promise<void> {
  if (arret) return;
  arret = true;
  logger.info(`Arrêt du bot (${signal}).`);
  clearInterval(horloge);
  await client.destroy();
  closeDatabase();
  process.exit(0);
}
process.on('SIGTERM', () => void arreter('SIGTERM'));
process.on('SIGINT', () => void arreter('SIGINT'));

initDatabase();
await loadSettings();
await loadGrades();
await creerTypesParDefaut();

try {
  await client.login(env.DISCORD_TOKEN);
} catch (err) {
  const { message = '' } = err as Error;
  const token = err instanceof DiscordjsError && err.code === DiscordjsErrorCodes.TokenInvalid;
  const intents = /disallowed intents/i.test(message);
  if (token) logger.error('Token Discord invalide : vérifie DISCORD_TOKEN.');
  else if (intents) logger.error('Active SERVER MEMBERS INTENT et MESSAGE CONTENT INTENT dans le Developer Portal (Bot > Privileged Gateway Intents).');
  else logger.error('Connexion à Discord impossible', err);
  closeDatabase();
  // Un hébergeur relance souvent le bot en boucle : cette attente évite d'épuiser le quota de connexions Discord.
  if (token || intents) {
    logger.error('Arrêt dans 60 secondes.');
    await new Promise((r) => setTimeout(r, 60_000));
  }
  process.exit(1);
}
