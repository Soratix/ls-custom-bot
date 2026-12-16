# Serveur Discord du LS Custom : rôles, droits et accueil

Les noms entre parenthèses « exemple » sont à adapter : le bot accepte n'importe quel nom.

## 1. Les rôles

Ordre à respecter dans *Paramètres du serveur → Rôles*, du plus haut au plus bas :

```
Fondateur                    🔒 permission Administrateur
Gestion Discord              🔒 permission Administrateur (facultatif)
LS Custom Bot                le rôle du bot, au-dessus de tout ce qu'il gère
──────── 🎖️ GRADES ────────
Patron              (exemple) accès direction
Co-patron           (exemple) accès direction
Chef d'atelier      (exemple) accès direction, au choix
Mécano confirmé     (exemple)
Mécano              (exemple)
Apprenti            (exemple)
──────── 🔧 STATUTS ───────
Direction
Employé
En service
Absent
Partenaire
Citoyen
```

| Rôle | Obligatoire | Donné par | À quoi il sert |
|---|:-:|---|---|
| Fondateur | oui | à la main | Configure le bot, gère les partenaires |
| Gestion Discord | non | à la main | Aide à gérer le serveur |
| Rôle du bot | oui | Discord, à l'invitation | Doit rester au-dessus des grades et des statuts |
| Grades | au moins 1 avec accès direction et 1 sans | `/employe embaucher` et `/employe grade` | Hiérarchie et préfixe du pseudo |
| Direction | oui | le bot, avec un grade « direction » | Ouvre les salons de direction |
| Employé | oui | le bot, avec n'importe quel grade | Ouvre les salons des employés |
| Absent | oui, si le module absences est actif | le bot | Visible dans la liste des membres |
| En service | non | le bot | Affiche les personnes en service à part dans la liste des membres |
| Partenaire | non | le bot, avec `/partenaire` | Étiquette seulement, n'ouvre aucun salon |
| Citoyen | non | le bot, à l'arrivée | Étiquette seulement |
| Séparateur STATUTS | non | le bot, à l'arrivée | Décoratif, sans permission |
| Séparateur GRADES | non | le bot, à l'embauche (retiré au départ) | Décoratif, sans permission |

- Seuls **Fondateur** et **Gestion Discord** ont une permission sensible. Tous les autres rôles restent sans permission particulière : ce sont les salons qui ouvrent les accès.
- Pour **En service**, active « Afficher les membres ayant ce rôle séparément ». Discord classe chaque membre sous son rôle séparé le plus haut : n'active donc pas cette option sur les grades, sinon En service ne s'affichera pas.
- Retire **Changer de pseudo** à `@everyone` pour garder les noms RP.
- Le bot ne peut renommer ni le propriétaire du serveur, ni un membre dont un rôle est au-dessus du sien.

## 2. Les droits par salon

✍️ voit et écrit · 👁️ voit seulement · ❌ ne voit pas

| Salon | @everyone | Employé | Direction | Bot |
|---|:-:|:-:|:-:|:-:|
| **🌍 PUBLIC** | | | | |
| 👋・bienvenue | 👁️ | 👁️ | 👁️ | ✍️ |
| 📜・règlement | 👁️ | 👁️ | 👁️ | ✍️ |
| 📢・annonces | 👁️ | 👁️ | ✍️ | ✍️ |
| 🤝・nos-partenaires | 👁️ | 👁️ | ✍️ | ✍️ |
| 🎫・ouvrir-un-ticket | 👁️ | 👁️ | 👁️ | ✍️ |
| 💬・discussion-hrp | ✍️ | ✍️ | ✍️ | ✍️ |
| **🔧 EMPLOYÉS** | | | | |
| 📌・infos-internes | ❌ | 👁️ | ✍️ | ✍️ |
| 🕐・prise-de-service | ❌ | 👁️ | 👁️ | ✍️ |
| 📅・absences | ❌ | 👁️ | 👁️ | ✍️ |
| 📚・documents | ❌ | 👁️ | ✍️ | ✍️ |
| 💬・discussion-équipe | ❌ | ✍️ | ✍️ | ✍️ |
| **👑 DIRECTION** | | | | |
| 💬・discussion-direction | ❌ | ❌ | ✍️ | ✍️ |
| 📁・fiches-employés (forum) | ❌ | ❌ | 👁️ | ✍️ |
| 📊・suivi-service | ❌ | ❌ | 👁️ | ✍️ |
| **🤝 PARTENAIRES** | ❌ | ❌ | ✍️ | ✍️ |
| **🎫 TICKETS** | ❌ | ❌ | ✍️ | ✍️ |
| **🔒 ADMIN** | | | | |
| 🔗・infos-liens | ❌ | ❌ | ❌ | ❌ |
| **🧾 LOGS** | | | | |
| 🧾・logs-bot | ❌ | ❌ | ❌ | ✍️ |
| 🧾・logs-tickets | ❌ | ❌ | ❌ | ✍️ |

- Les administrateurs voient et font tout, quels que soient les réglages des salons.
- Les boutons fonctionnent dans un salon où l'on ne peut pas écrire.
- La catégorie PARTENAIRES est vide au départ : ses salons sont créés uniquement par la commande `/partenaire creer`.
- Dans PARTENAIRES et TICKETS, le bot ajoute lui-même l'accès de la personne concernée, salon par salon.

### Comment les régler

1. Règle d'abord la **catégorie**, puis seulement les salons différents.
2. Ne mets un refus (croix rouge) **que sur `@everyone`**. Pour les autres rôles : autorisation verte ou neutre.
3. Catégorie privée : `@everyone` → refuser *Voir le salon*, puis autoriser les rôles voulus **et le rôle du bot**. Sans cela, le bot ne voit pas la catégorie.
4. Salon en lecture seule : `@everyone` → refuser *Envoyer des messages*, *Créer des fils publics* et *Créer des fils privés*, puis autoriser *Envoyer des messages* au bot (et à la Direction si ✍️).
5. N'autorise jamais le rôle **Partenaire** sur la catégorie PARTENAIRES : chaque partenaire verrait les salons des autres.

### Permissions du rôle du bot

Voir les salons, envoyer des messages, envoyer des messages dans les fils, intégrer des liens, joindre des fichiers, voir les anciens messages, gérer les pseudos, gérer les rôles, gérer les salons, gérer les fils. Pas besoin d'Administrateur.

## 3. Message d'arrivée

Envoyé par le bot dans `👋・bienvenue` à chaque nouveau membre : un embed orange seul, sans message privé ni notification. Rendu : `apercu-message-arrivee.png`.

**Titre** : `🔧 Un nouveau client au garage !`

**Texte** : `Bienvenue au **LS Custom**, @NouveauMembre ! 🏁`

**Bannière** : `banniere-modele-avatar.png`, avec l'avatar du membre incrusté à droite par le bot.
