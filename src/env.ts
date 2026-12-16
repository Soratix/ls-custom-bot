/**
 * Variables d'environnement. Le fichier .env est lu s'il existe ; les variables déjà définies
 * (panneau d'un hébergeur, Docker) sont prioritaires.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Racine du projet (parent de src/ ou de dist/). */
export const RACINE = fileURLToPath(new URL('..', import.meta.url));

const envFile = path.join(RACINE, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Réglage manquant : ${name}. Copie .env.example vers .env et remplis-le (voir docs/HEBERGEMENT.md).`);
    process.exit(1);
  }
  return value;
}

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    console.error(`${name} doit être un entier supérieur à 0 (reçu : ${raw}).`);
    process.exit(1);
  }
  return n;
}

export const env = {
  DISCORD_TOKEN: required('DISCORD_TOKEN'),
  GUILD_ID: required('GUILD_ID'),
  DATA_DIR: path.resolve(RACINE, process.env['DATA_DIR']?.trim() || 'data'),
  BACKUP_KEEP_DAYS: positiveInt('BACKUP_KEEP_DAYS', 7),
} as const;
