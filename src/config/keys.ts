/** Tout ce qui se relie ou s'active depuis /config. */

export const MODULES = {
  service: 'Service (prise et fin, relances, récap)',
  absences: 'Absences',
  tickets: 'Tickets',
  partenaires: 'Partenaires',
  accueil: 'Message d’arrivée',
} as const;
export type Module = keyof typeof MODULES;

interface Cle {
  label: string;
  /** Utile si au moins un de ces modules est actif ; absent = toujours utile. */
  modules?: Module[];
  /** Le bot fonctionne sans. */
  optional?: boolean;
}

export const ROLES = {
  personnel: { label: 'Employé' },
  direction: { label: 'Direction' },
  absent: { label: 'Absent', modules: ['absences'] },
  en_service: { label: 'En service', modules: ['service'], optional: true },
  partenaire: { label: 'Partenaire', modules: ['partenaires'], optional: true },
  citoyen: { label: 'Citoyen (donné à l’arrivée)', optional: true },
  separateur_statuts: { label: 'Séparateur STATUTS (donné à l’arrivée)', optional: true },
  separateur_grades: { label: 'Séparateur GRADES (donné à l’embauche)', optional: true },
} satisfies Record<string, Cle>;
export type RoleKey = keyof typeof ROLES;

export const SALONS = {
  bienvenue: { label: 'bienvenue', modules: ['accueil'], type: 'texte' },
  service: { label: 'prise-de-service', modules: ['service'], type: 'texte' },
  suivi: { label: 'suivi-service (récap et À vérifier)', modules: ['service', 'absences'], type: 'texte' },
  absences: { label: 'absences', modules: ['absences'], type: 'texte' },
  fiches: { label: 'fiches-employés (forum)', type: 'forum' },
  tickets: { label: 'ouvrir-un-ticket', modules: ['tickets'], type: 'texte' },
  tickets_categorie: { label: 'Catégorie TICKETS', modules: ['tickets'], type: 'categorie' },
  tickets_logs: { label: 'logs-tickets', modules: ['tickets'], type: 'texte' },
  partenaires_categorie: { label: 'Catégorie PARTENAIRES', modules: ['partenaires'], type: 'categorie' },
  logs: { label: 'logs-bot', type: 'texte' },
} satisfies Record<string, Cle & { type: 'texte' | 'forum' | 'categorie' }>;
export type SalonKey = keyof typeof SALONS;

/** Messages fixes : salon de publication et module concerné. */
export const PANNEAUX = {
  service: { label: 'Prise de service', salon: 'service', modules: ['service'] },
  verifier: { label: 'À vérifier (direction)', salon: 'suivi', modules: ['service', 'absences'] },
  absences: { label: 'Absences', salon: 'absences', modules: ['absences'] },
  tickets: { label: 'Tickets', salon: 'tickets', modules: ['tickets'] },
} satisfies Record<string, { label: string; salon: SalonKey; modules: Module[] }>;
export type PanneauKey = keyof typeof PANNEAUX;

export const roleSettingKey = (key: string) => `role_${key}`;
export const channelSettingKey = (key: string) => `channel_${key}`;
export const panelSettingKey = (panel: string) => `panel_${panel}`;
export const moduleSettingKey = (module: string) => `module_${module}`;
