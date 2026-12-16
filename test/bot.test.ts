/** Parcours complets sur un faux serveur Discord. Les tests se suivent et partagent le même serveur. */
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { after, test } from 'node:test';
import { PermissionFlagsBits as P } from 'discord.js';
import { eq } from 'drizzle-orm';
import { PNG } from 'pngjs';
import { IDS, PERMS_BOT, creerFaux, nouvelId, pngUni } from './faux-discord.js';

const { initDatabase, closeDatabase, backupDatabase, db } = await import('../src/db/index.js');
const { services } = await import('../src/db/schema.js');
const { env } = await import('../src/env.js');
initDatabase();
const { loadSettings, setSetting, getSetting } = await import('../src/config/settings.js');
const { loadGrades } = await import('../src/config/grades.js');
const { creerTypesParDefaut } = await import('../src/tickets/defaut.js');
await loadSettings();
await loadGrades();
await creerTypesParDefaut();
await creerTypesParDefaut();

const f = await creerFaux();
const ev = await import('../src/employes/events.js');
const { salonPartenaireSupprime } = await import('../src/partenaires/acces.js');
const { onChannelDelete } = await import('../src/tickets/events.js');
const echecs: unknown[] = [];
const suivre = (p: Promise<unknown>) => void p.catch((e) => echecs.push(e));
f.client.on('guildMemberUpdate', (a, b) => suivre(ev.onMemberUpdate(a, b)));
f.client.on('channelDelete', (c) => {
  if (c.isDMBased()) return;
  suivre(onChannelDelete(c));
  suivre(salonPartenaireSupprime(c.guild, c.id));
});

const { commands } = await import('../src/core/interactions.js');
const { verifierServices, reprendreApresArret } = await import('../src/service/relances.js');
const { verifierAbsences } = await import('../src/absences/scheduler.js');
const { verifierRecap, construireRecap } = await import('../src/recap/service.js');
const repo = await import('../src/service/repo.js');
const { getDossier, recentEvents } = await import('../src/employes/dossiers.js');
const { listActive, updateAbsence, createAbsence } = await import('../src/absences/repo.js');
const { listTypes } = await import('../src/tickets/repo.js');
const { todayParis, addDays, formatFr, formatSaisie } = await import('../src/lib/dates.js');
const { verifierConfiguration } = await import('../src/config/setup.js');
const { listeAVerifier } = await import('../src/suivi/verifier.js');

after(() => {
  closeDatabase();
  rmSync(env.DATA_DIR, { recursive: true, force: true });
});

const A = IDS.proprio;
const prive = [{ id: IDS.guild, type: 0, allow: '0', deny: String(P.ViewChannel) }, { id: IDS.bot, type: 1, allow: PERMS_BOT, deny: '0' }];
const salon = (nom: string, type = 0, cache = true): string => f.ajouterSalon(nom, type, cache ? { permission_overwrites: prive } : {})['id'];
const R = {
  patron: f.ajouterRole('Patron', 40),
  meca: f.ajouterRole('Mécano', 30),
  stagiaire: f.ajouterRole('Stagiaire', 29),
  employe: f.ajouterRole('Employé', 20),
  direction: f.ajouterRole('Direction', 21),
  absent: f.ajouterRole('Absent', 10),
  service: f.ajouterRole('En service', 11),
  partenaire: f.ajouterRole('Partenaire', 5),
  grades: f.ajouterRole('———— 🎖️ GRADES ————', 45),
  statuts: f.ajouterRole('———— 🔧 STATUTS ————', 25),
};
const S = {
  bienvenue: salon('bienvenue', 0, false),
  service: salon('prise'),
  suivi: salon('suivi'),
  absences: salon('absences'),
  fiches: salon('fiches', 15),
  tickets: salon('tickets', 0, false),
  tickets_categorie: salon('TICKETS', 4),
  tickets_logs: salon('logs-tickets'),
  partenaires_categorie: salon('PARTENAIRES', 4),
  logs: salon('logs'),
};
const patron = f.ajouterMembre();
const meca = f.ajouterMembre();
const visiteur = f.ajouterMembre();
const MIN = 60_000;
const texte = (r: { textes: string[] }) => r.textes.join('\n');
const roles = (id: string): string[] => f.members.get(id)!['roles'];
const panneau = (k: string) => f.messages.get(getSetting(`panel_${k}`)!.split(':')[1]!)!;
const dernier = async (userId: string) => (await repo.derniersServices(userId, 1))[0]!;
const proche = (a: Date | null, b: number) => assert.ok(a && Math.abs(a.getTime() - b) < 1000, `${a?.toISOString()} ≠ ${new Date(b).toISOString()}`);

