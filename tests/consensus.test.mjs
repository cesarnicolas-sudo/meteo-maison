import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
import { consensus, MODELS, frostText, rainText, riskText, snowText, stormText, windText } from '../supabase/functions/daily-alerts/consensus.js';
import { message, phase, summary } from '../supabase/functions/daily-alerts/envoi.js';
const dir = new URL('..', import.meta.url);
const read = f => fs.readFileSync(new URL(f, dir), 'utf8');
const cut = s => s.slice(s.indexOf('/* <consensus> */'), s.indexOf('/* </consensus> */'));
const P = [{ id: 'andiol', name: 'Saint-Andiol' }, { id: 'bauzon', name: 'La Croix de Bauzon' }];
const time = Array.from({ length: 72 }, (_, k) => new Date(Date.UTC(2026, 11, 15, k)).toISOString().slice(0, 16));
const H = (mins, snows = [0, 0, 0]) => { const h = { time }; MODELS.forEach((m, n) => { h['temperature_2m_' + m.id] = time.map((_, k) => mins[n] === null ? null : k === 30 ? mins[n] : 5); h['snowfall_' + m.id] = time.map((_, k) => snows[n] === null ? null : k === 12 ? snows[n] : 0); }); return h; };
const C = (m, s) => consensus(H(m, s), '2026-12-15T07', true);
const sky = (h, cloud, wind) => { for (const m of MODELS) { h['cloud_cover_' + m.id] = time.map(() => cloud); h['wind_speed_10m_' + m.id] = time.map(() => wind); } return h; };

