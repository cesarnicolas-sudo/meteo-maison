import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ctx = vm.createContext({ Intl }); vm.runInContext(fs.readFileSync(new URL('../lieux.js', import.meta.url), 'utf8') + ';globalThis.L=LIEUX', ctx); const { make, merge, search, near, tune, pack, unpack, joint } = ctx.L;
const com = (nom, lat, lon, dep = 'Savoie', cp = '73000') => ({ nom, centre: { coordinates: [lon, lat] }, departement: { nom: dep }, codesPostaux: [cp] });
const geo = (name, latitude, longitude, country_code = 'FR', elevation = 100, admin2 = 'Savoie') => ({ name, latitude, longitude, country_code, elevation, admin1: 'Région', admin2 });
const names = a => [...a.map(p => p.name)];
test('station exacte avant les communes approchantes', () => assert.deepEqual(names(merge([com('Valence', 44.9, 4.9)], [geo('Val Thorens', 45.3, 6.58, 'FR', 2333)], 'val thorens')), ['Val Thorens', 'Valence']));
test('commune trouvée deux fois : une seule ligne, avec l’altitude', () => { const r = merge([com('Saint-Étienne', 45.42, 4.37)], [geo('Saint-Étienne', 45.43, 4.39, 'FR', 1200)], 'saint etienne'); assert.equal(r.length, 1); assert.equal(r[0].deco, 'mountain'); assert.equal(r[0].sub, 'Savoie · 73000'); });
test('étranger : nom exact, ou rien en France', () => { assert.deepEqual(names(merge([com('Marseille', 43.3, 5.4)], [geo('Marse', 45, 7, 'IT')], 'marsei')), ['Marseille']); const r = merge([], [geo('Athènes', 37.98, 23.72, 'GR')], 'athenes'); assert.equal(r[0].area, 'Région, Grèce'); assert.equal(r[0].tz, 'auto'); });
test('identifiant stable et sans caractère gênant', () => { assert.match(make({ name: 'Brest', lat: 48.4085, lon: -4.4996, fr: true }).id, /^[a-z0-9_]+$/); assert.notEqual(make({ name: 'a', lat: 1, lon: -2 }).id, make({ name: 'a', lat: 1, lon: 2 }).id); });
test('recherche : code postal, chiffres incomplets, panne', async () => {
  const seen = []; const r = await search('29200', async u => { seen.push(u); return [com('Brest', 48.4, -4.5)]; }); assert.equal(seen.length, 1); assert.match(seen[0], /codePostal=29200/); assert.equal(r[0].name, 'Brest');
  assert.equal((await search('292', async () => [])).length, 0); await assert.rejects(search('brest', async () => { throw 0; }));
  assert.equal((await search('brest', async u => { if (u.includes('open-meteo')) throw 0; return [com('Brest', 48.4, -4.5)]; })).length, 1);
});
test('ma position', async () => { assert.equal((await near(48.39, -4.49, async () => [{ nom: 'Brest', departement: { nom: 'Finistère' } }])).name, 'Brest'); const s = await near(37, 23, async () => []); assert.equal(s.name, 'Ma position'); assert.equal(s.fr, false); });
const B = [{ id: 'andiol', name: 'Saint-Andiol', lat: 43.8336, lon: 4.9456 }, { id: 'bauzon', name: 'La Croix de Bauzon', lat: 44.6294, lon: 4.0907 }];
test('lieux réglés finement retrouvés par la recherche', () => {
  assert.equal(tune(merge([com('Saint-Andiol', 43.83, 4.94)], [], 'saint andiol'), B, 'saint andiol')[0].id, 'andiol');
  assert.equal(tune([], B, 'bauzon')[0].id, 'bauzon'); assert.equal(tune([], B, 'La Croix de Bau')[0].id, 'bauzon'); assert.equal(tune([], B, 'croix').length, 1); assert.equal(tune([], B, 'lac').length, 0); assert.equal(tune([], B, '').length, 0);
});
test('liste gardée : aller-retour, doublons et données cassées', () => {
  const p = make({ name: 'Brest', lat: 48.4, lon: -4.5, fr: true, dep: '29' }), s = JSON.parse(JSON.stringify(pack([B[1], p])));
  assert.deepEqual(s[0], { id: 'bauzon' }); const u = unpack(s, B); assert.equal(u[0], B[1]); assert.equal(u[1].dep, '29');
  assert.equal(unpack([{ id: 'andiol' }, { id: 'andiol' }, null, { id: 'inconnu' }, 5], B).length, 1); assert.equal(unpack('x', B).length, 0);
});
test('même carte radar seulement si les deux lieux sont proches', () => { assert.equal(joint(B), true); assert.equal(joint([B[0], { lat: 48.4, lon: -4.5 }]), false); assert.equal(joint([B[0]]), false); });
