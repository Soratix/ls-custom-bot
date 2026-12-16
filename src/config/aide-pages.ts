/** Contenu de /aide. Les tests vérifient que chaque commande du bot y figure et que les exemples sont valides. */
import { SALONS, type Module, type SalonKey } from './keys.js';
import { channelId } from './settings.js';

export interface Entree {
  /** Ce que la personne veut faire. */
  but: string;
  commandes?: string[];
  texte: string;
  /** Commande complète, sans la barre oblique. */
  exemple?: string;
  module?: Module;
  /** Points de /setup qui doivent être verts pour cocher cette étape. */
  etapes?: string[];
}
export interface Page {
  id: string;
  emoji: string;
  titre: string;
  /** Aussi affiché dans le menu : 100 caractères au maximum. */
  resume: string;
  pour: 'tous' | 'employe' | 'direction' | 'admin';
  module?: Module;
  entrees: () => Entree[];
}

const salon = (key: SalonKey) => (channelId(key) ? `<#${channelId(key)}>` : `**${SALONS[key].label}**`);

export const PAGES: Page[] = [
  {
    id: 'demarrer', emoji: '🚀', titre: 'Premiers pas', resume: 'Mettre le bot en place, étape par étape', pour: 'admin',
    entrees: () => [
      { but: '1. Placer le rôle du bot', etapes: ['Permissions du bot'], texte: '*Paramètres du serveur → Rôles* : glisse le rôle du bot au-dessus des grades et des statuts.' },
      { but: '2. Couper ce qui ne sert pas', commandes: ['config module'], texte: 'Facultatif. Tout est actif au départ.', exemple: 'config module module:Absences actif:False' },
      { but: '3. Déclarer les grades', etapes: ['Grades'], commandes: ['config grade ajouter'], texte: 'Une fois par grade. Au moins un grade doit avoir l’accès direction.', exemple: 'config grade ajouter role:@Patron direction:True prefixe:[P]' },
      { but: '4. Relier les rôles', etapes: ['Rôles'], commandes: ['config role'], texte: 'Employé, Direction, Absent, puis les facultatifs : En service, Partenaire, Citoyen et les séparateurs STATUTS et GRADES.', exemple: 'config role cle:Employé role:@Employé' },
      { but: '5. Relier les salons', etapes: ['Salons', 'Confidentialité'], commandes: ['config salon'], texte: 'Une fois par salon demandé.', exemple: 'config salon cle:prise-de-service salon:#prise-de-service' },
      { but: '6. Publier les messages à boutons', etapes: ['Messages fixes'], commandes: ['config publier'], texte: 'Service, absences, tickets et « À vérifier ».', exemple: 'config publier message:Tous' },
      { but: '7. Vérifier', commandes: ['setup'], texte: 'Dit précisément ce qui manque, sans rien modifier. À relancer quand tu veux.' },
      { but: '8. Ajouter l’équipe', commandes: ['employe embaucher', 'employe synchroniser'], texte: '**embaucher** : une personne à la fois. **synchroniser** : si des membres ont déjà leur rôle de grade, ou pour donner les séparateurs aux membres déjà présents.' },
    ],
  },
  {
    id: 'mon-service', emoji: '🕐', titre: 'Mon service', resume: 'Prendre et terminer son service', pour: 'employe', module: 'service',
    entrees: () => [
      { but: 'Commencer ou terminer', texte: `Boutons **Prise de service** et **Fin de service** dans ${salon('service')}.` },
      { but: 'J’ai reçu « Toujours en service ? »', texte: 'Clique sur **Oui** pour continuer. Sans réponse, le bot peut terminer ton service à l’heure de la première question.' },
      { but: 'Mes heures sont fausses', texte: 'Préviens la direction : elle peut les corriger.' },
    ],
  },
  {
    id: 'mon-absence', emoji: '🏖️', titre: 'Mon absence', resume: 'Prévenir d’une absence, la prolonger, revenir', pour: 'employe', module: 'absences',
    entrees: () => [
      { but: 'Prévenir d’une absence', texte: `Bouton **Déclarer une absence** dans ${salon('absences')}.` },
      { but: 'Revenir, prolonger ou annuler', texte: 'Boutons sous ton absence, dans le même salon.' },
      { but: 'Voir qui est absent', commandes: ['absences liste'], texte: 'Absences en cours et à venir.' },
    ],
  },
  {
    id: 'equipe', emoji: '👥', titre: 'Équipe', resume: 'Embaucher, changer de grade, sanctionner, départ', pour: 'direction',
    entrees: () => [
      { but: 'Embaucher quelqu’un', commandes: ['employe embaucher'], texte: 'Donne le grade et les rôles, change le pseudo et crée la fiche.', exemple: 'employe embaucher membre:@Alex prenom:Alex nom:Martin grade:Mécano' },
      { but: 'Promouvoir ou rétrograder', commandes: ['employe grade'], texte: 'Remplace l’ancien grade.', exemple: 'employe grade membre:@Alex grade:Chef d’atelier motif:Bon travail' },
      { but: 'Départ ou renvoi', commandes: ['employe depart'], texte: 'Retire les grades et archive la fiche. Elle revient en cas de réembauche.', exemple: 'employe depart membre:@Alex motif:Démission' },
      { but: 'Avertir, sanctionner, noter', commandes: ['employe avertir', 'employe sanctionner', 'employe note'], texte: 'Ajoute une ligne à la fiche. L’employé n’est pas prévenu.', exemple: 'employe avertir membre:@Alex raison:Retards répétés' },
      { but: 'Consulter une fiche', commandes: ['employe voir'], texte: `Toutes les fiches sont aussi dans ${salon('fiches')}.`, exemple: 'employe voir membre:@Alex' },
      { but: 'Corriger un nom RP', commandes: ['employe renommer'], texte: 'Change le pseudo et la fiche.', exemple: 'employe renommer membre:@Alex prenom:Alex nom:Durand' },
      { but: 'Un rôle ou un pseudo n’est pas à jour', commandes: ['employe synchroniser'], texte: 'Remet tout le monde en accord avec son grade.' },
    ],
  },
  {
    id: 'heures', emoji: '⏱️', titre: 'Heures de service', resume: 'Corriger, ajouter ou terminer un service, régler les relances', pour: 'direction', module: 'service',
    entrees: () => [
      { but: 'Traiter les oublis', texte: `Message **À vérifier** dans ${salon('suivi')} : choisis une ligne, puis **Corriger** ou **C’est bon**.` },
      { but: 'Corriger ou supprimer un service', commandes: ['service corriger'], texte: 'Choisis ensuite le service dans la liste.', exemple: 'service corriger membre:@Alex' },
      { but: 'Ajouter un service oublié', commandes: ['service ajouter'], texte: 'Dates au format JJ/MM/AAAA HH:MM.', exemple: 'service ajouter membre:@Alex debut:14/03/2027 20:00 fin:14/03/2027 22:30' },
      { but: 'Arrêter le service de quelqu’un', commandes: ['service terminer'], texte: 'Termine son service maintenant.', exemple: 'service terminer membre:@Alex' },
      { but: 'Régler ou couper les relances', commandes: ['service reglages'], texte: 'Durées avant la question, la relance et la fin automatique. `0` sur la première ligne coupe tout.' },
    ],
  },
  {
    id: 'recap', emoji: '📊', titre: 'Récap des heures', resume: 'Voir les heures, envoyer le récap, choisir le jour', pour: 'direction', module: 'service',
    entrees: () => [
      { but: 'Voir les heures en cours', commandes: ['recap apercu'], texte: 'Visible par toi seul. Ne remet rien à zéro.' },
      { but: 'Envoyer le récap maintenant', commandes: ['recap envoyer'], texte: `Envoyé dans ${salon('suivi')}. Une nouvelle période commence et le prochain part 7 jours plus tard.` },
      { but: 'Choisir le jour et l’heure', commandes: ['recap programmer'], texte: 'Ensuite, le récap part tous les 7 jours à la même heure.', exemple: 'recap programmer date:14/03/2027 heure:20:00' },
    ],
  },
  {
    id: 'absences', emoji: '📅', titre: 'Absences de l’équipe', resume: 'Voir qui est absent, régler les rappels', pour: 'direction', module: 'absences',
    entrees: () => [
      { but: 'Voir les absences', commandes: ['absences liste'], texte: 'En cours et à venir.' },
      { but: 'Quelqu’un n’a pas confirmé son retour', texte: `Message **À vérifier** dans ${salon('suivi')} : **Il est revenu** ou **Prolonger l’absence**.` },
      { but: 'Régler les rappels', commandes: ['absences reglages'], texte: 'Heure du rappel, et nombre de jours sans réponse avant signalement.', exemple: 'absences reglages heure:18 jours:2' },
    ],
  },
  {
    id: 'ticket', emoji: '🎫', titre: 'Ouvrir un ticket', resume: 'Plainte, partenariat ou autre demande', pour: 'tous', module: 'tickets',
    entrees: () => [{ but: 'Contacter la direction', texte: `Choisis le sujet dans ${salon('tickets')} et réponds aux questions. Un salon privé s’ouvre avec l’équipe.` }],
  },
  {
    id: 'tickets', emoji: '🗂️', titre: 'Gérer les tickets', resume: 'Traiter un ticket, changer les types proposés', pour: 'direction', module: 'tickets',
    entrees: () => [
      { but: 'Traiter un ticket', texte: 'Dans son salon : **Prendre en charge**, puis **Fermer**. La conversation est archivée.' },
      { but: 'Faire entrer ou sortir quelqu’un', commandes: ['tickets ajouter', 'tickets retirer'], texte: 'À taper dans le salon du ticket.', exemple: 'tickets ajouter membre:@Alex' },
      { but: 'Créer un type de ticket', commandes: ['tickets type-creer'], texte: 'Un formulaire demande le nom et les questions à poser.' },
      { but: 'Changer un type existant', commandes: ['tickets type-modifier', 'tickets type-acces'], texte: '**type-modifier** : nom et questions. **type-acces** : donner ou retirer un rôle qui le traite.', exemple: 'tickets type-modifier type:Plainte' },
      { but: 'Retirer un type ou le remettre', commandes: ['tickets type-retirer', 'tickets type-reactiver'], texte: 'L’historique est conservé.' },
      { but: 'Voir les types et les chiffres', commandes: ['tickets types', 'tickets stats'], texte: 'Visible par toi seul.' },
    ],
  },
  {
    id: 'annonces', emoji: '📢', titre: 'Annonces', resume: 'Publier un beau message avec le bot', pour: 'direction',
    entrees: () => [
      { but: 'Publier une annonce', commandes: ['embed envoyer'], texte: 'Choisis le salon ; un formulaire demande ensuite le titre et le texte.', exemple: 'embed envoyer salon:#annonces mention:@Employé' },
      { but: 'Modifier une annonce du bot', commandes: ['embed modifier'], texte: 'Clic droit sur le message → *Copier le lien du message*, puis colle-le dans `lien`.' },
    ],
  },
  {
    id: 'partenaires', emoji: '🤝', titre: 'Partenaires', resume: 'Créer un salon partenaire et gérer ses contacts', pour: 'direction', module: 'partenaires',
    entrees: () => [
      { but: 'Créer le salon d’un partenaire', commandes: ['partenaire creer'], texte: 'Visible du partenaire et de la direction seulement. `membre` : mention ou identifiant, même si la personne n’est pas encore sur le serveur.', exemple: 'partenaire creer nom:Garage X membre:@Alex' },
      { but: 'Ajouter ou retirer un contact', commandes: ['partenaire ajouter', 'partenaire retirer'], texte: 'Dans le salon du partenaire, pas besoin de préciser lequel.', exemple: 'partenaire ajouter membre:@Alex' },
      { but: 'Mettre fin au partenariat, ou le reprendre', commandes: ['partenaire archiver', 'partenaire reactiver'], texte: '**archiver** retire l’accès au partenaire et garde l’historique.' },
      { but: 'Voir tous les partenaires', commandes: ['partenaire liste'], texte: 'Avec leurs contacts.' },
    ],
  },
  {
    id: 'reglages', emoji: '⚙️', titre: 'Réglages du bot', resume: 'Grades, rôles, salons, couleur, message d’arrivée', pour: 'admin',
    entrees: () => [
      { but: 'Voir tous les réglages', commandes: ['config voir', 'setup'], texte: '**voir** : ce qui est réglé. **setup** : ce qui manque.' },
      { but: 'Ajouter, modifier ou retirer un grade', commandes: ['config grade ajouter', 'config grade retirer'], texte: 'Pour modifier un grade, ajoute-le de nouveau. L’ordre des rôles sur Discord fait la hiérarchie.', exemple: 'config grade ajouter role:@Mécano direction:False prefixe:[Méc.]' },
      { but: 'Changer un rôle ou un salon', commandes: ['config role', 'config salon'], texte: 'Le nouveau choix remplace l’ancien.', exemple: 'config role cle:Séparateur GRADES (donné à l’embauche) role:@GRADES' },
      { but: 'Activer ou couper une partie du bot', commandes: ['config module'], texte: 'Les données sont conservées.' },
      { but: 'Republier les messages à boutons', commandes: ['config publier'], texte: 'S’ils ont été supprimés ou changés de salon.', exemple: 'config publier message:Tous' },
      { but: 'Personnaliser le message d’arrivée', module: 'accueil', commandes: ['config accueil tester', 'config accueil texte', 'config accueil banniere'], texte: '**tester** te le montre, à toi seul.' },
      { but: 'Changer la couleur du bot', commandes: ['config couleur'], texte: 'Code hexadécimal.', exemple: 'config couleur code:#FF7A12' },
    ],
  },
];
