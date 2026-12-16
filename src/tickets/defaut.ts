/** Types de tickets créés au tout premier démarrage. Ils se modifient ensuite avec /tickets. */
import { getSetting, setSetting } from '../config/settings.js';
import { createType, listTypes } from './repo.js';
import { slugify } from './questions.js';

const TYPES = [
  {
    name: 'Plainte',
    emoji: '📣',
    description: 'Signaler un problème avec un employé ou une prestation',
    questions: [
      { label: 'Personne ou prestation concernée', long: false, required: true },
      { label: 'Date et heure des faits', long: false, required: false },
      { label: 'Que s’est-il passé ?', long: true, required: true },
    ],
  },
  {
    name: 'Demande de partenariat',
    emoji: '🤝',
    description: 'Proposer un partenariat au LS Custom',
    questions: [
      { label: 'Nom de l’entreprise ou du groupe', long: false, required: true },
      { label: 'Ton rôle dans ce groupe', long: false, required: true },
      { label: 'Partenariat proposé', long: true, required: true },
    ],
  },
];

export async function creerTypesParDefaut(): Promise<void> {
  if (getSetting('tickets_initialises')) return;
  if (!(await listTypes(true)).length) for (const t of TYPES) await createType({ ...t, slug: slugify(t.name) });
  await setSetting('tickets_initialises', '1');
}
