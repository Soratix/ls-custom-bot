/** Réglages des relances : saisie et description lisible. */
import { formatDuree } from '../lib/dates.js';
import { MAX_RELANCES_SANS_CLOTURE, MINUTE, type Reglages } from './calcul.js';

/** « 3h », « 2h30 », « 20 min », « 20 », « 0 » → minutes, ou null si la saisie est invalide. */
export function lireMinutes(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, '');
  const m = /^(?:(\d{1,2})h)?(?:(\d{1,4})(?:m|mn|min)?)?$/.exec(s);
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return total <= 24 * 60 ? total : null;
}

/** Minutes → texte réutilisable dans le formulaire. */
export function ecrireMinutes(min: number): string {
  if (min < 60) return min === 0 ? '0' : `${min} min`;
  const reste = min % 60;
  return `${Math.floor(min / 60)}h${reste ? String(reste).padStart(2, '0') : ''}`;
}

export function decrireReglages(r: Reglages): string {
  if (r.question <= 0) return '• Vérification des oublis : **désactivée**.';
  const d = (min: number) => `**${formatDuree(min * MINUTE)}**`;
  return [
    `• Question « Toujours en service ? » après ${d(r.question)}.`,
    r.relance > 0 ? `• Relance toutes les ${d(r.relance)}${r.cloture > 0 ? '' : ` (${MAX_RELANCES_SANS_CLOTURE} au maximum)`}.` : '• Relances : **désactivées**.',
    r.cloture > 0 ? `• Service terminé après ${d(r.cloture)} sans réponse.` : '• Fin automatique : **désactivée** (les services sans réponse vont dans « À vérifier »).',
  ].join('\n');
}
