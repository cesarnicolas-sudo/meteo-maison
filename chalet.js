/* Fiche « Je monte au chalet » : neige, limite pluie-neige, verglas et créneaux pour monter à La Croix de Bauzon. Calculs sans affichage, testés par tests/chalet.test.mjs. */
const CHALET = (() => {
  const MODELS = ['meteofrance_seamless', 'ecmwf_ifs025', 'icon_seamless'], ALT = 1365;
  const VARS = 'temperature_2m,precipitation,snowfall,weather_code,wind_gusts_10m,snow_depth,freezing_level_height';
  const num = v => typeof v === 'number';
  const url = p => 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: p.lat, longitude: p.lon, elevation: p.elev, timezone: 'Europe/Paris', past_days: 1, forecast_days: 7, wind_speed_unit: 'kmh', hourly: VARS, models: MODELS.join(',') });
  const median = a => { const s = a.filter(num).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

  /* Neige cumulée sur [a, b[ : médiane et fourchette des modèles qui couvrent la période */
  function snow(h, a, b) {
    const v = [];
    for (const m of MODELS) { const s = (h['snowfall_' + m] || []).slice(a, b).filter(num); if (s.length >= (b - a) * .9) v.push(s.reduce((x, y) => x + y, 0)); }
    return v.length ? { mid: median(v), lo: Math.min(...v), hi: Math.max(...v), n: v.length } : null;
  }

  /* Un modèle, une demi-journée : 0 tranquille, 1 prudence, 2 déconseillé. null si le modèle ne va pas jusque-là. */
  function rate(h, m, a, b) {
    const g = (v, from = a) => (h[v + '_' + m] || []).slice(Math.max(0, from), b).filter(num);
    const t = g('temperature_2m'); if (t.length < b - a) return null;
    const why = [], sum = x => x.reduce((p, q) => p + q, 0), codes = g('weather_code'), tmin = Math.min(...t);
    const sn = sum(g('snowfall')), wet = sum(g('precipitation', a - 12)), gust = Math.max(0, ...g('wind_gusts_10m')), depth = Math.max(0, ...g('snow_depth'));
    let lvl = 0; const add = (l, k) => { lvl = Math.max(lvl, l); why.push(k); };
    if (codes.some(c => [56, 57, 66, 67].includes(c))) add(2, 'pluie verglaçante');
    if (sn >= 3) add(2, 'neige'); else if (sn >= .5) add(1, 'neige');
    // Route mouillée (pluie ou neige depuis 12 h) ou neige au sol, et température proche de 0
    if ((tmin <= 1 && wet >= .3) || (tmin < 0 && depth >= .01)) add(1, 'verglas');
    if (gust >= 90) add(2, 'vent violent'); else if (gust >= 70) add(1, 'fortes rafales');
    if (codes.filter(c => c === 45 || c === 48).length >= 2) add(1, 'brouillard');
    return { lvl, why, sn, tmin };
  }
  function slot(h, a, b) {
    const r = MODELS.map(m => rate(h, m, a, b)).filter(Boolean); if (!r.length) return null;
    const lv = r.map(x => x.lvl).sort((x, y) => x - y), count = {};
    r.forEach(x => x.why.forEach(w => count[w] = (count[w] || 0) + 1));
    const why = Object.keys(count).filter(w => count[w] * 2 >= r.length);
    const maybe = Object.keys(count).filter(w => !why.includes(w));
    // Niveau de la majorité ; à égalité, le plus prudent
    return { lvl: lv[Math.floor(lv.length / 2)], why, maybe, n: r.length, snow: median(r.map(x => x.sn)), tmin: median(r.map(x => x.tmin)) };
  }

  function build(h, now) {
    const T = (h && h.time) || [], i = T.findIndex(x => x.slice(0, 13) === now.slice(0, 13)); if (i < 0) return null;
    const days = [...new Set(T.map(t => t.slice(0, 10)))].filter(d => d >= now.slice(0, 10)), slots = [];
    for (const day of days) for (const [part, h0, h1] of [['matin', 7, 12], ['après-midi', 12, 18]]) {
      const a = T.indexOf(`${day}T${String(h0).padStart(2, '0')}:00`), b = a + h1 - h0;
      if (a < 0 || b > T.length || b - 1 <= i) continue; // plage terminée ou presque
      const s = slot(h, Math.max(a, i), b); if (s) slots.push({ day, part, ...s });
    }
    const low = Math.min(...slots.map(s => s.lvl)), best = slots.length && low < 2 ? slots.find(s => s.lvl === low) : null;
    // Limite pluie-neige : environ 300 m sous l'isotherme 0 °C, aux heures où il tombe quelque chose (seul le modèle allemand la donne)
    const fz = h.freezing_level_height_icon_seamless || [], pr = h.precipitation_icon_seamless || []; let line = null;
    for (let k = i; k < Math.min(i + 48, T.length); k++) if (num(fz[k]) && pr[k] >= .1) { const z = Math.max(0, Math.round((fz[k] - 300) / 100) * 100); if (!line || z < line.alt) line = { alt: z, at: T[k] }; }
    const dep = MODELS.map(m => (h['snow_depth_' + m] || [])[i]).filter(num).map(x => x * 100);
    return { slots, best, line, lineKnown: fz.slice(i, i + 48).some(num), snow48: snow(h, i, i + 48), snowAll: snow(h, i, T.length), depth: dep.length ? { lo: Math.min(...dep), hi: Math.max(...dep) } : null };
  }
  return { url, build, slot, ALT };
})();