test('même logique dans l’appli et sur le serveur', () => assert.equal(cut(read('alerts.js')), cut(read('supabase/functions/daily-alerts/consensus.js'))));
test('gel probable / possible / aucun', () => {
  assert.equal(frostText(C([-2, -1, 3])), 'gel probable, -2 °C demain vers 6 h (2 modèles sur 3)');
  assert.equal(C([2, -1, 3]).frost.level, 'possible'); assert.equal(C([2, 0, 3]).frost, null);
});
test('modèles absents', () => { assert.equal(C([-2, null, null]).frost.level, 'prévu'); assert.equal(C([null, null, null], [null, null, null]), null); assert.equal(consensus(H([1, 1, 1]), '2027-01-01T07', true), null); });
test('seuil de neige 0,5 cm', () => { assert.equal(C([5, 5, 5], [.1, .4, 0]).snow, null); assert.equal(C([5, 5, 5], [.5, 2, 0]).snow.level, 'probable'); });
test('créneaux', () => assert.deepEqual(['07:30', '18:20', '18:30', '19:50', '20:00', '20:10', '20:20'].map(phase), ['wait', 'wait', 'try', 'try', 'final', 'final', 'closed']));
test('messages', () => {
  const ok = C([5, 5, 5]), cold = C([-2, -2, -2]);
  assert.equal(message(P, { andiol: ok, bauzon: ok }, {}), null);
  assert.equal(message(P, { andiol: null, bauzon: null }, {}).title, 'Météo indisponible');
  assert.equal(message(P, { andiol: null, bauzon: cold }, {}).title, 'Alerte gel');
  assert.match(message(P, { andiol: null, bauzon: cold }, {}).body, /Saint-Andiol : météo indisponible/);
  assert.equal(message(P, { andiol: ok, bauzon: cold }, { 'bauzon-frost': false }), null);
  assert.equal(message(P, { andiol: null, bauzon: ok }, Object.fromEntries(['frost', 'snow', 'wind', 'rain', 'storm'].map(t => ['andiol-' + t, false]))), null);
  assert.equal(summary(P, { andiol: ok, bauzon: ok }), 'aucune alerte');
});
test('appli : superposition et pannes partielles', async () => {
  const ctx = vm.createContext({ URLSearchParams, setTimeout, clearTimeout, AbortController, Error, Promise, Map, caches: {}, Response });
  const json = o => ({ ok: true, json: async () => structuredClone(o) });
  const base = { current: { time: '2026-12-15T07:15', temperature_2m: 9 }, hourly: { time, temperature_2m: time.map(() => 9), snowfall: time.map(() => 0) }, daily: { time: ['2026-12-15', '2026-12-16'], temperature_2m_min: [1, 2], snowfall_sum: [0, 0] } };
  const mf = { current: { time: 'x', temperature_2m: 4 }, hourly: { time, temperature_2m: time.map((_, k) => k < 48 ? 3 : null) }, daily: { time: ['2026-12-15', '2026-12-16'], temperature_2m_min: [-1, null] } };
  let down = '';
  ctx.fetch = async u => { if (down && u.includes(down)) throw new Error('coupé'); return json(/models=meteofrance_seamless%2C/.test(u) ? { hourly: H([-1, 1, 1]) } : u.includes('models=') ? mf : base); };
  vm.runInContext(read('alerts.js') + ';globalThis.X={PLACES,fetchPlace,computeAlerts}', ctx);
  const { PLACES, fetchPlace, computeAlerts } = ctx.X;
  let d = await fetchPlace(PLACES[0]);
  assert.equal(d.current.temperature_2m, 4); assert.equal(d.hourly.temperature_2m[10], 3); assert.equal(d.hourly.temperature_2m[60], 9);
  assert.equal([...d.daily.temperature_2m_min].join(), '-1,2'); assert.match(computeAlerts(PLACES[0], d)[0].body, /Gel possible/);
  down = 'models='; d = await fetchPlace(PLACES[0]); assert.equal(d.current.temperature_2m, 9); assert.equal(computeAlerts(PLACES[0], d).length, 0);
  down = 'open-meteo'; await assert.rejects(fetchPlace(PLACES[0]));
});
test('risque de gel : mini bas, ciel dégagé, peu de vent', () => {
  const R = (m, c, w) => consensus(sky(H(m), c, w), '2026-12-15T18', true);
  const r = R([1, 3, 3], 10, 5);
  assert.equal(r.frost, null); assert.equal(riskText(r), 'risque de gel, 1 °C prévu demain vers 6 h, ciel dégagé et peu de vent');
  assert.equal(R([1, 1, 1], 90, 5).risk, null); assert.equal(R([1, 1, 1], 10, 30).risk, null); assert.equal(R([2.1, 3, 3], 10, 5).risk, null);
  assert.equal(R([-1, 1, 1], 10, 5).risk, null); // le gel annoncé l'emporte
  assert.equal(consensus(H([1, 1, 1]), '2026-12-15T18', true).risk, null); // sans ciel ni vent, pas de conclusion
  assert.equal(message(P, { andiol: r, bauzon: r }, {}).title, 'Risque de gel'); assert.equal(message(P, { andiol: r, bauzon: r }, { 'andiol-frost': false, 'bauzon-frost': false }), null);
});
test('neige : le soir, jusqu’au lendemain minuit', () => {
  const h = H([5, 5, 5], [0, 0, 0]); MODELS.forEach(m => h['snowfall_' + m.id] = time.map((_, k) => k === 40 ? 2 : k === 50 ? 9 : 0));
  assert.equal(snowText(consensus(h, '2026-12-15T18', true)), 'neige probable, environ 2 cm d’ici demain soir (3 modèles sur 3)');
  assert.equal(consensus(h, '2026-12-15T18', false).snow, null);
});
test('vent et grosses pluies : deux modèles au moins ; orage : un seul', () => {
  const W = (v, vals, k = 30) => { const h = H([5, 5, 5]); MODELS.forEach((m, n) => { for (const x of ['wind_gusts_10m', 'precipitation', 'weather_code']) h[x + '_' + m.id] = time.map((_, j) => x === v && j === k ? vals[n] : 0); }); return consensus(h, '2026-12-15T18', true, { gust: 80, rain: 30 }); };
  assert.equal(windText(W('wind_gusts_10m', [84, 92, 50])), 'vent fort, rafales vers 85 km/h demain vers 6 h (2 modèles sur 3)'); assert.equal(W('wind_gusts_10m', [120, 50, 50]).wind, null);
  assert.equal(rainText(W('precipitation', [31, 45, 2])), 'grosses pluies, environ 31 mm en 24 h (2 modèles sur 3)'); assert.equal(W('precipitation', [90, 2, 2]).rain, null);
  const o = W('weather_code', [0, 95, 0]); assert.equal(stormText(o), 'risque d’orage demain vers 6 h (1 modèle sur 3)'); assert.equal(W('weather_code', [0, 95, 0], 50).storm, null);
  assert.equal(message(P, { andiol: o, bauzon: o }, {}).title, 'Risque d’orage'); assert.equal(message(P, { andiol: o, bauzon: W('wind_gusts_10m', [99, 99, 99]) }, {}).title, 'Vent et orage');
  assert.equal(message(P, { andiol: o, bauzon: o }, { 'andiol-storm': false, 'bauzon-storm': false }), null);
});
