/** Horloge unique du bot. Chaque tâche lit son état en base : un redémarrage ne fait rien perdre. */
import type { Guild } from 'discord.js';
import { verifierAbsences } from './absences/scheduler.js';
import { getSetting, isModuleOn, setSetting } from './config/settings.js';
import { backupDatabase } from './db/index.js';
import { heureParis, todayParis } from './lib/dates.js';
import { logger } from './logger.js';
import { verifierRecap } from './recap/service.js';
import { reprendreApresArret, verifierServices } from './service/relances.js';

const INTERVALLE = 20_000;
let enCours = false;

async function tache(nom: string, fn: () => unknown): Promise<void> {
  try {
    await fn();
  } catch (err) {
    logger.error(`Tâche « ${nom} »`, err);
  }
}

async function battement(guild: Guild): Promise<void> {
  if (enCours) return;
  enCours = true;
  const now = new Date();
  if (isModuleOn('service')) {
    await tache('service', () => verifierServices(guild, now));
    await tache('récap', () => verifierRecap(guild, now));
  }
  if (isModuleOn('absences')) await tache('absences', () => verifierAbsences(guild, now));
  await tache('sauvegarde', async () => {
    const jour = todayParis(now);
    if (getSetting('sauvegarde_jour') === jour || heureParis(now).hour < 4) return;
    backupDatabase();
    await setSetting('sauvegarde_jour', jour);
  });
  enCours = false;
}

export async function demarrerHorloge(guild: Guild): Promise<NodeJS.Timeout> {
  if (isModuleOn('service')) await tache('reprise du service', () => reprendreApresArret(guild));
  void battement(guild);
  return setInterval(() => void battement(guild), INTERVALLE);
}
