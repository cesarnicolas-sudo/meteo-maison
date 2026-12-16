/* Recherche de lieux : communes de France (geo.api.gouv.fr) et autres lieux (Open-Meteo), sans clé. Calculs testés par tests/lieux.test.mjs. */
const LIEUX = (() => {
  const MAX = 10, r3 = x => Math.round(x * 1000) / 1000;
  const COUNTRY = c => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(c); } catch (e) { return c; } };
  /* Un lieu tel que l'appli l'utilise ; seuils d'alerte un peu plus hauts en altitude */
  function make(o) {
    const lat = r3(o.lat), lon = r3(o.lon), high = (o.alt || 0) >= 1000;
    return { id: `x${lat}_${lon}`.replace(/[.-]/g, m => m === '-' ? 'm' : 'p'), name: o.name, short: o.name.length > 16 ? o.name.slice(0, 15) + '…' : o.name, area: o.area || '', sub: o.area || '', lat, lon, elev: null,
      gust: high ? 90 : 80, rain: high ? 80 : 50, deco: (o.alt || 0) >= 600 ? 'mountain' : 'plain', fav: true, fr: !!o.fr, dep: o.dep || null, tz: o.fr ? 'Europe/Paris' : 'auto' };
  }
  const key = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const same = (a, b) => Math.abs(a.lat - b.lat) < .15 && Math.abs(a.lon - b.lon) < .2 && (key(a.name).includes(key(b.name)) || key(b.name).includes(key(a.name)));
  const fromCommune = c => make({ name: c.nom, area: [c.departement && c.departement.nom, c.codesPostaux && c.codesPostaux[0]].filter(Boolean).join(' · '), lat: c.centre.coordinates[1], lon: c.centre.coordinates[0], fr: true, dep: c.departement && c.departement.code });
  const fromGeo = g => make({ name: g.name, area: g.country_code === 'FR' ? g.admin2 || g.admin1 || 'France' : [g.admin1 !== g.name && g.admin1, COUNTRY(g.country_code)].filter(Boolean).join(', '), lat: g.latitude, lon: g.longitude, alt: g.elevation, fr: g.country_code === 'FR' });

  /* Communes d'abord, puis lieux-dits et stations de France, puis l'étranger. L'altitude vient d'Open-Meteo quand les deux se recoupent. */
  function merge(communes, geo, q) {
    const out = [], G = (geo || []).map(g => ({ p: fromGeo(g), exact: key(g.name) === key(q) }));
    for (const c of communes || []) {
      if (!c.centre) continue;
      const p = fromCommune(c), twin = G.find(g => g.p.fr && same(g.p, p));
      if (twin) { p.deco = twin.p.deco; p.gust = twin.p.gust; p.rain = twin.p.rain; }
      out.push(p);
    }
    const rest = G.filter(g => !out.some(p => p.fr === g.p.fr && same(p, g.p)));
    const fr = rest.filter(g => g.p.fr), ab = rest.filter(g => !g.p.fr && (g.exact || !out.length && !fr.length));
    // Un lieu-dit qui porte exactement le nom cherché passe avant les communes au nom approchant
    const top = fr.filter(g => g.exact && !out.some(p => key(p.name) === key(q)));
    return [...top.map(g => g.p), ...out, ...fr.filter(g => !top.includes(g)).map(g => g.p), ...ab.slice(0, 3).map(g => g.p)].filter((p, k, a) => a.findIndex(x => x.id === p.id) === k).slice(0, 8);
  }
  /* Remplace un résultat par le lieu réglé finement quand c'est le même, et propose la station de Bauzon, absente des annuaires */
  function tune(list, builtin, q) {
    const [andiol, bauzon] = builtin, out = list.map(p => key(p.name) === 'saint andiol' && same(p, andiol) ? andiol : p), k = key(q);
    return k.length >= 4 && ('la croix de bauzon'.includes(k) || 'station de bauzon'.includes(k) || k.includes('bauzon') || k === 'la souche') ? [bauzon, ...out] : out;
  }
  /* Liste gardée sur le téléphone ; les deux premiers lieux ont une grande carte, les suivants une ligne (moins de données) */
  const pack = list => list.map(p => p.fav ? { ...p, light: undefined } : { id: p.id });
  function unpack(saved, builtin) {
    return (Array.isArray(saved) ? saved : []).map(p => p && (builtin.find(b => b.id === p.id) || (p.fav && typeof p.lat === 'number' ? p : null))).filter((p, k, a) => p && a.findIndex(x => x && x.id === p.id) === k).slice(0, MAX);
  }
  /* Deux lieux assez proches tiennent sur une même carte radar */
  const joint = a => a.length === 2 && Math.abs(a[0].lat - a[1].lat) <= 2.2 && Math.abs(a[0].lon - a[1].lon) <= 3;
  const F = 'fields=nom,centre,departement,codesPostaux';
  async function search(q, get) {
    q = q.trim(); const cp = /^\d{5}$/.test(q);
    if (/^\d*$/.test(q) && !cp) return [];
    const soft = u => get(u).then(x => x, () => null);
    const [a, b] = await Promise.all([soft(`https://geo.api.gouv.fr/communes?${cp ? 'codePostal' : 'nom'}=${encodeURIComponent(q)}&${F}&boost=population&limit=5`), cp ? { results: [] } : soft(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=fr&format=json`)]);
    if (!a && !b) throw new Error('recherche indisponible');
    return merge(Array.isArray(a) ? a : [], b && b.results, q);
  }
  /* Commune où se trouve le téléphone ; à l'étranger ou en mer : « Ma position » */
  async function near(lat, lon, get) {
    const c = await get(`https://geo.api.gouv.fr/communes?lat=${r3(lat)}&lon=${r3(lon)}&fields=nom,departement`).catch(() => null);
    const x = Array.isArray(c) && c[0];
    return make({ name: x ? x.nom : 'Ma position', area: x && x.departement ? x.departement.nom : '', lat, lon, fr: !!x, dep: x && x.departement && x.departement.code });
  }
  /* Code du département d'un lieu-dit, pour la vigilance */
  const depOf = (p, get) => near(p.lat, p.lon, get).then(x => x.dep);
  return { MAX, make, merge, search, near, depOf, tune, pack, unpack, joint };
})();
