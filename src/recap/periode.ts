/** Dates et calculs du récap, sans Discord ni base de données. */
import type { Service } from '../db/schema.js';
import { addDays, heureParis, instantParis, todayParis } from '../lib/dates.js';
import { dureeDans } from '../service/calcul.js';

/** Prochain dimanche à 20 h, heure de Paris. */
export function prochainDimanche(now: Date): Date {
  const jour = todayParis(now);
  const rang = new Date(`${jour}T00:00:00Z`).getUTCDay();
  const dimanche = instantParis(addDays(jour, (7 - rang) % 7), 20, 0);
  return dimanche > now ? dimanche : semaineSuivante(dimanche, now);
}

/** Même heure locale, 7 jours plus tard, autant de fois que nécessaire pour dépasser `now`. */
export function semaineSuivante(echeance: Date, now: Date): Date {
  const { hour, minute } = heureParis(echeance);
  let jour = todayParis(echeance);
  let suivante: Date;
  do {
    jour = addDays(jour, 7);
    suivante = instantParis(jour, hour, minute);
  } while (suivante <= now);
  return suivante;
}

export interface LigneRecap {
  userId: string;
  duree: number;
  services: number;
}

/** Temps de service par employé entre deux instants, du plus grand au plus petit. */
export function calculerRecap(services: Pick<Service, 'userId' | 'startedAt' | 'endedAt' | 'askedAt'>[], du: Date, au: Date): LigneRecap[] {
  const parEmploye = new Map<string, LigneRecap>();
  for (const s of services) {
    const duree = dureeDans(s, du, au);
    if (duree <= 0) continue;
    const ligne = parEmploye.get(s.userId) ?? { userId: s.userId, duree: 0, services: 0 };
    ligne.duree += duree;
    ligne.services++;
    parEmploye.set(s.userId, ligne);
  }
  return [...parEmploye.values()].sort((a, b) => b.duree - a.duree);
}
