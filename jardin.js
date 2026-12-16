/* « Faut-il arroser ? » : bilan d'eau du potager à Saint-Andiol. Calculs sans affichage, testés par tests/jardin.test.mjs.
   Le sol est vu comme un réservoir : la pluie et l'arrosage le remplissent, l'évaporation (ET0) le vide. 1 mm = 1 litre par m². */
const JARDIN = (() => {
  const TANK = 40;   // eau utile sur 30 à 40 cm de terre de potager
  const KC = 0.8;    // part de l'évaporation de référence consommée par un potager moyen
  const DRY = 18;    // manque à partir duquel on arrose
  const TINY = 2;    // en dessous, la pluie mouille la surface sans atteindre les racines
  const num = v => typeof v === 'number' && isFinite(v) ? v : null;

  /* days : [{day, rain, et0, tmin}] sans trou, du plus ancien au plus lointain ; today : AAAA-MM-JJ ; watered : jours arrosés sur ce téléphone */
  function plan(days, today, watered) {
    const w = new Set(watered || []), i = days.findIndex(d => d.day === today);
    if (i < 10) return null;
    if (days.slice(0, i + 1).filter(d => num(d.et0) === null || num(d.rain) === null).length > 3) return null;
    let miss = TANK / 2; const trace = [];
    const step = (m, d) => {
      const r = num(d.rain) || 0, e = (num(d.et0) || 0) * KC;
      m = Math.min(TANK, Math.max(0, m - (r >= TINY ? r : 0) + e));
      return w.has(d.day) ? 0 : m;
    };
    days.forEach((d, k) => { miss = step(miss, d); trace.push({ day: d.day, miss }); });
    const now = trace[i].miss, next = days.slice(i + 1, i + 4), rain3 = next.reduce((s, d) => s + (num(d.rain) || 0), 0);
    const cold = days.slice(i, i + 2).some(d => num(d.tmin) !== null && d.tmin <= 1);
    const rain30 = days.slice(Math.max(0, i - 29), i + 1).reduce((s, d) => s + (num(d.rain) || 0), 0), et30 = days.slice(Math.max(0, i - 29), i + 1).reduce((s, d) => s + (num(d.et0) || 0), 0);
    const later = trace.slice(i + 1).find(t => t.miss >= DRY);
    let state;
    if (w.has(today)) state = 'done';
    else if (now >= DRY) state = rain3 >= now * .7 ? 'wait' : cold ? 'cold' : 'water';
    else state = 'ok';
    return { state, miss: now, level: Math.round((1 - now / TANK) * 100), liters: Math.round(now / 5) * 5, rain3, rain30, et30, next: state === 'ok' || state === 'done' ? (later ? later.day : null) : null, last: days[days.length - 1].day, cold };
  }
  return { plan, TANK, DRY };
})();
