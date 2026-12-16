/**
 * Schéma de la base SQLite. Après une modification : `npm run db:generate`.
 * Les instants sont stockés en millisecondes UTC, les jours calendaires au format AAAA-MM-JJ.
 */
import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const instant = (name: string) => integer(name, { mode: 'timestamp_ms' });
const cree = () => instant('created_at').notNull().$defaultFn(() => new Date());

/** Réglages du bot : clé → valeur. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: instant('updated_at').notNull().$defaultFn(() => new Date()),
  updatedBy: text('updated_by'),
});

/** Grades : un rôle Discord, un préfixe facultatif. L'ordre des rôles sur Discord donne la hiérarchie. */
export const grades = sqliteTable('grades', {
  roleId: text('role_id').primaryKey(),
  prefix: text('prefix').notNull().default(''),
  direction: integer('direction', { mode: 'boolean' }).notNull().default(false),
});

/** Nom RP d'un employé (saisi à l'embauche). */
export const fiches = sqliteTable('fiches', {
  userId: text('user_id').primaryKey(),
  prenom: text('prenom').notNull(),
  nom: text('nom').notNull(),
  updatedAt: instant('updated_at').notNull().$defaultFn(() => new Date()),
  updatedBy: text('updated_by'),
});

// ── Service ─────────────────────────────────────────────────────────────────

export const FINS = ['bouton', 'rappel', 'auto', 'direction', 'depart'] as const;

export const services = sqliteTable(
  'services',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    startedAt: instant('started_at').notNull(),
    /** null = en service. */
    endedAt: instant('ended_at'),
    endReason: text('end_reason', { enum: FINS }),
    /** Dernière preuve de présence : prise de service ou réponse « Oui ». */
    confirmedAt: instant('confirmed_at').notNull(),
    /** Première question « Toujours en service ? » restée sans réponse : les heures s'arrêtent là en cas de clôture. */
    askedAt: instant('asked_at'),
    /** Départ du délai de clôture (= askedAt, repoussé si le bot a été arrêté entre-temps). */
    waitingSince: instant('waiting_since'),
    lastAskAt: instant('last_ask_at'),
    reminders: integer('reminders').notNull().default(0),
    askChannelId: text('ask_channel_id'),
    askMessageId: text('ask_message_id'),
    /** À contrôler par la direction. */
    review: integer('review', { mode: 'boolean' }).notNull().default(false),
    /** Auteur de la dernière correction. */
    editedBy: text('edited_by'),
  },
  (t) => [
    index('services_user_idx').on(t.userId),
    // Une personne ne peut avoir qu'un seul service ouvert, même en cas de double clic.
    uniqueIndex('services_ouvert_idx').on(t.userId).where(sql`${t.endedAt} is null`),
  ],
);

// ── Absences ────────────────────────────────────────────────────────────────

export const absences = sqliteTable(
  'absences',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    reason: text('reason'),
    status: text('status', { enum: ['en_cours', 'non_confirmee', 'terminee', 'annulee'] }).notNull().default('en_cours'),
    channelId: text('channel_id'),
    messageId: text('message_id'),
    remindedOn: text('reminded_on'),
    extensions: integer('extensions').notNull().default(0),
    createdAt: cree(),
    closedAt: instant('closed_at'),
    closedBy: text('closed_by'),
  },
  (t) => [index('absences_user_idx').on(t.userId), index('absences_status_idx').on(t.status)],
);

// ── Fiches employés ─────────────────────────────────────────────────────────

export const dossiers = sqliteTable('dossiers', {
  userId: text('user_id').primaryKey(),
  threadId: text('thread_id'),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  hiredOn: text('hired_on').notNull(),
  archivedAt: instant('archived_at'),
  createdAt: cree(),
});

export const EVENEMENTS = ['embauche', 'depart', 'reintegration', 'promotion', 'retrogradation', 'absence', 'avertissement', 'sanction', 'note'] as const;

export const dossierEvents = sqliteTable(
  'dossier_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: text('user_id').notNull(),
    type: text('type', { enum: EVENEMENTS }).notNull(),
    details: text('details').notNull(),
    byUserId: text('by_user_id'),
    createdAt: cree(),
  },
  (t) => [index('dossier_events_user_idx').on(t.userId)],
);

// ── Tickets ─────────────────────────────────────────────────────────────────

export interface TicketQuestion {
  label: string;
  long: boolean;
  required: boolean;
}

export const ticketTypes = sqliteTable('ticket_types', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  emoji: text('emoji'),
  description: text('description'),
  /** Rôles qui traitent ce type, en plus de la direction. */
  staffRoleIds: text('staff_role_ids', { mode: 'json' }).$type<string[]>().notNull().$defaultFn(() => []),
  opener: text('opener', { enum: ['tous', 'personnel'] }).notNull().default('tous'),
  questions: text('questions', { mode: 'json' }).$type<TicketQuestion[]>().notNull().$defaultFn(() => []),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: cree(),
});

export const tickets = sqliteTable(
  'tickets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    typeId: integer('type_id').notNull(),
    userId: text('user_id').notNull(),
    channelId: text('channel_id'),
    status: text('status', { enum: ['ouvert', 'ferme'] }).notNull().default('ouvert'),
    answers: text('answers', { mode: 'json' }).$type<{ question: string; answer: string }[]>().notNull().$defaultFn(() => []),
    claimedBy: text('claimed_by'),
    claimedAt: instant('claimed_at'),
    openedAt: instant('opened_at').notNull().$defaultFn(() => new Date()),
    closedAt: instant('closed_at'),
    closedBy: text('closed_by'),
    closeReason: text('close_reason'),
  },
  (t) => [index('tickets_user_idx').on(t.userId), index('tickets_channel_idx').on(t.channelId)],
);

// ── Partenaires ─────────────────────────────────────────────────────────────

export const partenaires = sqliteTable('partenaires', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  channelId: text('channel_id'),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  createdAt: cree(),
  createdBy: text('created_by'),
});

export const partenaireMembres = sqliteTable(
  'partenaire_membres',
  { partenaireId: integer('partenaire_id').notNull(), userId: text('user_id').notNull() },
  (t) => [primaryKey({ columns: [t.partenaireId, t.userId] })],
);

export type GradeRow = typeof grades.$inferSelect;
export type Fiche = typeof fiches.$inferSelect;
export type Service = typeof services.$inferSelect;
export type FinService = (typeof FINS)[number];
export type Absence = typeof absences.$inferSelect;
export type Dossier = typeof dossiers.$inferSelect;
export type DossierEventType = (typeof EVENEMENTS)[number];
export type TicketType = typeof ticketTypes.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
export type Partenaire = typeof partenaires.$inferSelect;
