/* Logique partagée entre la page et le service worker : lieux, API, alertes. */
const PLACES = [
  { id: 'andiol', name: 'Saint-Andiol', short: 'St-Andiol', sub: 'Bouches-du-Rhône · 70 m', lat: 43.8336, lon: 4.9456, elev: null, deco: 'provence' },
  { id: 'bauzon', name: 'La Croix de Bauzon', short: 'Bauzon', sub: 'Ardèche · station 1 365 m', lat: 44.6294, lon: 4.0907, elev: 1365, deco: 'mountain' }
];

function apiUrl(p) {
  const q = new URLSearchParams({
    latitude: p.lat, longitude: p.lon, timezone: 'Europe/Paris',
    past_days: 31, forecast_days: 8, wind_speed_unit: 'kmh',
    minutely_15: 'precipitation,snowfall', past_minutely_15: 4, forecast_minutely_15: 13,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m,wind_direction_10m',
    hourly: 'temperature_2m,precipitation,precipitation_probability,snowfall,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,sunrise,sunset'
  });
  if (p.elev) q.set('elevation', p.elev);
  return 'https://api.open-meteo.com/v1/forecast?' + q.toString();
}

async function fetchPlace(p) {
  const r = await fetch(apiUrl(p), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/* Index de l'heure en cours dans les séries horaires */
function hourIndex(d) {
  const t = d.current.time.slice(0, 13);
  const i = d.hourly.time.findIndex(x => x.slice(0, 13) === t);
  return i < 0 ? 0 : i;
}

const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('fr-FR');

/* Renvoie les alertes actives pour un lieu. type: frost | snow ; level: now | soon */
function computeAlerts(p, d) {
  const out = [];
  const today = d.current.time.slice(0, 10);
  const i = hourIndex(d);
  const t = d.current.temperature_2m;
  if (t < 0) {
    out.push({ type: 'frost', level: 'now', key: p.id + '-frost-' + today, title: 'Gel à ' + p.name, body: 'Il fait ' + fmt1(t) + ' °C en ce moment.' });
  } else {
    let min = Infinity, at = null;
    for (let k = i; k < Math.min(i + 24, d.hourly.time.length); k++) {
      if (d.hourly.temperature_2m[k] < min) { min = d.hourly.temperature_2m[k]; at = d.hourly.time[k]; }
    }
    if (min < 0) out.push({ type: 'frost', level: 'soon', key: p.id + '-frostsoon-' + today, title: 'Gel prévu à ' + p.name, body: 'Jusqu’à ' + fmt1(min) + ' °C vers ' + parseInt(at.slice(11, 13), 10) + ' h.' });
  }
  let snow = 0;
  for (let k = i; k < d.hourly.time.length && d.hourly.time[k].slice(0, 10) === today; k++) snow += d.hourly.snowfall[k] || 0;
  if (snow > 0.05) out.push({ type: 'snow', level: 'now', key: p.id + '-snow-' + today, title: 'Neige aujourd’hui à ' + p.name, body: 'Environ ' + fmt1(snow) + ' cm attendus d’ici ce soir.' });
  const di = d.daily.time.indexOf(today);
  if (di >= 0 && d.daily.snowfall_sum[di + 1] > 0.05) out.push({ type: 'snow', level: 'tomorrow', key: '', title: 'Neige demain', body: fmt1(d.daily.snowfall_sum[di + 1]) + ' cm prévus' });
  return out;
}

/* Mémoire des notifications déjà envoyées (Cache API : dispo page + service worker) */
async function sentGet() {
  try { const c = await caches.open('meteo-state'); const r = await c.match('sent'); return r ? await r.json() : {}; } catch (e) { return {}; }
}
async function sentSet(o) {
  try { const c = await caches.open('meteo-state'); await c.put('sent', new Response(JSON.stringify(o))); } catch (e) {}
}
async function prefsGet() {
  try { const c = await caches.open('meteo-state'); const r = await c.match('prefs'); return r ? await r.json() : {}; } catch (e) { return {}; }
}
async function prefsSet(o) {
  try { const c = await caches.open('meteo-state'); await c.put('prefs', new Response(JSON.stringify(o))); } catch (e) {}
}

/* Envoie les notifications nouvelles (une par type, par lieu et par jour) */
async function notifyAlerts(reg, alertsByPlace) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return 0;
  const prefs = await prefsGet();
  const sent = await sentGet();
  let n = 0;
  for (const [pid, list] of Object.entries(alertsByPlace)) {
    for (const a of list) {
      if (!a.key || sent[a.key]) continue;
      if (prefs[pid + '-' + a.type] === false) continue;
      await reg.showNotification(a.title, { body: a.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: a.key, data: { url: './#meteo' } });
      sent[a.key] = Date.now(); n++;
    }
  }
  const limit = Date.now() - 4 * 864e5;
  for (const k in sent) if (sent[k] < limit) delete sent[k];
  await sentSet(sent);
  return n;
}
