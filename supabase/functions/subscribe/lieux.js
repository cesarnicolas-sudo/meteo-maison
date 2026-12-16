// Contrôle de ce qu'un téléphone envoie : au plus deux lieux et leurs réglages. Testé par tests/inscription.test.mjs.
const ID = /^[a-z0-9_]{1,30}$/;
const num = (v, a, b) => typeof v === "number" && Number.isFinite(v) && v >= a && v <= b;

/* Lieux valides, ou null si rien d'exploitable (ancienne version de l'appli : Saint-Andiol et Bauzon par défaut) */
export function cleanPlaces(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const p of list.slice(0, 2)) {
    const name = String(p?.name ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
    if (!ID.test(p?.id) || !name || !num(p.lat, -90, 90) || !num(p.lon, -180, 180) || out.some((x) => x.id === p.id)) continue;
    out.push({ id: p.id, name, lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4, elev: num(p.elev, 1, 5000) ? p.elev : null,
      gust: num(p.gust, 50, 200) ? p.gust : 80, rain: num(p.rain, 10, 300) ? p.rain : 50, dep: /^(\d{2,3}|2[AB])$/.test(p.dep) ? p.dep : null });
  }
  return out.length ? out : null;
}
export function cleanPrefs(prefs) {
  const out = {};
  for (const [k, v] of Object.entries(prefs ?? {}).slice(0, 80)) if (/^[a-z0-9_]{1,30}-(frost|snow|wind|rain|storm|vigi)$/.test(k)) out[k] = v === true;
  return out;
}
