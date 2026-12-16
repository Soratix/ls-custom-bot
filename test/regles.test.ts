/** Règles sans Discord : dates, durées, relances, récap, saisies, image. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pngUni } from './faux-discord.js';

const dates = await import('../src/lib/dates.js');
const { decider, dureeDans, verifierHoraires, MINUTE } = await import('../src/service/calcul.js');
const { calculerRecap, prochainDimanche, semaineSuivante } = await import('../src/recap/periode.js');
const { lireMinutes, ecrireMinutes } = await import('../src/service/reglages.js');
const { incruster, lirePng, cerclePour } = await import('../src/accueil/image.js');
const { validateRpName } = await import('../src/lib/names.js');
const { listeCourte } = await import('../src/lib/reply.js');

const d = (s: string) => new Date(s);

test('heures de Paris, été comme hiver', () => {
  assert.equal(dates.instantParis('2026-12-20', 20, 0).toISOString(), '2026-12-20T19:00:00.000Z');
  assert.equal(dates.instantParis('2027-07-04', 20, 0).toISOString(), '2027-07-04T18:00:00.000Z');
  // 28/03/2027 : passage à l'heure d'été, 2 h 30 n'existe pas.
  assert.equal(dates.formatSaisie(dates.instantParis('2027-03-28', 2, 30)), '28/03/2027 03:30');
  assert.equal(dates.parseFrDateTime('05/03/2027 21h30')?.toISOString(), '2027-03-05T20:30:00.000Z');
  for (const x of ['31/02/2027 10:00', '05/03/2027 25:00', '05/03/2027', 'demain']) assert.equal(dates.parseFrDateTime(x), null, x);
  const t = d('2026-10-25T10:07:00Z');
  assert.equal(dates.parseFrDateTime(dates.formatSaisie(t))?.getTime(), t.getTime());
});

test('prochain récap : dimanche 20 h, puis même heure locale chaque semaine', () => {
  assert.equal(prochainDimanche(d('2026-12-16T12:00:00Z')).toISOString(), '2026-12-20T19:00:00.000Z');
  assert.equal(prochainDimanche(d('2026-12-20T18:59:00Z')).toISOString(), '2026-12-20T19:00:00.000Z');
  assert.equal(prochainDimanche(d('2026-12-20T19:00:00Z')).toISOString(), '2026-12-27T19:00:00.000Z');
  // Changement d'heure le 28/03/2027 : toujours 20 h à Paris.
  assert.equal(semaineSuivante(d('2027-03-21T19:00:00Z'), d('2027-03-21T19:00:05Z')).toISOString(), '2027-03-28T18:00:00.000Z');
  // Bot éteint trois semaines : un seul envoi, puis la prochaine échéance à venir.
  assert.equal(semaineSuivante(d('2026-12-20T19:00:00Z'), d('2027-01-09T10:00:00Z')).toISOString(), '2027-01-10T19:00:00.000Z');
});

test('récap : seule la part comprise dans la période compte', () => {
  const s = (userId: string, a: string, b: string | null, q: string | null = null) => ({ userId, startedAt: d(a), endedAt: b ? d(b) : null, askedAt: q ? d(q) : null });
  const du = d('2026-12-13T19:00:00Z');
  const au = d('2026-12-20T19:00:00Z');
  const r = calculerRecap(
    [
      s('a', '2026-12-13T18:00:00Z', '2026-12-13T20:00:00Z'),
      s('a', '2026-12-15T10:00:00Z', '2026-12-15T11:00:00Z'),
      s('b', '2026-12-20T16:00:00Z', null),
      s('c', '2026-12-20T10:00:00Z', null, '2026-12-20T13:00:00Z'),
      s('d', '2026-12-01T10:00:00Z', '2026-12-01T11:00:00Z'),
    ],
    du,
    au,
  );
  assert.deepEqual(r.map((l) => [l.userId, l.duree / 3_600_000, l.services]).sort(), [['a', 2, 2], ['b', 3, 1], ['c', 3, 1]]);
  // Un service à cheval sur deux récaps n'est ni perdu ni compté deux fois.
  const long = s('a', '2026-12-13T18:00:00Z', '2026-12-13T20:00:00Z');
  assert.equal(dureeDans(long, d('2026-12-06T19:00:00Z'), du) + dureeDans(long, du, au), 2 * 3_600_000);
});

test('relances : question, relance, clôture, et chaque réglage désactivable', () => {
  const t0 = d('2026-12-16T10:00:00Z');
  const apres = (min: number) => new Date(t0.getTime() + min * MINUTE);
  const base = { endedAt: null, confirmedAt: t0, askedAt: null, waitingSince: null, lastAskAt: null, reminders: 0 };
  const r = { question: 180, relance: 5, cloture: 20 };
  assert.equal(decider(base, r, apres(179)), 'rien');
  assert.equal(decider(base, r, apres(180)), 'question');
  const pose = { ...base, askedAt: apres(180), waitingSince: apres(180), lastAskAt: apres(180) };
  assert.equal(decider(pose, r, apres(184)), 'rien');
  assert.equal(decider(pose, r, apres(185)), 'relance');
  assert.equal(decider({ ...pose, lastAskAt: apres(195) }, r, apres(200)), 'cloture');
  assert.equal(decider(base, { ...r, question: 0 }, apres(5000)), 'rien');
  assert.equal(decider(pose, { ...r, relance: 0 }, apres(190)), 'rien');
  assert.equal(decider({ ...pose, reminders: 5 }, { ...r, cloture: 0 }, apres(5000)), 'rien');
});

test('saisie des durées', () => {
  for (const [x, v] of [['3h', 180], ['2h30', 150], ['2 h 30 min', 150], ['20 min', 20], ['20', 20], ['0', 0], ['24h', 1440]] as const) assert.equal(lireMinutes(x), v, x);
  for (const x of ['', 'abc', '25h', '-5', '1.5h', 'h']) assert.equal(lireMinutes(x), null, x);
  for (const v of [0, 5, 59, 60, 65, 150, 1440]) assert.equal(lireMinutes(ecrireMinutes(v)), v);
});

test('horaires corrigés à la main', () => {
  const now = d('2026-12-16T12:00:00Z');
  assert.equal(verifierHoraires(d('2026-12-16T09:00:00Z'), d('2026-12-16T11:00:00Z'), now), null);
  assert.match(verifierHoraires(null, now, now)!, /invalide/);
  assert.match(verifierHoraires(now, now, now)!, /après/);
  assert.match(verifierHoraires(d('2026-12-16T09:00:00Z'), d('2026-12-16T13:00:00Z'), now)!, /futur/);
  assert.match(verifierHoraires(d('2026-12-14T09:00:00Z'), d('2026-12-16T11:00:00Z'), now)!, /24 h/);
});

test('avatar incrusté en rond, sans modifier la bannière', () => {
  const fond = pngUni(400, 160, [10, 20, 30]);
  const img = lirePng(incruster(fond, pngUni(64, 64, [200, 0, 0]), { x: 300, y: 80, r: 40 }));
  const px = (i: typeof img, x: number, y: number) => [...i.data.subarray((y * i.width + x) * 4, (y * i.width + x) * 4 + 3)];
  assert.deepEqual([img.width, img.height], [400, 160]);
  assert.deepEqual(px(img, 300, 80), [200, 0, 0]);
  assert.deepEqual(px(img, 265, 45), [10, 20, 30], 'le coin du carré reste le fond');
  assert.deepEqual(px(fond, 300, 80), [10, 20, 30]);
  for (const p of ['droite', 'gauche', 'centre'] as const) {
    const c = cerclePour(1200, 480, p, 0xff7a12);
    assert.ok(c.x - c.r > 0 && c.x + c.r < 1200 && c.y - c.r > 0 && c.y + c.r < 480);
  }
});

test('noms RP et listes longues', () => {
  assert.equal(validateRpName('jean', 'dupont').ok, true);
  assert.equal(validateRpName('', 'x').ok, false);
  const longue = listeCourte(Array.from({ length: 200 }, (_, i) => `• Ligne numéro ${i}`), '—');
  assert.ok(longue.length <= 1024);
  assert.match(longue, /autre\(s\)$/);
});
