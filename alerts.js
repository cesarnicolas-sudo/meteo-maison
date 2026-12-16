/* Logique partagée entre la page et le service worker : lieux, API, alertes. */
// Lieux réglés finement (stations de mesure, seuils) ; chaque téléphone choisit les siens, voir MES dans index.html
const BUILTIN = [
  { id: 'andiol', name: 'Saint-Andiol', short: 'St-Andiol', sub: 'Bouches-du-Rhône · 70 m', lat: 43.8336, lon: 4.9456, elev: null, gust: 80, rain: 30, dep: '13', deco: 'provence' },
  { id: 'bauzon', name: 'La Croix de Bauzon', short: 'Bauzon', sub: 'Ardèche · station 1 365 m', lat: 44.6294, lon: 4.0907, elev: 1365, gust: 90, rain: 80, dep: '07', deco: 'mountain' }
];
let PLACES = BUILTIN.slice(); // les deux lieux principaux de ce téléphone

/* <consensus> */
const MODELS = [
  { id: 'meteofrance_seamless', name: 'Météo-France' },
  { id: 'ecmwf_ifs025', name: 'Européen' },
  { id: 'icon_seamless', name: 'Allemand' }
];
const SNOW_MIN_CM = 0.5;
/* Nuit propice au gel : mini prévu bas, ciel dégagé et peu de vent dans les 6 h qui le précèdent. Vérifié sur 35 nuits à Eyragues (déc. 2026) : 3 gels sur 3, aucune fausse alerte. */
const RISK = { max: 2, cloud: 60, wind: 15 };

/* Croise les modèles : minimum des 24 prochaines heures et neige à venir.
   hourly : séries « variable_modele » ; now : « AAAA-MM-JJTHH » ; evening : neige comptée jusqu'à demain minuit (envoi du soir) au lieu de ce soir minuit ;
   lim : seuils du lieu, rafales en km/h et pluie en mm sur 24 h. */
function consensus(hourly, now, evening, lim = { gust: 80, rain: 30 }) {
  const T = (hourly && hourly.time) || [], i = T.findIndex(x => x.slice(0, 13) === now.slice(0, 13));
  if (i < 0) return null;
  const today = now.slice(0, 10), models = [];
  const until = evening ? new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) : today;
  for (const m of MODELS) {
    const t = hourly['temperature_2m_' + m.id] || [], s = hourly['snowfall_' + m.id] || [], cl = hourly['cloud_cover_' + m.id] || [], w = hourly['wind_speed_10m_' + m.id] || [];
    let min = null, at = null, ki = -1, n = 0, snow = 0, sn = 0, hours = 0;
    for (let k = i; k < Math.min(i + 24, T.length); k++) if (typeof t[k] === 'number') { n++; if (min === null || t[k] < min) { min = t[k]; at = T[k]; ki = k; } }
    for (let k = i; k < T.length; k++) if (T[k].slice(0, 10) <= until) { hours++; if (typeof s[k] === 'number') { sn++; snow += s[k]; } }
    if (n < 18) { min = null; at = null; }
    if (!hours || sn < hours * .75) snow = null;
    const mean = a => { const v = a.slice(Math.max(i, ki - 5), ki + 1).filter(x => typeof x === 'number'); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
    const sky = min === null ? null : mean(cl), wind = min === null ? null : mean(w);
    const risk = min !== null && min <= RISK.max && sky !== null && sky < RISK.cloud && wind !== null && wind < RISK.wind;
    const day = v => { const a = (hourly[v + '_' + m.id] || []).slice(i, i + 24); return a.filter(x => typeof x === 'number').length >= 18 ? a : null; };
    const g = day('wind_gusts_10m'), pr = day('precipitation'), wc = day('weather_code');
    const gust = g ? Math.max(...g.map(x => x || 0)) : null, rain = pr ? pr.reduce((x, y) => x + (y || 0), 0) : null, st = wc ? wc.findIndex(x => x >= 95) : -1;
    if (min !== null || snow !== null) models.push({ id: m.id, name: m.name, min, at, snow, risk, gust, gustAt: g ? T[i + g.indexOf(gust)] : null, rain, storm: wc ? +(st >= 0) : null, stormAt: st >= 0 ? T[i + st] : null });
  }
  if (!models.length) return null;
  const vote = (key, hit, when = 'at') => {
    const ok = models.filter(m => m[key] !== null), yes = ok.filter(hit).sort((a, b) => a[key] - b[key]);
    if (!yes.length) return null;
    const mid = yes[Math.floor((yes.length - 1) / 2)];
    return { n: yes.length, total: ok.length, level: ok.length < 2 ? 'prévu' : yes.length * 2 > ok.length ? 'probable' : 'possible', value: mid[key], at: mid[when] };
  };
  // Vent et grosses pluies : deux modèles au moins, pour éviter les fausses alertes (un an de prévisions relu). Orage : un seul suffit, les modèles le voient mal.
  const two = v => v && (v.total < 2 || v.n >= 2) ? v : null;
  const frost = vote('min', m => m.min < 0);
  return { models, today, evening: !!evening, frost, risk: frost ? null : vote('min', m => m.risk), snow: vote('snow', m => m.snow >= SNOW_MIN_CM),
    wind: two(vote('gust', m => m.gust >= lim.gust, 'gustAt')), rain: two(vote('rain', m => m.rain >= lim.rain)), storm: vote('storm', m => m.storm, 'stormAt') };
}
const fr1 = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
const voteText = v => v.total > 1 ? ` (${v.n} modèle${v.n > 1 ? 's' : ''} sur ${v.total})` : '';
const whenText = (c, at) => `${at.slice(0, 10) === c.today ? 'aujourd’hui' : 'demain'} vers ${parseInt(at.slice(11, 13), 10)} h`;
const frostText = c => `gel ${c.frost.level}, ${fr1(c.frost.value)} °C ${whenText(c, c.frost.at)}${voteText(c.frost)}`;
const riskText = c => `risque de gel, ${fr1(c.risk.value)} °C prévu ${whenText(c, c.risk.at)}, ciel dégagé et peu de vent`;
const snowText = c => `neige ${c.snow.level}, environ ${fr1(c.snow.value)} cm ${c.evening ? 'd’ici demain soir' : 'aujourd’hui'}${voteText(c.snow)}`;
const windText = c => `vent fort, rafales vers ${Math.round(c.wind.value / 5) * 5} km/h ${whenText(c, c.wind.at)}${voteText(c.wind)}`;
const rainText = c => `grosses pluies, environ ${Math.round(c.rain.value)} mm en 24 h${voteText(c.rain)}`;
const stormText = c => `risque d’orage ${whenText(c, c.storm.at)}${voteText(c.storm)}`;
/* </consensus> */