test('les commandes respectent le format de Discord', () => {
  const brut = commands.map((c) => c.data.toJSON());
  assert.equal(new Set(brut.map((c) => c.name)).size, 10);
});

test('/setup ne modifie rien ; /config et /setup réservés aux administrateurs', async () => {
  const avant = f.requetes.length;
  const r = await f.commande(A, 'setup');
  assert.match(r.data['embeds'][0].description, /points prêts/);
  assert.equal(f.requetes.slice(avant).filter((x) => /^(POST|PATCH|PUT|DELETE) \/(guilds|channels)/.test(x)).length, 0);
  assert.match(texte(await f.commande(visiteur, 'config voir')), /administrateurs/);
  assert.match(texte(await f.commande(visiteur, 'setup')), /administrateurs/);
});

test('configuration à la main, puis /setup entièrement vert', async () => {
  for (const [r, direction, prefixe] of [[R.patron, true, '[P]'], [R.meca, false, '[M]'], [R.stagiaire, false, '']] as const) {
    assert.match(texte(await f.commande(A, 'config grade ajouter', { role: { role: r }, direction, ...(prefixe ? { prefixe } : {}) })), /✅/);
  }
  for (const [cle, role] of [['personnel', R.employe], ['direction', R.direction], ['absent', R.absent], ['en_service', R.service], ['partenaire', R.partenaire], ['separateur_statuts', R.statuts], ['separateur_grades', R.grades]]) {
    assert.match(texte(await f.commande(A, 'config role', { cle, role: { role } })), /✅/);
  }
  assert.match(texte(await f.commande(A, 'config role', { cle: 'citoyen', role: { role: R.meca } })), /est un grade/);
  assert.match(texte(await f.commande(A, 'config salon', { cle: 'fiches', salon: { salon: S.service } })), /forum/);
  for (const [cle, s] of Object.entries(S)) assert.match(texte(await f.commande(A, 'config salon', { cle, salon: { salon: s } })), /✅/, cle);
  const pub = texte(await f.commande(A, 'config publier', { message: 'tous' }));
  assert.equal((pub.match(/publié/g) ?? []).length, 4, pub);
  assert.match(texte(await f.commande(A, 'config publier', { message: 'tous' })), /mis à jour/);
  assert.deepEqual((await verifierConfiguration(f.guild)).flatMap((e) => e.problemes), []);
  assert.equal((await f.commande(A, 'config voir')).type, 4);
  assert.equal((await f.commande(A, 'aide')).type, 4);
});

test('embauche : grade, rôles, pseudo, fiche', async () => {
  assert.match(texte(await f.commande(A, 'employe embaucher', { membre: { user: patron }, prenom: 'Sam', nom: 'Boss', grade: R.patron })), /embauché/);
  assert.match(texte(await f.commande(patron, 'employe embaucher', { membre: { user: meca }, prenom: 'jean', nom: 'dupont', grade: R.meca, motif: 'Essai réussi' })), /embauché/);
  assert.deepEqual(new Set(roles(meca)), new Set([R.meca, R.employe, R.grades, R.statuts]));
  assert.deepEqual(new Set(roles(patron)), new Set([R.patron, R.employe, R.direction, R.grades, R.statuts]));
  assert.match(f.members.get(meca)!['nick'], /^\[M\].*Dupont/i);
  const d = (await getDossier(meca))!;
  assert.ok(d.threadId);
  assert.equal(f.channels.get(d.threadId)!['applied_tags'][0], '1');
  assert.match(JSON.stringify(f.dans(d.threadId)), /Essai réussi/);
});

test('hiérarchie : pas d’action sur un grade égal ou supérieur', async () => {
  assert.match(texte(await f.commande(meca, 'employe depart', { membre: { user: patron } })), /direction/);
  assert.match(texte(await f.commande(patron, 'employe grade', { membre: { user: meca }, grade: R.patron })), /inférieur/);
  assert.match(texte(await f.commande(patron, 'employe note', { membre: { user: patron }, texte: 'x' })), /propre fiche/);
});

