import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({ URLSearchParams });
vm.runInContext(fs.readFileSync(new URL('../chalet.js', import.meta.url), 'utf8') + ';globalThis.C=CHALET', ctx); const { build, url } = ctx.C;
const MM = ['meteofrance_seamless', 'ecmwf_ifs025', 'icon_seamless'];
const time = Array.from({ length: 192 }, (_, k) => new Date(Date.UTC(2026, 11, 15, k)).toISOString().slice(0, 16));
const BASE = { temperature_2m: 5, precipitation: 0, snowfall: 0, weather_code: 1, wind_gusts_10m: 20, snow_depth: 0, freezing_level_height: 2500 };
// now = 16/12 18 h ; k = 24*jour + heure depuis le 15/12
const mk = (set = {}) => { const h = { time }; for (const m of MM) for (const v in BASE) h[v + '_' + m] = time.map((_, k) => set[v] ? set[v](k, m) ?? BASE[v] : BASE[v]); return h; };
const B = s => build(mk(s), '2026-12-16T18:30'), at = (r, d, p) => r.slots.find(s => s.day === d && s.part === p);
test('temps calme : demain matin', () => { const r = B(); assert.equal(r.slots.length, 12); assert.equal(r.best.day, '2026-12-17'); assert.equal(r.best.part, 'matin'); assert.equal(r.line, null); assert.equal(r.snow48.mid, 0); });
test('neige forte demain : à éviter, créneau suivant', () => { const r = B({ snowfall: k => k >= 55 && k < 66 ? 1 : 0 }); assert.equal(at(r, '2026-12-17', 'matin').lvl, 2); assert.equal(r.best.day, '2026-12-18'); assert.equal(r.snow48.mid, 11); });
test('verglas : route mouillée puis froid ; froid sec = tranquille', () => {
  const r = B({ precipitation: k => k === 52 ? 2 : 0, temperature_2m: k => k >= 54 && k < 58 ? -1 : 5 }); assert.deepEqual([...at(r, '2026-12-17', 'matin').why], ['verglas']);
  assert.equal(at(B({ temperature_2m: () => -3 }), '2026-12-17', 'matin').lvl, 0);
});
test('un seul modèle pessimiste ne bloque pas ; le désaccord est signalé', () => { const s = at(B({ snowfall: (k, m) => m === MM[0] && k === 56 ? 5 : 0 }), '2026-12-17', 'matin'); assert.equal(s.lvl, 0); assert.deepEqual([...s.maybe], ['neige']); });
test('Météo-France s’arrête à 4 jours : deux modèles, le plus prudent gagne', () => { const s = at(B({ temperature_2m: (k, m) => m === MM[0] && k > 100 ? null : 5 }), '2026-12-21', 'matin'); assert.ok(s); });
test('limite pluie-neige au plus bas des heures humides', () => { const r = B({ precipitation: k => k === 60 || k === 62 ? 1 : 0, freezing_level_height: k => k === 62 ? 1500 : k === 70 ? 500 : 2500 }); assert.equal(r.line.alt, 1200); assert.equal(r.line.at, '2026-12-17T14:00'); });
test('tout mauvais : aucun créneau ; heure absente : rien', () => { assert.equal(B({ wind_gusts_10m: () => 100 }).best, null); assert.equal(build(mk(), '2027-02-01T10:00'), null); assert.match(url({ lat: 1, lon: 2, elev: 3 }), /elevation=3/); });
