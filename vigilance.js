/* Vigilance Météo-France par département, relayée sans clé par Opendatasoft. Même fichier sur le serveur (à la ligne « export » près), vérifié par tests/vigilance.test.mjs. */
/* <vigilance> */
const VIGI = (() => {
  const API = 'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/weatherref-france-vigilance-meteo-departement/records?';
  const NAMES = { 2: 'jaune', 3: 'orange', 4: 'rouge' }, OLD = 16 * 36e5; // Météo-France publie au moins deux fois par jour (6 h et 16 h)
  const PH = { 'pluie': 'pluie-inondation', 'vent': 'vent violent', 'neige / verglas': 'neige-verglas', 'vagues submersion': 'vagues-submersion' };
  // Le littoral d'un département a son propre code : « 2910 » pour le 29 (vagues-submersion)
  const urls = deps => [
    API + new URLSearchParams({ where: `color_id>1 and domain_id in (${deps.filter(d => /^[0-9AB]{2,3}$/.test(d)).flatMap(d => [d, d + '10']).map(d => `"${d}"`).join(',')})`, select: 'domain_id,phenomenon,color_id,begin_time,end_time', limit: '100' }),
    API + new URLSearchParams({ select: 'max(product_datetime) as at', limit: '1' })
  ];
  /* Regroupe par département et phénomène ce qui n'est pas terminé. null si la publication est absente ou trop ancienne : ne jamais conclure « rien à signaler ». */
  function read(list, stamp, now) {
    const at = Date.parse(stamp && stamp.results && stamp.results[0] && stamp.results[0].at);
    if (!list || !Array.isArray(list.results) || !at || now - at > OLD) return null;
    const deps = {};
    for (const r of list.results) {
      const dep = String(r.domain_id).replace(/^(..)10$/, '$1'), b = Date.parse(r.begin_time), e = Date.parse(r.end_time), lv = r.color_id;
      if (!NAMES[lv] || !(e > now)) continue;
      const a = deps[dep] = deps[dep] || [], x = a.find(y => y.ph === r.phenomenon);
      if (!x) a.push({ ph: r.phenomenon, level: lv, begin: b, end: e });
      else if (lv > x.level) Object.assign(x, { level: lv, begin: b, end: e });
      else if (lv === x.level) { x.begin = Math.min(x.begin, b); x.end = Math.max(x.end, e); }
    }
    for (const d in deps) deps[d].sort((x, y) => y.level - x.level || x.begin - y.begin);
    return { at, deps };
  }
  const part = (t, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...o }).format(t);
  const dayOf = t => part(t, { year: 'numeric', month: '2-digit', day: '2-digit' });
  function when(v, now) {
    const h = t => +part(t, { hour: '2-digit', hour12: false }).replace(/\D/g, '') % 24, day = t => dayOf(t) === dayOf(now) ? 'aujourd’hui' : 'demain';
    const to = h(v.end) === 0 ? 'minuit' : h(v.end) + ' h', last = day(v.end - 1);
    if (v.begin <= now) return `en cours, jusqu’à ${last === 'demain' ? 'demain ' : ''}${to}`;
    return `${day(v.begin)} de ${h(v.begin) === 0 ? 'minuit' : h(v.begin) + ' h'} à ${last !== day(v.begin) ? last + ' ' : ''}${to}`;
  }
  const text = (v, now) => `vigilance ${NAMES[v.level]} ${PH[v.ph] || v.ph}, ${when(v, now)}`;
  return { urls, read, text, NAMES, PH };
})();
/* </vigilance> */