test('promotion, avertissement, sanction, note sur la fiche', async () => {
  assert.match(texte(await f.commande(patron, 'employe grade', { membre: { user: meca }, grade: R.stagiaire })), /Rétrogradation/);
  assert.match(texte(await f.commande(patron, 'employe grade', { membre: { user: meca }, grade: R.meca })), /Promotion/);
  for (const [sub, opt] of [['avertir', 'raison'], ['sanctionner', 'raison'], ['note', 'texte']] as const) {
    assert.match(texte(await f.commande(patron, `employe ${sub}`, { membre: { user: meca }, [opt]: 'Détail' })), /enregistré/);
  }
  assert.deepEqual(new Set((await recentEvents(meca)).map((e) => e.type)), new Set(['embauche', 'promotion', 'retrogradation', 'avertissement', 'sanction', 'note']));
  assert.match(JSON.stringify((await f.commande(patron, 'employe voir', { membre: { user: meca } })).data), /Derniers événements/);
});

test('prise et fin de service', async () => {
  assert.match(texte(await f.bouton(visiteur, 'svc:prise')), /employés/);
  const deux = await Promise.all([f.bouton(meca, 'svc:prise'), f.bouton(meca, 'svc:prise')]);
  assert.equal(deux.filter((r) => /Bon service/.test(texte(r))).length, 1, 'double clic : un seul service');
  assert.ok(roles(meca).includes(R.service));
  assert.match(JSON.stringify(panneau('service')), /En service \(1\)/);
  assert.match(texte(await f.bouton(meca, 'svc:fin')), /Service terminé/);
  assert.ok(!roles(meca).includes(R.service));
  assert.match(JSON.stringify(panneau('service')), /En service \(0\)/);
  assert.match(texte(await f.bouton(meca, 'svc:fin')), /pas en service/);
});

test('oubli : question en MP, relance, clôture à l’heure de la question, « À vérifier » sans mention', async () => {
  await f.bouton(meca, 'svc:prise');
  const s = await dernier(meca);
  const a = (min: number) => new Date(s.startedAt.getTime() + min * MIN);
  await verifierServices(f.guild, a(179));
  assert.equal(f.mpDe(meca).length, 0);
  await verifierServices(f.guild, a(181));
  const q1 = f.mpDe(meca)[0]!;
  await verifierServices(f.guild, a(187));
  assert.equal(f.mpDe(meca).length, 1, 'la relance remplace la question');
  assert.notEqual(f.mpDe(meca)[0]!['id'], q1['id']);

  // « Oui » : le compteur repart ; quelqu'un d'autre ne peut pas répondre à sa place.
  assert.match(texte(await f.bouton(patron, `svc:oui:${s.id}`, { mp: true })), /ne s’adresse pas/);
  assert.match(texte(await f.bouton(meca, `svc:oui:${s.id}`, { mp: true, message: f.mpDe(meca)[0] })), /bon service/);
  assert.equal((await dernier(meca)).askedAt, null);

  // Pas de réponse à la question suivante : fin retenue = heure de la question.
  await repo.majOuvert(s.id, { confirmedAt: a(0) });
  const suivis = f.dans(S.suivi).length;
  await verifierServices(f.guild, a(200));
  await verifierServices(f.guild, a(221));
  await f.repos();
  const fini = await dernier(meca);
  proche(fini.endedAt, a(200).getTime());
  assert.equal(fini.endReason, 'auto');
  assert.equal(fini.review, true);
  assert.match(JSON.stringify(panneau('verifier')), /À vérifier \(1\)/);
  assert.equal(f.dans(S.suivi).length, suivis, 'aucun nouveau message dans suivi-service');
  assert.match(String(f.mpDe(meca).at(-1)!['content']), /terminé/);
});

test('« À vérifier » : corriger les heures, puis la ligne disparaît', async () => {
  const s = await dernier(meca);
  assert.match(texte(await f.menu(meca, 'avf:choisir', `s${s.id}`)), /direction/);
  assert.equal((await f.menu(patron, 'avf:choisir', `s${s.id}`)).data['components'][0].components.length, 2);
  assert.equal((await f.bouton(patron, `avf:corriger:s${s.id}`)).type, 9);
  const fin = formatSaisie(new Date(s.startedAt.getTime() - 60 * MIN));
  const debut = formatSaisie(new Date(s.startedAt.getTime() - 150 * MIN));
  assert.match(texte(await f.formulaire(patron, `svc:horaires:${s.id}`, { debut: fin, fin: debut })), /après le début/);
  assert.match(texte(await f.formulaire(patron, `svc:horaires:${s.id}`, { debut, fin })), /1 h 30/);
  assert.equal((await listeAVerifier()).length, 0);
  assert.match(JSON.stringify(panneau('verifier')), /Rien à vérifier/);
});

