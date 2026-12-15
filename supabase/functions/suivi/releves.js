// Lecture des relevés quotidiens publics de Météo-France (data.gouv.fr, sans clé, publiés avec environ un jour de décalage).
const BASE = "https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/QUOT/";

export function fileUrl(dep, year) {
  return `${BASE}Q_${dep}_latest-${year - 1}-${year}_RR-T-Vent.csv.gz`;
}

const num = (v) => { const s = (v ?? "").trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };

/* Analyse le CSV ligne par ligne sans tout découper : ne garde que les jours >= minDay (AAAAMMJJ) et les postes voulus. */
export function parseReleves(text, minDay, keep) {
  const eol = text.indexOf("\n");
  const head = text.slice(0, eol).trim().split(";").map((h) => h.trim().replace(/^﻿/, ""));
  const ix = Object.fromEntries(head.map((h, i) => [h, i]));
  for (const c of ["NUM_POSTE", "NOM_USUEL", "LAT", "LON", "ALTI", "AAAAMMJJ", "RR", "TN", "TX"]) {
    if (!(c in ix)) throw new Error("colonne absente : " + c);
  }
  const out = [];
  let a = eol + 1;
  while (a < text.length) {
    let b = text.indexOf("\n", a); if (b < 0) b = text.length;
    const line = text.slice(a, b); a = b + 1;
    if (!line.trim()) continue;
    const f = line.split(";", ix.TX + 1);
    const day = (f[ix.AAAAMMJJ] ?? "").trim();
    if (day < minDay) continue;
    const id = f[ix.NUM_POSTE].trim().padStart(8, "0");
    if (keep && !keep(id, num(f[ix.LAT]), num(f[ix.LON]))) continue;
    out.push({ id, name: f[ix.NOM_USUEL].trim(), lat: num(f[ix.LAT]), lon: num(f[ix.LON]), alt: num(f[ix.ALTI]),
      day: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`, rain: num(f[ix.RR]), tmin: num(f[ix.TN]), tmax: num(f[ix.TX]) });
  }
  return out;
}

export async function downloadReleves(dep, year, minDay, keep) {
  const r = await fetch(fileUrl(dep, year), { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`relevés ${dep} : HTTP ${r.status}`);
  const text = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text();
  return parseReleves(text, minDay, keep);
}

