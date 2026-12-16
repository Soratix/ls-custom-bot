// Point de départ du bot : `node index.js` (ou `npm start`).
const [majeure, mineure] = process.versions.node.split('.').map(Number);
if (majeure < 22 || (majeure === 22 && mineure < 13)) {
  console.error(`Node.js 22.13 ou plus récent est nécessaire (version actuelle : ${process.versions.node}).`);
  process.exit(1);
}
await import('./dist/index.js');