test('MP fermés : question posée dans prise-de-service, effacée après la réponse', async () => {
  f.mpFermes.add(meca);
  await f.bouton(meca, 'svc:prise');
  const s = await dernier(meca);
  await verifierServices(f.guild, new Date(s.startedAt.getTime() + 181 * MIN));
  const msg = f.dans(S.service).find((m) => String(m['content']).includes(`<@${meca}>`))!;
  assert.deepEqual(msg['allowed_mentions'].users, [meca]);
  const r = await f.bouton(meca, `svc:quitter:${s.id}`, { message: msg, channel: S.service });
  assert.match(texte(r), /Service terminé/);
  assert.ok(r.supprime);
  assert.equal((await dernier(meca)).endReason, 'rappel');
  f.mpFermes.delete(meca);
});

test('clôture et réponse au même instant : une seule gagne', async () => {
  await f.bouton(meca, 'svc:prise');
  const s = await dernier(meca);
  const t = s.startedAt.getTime();
  await verifierServices(f.guild, new Date(t + 181 * MIN));
  const [r] = await Promise.all([f.bouton(meca, `svc:quitter:${s.id}`, { mp: true, message: f.mpDe(meca).at(-1) }), verifierServices(f.guild, new Date(t + 202 * MIN))]);
  const fini = await dernier(meca);
  assert.ok(fini.endedAt);
  assert.match(texte(r), fini.endReason === 'auto' ? /déjà terminé/ : /Service terminé/);
  await repo.majService(s.id, { review: false });
});

test('redémarrage : la question en attente retrouve un délai complet', async () => {
  await f.bouton(meca, 'svc:prise');
  const s = await dernier(meca);
  const t = s.startedAt.getTime();
  await verifierServices(f.guild, new Date(t + 181 * MIN));
  await reprendreApresArret(f.guild, new Date(t + 600 * MIN));
  await verifierServices(f.guild, new Date(t + 610 * MIN));
  assert.equal((await dernier(meca)).endedAt, null);
  await verifierServices(f.guild, new Date(t + 621 * MIN));
  const fini = await dernier(meca);
  assert.equal(fini.endReason, 'auto');
  proche(fini.endedAt, t + 181 * MIN);
  await repo.majService(s.id, { review: false });
});

test('réglages des relances et désactivation', async () => {
  assert.equal((await f.commande(patron, 'service reglages')).type, 9);
  assert.match(texte(await f.formulaire(patron, 'svc:reglages', { question: 'bof', relance: '5', cloture: '20' })), /invalide/);
  assert.match(texte(await f.formulaire(patron, 'svc:reglages', { question: '2h', relance: '15 min', cloture: '0' })), /2 h 00/);
  assert.deepEqual(repo.lireReglages(), { question: 120, relance: 15, cloture: 0 });
  assert.match(texte(await f.formulaire(patron, 'svc:reglages', { question: '0', relance: '5', cloture: '20' })), /désactivée/);
  await f.bouton(meca, 'svc:prise');
  const n = f.mpDe(meca).length;
  await verifierServices(f.guild, new Date(Date.now() + 5000 * MIN));
  assert.equal(f.mpDe(meca).length, n);
  await f.formulaire(patron, 'svc:reglages', { question: '3h', relance: '5', cloture: '20' });
  assert.match(texte(await f.commande(patron, 'service terminer', { membre: { user: meca } })), /terminé/);
});

test('ajouter, refuser un chevauchement, supprimer un service', async () => {
  const j = formatFr(addDays(todayParis(), -3));
  assert.match(texte(await f.commande(patron, 'service ajouter', { membre: { user: meca }, debut: `${j} 10:00`, fin: `${j} 12:00` })), /2 h 00/);
  assert.match(texte(await f.commande(patron, 'service ajouter', { membre: { user: meca }, debut: `${j} 11:00`, fin: `${j} 13:00` })), /chevauchent/);
  const id = (await repo.derniersServices(meca)).find((s) => formatSaisie(s.startedAt).startsWith(j))!.id;
  assert.ok(JSON.stringify((await f.commande(patron, 'service corriger', { membre: { user: meca } })).data).includes(`"${id}"`));
  await f.menu(patron, 'svc:choisir', String(id));
  assert.match(texte(await f.bouton(patron, `svc:supprimer:${id}`)), /supprimé/);
  assert.equal(await repo.getService(id), undefined);
});

