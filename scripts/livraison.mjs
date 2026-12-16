// Prépare le dossier « livraison » : le bot compilé, prêt à envoyer chez un hébergeur. Sans token ni données.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('..', import.meta.url));
const dest = `${racine}livraison`;
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest);
for (const x of ['dist', 'drizzle', 'assets', 'index.js', 'demarrer.bat', '.env.example', 'README.md', 'docs/GUIDE.md', 'docs/HEBERGEMENT.md', 'docs/SERVEUR-DISCORD.md', 'docs/apercu-message-arrivee.png']) {
  cpSync(`${racine}${x}`, `${dest}/${x}`, { recursive: true });
}
const { name, version, private: prive, description, type, main, engines, dependencies } = JSON.parse(readFileSync(`${racine}package.json`, 'utf8'));
writeFileSync(`${dest}/package.json`, `${JSON.stringify({ name, version, private: prive, description, type, main, engines, scripts: { start: 'node index.js' }, dependencies }, null, 2)}\n`);
console.log('Dossier prêt : livraison/');
