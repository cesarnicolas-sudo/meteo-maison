import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { VIGI } from '../supabase/functions/daily-alerts/vigilance.js'; import { message, summary } from '../supabase/functions/daily-alerts/envoi.js';
const cut = f => { const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'); return s.slice(s.indexOf('/* <vigilance> */'), s.indexOf('/* </vigilance> */')); };
const now = Date.parse('2026-12-16T18:30:00Z'), stamp = at => ({ results: [{ at }] }), S = stamp('2026-12-16T15:00:00+00:00');
const row = (d, ph, c, b, e) => ({ domain_id: d, phenomenon: ph, color_id: c, begin_time: b + ':00+00:00', end_time: e + ':00+00:00' }), R = (...r) => VIGI.read({ results: r }, S, now);
test('même logique dans l’appli et sur le serveur', () => assert.equal(cut('vigilance.js'), cut('supabase/functions/daily-alerts/vigilance.js')));
test('textes : à venir, en cours, deux jours', () => {
  assert.equal(VIGI.text(R(row('13', 'orages', 2, '2026-12-17T20:00', '2026-12-17T23:00')).deps['13'][0], now), 'vigilance jaune orages, demain de 21 h à minuit');
  assert.equal(VIGI.text(R(row('07', 'pluie', 3, '2026-12-16T15:00', '2026-12-16T23:00'), row('07', 'pluie', 3, '2026-12-16T23:00', '2026-12-17T09:00')).deps['07'][0], now), 'vigilance orange pluie-inondation, en cours, jusqu’à demain 10 h');
  assert.equal(VIGI.text(R(row('07', 'vent', 2, '2026-12-16T21:00', '2026-12-17T06:00')).deps['07'][0], now), 'vigilance jaune vent violent, aujourd’hui de 22 h à demain 7 h');
});
test('le plus grave l’emporte ; terminé = ignoré', () => { const d = R(row('13', 'vent', 2, '2026-12-16T15:00', '2026-12-16T23:00'), row('13', 'vent', 4, '2026-12-16T23:00', '2026-12-17T06:00'), row('13', 'orages', 3, '2026-12-16T10:00', '2026-12-16T12:00')).deps['13']; assert.equal(d.length, 1); assert.equal(d[0].level, 4); });
test('publication trop ancienne, absente ou réponse cassée : inconnu, jamais « rien »', () => { assert.equal(VIGI.read({ results: [] }, stamp('2026-12-15T15:00:00Z'), now), null); assert.equal(VIGI.read({ results: [] }, { results: [] }, now), null); assert.equal(VIGI.read({ error: 1 }, S, now), null); assert.deepEqual(VIGI.read({ results: [] }, S, now).deps, {}); });
test('adresse : départements vérifiés', () => { const u = decodeURIComponent(VIGI.urls(['13', '2A', '1" or 1'])[0]); assert.match(u, /"13","1310","2A","2A10"\)/); assert.doesNotMatch(u, / or\+?1/); });
test('notification', () => {
  const P = [{ id: 'andiol', name: 'Saint-Andiol' }, { id: 'bauzon', name: 'Bauzon' }], ok = { models: [] }, v = { bauzon: [{ level: 3, text: 'vigilance orange pluie-inondation, en cours' }] };
  const m = message(P, { andiol: ok, bauzon: ok }, {}, false, v); assert.equal(m.title, 'Vigilance orange'); assert.equal(m.body, 'Bauzon : vigilance orange pluie-inondation, en cours.');
  assert.equal(message(P, { andiol: ok, bauzon: ok }, { 'bauzon-vigi': false }, false, v), null);
  assert.equal(message(P, { andiol: null, bauzon: null }, {}, false, v).title, 'Vigilance orange');
  assert.equal(summary(P, { andiol: ok, bauzon: ok }, null), 'vigilance indisponible'); assert.equal(summary(P, { andiol: ok, bauzon: ok }, {}), 'aucune alerte');
});
test('littoral rattaché à son département', () => assert.equal(R(row('2910', 'vagues submersion', 3, '2026-12-17T01:00', '2026-12-17T09:00')).deps['29'][0].ph, 'vagues submersion'));