test('récap : aperçu, envoi, 7 jours, puis envoi automatique une seule fois', async () => {
  // Les tests précédents simulent des fins de service dans le futur.
  await db.delete(services);
  const j = formatFr(addDays(todayParis(), -1));
  await f.commande(patron, 'service ajouter', { membre: { user: meca }, debut: `${j} 01:00`, fin: `${j} 02:30` });
  const ap = JSON.stringify((await f.commande(patron, 'recap apercu')).data['embeds']);
  assert.match(ap, /Dupont/i);
  assert.match(ap, /Aucun service \(1\)/);
  const avant = f.dans(S.suivi).length;
  assert.match(texte(await f.commande(patron, 'recap envoyer')), /Récap envoyé/);
  const suivi = f.dans(S.suivi);
  assert.equal(suivi.length, avant + 1);
  assert.equal(suivi.at(-1)!['id'], panneau('verifier')['id'], '« À vérifier » reste en bas');
  for (const m of suivi) assert.doesNotMatch(String(m['content']), /<@/);
  const prochain = Number(getSetting('recap_prochain'));
  assert.ok(Math.abs(prochain - Date.now() - 7 * 86_400_000) < 2 * 3_600_000);
  assert.match(JSON.stringify((await f.commande(patron, 'recap apercu')).data['embeds']), /Aucun service sur cette période/);
  const n = f.dans(S.suivi).length;
  await verifierRecap(f.guild, new Date(prochain - 1000));
  assert.equal(f.dans(S.suivi).length, n);
  await verifierRecap(f.guild, new Date(prochain + 1000));
  await verifierRecap(f.guild, new Date(prochain + 21_000));
  assert.equal(f.dans(S.suivi).length, n + 1);
  assert.match(texte(await f.commande(patron, 'recap programmer', { date: '01/01/2020', heure: '20:00' })), /passée/);
  assert.match(texte(await f.commande(patron, 'recap programmer', { date: formatFr(addDays(todayParis(), 3)), heure: '18h30' })), /Prochain récap/);
  await setSetting('recap_dernier', '0');
});

test('récap impossible à envoyer : la période n’est pas perdue', async () => {
  const avant = getSetting('recap_prochain');
  f.pannes.add(`POST /channels/${S.suivi}/messages`);
  assert.match(texte(await f.commande(patron, 'recap envoyer')), /Impossible/);
  f.pannes.clear();
  assert.equal(getSetting('recap_dernier'), '0');
  assert.equal(getSetting('recap_prochain'), avant);
});

test('récap avec beaucoup d’employés : limites de Discord respectées', async () => {
  const j = new Date(Date.now() - 3 * 3_600_000);
  for (let i = 0; i < 150; i++) await repo.ajouterService(nouvelId(), j, new Date(j.getTime() + 3_600_000), 'volume');
  const { embeds } = await construireRecap(f.guild, new Date());
  assert.ok(embeds.length > 1);
  for (const e of embeds) assert.ok(JSON.stringify(e.toJSON()).length < 6000);
  await db.delete(services).where(eq(services.editedBy, 'volume'));
});

test('absence : déclaration, rôle, rappel, non confirmée, retour', async () => {
  assert.match(texte(await f.bouton(visiteur, 'abs:declarer')), /employés/);
  assert.equal((await f.bouton(meca, 'abs:declarer')).type, 9);
  const auj = todayParis();
  const dans = (n: number) => formatFr(addDays(auj, n));
  assert.match(texte(await f.formulaire(meca, 'abs:nouvelle', { debut: dans(0), fin: dans(-1), motif: '' })), /après/);
  assert.match(texte(await f.formulaire(meca, 'abs:nouvelle', { debut: dans(0), fin: dans(2), motif: 'Vacances' })), /enregistrée/);
  assert.ok(roles(meca).includes(R.absent));
  const a = (await listActive())[0]!;
  const carte = a.messageId!;
  assert.ok(f.messages.has(carte));
  const jour = (n: number, h = 12) => new Date(`${addDays(auj, n)}T${String(h).padStart(2, '0')}:00:00Z`);
  const n = f.mpDe(meca).length;
  await verifierAbsences(f.guild, jour(2, 5));
  assert.equal(f.mpDe(meca).length, n, 'pas de rappel avant 9 h');
  await verifierAbsences(f.guild, jour(2));
  await verifierAbsences(f.guild, jour(2));
  assert.equal(f.mpDe(meca).length, n + 1, 'un seul rappel');
  await verifierAbsences(f.guild, jour(4));
  await f.repos();
  assert.equal((await listActive())[0]!.status, 'non_confirmee');
  assert.match(JSON.stringify(panneau('verifier')), /non confirmé/);
  assert.equal((await f.bouton(patron, `avf:corriger:a${a.id}`)).type, 9);
  assert.match(texte(await f.formulaire(patron, `abs:prolonger:${a.id}`, { fin: dans(6) })), /prolongée/);
  await updateAbsence(a.id, { status: 'non_confirmee' });
  assert.match(texte(await f.bouton(patron, `avf:ok:a${a.id}`)), /validée/);
  assert.ok(!roles(meca).includes(R.absent));
  assert.ok(!f.messages.has(carte), 'fiche retirée du salon');
  assert.match(texte(await f.commande(patron, 'absences reglages', { heure: 10, jours: 3 })), /10 h/);
  assert.equal((await f.commande(meca, 'absences liste')).type, 5);
});