/* Meilleur modèle par lieu, d'après 32 jours comparés aux relevés (déc. 2026) ; sans mention : choix automatique d'Open-Meteo. */
const BEST = { andiol: 'meteofrance_seamless' };

function apiUrl(p, models) {
  const q = new URLSearchParams({
    latitude: p.lat, longitude: p.lon, timezone: p.tz || 'Europe/Paris',
    past_days: p.light ? 2 : 31, forecast_days: 8, wind_speed_unit: 'kmh',
    minutely_15: 'precipitation,snowfall', past_minutely_15: 4, forecast_minutely_15: 13,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    hourly: 'temperature_2m,precipitation,precipitation_probability,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,cloud_cover,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,sunrise,sunset,et0_fao_evapotranspiration'
  });
  if (models) q.set('models', models);
  if (p.elev) q.set('elevation', p.elev);
  return 'https://api.open-meteo.com/v1/forecast?' + q.toString();
}
function modelsUrl(p) {
  const q = new URLSearchParams({ latitude: p.lat, longitude: p.lon, timezone: p.tz || 'Europe/Paris', forecast_days: 3, hourly: 'temperature_2m,snowfall,cloud_cover,wind_speed_10m,wind_gusts_10m,precipitation,weather_code', wind_speed_unit: 'kmh', models: MODELS.map(m => m.id).join(',') });
  if (p.elev) q.set('elevation', p.elev);
  return 'https://api.open-meteo.com/v1/forecast?' + q.toString();
}

/* Téléchargement avec délai maximum et nouveaux essais */
async function getJson(url, tries = 3, ms = 10000) {
  let err;
  for (let k = 0; k < tries; k++) {
    if (k) await new Promise(r => setTimeout(r, 800 * k));
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(url, { cache: 'no-store', signal: ac.signal });
      if (!r.ok) { err = new Error('HTTP ' + r.status); if (r.status >= 400 && r.status < 500 && r.status !== 429) break; continue; }
      return await r.json();
    } catch (e) { err = e; } finally { clearTimeout(to); }
  }
  throw err;
}

