# Héberger et tester le bot

## 1. Créer le bot sur Discord

1. Va sur <https://discord.com/developers/applications>, puis **New Application**.
2. Onglet **Bot** : active **Server Members Intent** et **Message Content Intent**, puis enregistre. Sans eux, le bot refuse de démarrer.
   - *Server Members* : voir les arrivées et les changements de grade.
   - *Message Content* : garder une copie des conversations de tickets.
3. Onglet **Bot** : **Reset Token**, puis copie le token. C'est le mot de passe du bot : ne l'envoie à personne. S'il fuite, refais **Reset Token**.
4. Sur Discord : *Paramètres utilisateur → Avancés → Mode développeur*, puis clic droit sur le serveur → **Copier l'identifiant du serveur**.

## 2. Remplir `.env`

Copie `.env.example` en `.env` et remplis les deux lignes :

```
DISCORD_TOKEN=le token
GUILD_ID=l'identifiant du serveur
```

Chez un hébergeur, tu peux aussi définir ces deux variables dans son panneau.

## 3. Lancer et inviter le bot

Au premier lancement, le bot n'est pas encore sur le serveur : **il affiche un lien d'invitation** avec les bonnes permissions. Ouvre ce lien, choisis le serveur, puis redémarre le bot. Ensuite, sur Discord : `/setup`.

### Sur un PC Windows

Installe [Node.js](https://nodejs.org) (22.13 ou plus récent), puis double-clique sur `demarrer.bat`. Le bot s'arrête si la fenêtre est fermée ou si le PC s'éteint ou se met en veille.

### Chez un hébergeur de bots (panneau Node.js)

1. Sur ton PC : `npm run livraison`. Envoie **le contenu** du dossier `livraison/`.
2. Fichier de démarrage : `index.js`. Version de Node.js : 22.13 ou plus récente. Le panneau doit lancer `npm install` avant le démarrage (la plupart le font seuls).
3. Définis `DISCORD_TOKEN` et `GUILD_ID`.

À vérifier avant de choisir : le bot reste allumé en continu, et **le dossier `data/` est conservé après un redémarrage et une réinstallation**. Un hébergement de site web ne convient pas.

### Sur un VPS avec Docker

```
docker compose up -d --build
docker compose logs -f
```

### Sur un VPS sans Docker

Envoie le contenu de `livraison/`, lance `npm install`, puis fais tourner `node index.js` avec un service qui le relance (systemd, pm2…).

## 4. Tester sans toucher au vrai serveur

1. Crée un serveur Discord vide et une **deuxième application** (étape 1), avec son propre token.
2. Mets ce token et l'identifiant du serveur de test dans `.env`, puis lance le bot.
3. Suis le [guide](GUIDE.md), partie « Mise en place ».
4. Règle des durées courtes avec `/service reglages` : question `1 min`, relance `1 min`, fin `3 min`.
5. Teste avec un second compte sans droits : en tant que propriétaire, tu as tous les droits et tu ne vois pas les refus. De plus, aucun bot ne peut renommer le propriétaire.

À essayer : arrivée d'un membre, embauche, promotion, départ, oubli de service, correction d'heures, absence d'un jour, ticket, `/partenaire creer`, `/recap envoyer`.

Pour passer au vrai serveur : arrête le bot, change les deux valeurs dans `.env` et **supprime le dossier `data/` de test**.

## 5. Données, sauvegardes, déménagement

- Tout est dans `data/` : `bot.sqlite`, la bannière personnalisée et `sauvegardes/` (une copie par jour après 4 h, 7 conservées).
- Ces copies sont sur la même machine : télécharge-en une de temps en temps.
- **Restaurer** : arrête le bot, supprime `bot.sqlite`, `bot.sqlite-wal` et `bot.sqlite-shm`, copie une sauvegarde sous le nom `bot.sqlite`, relance.
- **Changer d'hébergeur** : arrête l'ancien bot, copie `data/` et `.env`, lance le nouveau. Ne fais jamais tourner deux bots avec le même token.
- **Mettre à jour** : arrête le bot, remplace les fichiers sauf `data/` et `.env`, relance `npm install`.

## 6. Problèmes fréquents

| Message ou symptôme | Solution |
|---|---|
| `Token Discord invalide` | Refais **Reset Token** et corrige `.env` |
| `Active SERVER MEMBERS INTENT…` | Étape 1, point 2 |
| `Le bot n'est pas sur le serveur` | Ouvre le lien affiché, puis redémarre ; vérifie `GUILD_ID` |
| `ExperimentalWarning: SQLite` | Sans gravité : la base intégrée à Node.js est signalée comme récente |
| Le bot ne donne pas un rôle | Monte le rôle du bot au-dessus des grades et des statuts |
| Autre | `/setup` sur Discord, puis les messages de la console |