test('ticket de partenariat : simple ticket, aucun salon partenaire créé ni proposé', async () => {
  const types = await listTypes();
  assert.deepEqual(types.map((t) => t.name).sort(), ['Demande de partenariat', 'Plainte']);
  const t = types.find((x) => x.name.startsWith('Demande'))!;
  assert.equal((await f.menu(visiteur, 'tick:ouvrir', String(t.id))).type, 9);
  const avant = new Set(f.channels.keys());
  assert.match(texte(await f.formulaire(visiteur, `tick:formulaire:${t.id}`, { q0: 'Garage X', q1: 'Gérant', q2: 'Remises' })), /ouvert/);
  const crees = [...f.channels.values()].filter((c) => !avant.has(c['id']) && c['guild_id']);
  assert.equal(crees.length, 1);
  const c = crees[0]!;
  assert.equal(c['parent_id'], S.tickets_categorie);
  const voit = (id: string) => c['permission_overwrites'].some((o: any) => o.id === id && BigInt(o.allow) & P.ViewChannel);
  assert.ok(voit(visiteur) && voit(R.direction) && voit(IDS.bot));
  assert.ok(c['permission_overwrites'].some((o: any) => o.id === IDS.guild && BigInt(o.deny) & P.ViewChannel));
  const accueil = f.dans(c['id'])[0]!;
  const ici = { message: accueil, channel: c['id'] };
  assert.doesNotMatch(JSON.stringify(accueil['components']), /partenaire/i);
  assert.match(texte(await f.formulaire(visiteur, `tick:formulaire:${t.id}`, { q0: 'a', q1: 'b', q2: 'c' })), /déjà un ticket/);
  assert.match(texte(await f.bouton(visiteur, 'tick:prendre:1', ici)), /équipe/);
  assert.equal((await f.bouton(patron, 'tick:prendre:1', ici)).type, 7);
  assert.match(texte(await f.formulaire(patron, 'tick:fermeture:1', { motif: 'Réglé' }, { channel: c['id'] })), /fermé/);
  assert.ok(f.dans(S.tickets_logs).some((m) => m['_fichiers']?.length === 1), 'conversation archivée');
});

test('partenaires : direction seulement, accès au bon moment', async () => {
  const futur = nouvelId();
  assert.match(texte(await f.commande(meca, 'partenaire creer', { nom: 'Garage X', membre: visiteur })), /Réservé à la direction/);
  assert.match(texte(await f.commande(patron, 'partenaire creer', { nom: 'Garage X', membre: `<@${visiteur}>` })), /Salon créé/);
  assert.match(texte(await f.commande(patron, 'partenaire creer', { nom: 'garage x', membre: visiteur })), /existe déjà/);
  assert.match(texte(await f.commande(patron, 'partenaire creer', { nom: 'Y', membre: 'bidule' })), /introuvable/);
  const c = [...f.channels.values()].find((x) => String(x['name']).startsWith('🤝・garage-x'))!;
  const ici = { channel: c['id'] };
  const voit = (id: string) => c['permission_overwrites'].some((o: any) => o.id === id && BigInt(o.allow) & P.ViewChannel);
  assert.ok(voit(visiteur) && voit(R.direction) && !voit(R.employe) && !voit(meca));
  assert.ok(roles(visiteur).includes(R.partenaire));
  // Contact pas encore sur le serveur : accès à l'arrivée.
  assert.match(texte(await f.commande(patron, 'partenaire ajouter', { membre: futur }, ici)), /dès son arrivée/);
  assert.ok(!voit(futur));
  f.ajouterMembre([], futur);
  await setSetting('module_accueil', '0');
  await ev.onMemberJoin(f.guild.members.cache.get(futur)!);
  await f.repos();
  assert.ok(voit(futur));
  assert.ok(roles(futur).includes(R.statuts) && !roles(futur).includes(R.grades), 'STATUTS donné à l’arrivée, GRADES non');
  assert.match(texte(await f.commande(patron, 'partenaire retirer', { membre: futur }, ici)), /plus accès/);
  assert.ok(!voit(futur) && !roles(futur).includes(R.partenaire));
  assert.match(texte(await f.commande(patron, 'partenaire archiver', {}, ici)), /archivé/);
  assert.ok(!voit(visiteur) && voit(R.direction) && !roles(visiteur).includes(R.partenaire));
  assert.match(texte(await f.commande(patron, 'partenaire reactiver', {}, ici)), /actif/);
  assert.ok(voit(visiteur));
  assert.equal((await f.commande(patron, 'partenaire liste')).data['embeds'].length, 1);
  f.channels.delete(c['id']);
  f.actions.ChannelDelete.handle(c);
  await f.repos();
  assert.ok(!roles(visiteur).includes(R.partenaire));
});

