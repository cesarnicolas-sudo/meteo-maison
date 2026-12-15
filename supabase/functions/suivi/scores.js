// Note chaque modèle : prévision faite la veille (API « previous runs » d'Open-Meteo) comparée aux relevés.
export const MODELS = ["meteofrance_seamless", "ecmwf_ifs025", "icon_seamless"];
const r1 = (n) => Math.round(n * 10) / 10;
const shift = (day, h) => new Date(Date.parse(day + "T00:00:00Z") + h * 36e5).toISOString().slice(0, 13);

/* Mêmes fenêtres que Météo-France (UTC) : mini de 18 h la veille à 18 h ; pluie de 6 h à 6 h le lendemain. */
export function window_(time, vals, day, h0, h1) {
  const a = shift(day, h0), b = shift(day, h1), out = [];
  for (let k = 0; k < time.length; k++) { const t = time[k].slice(0, 13); if (t > a && t <= b && typeof vals[k] === "number") out.push(vals[k]); }
  return out.length >= (h1 - h0) * .9 ? out : null;
}

export function scoreTemp(hourly, rows) {
  return MODELS.map((m) => {
    const v = hourly["temperature_2m_previous_day1_" + m] ?? []; let n = 0, err = 0, bias = 0, frost = 0, seen = 0, fa = 0;
    for (const r of rows) {
      const w = window_(hourly.time, v, r.day, -6, 18); if (!w) continue;
      const f = Math.min(...w), o = Number(r.tmin); n++; err += Math.abs(f - o); bias += f - o;
      if (o < 0) { frost++; if (f < 0) seen++; } else if (f < 0) fa++;
    }
    return { model: m, n, mae: n ? r1(err / n) : null, bias: n ? r1(bias / n) : null, frost, seen, falseAlarms: fa };
  });
}
export function scoreRain(hourly, rows) {
  return MODELS.map((m) => {
    const v = hourly["precipitation_previous_day1_" + m] ?? []; let n = 0, err = 0, f = 0, o = 0;
    for (const r of rows) {
      const w = window_(hourly.time, v, r.day, 6, 30); if (!w) continue;
      const s = w.reduce((a, b) => a + b, 0); n++; err += Math.abs(s - Number(r.rain)); f += s; o += Number(r.rain);
    }
    return { model: m, n, mae: n ? r1(err / n) : null, total: r1(f), observed: r1(o) };
  });
}
async function previous(st, variable) {
  const q = new URLSearchParams({ latitude: st.lat, longitude: st.lon, elevation: st.alt, timezone: "GMT", past_days: "35", forecast_days: "1", hourly: variable + "_previous_day1", models: MODELS.join(",") });
  const r = await fetch("https://previous-runs-api.open-meteo.com/v1/forecast?" + q, { signal: AbortSignal.timeout(20000) });
  const j = await r.json(); if (!r.ok || !j.hourly) throw new Error("prévisions passées : " + (j.reason ?? r.status));
  return j.hourly;
}
export async function scoreModels(temp, rain) {
  const lim = new Date(Date.now() - 33 * 864e5).toISOString().slice(0, 10);
  const t = temp.filter((r) => r.day >= lim), p = rain.filter((r) => r.day >= lim), out = {};
  if (t.length) out.temp = { station: t[0].name, models: scoreTemp(await previous(t[0], "temperature_2m"), t) };
  if (p.length) out.rain = { station: p[0].name, models: scoreRain(await previous(p[0], "precipitation"), p) };
  return out;
}
