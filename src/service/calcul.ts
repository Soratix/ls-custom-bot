/** Règles de calcul du service, sans Discord ni base de données. */
import type { Service } from '../db/schema.js';

export const MINUTE = 60_000;
export const HEURE = 60 * MINUTE;
export const MAX_RELANCES_SANS_CLOTURE = 5;
export const DUREE_MAX = 24 * HEURE;

/** Durées en minutes ; 0 = désactivé. */
export interface Reglages {
  /** Première question après… (0 coupe tout le système). */
  question: number;
  relance: number;
  cloture: number;
}
export const REGLAGES_DEFAUT: Reglages = { question: 180, relance: 5, cloture: 20 };

export type Decision = 'rien' | 'question' | 'relance' | 'cloture';
type Suivi = Pick<Service, 'endedAt' | 'confirmedAt' | 'askedAt' | 'waitingSince' | 'lastAskAt' | 'reminders'>;

/** Que faire maintenant pour ce service ouvert ? */
export function decider(s: Suivi, r: Reglages, now: Date): Decision {
  if (s.endedAt || r.question <= 0) return 'rien';
  const depuis = (d: Date) => now.getTime() - d.getTime();
  if (!s.askedAt) return depuis(s.confirmedAt) >= r.question * MINUTE ? 'question' : 'rien';
  if (r.cloture > 0 && depuis(s.waitingSince ?? s.askedAt) >= r.cloture * MINUTE) return 'cloture';
  const encore = r.cloture > 0 || s.reminders < MAX_RELANCES_SANS_CLOTURE;
  if (r.relance > 0 && encore && depuis(s.lastAskAt ?? s.askedAt) >= r.relance * MINUTE) return 'relance';
  return 'rien';
}

/**
 * Fin à retenir pour compter les heures. Un service ouvert compte jusqu'à maintenant,
 * sauf si une question attend sa réponse : il serait clôturé à l'heure de cette question.
 */
export function finRetenue(s: Pick<Service, 'endedAt' | 'askedAt'>, now: Date): Date {
  return s.endedAt ?? s.askedAt ?? now;
}

/** Temps de service compris dans la période [du, au]. */
export function dureeDans(s: Pick<Service, 'startedAt' | 'endedAt' | 'askedAt'>, du: Date, au: Date): number {
  const debut = Math.max(s.startedAt.getTime(), du.getTime());
  const fin = Math.min(finRetenue(s, au).getTime(), au.getTime());
  return Math.max(0, fin - debut);
}

/** Vérifie des horaires saisis à la main. Retourne l'erreur à afficher, ou null. */
export function verifierHoraires(debut: Date | null, fin: Date | null, now: Date): string | null {
  if (!debut || !fin) return 'Date invalide : utilise le format JJ/MM/AAAA HH:MM (ex. 05/03/2027 21:30).';
  if (fin <= debut) return 'La fin doit être après le début.';
  if (fin > now) return 'La fin ne peut pas être dans le futur.';
  if (fin.getTime() - debut.getTime() > DUREE_MAX) return 'Un service ne peut pas dépasser 24 h : vérifie les dates.';
  return null;
}