test('message d’arrivée : embed seul, avatar à droite, aucune mention ni MP', async () => {
  await setSetting('module_accueil', '1');
  const vrai = globalThis.fetch;
  const mp = f.mpDe(visiteur).length;
  globalThis.fetch = (async () => new Response(new Uint8Array(PNG.sync.write(pngUni(256, 256, [0, 200, 0]))))) as typeof fetch;
  await ev.onMemberJoin(f.guild.members.cache.get(visiteur)!);
  globalThis.fetch = (async () => {
    throw new Error('hors ligne');
  }) as typeof fetch;
  await ev.onMemberJoin(f.guild.members.cache.get(visiteur)!);
  globalThis.fetch = vrai;
  const recus = f.dans(S.bienvenue);
  assert.equal(recus.length, 2, 'un avatar indisponible n’empêche pas le message');
  const m = recus[0]!;
  assert.ok(!m['content']);
  assert.equal(m['embeds'].length, 1);
  assert.deepEqual(m['allowed_mentions'].parse, []);
  assert.equal(m['_fichiers'].length, 1);
  const img = PNG.sync.read(Buffer.from(await m['_fichiers'][0].arrayBuffer()));
  const i = (130 * img.width + 900) * 4;
  assert.deepEqual([...img.data.subarray(i, i + 3)], [0, 200, 0]);
  assert.equal(f.mpDe(visiteur).length, mp);
  assert.equal((await f.commande(A, 'config accueil texte')).type, 9);
  assert.match(texte(await f.formulaire(A, 'cfg:accueil', { titre: 'Salut {membre}', texte: 'Tu es le n°{nombre}' })), /modifié/);
});

test('/embed et /tickets réservés à la direction', async () => {
  assert.match(JSON.stringify((await f.commande(meca, 'embed envoyer', {})).data), /direction/i);
  assert.equal((await f.commande(patron, 'embed envoyer', {})).type, 9);
  assert.ok((await f.commande(patron, 'tickets types')).type);
  assert.ok((await f.commande(patron, 'tickets stats')).type);
});

test('séparateurs : /employe synchroniser équipe les membres déjà présents', async () => {
  const ancien = f.ajouterMembre();
  const vrai = f.guild.members.fetch;
  f.guild.members.fetch = (async (x?: unknown) => (x ? (vrai as any).call(f.guild.members, x) : f.guild.members.cache)) as typeof vrai;
  assert.match(texte(await f.commande(A, 'employe synchroniser')), /Synchronisation terminée/);
  f.guild.members.fetch = vrai;
  assert.deepEqual(roles(ancien), [R.statuts]);
});

