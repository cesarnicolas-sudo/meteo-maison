// Copie exacte du bloc « consensus » de alerts.js (vérifiée par tests/consensus.test.mjs).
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
export { MODELS, SNOW_MIN_CM, consensus, frostText, rainText, riskText, snowText, stormText, windText };
