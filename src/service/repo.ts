/** Accès à la base pour les services. */
import { and, asc, desc, eq, gt, isNull, lt, ne, or } from 'drizzle-orm';
import { getNumber, getSetting } from '../config/settings.js';
import { db } from '../db/index.js';
import { services, type FinService, type Service } from '../db/schema.js';
import { REGLAGES_DEFAUT, dureeDans, type Reglages } from './calcul.js';

export function lireReglages(): Reglages {
  return {
    question: getNumber('service_question', REGLAGES_DEFAUT.question),
    relance: getNumber('service_relance', REGLAGES_DEFAUT.relance),
    cloture: getNumber('service_cloture', REGLAGES_DEFAUT.cloture),
  };
}

export async function getService(id: number): Promise<Service | undefined> {
  return (await db.select().from(services).where(eq(services.id, id)))[0];
}

export async function serviceOuvert(userId: string): Promise<Service | undefined> {
  return (await db.select().from(services).where(and(eq(services.userId, userId), isNull(services.endedAt))))[0];
}

export async function servicesOuverts(): Promise<Service[]> {
  return db.select().from(services).where(isNull(services.endedAt)).orderBy(asc(services.startedAt));
}

/** Ouvre un service. null si la personne en a déjà un (garanti par l'index unique). */
export async function ouvrir(userId: string, now: Date): Promise<Service | null> {
  const rows = await db.insert(services).values({ userId, startedAt: now, confirmedAt: now }).onConflictDoNothing().returning();
  return rows[0] ?? null;
}

/** Termine un service encore ouvert. null s'il a déjà été terminé entre-temps. */
export async function terminer(id: number, fin: Date, raison: FinService, review = false): Promise<Service | null> {
  const rows = await db
    .update(services)
    .set({ endedAt: fin, endReason: raison, review })
    .where(and(eq(services.id, id), isNull(services.endedAt)))
    .returning();
  return rows[0] ?? null;
}

/** Modifie un service encore ouvert. null s'il a été terminé entre-temps. */
export async function majOuvert(id: number, values: Partial<Service>): Promise<Service | null> {
  return (await db.update(services).set(values).where(and(eq(services.id, id), isNull(services.endedAt))).returning())[0] ?? null;
}

export async function majService(id: number, values: Partial<Service>): Promise<Service | null> {
  return (await db.update(services).set(values).where(eq(services.id, id)).returning())[0] ?? null;
}

export async function ajouterService(userId: string, debut: Date, fin: Date, by: string): Promise<Service> {
  const values = { userId, startedAt: debut, endedAt: fin, endReason: 'direction' as const, confirmedAt: debut, editedBy: by };
  return (await db.insert(services).values(values).returning())[0]!;
}

export async function supprimerService(id: number): Promise<void> {
  await db.delete(services).where(eq(services.id, id));
}

export async function derniersServices(userId: string, limit = 25): Promise<Service[]> {
  return db.select().from(services).where(eq(services.userId, userId)).orderBy(desc(services.startedAt)).limit(limit);
}

/** Autre service de la même personne qui chevauche [debut, fin]. */
export async function chevauchement(userId: string, debut: Date, fin: Date, saufId = 0): Promise<Service | undefined> {
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.userId, userId), ne(services.id, saufId), lt(services.startedAt, fin), or(isNull(services.endedAt), gt(services.endedAt, debut))));
  return rows[0];
}

/** Services qui touchent la période [du, au]. */
export async function servicesEntre(du: Date, au: Date): Promise<Service[]> {
  return db.select().from(services).where(and(lt(services.startedAt, au), or(isNull(services.endedAt), gt(services.endedAt, du))));
}

export async function servicesAVerifier(): Promise<Service[]> {
  return db.select().from(services).where(eq(services.review, true)).orderBy(asc(services.startedAt));
}

/** Début de la période en cours : dernier récap envoyé, ou le tout début. */
export const debutPeriode = () => new Date(Number(getSetting('recap_dernier') ?? 0));

/** Heures d'un employé : période en cours et total. */
export async function heuresDe(userId: string, now = new Date()): Promise<{ periode: number; total: number }> {
  const rows = await db.select().from(services).where(eq(services.userId, userId));
  const somme = (du: Date) => rows.reduce((t, s) => t + dureeDans(s, du, now), 0);
  return { periode: somme(debutPeriode()), total: somme(new Date(0)) };
}
