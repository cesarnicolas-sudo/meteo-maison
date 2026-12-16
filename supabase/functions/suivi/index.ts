// Relevés réels Météo-France + note des modèles.
// GET public : données pour l'appli. POST ?job=collect (x-cron-secret) : mise à jour quotidienne. POST ?job=history : cumuls mensuels depuis 1997, à lancer une fois.
import { createClient } from "npm:@supabase/supabase-js@2";
import { downloadReleves } from "./releves.js";
import { scoreModels } from "./scores.js";
import { compare, downloadMonths, oldUrl, recentUrl } from "./histoire.js";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "GET, OPTIONS" };
// Par lieu et par mesure : stations par ordre de préférence (la suivante sert si la première ne publie plus).
const STATIONS: Record<string, { rain: string[]; temp: string[] }> = {
  andiol: { rain: ["13036003", "84007005", "84054001"], temp: ["13036003", "84007005", "84054001"] },
  bauzon: { rain: ["07315004", "07154005", "07153001"], temp: ["07154005", "07232001", "07315004"] },
};
const DEPS = ["07", "13", "84"];
const WANTED = new Set(Object.values(STATIONS).flatMap((s) => [...s.rain, ...s.temp]));
const RAIN = new Set(Object.values(STATIONS).flatMap((s) => s.rain));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const ago = (n: number) => iso(new Date(Date.now() - n * 864e5));

async function releves(dep: string, minDay: string) {
  const y = new Date().getUTCFullYear(); let err: unknown;
  for (const year of [y, y - 1]) { try { return await downloadReleves(dep, year, minDay.replaceAll("-", ""), (id: string) => WANTED.has(id)); } catch (e) { err = e; } }
  throw err;
}
/* Première station de la liste qui a publié récemment ; à défaut la plus à jour. */
function pick(rows: any[], ids: string[], key: string) {
  const last = (id: string) => rows.filter((r) => r.station_id === id && r[key] !== null).map((r) => r.day).sort().pop() ?? "";
  const id = ids.find((x) => last(x) >= ago(4)) ?? [...ids].sort((a, b) => last(b).localeCompare(last(a)))[0];
  return rows.filter((r) => r.station_id === id && r[key] !== null).sort((a, b) => a.day.localeCompare(b.day));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const load = async () => {
    const { data, error } = await db.from("station_daily").select("*").gte("day", ago(45)).order("day");
    if (error) throw new Error(error.message);
    return data ?? [];
  };

  const job = new URL(req.url).searchParams.get("job");
  const year = new Date().getUTCFullYear();
  /* Cumuls mensuels : fichier des deux dernières années chaque jour, fichier ancien une seule fois. */
  const months = async (old: boolean) => {
    const errs: string[] = []; let n = 0;
    for (const dep of DEPS) {
      let err: unknown = null;
      for (const y of [year, year - 1]) {
        try {
          const rows = await downloadMonths((old ? oldUrl : recentUrl)(dep, y), RAIN, "199701");
          if (rows.length) { const { error } = await db.from("station_monthly").upsert(rows); if (error) throw new Error(error.message); }
          n += rows.length; err = null; break;
        } catch (e) { err = e; }
      }
      if (err) errs.push(`mois ${dep} : ${(err as Error).message}`);
    }
    return { n, errs };
  };
  if (job === "collect" || job === "history") {
    const { data: c } = await db.from("app_config").select("value").eq("key", "cron_secret").single();
    if (!c || req.headers.get("x-cron-secret") !== c.value) return new Response("forbidden", { status: 403 });
    if (job === "history") return Response.json(await months(true));
    const errors: string[] = []; let saved = 0;
    for (const dep of DEPS) {
      try {
        const rows = await releves(dep, ago(45));
        if (!rows.length) throw new Error("aucun relevé récent");
        const { error } = await db.from("station_daily").upsert(rows.map((r: any) => ({ station_id: r.id, name: r.name, lat: r.lat, lon: r.lon, alt: r.alt, day: r.day, rain: r.rain, tmin: r.tmin, tmax: r.tmax })));
        if (error) throw new Error(error.message);
        saved += rows.length;
      } catch (e) { errors.push(`${dep} : ${(e as Error).message}`); }
    }
    errors.push(...(await months(false)).errs);
    const all = await load(); const scores: Record<string, unknown> = {};
    for (const [place, s] of Object.entries(STATIONS)) {
      try {
        const score = await scoreModels(pick(all, s.temp, "tmin"), pick(all, s.rain, "rain"));
        const { error } = await db.from("model_scores").upsert({ place, score, updated_at: new Date().toISOString() });
        if (error) throw new Error(error.message);
        scores[place] = score;
      } catch (e) { errors.push(`note ${place} : ${(e as Error).message}`); }
    }
    return Response.json({ saved, errors, scores }, { status: errors.length ? 207 : 200 });
  }

  if (req.method !== "GET") return new Response("méthode", { status: 405, headers: cors });
  try {
    const all = await load();
    const main = Object.fromEntries(Object.entries(STATIONS).map(([k, s]) => [k, pick(all, s.rain, "rain")[0]?.station_id ?? s.rain[0]]));
    const [{ data: sc }, { data: log }, ...hist] = await Promise.all([
      db.from("model_scores").select("place,score,updated_at"),
      db.from("alert_log").select("day,summary,status,created_at").order("day", { ascending: false }).limit(1),
      ...Object.values(main).map((id) => db.from("station_monthly").select("month,rain,days").eq("station_id", id).order("month").limit(1000)),
    ]);
    const month = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date()).slice(0, 7);
    const st = (r: any) => ({ name: r.name, alt: r.alt });
    const places: Record<string, unknown> = {};
    for (const [k, [place, s]] of Object.entries(STATIONS).entries()) {
      const rain = pick(all, s.rain, "rain"), temp = pick(all, s.temp, "tmin");
      const sum = (a: any[]) => Math.round(a.reduce((x, r) => x + Number(r.rain), 0) * 10) / 10;
      const lr = rain.at(-1), lt = temp.at(-1);
      const from7 = lr ? iso(new Date(Date.parse(lr.day) - 6 * 864e5)) : "";
      const w = rain.filter((r) => r.day >= from7), m = rain.filter((r) => r.day.slice(0, 7) === month);
      places[place] = {
        rain: lr ? { station: st(lr), day: lr.day, last: Number(lr.rain), d7: sum(w), d7n: w.length, month: m.length ? sum(m) : null, monthN: m.length } : null,
        daily: rain.slice(-35).map((r) => [r.day, Number(r.rain)]),
        history: hist[k]?.data?.length ? compare(hist[k].data!, month) : null,
        temp: lt ? { station: st(lt), day: lt.day, tmin: lt.tmin, tmax: lt.tmax } : null,
        score: sc?.find((x) => x.place === place)?.score ?? null,
      };
    }
    return Response.json({ places, check: log?.[0] ?? null }, { headers: { ...cors, "Cache-Control": "public, max-age=600" } });
  } catch (e) { return Response.json({ error: (e as Error).message }, { status: 500, headers: cors }); }
});
