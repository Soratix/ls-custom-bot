# Guide d'utilisation

`/aide` ouvre un menu par thème : chacun n'y voit que ce qu'il peut faire, avec des commandes cliquables et des exemples. Pour un administrateur, la page **Premiers pas** coche les étapes déjà faites. `/setup` dit ce qui manque, à tout moment, sans rien modifier.

## Mise en place (administrateur)

Crée d'abord les rôles et les salons : [SERVEUR-DISCORD.md](SERVEUR-DISCORD.md). Les noms sont libres. Puis :

1. **Place le rôle du bot** au-dessus des grades et des statuts (*Paramètres du serveur → Rôles*).
2. **Coupe ce qui ne sert pas** : `/config module`.
3. **Grades** : `/config grade ajouter role direction prefixe`, une fois par grade. L'ordre des rôles sur Discord fait la hiérarchie. Au moins un grade doit avoir `direction : Oui`.
4. **Rôles** : `/config role` pour Employé, Direction, Absent (et, si tu veux, En service, Partenaire, Citoyen et les deux séparateurs).
5. **Salons** : `/config salon` pour chaque ligne demandée par `/setup`.
6. **Messages fixes** : `/config publier message:Tous`.
7. Relance `/setup` jusqu'à « Tout est prêt ».

Si des membres ont déjà un rôle de grade : `/employe synchroniser` crée leurs fiches.

**Séparateurs** : relie tes deux rôles décoratifs avec `/config role`, clés **Séparateur STATUTS** et **Séparateur GRADES**. Le premier est donné à l'arrivée sur le serveur, le second à l'embauche et retiré au départ. Pour les membres déjà présents : `/employe synchroniser`.

**Message d'arrivée** : `/config accueil tester` pour le voir, `texte` pour le modifier, `banniere` pour changer l'image ou la place de l'avatar.

## Employés (direction)

| Commande | Effet |
|---|---|
| `/employe embaucher` | Grade, pseudo RP, rôles et fiche |
| `/employe grade` | Promotion ou rétrogradation |
| `/employe depart` | Retire les grades, archive la fiche, arrête service et absence |
| `/employe avertir`, `sanctionner`, `note` | Ajoute une ligne à la fiche |
| `/employe voir`, `renommer` | Consulter, corriger le nom |

- Hors administrateurs, on n'agit que sur un grade inférieur au sien.
- Donner ou retirer un grade à la main sur Discord fonctionne aussi : la fiche suit.
- Une fiche n'est jamais supprimée. Elle revient en cas de réembauche.

## Service

Deux boutons dans `prise-de-service`. Le message montre qui est en service.

**En cas d'oubli**, le bot demande en MP « Toujours en service ? » (ou dans `prise-de-service` si les MP sont fermés), relance, puis termine le service. **Les heures s'arrêtent à la première question.**

- `/service reglages` : après combien de temps demander, relancer, terminer. Exemples : `3h`, `2h30`, `20 min`. `0` désactive ; `0` sur la première ligne coupe tout.
- `/service corriger` : modifier ou supprimer un des 25 derniers services.
- `/service ajouter` : ajouter un service oublié.
- `/service terminer` : arrêter le service de quelqu'un.

## À vérifier

Un seul message dans `suivi-service`, modifié sans notification. Il liste les services terminés automatiquement et les retours d'absence non confirmés. Choisis une ligne, puis **Corriger** ou **C'est bon**.

## Récap des heures

Envoyé dans `suivi-service`, par défaut le dimanche à 20 h (heure de Paris), puis tous les 7 jours.

- `/recap apercu` : voir les heures en cours, sans rien envoyer.
- `/recap envoyer` : envoyer maintenant. **Les 7 jours repartent de cet envoi.**
- `/recap programmer` : choisir la date et l'heure du prochain.

Une correction faite après l'envoi met à jour la fiche, pas le récap déjà envoyé.

## Absences

Bouton **Déclarer une absence**. Le rôle Absent est donné et retiré automatiquement. Le jour du retour, le bot demande en MP si la personne est revenue. Sans réponse après 2 jours, la ligne apparaît dans « À vérifier ». `/absences reglages` change l'heure et le délai.

## Tickets

Deux types au départ : **Plainte** et **Demande de partenariat**. `/tickets type-creer` et `type-modifier` pour les changer. À la fermeture, la conversation est archivée dans `logs-tickets` et envoyée à l'auteur en MP.

Une demande de partenariat **ne crée aucun salon partenaire**.

## Partenaires (administrateurs)

Le salon n'est créé que par cette commande : `/partenaire creer nom membre`. `membre` est une mention ou un identifiant ; si la personne n'est pas encore sur le serveur, l'accès est donné à son arrivée.

`ajouter` et `retirer` gèrent les contacts. `archiver` retire l'accès au partenaire et garde l'historique. `reactiver` fait l'inverse.

## Embeds (direction)

`/embed envoyer` et `/embed modifier`.
