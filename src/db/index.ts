/**
 * Base SQLite intégrée à Node.js (aucun module à compiler, aucun serveur à installer).
 * Drizzle passe par son pilote générique « sqlite-proxy ».
 */
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { RACINE, env } from '../env.js';
import { todayParis } from '../lib/dates.js';
import { logger } from '../logger.js';
import * as schema from './schema.js';

mkdirSync(env.DATA_DIR, { recursive: true });
const sqlite = new DatabaseSync(path.join(env.DATA_DIR, 'bot.sqlite'));
sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');

export const db = drizzle(
  async (query, params, method) => {
    const stmt = sqlite.prepare(query);
    const args = params as SQLInputValue[];
    if (method === 'run') {
      stmt.run(...args);
      return { rows: [] };
    }
    const rows = stmt.all(...args).map((row) => Object.values(row as object));
    return { rows: method === 'get' ? (rows[0] as unknown[]) : rows };
  },
  { schema },
);

/** Applique les migrations SQL pas encore passées, dans l'ordre des noms de fichiers. */
export function initDatabase(): void {
  sqlite.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)');
  const done = new Set(sqlite.prepare('SELECT name FROM _migrations').all().map((r) => r['name']));
  const dir = path.join(RACINE, 'drizzle');
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    sqlite.exec('BEGIN');
    try {
      sqlite.exec(readFileSync(path.join(dir, name), 'utf8'));
      sqlite.prepare('INSERT INTO _migrations (name) VALUES (?)').run(name);
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  }
  logger.info(`Base de données prête (${env.DATA_DIR}).`);
}

/** Sauvegarde du jour dans data/sauvegardes, puis suppression des plus anciennes. */
export function backupDatabase(): void {
  const dir = path.join(env.DATA_DIR, 'sauvegardes');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `bot-${todayParis()}.sqlite`);
  rmSync(file, { force: true });
  sqlite.prepare('VACUUM INTO ?').run(file);
  const old = readdirSync(dir).filter((f) => /^bot-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort().slice(0, -env.BACKUP_KEEP_DAYS);
  for (const f of old) rmSync(path.join(dir, f), { force: true });
  logger.info(`Sauvegarde créée : ${file}`);
}

export function closeDatabase(): void {
  try {
    sqlite.close();
  } catch {
    // Déjà fermée.
  }
}
