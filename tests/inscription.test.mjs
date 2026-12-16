import test from 'node:test'; import assert from 'node:assert/strict';
import { cleanPlaces, cleanPrefs } from '../supabase/functions/subscribe/lieux.js'; import { batches, keyOf, pickFor, unique } from '../supabase/functions/daily-alerts/tournee.js'; import { message } from '../supabase/functions/daily-alerts/envoi.js';
const brest = { id: 'x48p4_m4p5', name: 'Brest', lat: 48.4, lon: -4.5, elev: null, gust: 80, rain: 50, dep: '29' }, andiol = { id: 'andiol', name: 'Saint-Andiol', lat: 43.8336, lon: 4.9456, elev: null, gust: 80, rain: 30, dep: '13' };
test('inscription : lieux contrôlés, deux au maximum', () => {
  assert.deepEqual(cleanPlaces([brest, andiol, { ...brest, id: 'c' }]), [brest, andiol]); assert.equal(cleanPlaces(undefined), null); assert.equal(cleanPlaces([]), null);
  assert.equal(cleanPlaces([{ ...brest, lat: 'a' }]), null); assert.equal(cleanPlaces([{ ...brest, id: '../x' }]), null);
  const p = cleanPlaces([{ ...brest, name: '<b>X</b>', gust: 1, dep: '29" or 1' }])[0]; assert.equal(p.name, 'bX/b'); assert.equal(p.gust, 80); assert.equal(p.dep, null);
});
test('inscription : réglages contrôlés', () => assert.deepEqual(cleanPrefs({ 'andiol-frost': false, 'x48p4_m4p5-vigi': true, 'a-b': false, 'DROP-frost': true }), { 'andiol-frost': false, 'x48p4_m4p5-vigi': true }));
test('tournée : chaque lieu une fois, résultats au bon téléphone', async () => {
  const all = unique([andiol], [{ places: null }, { places: [brest] }, { places: [brest, andiol] }]); assert.equal(all.length, 2);
  let peak = 0, run = 0; await batches([1, 2, 3, 4, 5], 2, async x => { peak = Math.max(peak, ++run); await 0; run--; return x; }); assert.equal(peak, 2);
  const ok = { models: [] }, cold = { models: [], today: '2026-12-16', frost: { n: 3, total: 3, level: 'probable', value: -2, at: '2026-12-17T06:00' } }, by = new Map([[keyOf(andiol), ok], [keyOf(brest), cold]]);
  assert.equal(message([andiol], pickFor([andiol], by), {}), null); assert.match(message([brest], pickFor([brest], by), {}).body, /^Brest : gel probable/); assert.equal(message([brest], pickFor([brest], by), { 'x48p4_m4p5-frost': false }), null);
  assert.equal(pickFor([{ ...brest, lat: 1 }], by)[brest.id], null);
});
