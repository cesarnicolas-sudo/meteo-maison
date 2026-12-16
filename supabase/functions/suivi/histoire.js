// Cumuls mensuels de pluie (Météo-France, data.gouv.fr, sans clé) : lecture des fichiers et comparaisons.
const BASE = "https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MENS/";
export const recentUrl = (dep, y) => `${BASE}MENSQ_${dep}_latest-${y - 1}-${y}.csv.gz`;
export const oldUrl = (dep, y) => `${BASE}MENSQ_${dep}_previous-1950-${y - 2}.csv.gz`;

/* Garde les mois depuis « from » (AAAAMM) des postes voulus. days : nombre de jours mesurés dans le mois. */
export function parseMonths(text, wanted, from) {
  const eol = text.indexOf("\n"), head = text.slice(0, eol).trim().split(";").map((h) => h.trim());
  const [I, A, R, N] = ["NUM_POSTE", "AAAAMM", "RR", "NBRR"].map((c) => { const k = head.indexOf(c); if (k < 0) throw new Error("colonne absente : " + c); return k; });
  const out = [];
  for (let a = eol + 1; a < text.length;) {
    let b = text.indexOf("\n", a); if (b < 0) b = text.length;
    const f = text.slice(a, b).split(";", Math.max(I, A, R, N) + 1); a = b + 1;
    const id = (f[I] ?? "").trim().padStart(8, "0"), m = (f[A] ?? "").trim(), rr = (f[R] ?? "").trim(), n = Number((f[N] ?? "").trim());
    if (!wanted.has(id) || m < from || rr === "" || !Number.isFinite(Number(rr))) continue;
    out.push({ station_id: id, month: `${m.slice(0, 4)}-${m.slice(4, 6)}`, rain: Number(rr), days: n || 0 });
  }
  return out;
}
export async function downloadMonths(url, wanted, from) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`cumuls mensuels : HTTP ${r.status}`);
  return parseMonths(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text(), wanted, from);
}

const r1 = (n) => Math.round(n * 10) / 10;
const add = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const len = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
/* Compare les 12 derniers mois complets et le mois en cours (now : AAAA-MM) à la moyenne du poste et à l'année d'avant. null si moins de 10 ans. */
export function compare(rows, now) {
  const by = new Map(rows.filter((r) => Number(r.days) >= len(r.month) - 2 || r.month === now).map((r) => [r.month, r]));
  const val = (m) => by.has(m) ? Number(by.get(m).rain) : null;
  const y1 = +now.slice(0, 4) - 1, avg = {}, years = new Set();
  for (let k = 1; k <= 12; k++) {
    const mm = String(k).padStart(2, "0"), v = [];
    for (const [m, r] of by) if (m.slice(5) === mm && +m.slice(0, 4) <= y1) { v.push(Number(r.rain)); years.add(m.slice(0, 4)); }
    if (v.length < 10) return null;
    avg[mm] = r1(v.reduce((a, b) => a + b, 0) / v.length);
  }
  const months = [];
  for (let k = -12; k <= 0; k++) { const m = add(now, k); months.push({ month: m, rain: val(m), avg: avg[m.slice(5)], last: val(add(m, -12)), days: by.has(m) ? Number(by.get(m).days) : 0 }); }
  const full = months.slice(0, 12), sum = (key, list) => list.every((x) => x[key] !== null) ? r1(list.reduce((a, x) => a + x[key], 0)) : null;
  const ys = [...years].sort();
  return { from: ys[0], to: ys.at(-1), months, year: { rain: sum("rain", full), avg: sum("avg", full), last: sum("last", full) } };
}
