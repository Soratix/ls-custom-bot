# Bot Discord du LS Custom

Service et récap des heures, fiches employés, absences, partenaires, tickets, embeds et message d'arrivée.

- [Guide d'utilisation](docs/GUIDE.md) : configurer et utiliser le bot
- [Hébergement et tests](docs/HEBERGEMENT.md) : créer le bot, le lancer, le déplacer
- [Serveur Discord](docs/SERVEUR-DISCORD.md) : salons, rôles et droits

## Démarrer

```
git clone https://github.com/Soratix/ls-custom-bot.git
```

(ou, sur GitHub : **Code → Download ZIP**)

- **Sur un PC Windows** : double-clique sur `demarrer.bat`. Il crée `.env`, à remplir avec le token du bot et l'identifiant du serveur, puis installe et lance le bot.
- **Chez un hébergeur ou sur un VPS** : suis [Hébergement et tests](docs/HEBERGEMENT.md).

Le token reste dans `.env`, qui n'est jamais envoyé sur GitHub. Ne le donne à personne.

## Développement

Node.js 22.13 ou plus récent.

| Commande | Effet |
|---|---|
| `npm install` | installer les dépendances |
| `npm run dev` | lancer avec redémarrage à chaque modification |
| `npm test` | tests, sans connexion à Discord |
| `npm run typecheck` | vérifier les types |
| `npm run livraison` | préparer le dossier `livraison/` à envoyer chez un hébergeur |

Les modules sont dans `src/` (un dossier par module). Base SQLite intégrée à Node.js ; une nouvelle migration = `npm run db:generate` après modification de `src/db/schema.ts`.