/* Remplace les valeurs de base par celles du modèle choisi partout où il en fournit (il s'arrête vers 4 jours). */
function overlay(d, m) {
  const ok = v => v !== null && v !== undefined;
  for (const k in m.current || {}) if (ok(m.current[k]) && k !== 'time' && k !== 'interval') d.current[k] = m.current[k];
  for (const g of ['hourly', 'minutely_15', 'daily']) {
    if (!d[g] || !m[g]) continue;
    const at = new Map(m[g].time.map((t, i) => [t, i]));
    d[g].time.forEach((t, i) => {
      const j = at.get(t); if (j === undefined) return;
      for (const k in m[g]) if (k !== 'time' && d[g][k] && ok(m[g][k][j])) d[g][k][i] = m[g][k][j];
    });
  }
  return d;
}

/* Prévision d'un lieu. Seule la demande principale est indispensable : sans les autres, l'appli reste utilisable. */
async function fetchPlace(p) {
  const soft = u => getJson(u, 2).catch(() => null);
  const top = BEST[p.id] || (p.fr ? 'meteofrance_seamless' : null); // ailleurs en France : Météo-France d'abord
  const [d, best, models] = await Promise.all([getJson(apiUrl(p)).catch(() => null), top ? soft(apiUrl(p, top)) : null, soft(modelsUrl(p))]);
  if (!d || !d.current || !d.hourly || !d.daily) throw new Error('météo indisponible');
  if (best && best.current && best.hourly) { overlay(d, best); d.source = 'Météo-France'; }
  if (models && models.hourly) d.models = models.hourly;
  return d;
}

/* Index de l'heure en cours dans les séries horaires */
function hourIndex(d) {
  const t = d.current.time.slice(0, 13);
  const i = d.hourly.time.findIndex(x => x.slice(0, 13) === t);
  if (i >= 0) return i;
  let last = 0; d.hourly.time.forEach((x, k) => { if (x.slice(0, 13) <= t) last = k; });
  return last;
}

const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('fr-FR');

/* Renvoie les alertes actives pour un lieu. type: frost | snow | wind | rain | storm ; level: now | soon | risk | tomorrow */
function computeAlerts(p, d) {
  const out = [];
  const today = d.current.time.slice(0, 10);
  const t = d.current.temperature_2m;
  let c = d.models ? consensus(d.models, d.current.time, false, p) : null;
  if (!c) { const h = d.hourly, one = { time: h.time }; for (const v of ['temperature_2m', 'snowfall', 'cloud_cover', 'wind_speed_10m', 'wind_gusts_10m', 'precipitation', 'weather_code']) one[v + '_' + MODELS[0].id] = h[v]; c = consensus(one, d.current.time, false, p); }
  const cap = s => s[0].toUpperCase() + s.slice(1).replace(/ \(\d modèles? sur \d\)$/, ''); // le détail des modèles est dans la fiche du lieu
  if (t < 0) out.push({ type: 'frost', level: 'now', title: 'Gel à ' + p.name, body: 'Environ ' + fmt1(t) + ' °C en ce moment.' });
  else if (c && c.frost) out.push({ type: 'frost', level: 'soon', title: p.short, body: cap(frostText(c)) });
  else if (c && c.risk) out.push({ type: 'frost', level: 'risk', title: p.short, body: cap(riskText(c)) });
  if (c && c.snow) out.push({ type: 'snow', level: 'now', title: p.short, body: cap(snowText(c)) });
  if (c && c.wind) out.push({ type: 'wind', level: 'soon', title: p.short, body: cap(windText(c)) });
  if (c && c.rain) out.push({ type: 'rain', level: 'soon', title: p.short, body: cap(rainText(c)) });
  if (c && c.storm) out.push({ type: 'storm', level: 'soon', title: p.short, body: cap(stormText(c)) });
  const di = d.daily.time.indexOf(today);
  if (di >= 0 && d.daily.snowfall_sum[di + 1] >= SNOW_MIN_CM) out.push({ type: 'snow', level: 'tomorrow', title: 'Neige demain', body: fmt1(d.daily.snowfall_sum[di + 1]) + ' cm prévus' });
  return out;
}

/* Réglages des alertes (Cache API) */
async function prefsGet() {
  try { const c = await caches.open('meteo-state'); const r = await c.match('prefs'); return r ? await r.json() : {}; } catch (e) { return {}; }
}
async function prefsSet(o) {
  try { const c = await caches.open('meteo-state'); await c.put('prefs', new Response(JSON.stringify(o))); } catch (e) {}
}
