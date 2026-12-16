/**
 * Utilitaires de dates. Toute la logique métier raisonne en jours calendaires
 * à l'heure de Paris, stockés au format ISO « AAAA-MM-JJ » (comparables comme des chaînes).
 * L'affichage se fait toujours au format JJ/MM/AAAA.
 */

export const TIMEZONE = 'Europe/Paris';

const isoFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function todayParis(now: Date = new Date()): string {
  return isoFmt.format(now);
}

/**
 * Convertit « JJ/MM/AAAA » (séparateurs / . ou - acceptés, jour et mois sur 1 ou 2 chiffres)
 * en AAAA-MM-JJ. Retourne null si la saisie n'est pas une date réelle.
 */
export function parseFrDate(input: string): string | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*$/.exec(input);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Rejette les dates impossibles (ex. 31/02) que Date « corrigerait ».
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return toIso(d);
}

/** AAAA-MM-JJ → JJ/MM/AAAA */
export function formatFr(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** Ajoute (ou retire) des jours à une date AAAA-MM-JJ. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return toIso(new Date(Date.UTC(y, m - 1, d + days)));
}

/** Nombre de jours entre deux dates (b - a). */
export function daysBetween(a: string, b: string): number {
  const toMs = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toMs(b) - toMs(a)) / 86_400_000);
}

/** Formate un instant en JJ/MM/AAAA à HH:MM (heure de Paris). */
export function formatFrDateTime(date: Date): string {
  const s = new Intl.DateTimeFormat('fr-FR', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return s.replace(/,? /, ' à ');
}

const MINUTE = 60_000;

/** Heure murale à Paris d'un instant, exprimée comme si elle était en UTC (sert aux calculs). */
function murale(date: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p['year']!, p['month']! - 1, p['day']!, p['hour']!, p['minute']!);
}

/** Instant correspondant à un jour et une heure de Paris, changements d'heure compris. */
export function instantParis(iso: string, hour: number, minute: number): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const voulu = Date.UTC(y, m - 1, d, hour, minute);
  let t = voulu;
  for (let i = 0; i < 3; i++) t += voulu - murale(new Date(t));
  // Heure sautée au passage à l'heure d'été (2 h 30 n'existe pas) : on prend l'heure suivante.
  const ecart = voulu - murale(new Date(t));
  return new Date(ecart > 0 ? t + ecart : t);
}

/** Heure et minute de Paris d'un instant. */
export function heureParis(date: Date): { hour: number; minute: number } {
  const w = new Date(murale(date));
  return { hour: w.getUTCHours(), minute: w.getUTCMinutes() };
}

/** « 20:00 », « 20h », « 20h30 » → heure et minute, ou null. */
export function parseHeure(input: string): { hour: number; minute: number } | null {
  const m = /^\s*(\d{1,2})\s*[h:]\s*(\d{2})?\s*$/i.exec(input);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

/** « JJ/MM/AAAA HH:MM » (heure de Paris) → instant, ou null si la saisie est invalide. */
export function parseFrDateTime(input: string): Date | null {
  const m = /^\s*(\S+)\s+(?:à\s+)?(.+)$/.exec(input);
  const jour = m && parseFrDate(m[1]!);
  const heure = m && parseHeure(m[2]!);
  return jour && heure ? instantParis(jour, heure.hour, heure.minute) : null;
}

/** Instant → « JJ/MM/AAAA HH:MM », format accepté par parseFrDateTime. */
export function formatSaisie(date: Date): string {
  const { hour, minute } = heureParis(date);
  return `${formatFr(todayParis(date))} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Durée en millisecondes → « 2 h 05 », « 45 min ». */
export function formatDuree(ms: number): string {
  const total = Math.max(0, Math.round(ms / MINUTE));
  const h = Math.floor(total / 60);
  const min = total % 60;
  return h ? `${h} h ${String(min).padStart(2, '0')}` : `${min} min`;
}

/** Horodatage affiché par Discord dans le fuseau de chacun. t = heure, f = date et heure, R = relatif. */
export const tsDiscord = (date: Date, style: 't' | 'f' | 'R' = 'f') => `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
