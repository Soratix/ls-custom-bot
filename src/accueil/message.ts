/** Message d'arrivée : un embed seul, avec l'avatar incrusté dans la bannière. Aucune notification. */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder, EmbedBuilder, type GuildMember } from 'discord.js';
import type { PNG } from 'pngjs';
import { accent, channelId, getSetting } from '../config/settings.js';
import { RACINE, env } from '../env.js';
import { logger } from '../logger.js';
import { LogColor, sendLog } from '../logs/index.js';
import { cerclePour, incruster, lirePng, type Cercle, type Position } from './image.js';

export const TITRE_DEFAUT = '🔧 Un nouveau client au garage !';
export const TEXTE_DEFAUT = 'Bienvenue au **LS Custom**, {membre} ! 🏁';

const MODELE = path.join(RACINE, 'assets', 'banniere-modele-avatar.png');
const SANS_AVATAR = path.join(RACINE, 'assets', 'banniere-bienvenue.png');
const PERSO = path.join(env.DATA_DIR, 'banniere.png');
/** Emplacement du cercle dessiné sur la bannière fournie avec le bot. */
const CERCLE_MODELE: Cercle = { x: 900, y: 130, r: 108 };

export const positionAvatar = () => (getSetting('accueil_avatar') as Position | undefined) ?? 'droite';

let cache: { fichier: string; png: PNG } | null = null;
function charger(fichier: string): PNG {
  if (cache?.fichier !== fichier) cache = { fichier, png: lirePng(readFileSync(fichier)) };
  return cache.png;
}

const MAX_OCTETS = 8 * 1024 * 1024;

/** Enregistre une bannière personnalisée (null = bannière d'origine). Retourne l'erreur éventuelle. */
export function changerBanniere(data: Buffer | null): string | null {
  if (data) {
    if (data.length > MAX_OCTETS) return 'Image trop lourde (8 Mo au maximum).';
    let png: PNG;
    try {
      // Largeur et hauteur sont lues avant de décoder, pour refuser une image démesurée.
      if (data.toString('latin1', 1, 4) !== 'PNG' || data.readUInt32BE(16) > 3000 || data.readUInt32BE(20) > 2000) return 'L’image doit être un PNG de 3000 × 2000 pixels au maximum.';
      png = lirePng(data);
    } catch {
      return 'Image illisible : utilise un fichier PNG.';
    }
    if (png.width < 400 || png.height < 100) return 'Image trop petite (400 × 100 pixels au minimum).';
    writeFileSync(PERSO, data);
  } else rmSync(PERSO, { force: true });
  cache = null;
  return null;
}

async function telechargerAvatar(member: GuildMember): Promise<PNG> {
  const url = member.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 });
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`avatar : réponse ${res.status}`);
  return lirePng(Buffer.from(await res.arrayBuffer()));
}

async function image(member: GuildMember): Promise<Buffer> {
  const perso = existsSync(PERSO);
  const position = positionAvatar();
  if (position === 'aucun') return readFileSync(perso ? PERSO : SANS_AVATAR);
  try {
    const avatar = await telechargerAvatar(member);
    const banniere = charger(perso ? PERSO : MODELE);
    return incruster(banniere, avatar, perso ? cerclePour(banniere.width, banniere.height, position, accent()) : CERCLE_MODELE);
  } catch (err) {
    logger.warn(`Avatar de ${member.user.tag} non incrusté : ${err instanceof Error ? err.message : err}`);
    return readFileSync(perso ? PERSO : SANS_AVATAR);
  }
}

export function remplacer(modele: string, member: GuildMember): string {
  const valeurs: Record<string, string> = { membre: `${member}`, pseudo: member.displayName, nombre: String(member.guild.memberCount), serveur: member.guild.name };
  return modele.replace(/\{(membre|pseudo|nombre|serveur)\}/g, (_, cle: string) => valeurs[cle]!);
}

export async function messageArrivee(member: GuildMember) {
  const embed = new EmbedBuilder()
    .setColor(accent())
    // Discord n'affiche pas les mentions dans un titre : le pseudo prend leur place.
    .setTitle(remplacer((getSetting('accueil_titre') ?? TITRE_DEFAUT).replaceAll('{membre}', '{pseudo}'), member).slice(0, 256))
    .setDescription(remplacer(getSetting('accueil_texte') ?? TEXTE_DEFAUT, member).slice(0, 4000))
    .setImage('attachment://bienvenue.png');
  return { embeds: [embed], files: [new AttachmentBuilder(await image(member), { name: 'bienvenue.png' })], allowedMentions: { parse: [] as never[] } };
}

/** Une arrivée à la fois : la création d'image ne doit pas ralentir le reste du bot. */
let file: Promise<void> = Promise.resolve();

export function accueillir(member: GuildMember): Promise<void> {
  file = file.then(async () => {
    const id = channelId('bienvenue');
    if (!id) return;
    try {
      const channel = await member.guild.channels.fetch(id);
      if (!channel?.isSendable()) throw new Error('salon introuvable ou bot non autorisé à écrire');
      await channel.send(await messageArrivee(member));
    } catch (err) {
      logger.error('Message d’arrivée impossible', err);
      await sendLog(member.guild, { title: '⚠️ Message d’arrivée non envoyé', description: 'Vérifie le salon bienvenue avec `/setup`.', color: LogColor.warning, target: member.user });
    }
  });
  return file;
}
