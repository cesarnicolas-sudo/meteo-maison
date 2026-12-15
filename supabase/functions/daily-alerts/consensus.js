// Copie exacte du bloc « consensus » de alerts.js (vérifiée par tests/consensus.test.mjs).
/* <consensus> */
const MODELS = [
  { id: 'meteofrance_seamless', name: 'Météo-France' },
  { id: 'ecmwf_ifs025', name: 'Européen' },
  { id: 'icon_seamless', name: 'Allemand' }
];
const SNOW_MIN_CM = 0.5;

/* Croise les modèles : minimum des 24 prochaines heures et neige du jour.
   hourly : séries « variable_modele » ; now : « AAAA-MM-JJTHH » ; wholeDay : neige depuis minuit au lieu de maintenant. */
function consensus(hourly, now, wholeDay) {
  const T = (hourly && hourly.time) || [], i = T.findIndex(x => x.slice(0, 13) === now.slice(0, 13));
  if (i < 0) return null;
  const today = now.slice(0, 10), models = [];
  for (const m of MODELS) {
    const t = hourly['temperature_2m_' + m.id] || [], s = hourly['snowfall_' + m.id] || [];
    let min = null, at = null, n = 0, snow = 0, sn = 0, hours = 0;
    for (let k = i; k < Math.min(i + 24, T.length); k++) if (typeof t[k] === 'number') { n++; if (min === null || t[k] < min) { min = t[k]; at = T[k]; } }
    for (let k = wholeDay ? 0 : i; k < T.length; k++) if (T[k].slice(0, 10) === today) { hours++; if (typeof s[k] === 'number') { sn++; snow += s[k]; } }
    if (n < 18) { min = null; at = null; }
    if (!hours || sn < hours * .75) snow = null;
    if (min !== null || snow !== null) models.push({ id: m.id, name: m.name, min, at, snow });
  }
  if (!models.length) return null;
  const vote = (key, hit) => {
    const ok = models.filter(m => m[key] !== null), yes = ok.filter(hit).sort((a, b) => a[key] - b[key]);
    if (!yes.length) return null;
    const mid = yes[Math.floor((yes.length - 1) / 2)];
    return { n: yes.length, total: ok.length, level: ok.length < 2 ? 'prévu' : yes.length * 2 > ok.length ? 'probable' : 'possible', value: mid[key], at: mid.at };
  };
  return { models, today, frost: vote('min', m => m.min < 0), snow: vote('snow', m => m.snow >= SNOW_MIN_CM) };
}
const fr1 = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
const voteText = v => v.total > 1 ? ` (${v.n} modèle${v.n > 1 ? 's' : ''} sur ${v.total})` : '';
function frostText(c) {
  const v = c.frost, h = parseInt(v.at.slice(11, 13), 10);
  return `gel ${v.level}, ${fr1(v.value)} °C ${v.at.slice(0, 10) === c.today ? 'aujourd’hui' : 'demain'} vers ${h} h${voteText(v)}`;
}
const snowText = c => `neige ${c.snow.level}, environ ${fr1(c.snow.value)} cm aujourd’hui${voteText(c.snow)}`;
/* </consensus> */
export { MODELS, SNOW_MIN_CM, consensus, frostText, snowText };