test('/aide : pages selon les droits, toutes les commandes présentes, exemples valides', async () => {
  const { PAGES } = await import('../src/config/aide-pages.js');
  const { retenirCommandes } = await import('../src/config/aide.js');
  const options = (r: { data: any }): string[] => (r.data.components[0]?.components[0].options ?? []).map((o: any) => o.value);

  // Visiteur : un seul thème, affiché sans menu. Les droits sont revérifiés à chaque clic.
  const v = await f.commande(visiteur, 'aide');
  assert.match(JSON.stringify(v.data['embeds']), /Ouvrir un ticket/);
  assert.equal(v.data['components'].length, 0);
  assert.doesNotMatch(JSON.stringify((await f.menu(visiteur, 'aide:page', 'reglages')).data), /config/);
  assert.deepEqual(options(await f.commande(meca, 'aide')), ['mon-service', 'mon-absence', 'ticket']);
  const dir = options(await f.commande(patron, 'aide'));
  assert.ok(dir.includes('partenaires') && !dir.includes('reglages'));
  assert.deepEqual(commands.filter((c) => c.data.toJSON().default_member_permissions).map((c) => c.data.name), ['setup', 'config']);
  assert.ok(options(await f.commande(A, 'aide')).includes('demarrer'));

  // Toutes les pages passent les limites de Discord, avec des commandes cliquables.
  retenirCommandes(commands.map((c) => [c.data.name, { id: nouvelId(), name: c.data.name }]));
  for (const p of PAGES) {
    const r = await f.menu(p.pour === 'employe' ? meca : A, 'aide:page', p.id);
    assert.equal(r.type, 7);
    assert.ok(r.data['embeds'][0].title.includes(p.titre), p.titre);
  }
  assert.match(JSON.stringify((await f.menu(A, 'aide:page', 'demarrer')).data), /✅ 3\. .*<\/config grade ajouter:\d+>/);

  const connues = new Map<string, any[]>();
  const explorer = (chemin: string, opts: any[] = []) => {
    const subs = opts.filter((o) => o.type <= 2);
    if (!subs.length) connues.set(chemin, opts);
    for (const s of subs) explorer(`${chemin} ${s.name}`, s.options);
  };
  for (const c of commands) explorer(c.data.name, c.data.toJSON().options as any[]);
  const entrees = PAGES.flatMap((p) => p.entrees());
  const citees = new Set(entrees.flatMap((e) => e.commandes ?? []));
  assert.deepEqual([...connues.keys()].filter((c) => c !== 'aide' && !citees.has(c)), [], 'commandes absentes de l’aide');
  assert.deepEqual([...citees].filter((c) => !connues.has(c)), [], 'commandes inconnues dans l’aide');
  for (const { exemple } of entrees) {
    if (!exemple) continue;
    const chemin = [...connues.keys()].find((c) => exemple.startsWith(`${c} `))!;
    assert.ok(chemin, exemple);
    const opts = connues.get(chemin)!;
    const donnes = [...exemple.slice(chemin.length).matchAll(/ ([a-z]+):(?=\S)/g)].map((m) => m[1]!);
    for (const d of donnes) assert.ok(opts.some((o) => o.name === d), `${exemple} : option ${d}`);
    for (const o of opts) if (o.required) assert.ok(donnes.includes(o.name), `${exemple} : il manque ${o.name}`);
    for (const o of opts.filter((x) => x.choices && donnes.includes(x.name))) assert.ok(o.choices.some((c: any) => exemple.includes(`${o.name}:${c.name}`)), `${exemple} : choix de ${o.name}`);
  }
});

test('départ en plein service et en absence : tout est arrêté, la fiche est archivée', async () => {
  const auj = todayParis();
  await createAbsence({ userId: meca, startDate: addDays(auj, 5), endDate: addDays(auj, 9), reason: null });
  await f.bouton(meca, 'svc:prise');
  assert.match(texte(await f.commande(patron, 'employe depart', { membre: { user: meca }, motif: 'Démission' })), /archivée/);
  assert.equal((await dernier(meca)).endReason, 'depart');
  assert.equal((await listActive()).length, 0);
  assert.deepEqual(roles(meca), [R.statuts], 'GRADES est retiré au départ, STATUTS reste');
  const d = (await getDossier(meca))!;
  assert.ok(d.archived);
  const fil = f.channels.get(d.threadId!)!;
  assert.ok(fil['thread_metadata'].archived);
  assert.match(String(fil['name']), /^🗄️/);
  // Réembauche : la même fiche revient.
  await f.commande(patron, 'employe embaucher', { membre: { user: meca }, prenom: 'Jean', nom: 'Dupont', grade: R.meca });
  const d2 = (await getDossier(meca))!;
  assert.ok(!d2.archived);
  assert.equal(d2.threadId, d.threadId);
});

test('module service coupé : les services en cours sont terminés', async () => {
  await f.bouton(meca, 'svc:prise');
  assert.match(texte(await f.commande(A, 'config module', { module: 'service', actif: false })), /1 service/);
  assert.match(texte(await f.bouton(meca, 'svc:prise')), /désactivée/);
  await f.commande(A, 'config module', { module: 'service', actif: true });
});

test('sauvegarde de la base', () => {
  backupDatabase();
  backupDatabase();
  assert.ok(existsSync(`${env.DATA_DIR}/sauvegardes/bot-${todayParis()}.sqlite`));
});

test('aucune erreur cachée pendant les parcours', () => {
  assert.deepEqual(f.erreurs, []);
  assert.deepEqual(echecs, []);
  const inattendues = f.dans(S.logs).filter((m) => /Erreur inattendue|incomplète|non mise à jour|non mis à jour/.test(JSON.stringify(m)));
  assert.deepEqual(inattendues.map((m) => m['embeds'][0]), []);
});
