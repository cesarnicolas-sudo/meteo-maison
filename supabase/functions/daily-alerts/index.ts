// Vérifie la météo chaque soir (essais toutes les 10 min de 18 h 30 à 20 h, heure de Paris) et envoie au plus une notification par jour.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { consensus, MODELS } from "./consensus.js";
import { message, phase, summary } from "./envoi.js";
import { batches, keyOf, pickFor, unique } from "./tournee.js";
import { VIGI } from "./vigilance.js";

type Place = { id: string; name: string; lat: number; lon: number; elev: number | null; gust: number; rain: number; dep: string | null };
// Lieux par défaut (téléphones inscrits avant le choix des lieux) ; les seuls dont le détail est écrit au journal, lisible par l'appli.
const PLACES: Place[] = [
  { id: "andiol", name: "Saint-Andiol", lat: 43.8336, lon: 4.9456, elev: null, gust: 80, rain: 30, dep: "13" },
  { id: "bauzon", name: "La Croix de Bauzon", lat: 44.6294, lon: 4.0907, elev: 1365, gust: 90, rain: 80, dep: "07" },
];

async function getJson(url: string) {
  let err: unknown;
  for (let k = 0; k < 2; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.reason ?? "HTTP " + r.status);
      return j;
    } catch (e) { err = e; if (k === 0) await new Promise((s) => setTimeout(s, 1500)); }
  }
  throw err;
}
const VARS = ["temperature_2m", "snowfall", "cloud_cover", "wind_speed_10m", "wind_gusts_10m", "precipitation", "weather_code"];
/* Trois modèles croisés ; si cette demande échoue, prévision automatique seule. null = météo indisponible. */
async function look(p: Place, nowHour: string) {
  const q: Record<string, string> = { latitude: String(p.lat), longitude: String(p.lon), timezone: "Europe/Paris", forecast_days: "3", hourly: VARS.join(","), wind_speed_unit: "kmh" };
  if (p.elev) q.elevation = String(p.elev);
  const base = "https://api.open-meteo.com/v1/forecast?";
  const complete = (c: any) => c && c.models.some((m: any) => m.min !== null) && c.models.some((m: any) => m.snow !== null) ? c : null;
  try {
    const d = await getJson(base + new URLSearchParams({ ...q, models: MODELS.map((m: any) => m.id).join(",") }));
    const c = complete(consensus(d.hourly, nowHour, true, p)); if (c) return c;
  } catch (e) { console.error(p.id, "modèles", e); }
  try {
    const h = (await getJson(base + new URLSearchParams(q))).hourly, m = MODELS[0].id;
    return complete(consensus({ time: h.time, ...Object.fromEntries(VARS.map((v) => [v + "_" + m, h[v]])) }, nowHour, true, p));
  } catch (e) { console.error(p.id, "secours", e); return null; }
}

/* Vigilance orange ou rouge par département ; null si la source ne répond pas (noté au journal, n'empêche pas les autres alertes). */
async function vigilance(places: Place[]): Promise<Record<string, { level: number; text: string }[]> | null> {
  const deps = [...new Set(places.map((p) => p.dep).filter(Boolean))] as string[], now = Date.now(), out: Record<string, any[]> = {};
  try {
    for (let k = 0; k < deps.length; k += 8) {
      const [list, stamp] = await Promise.all(VIGI.urls(deps.slice(k, k + 8)).map((u: string) => getJson(u))), v = VIGI.read(list, stamp, now);
      if (!v) throw new Error("publication absente ou trop ancienne");
      for (const [d, a] of Object.entries(v.deps as any)) out[d] = (a as any[]).filter((x) => x.level >= 3).map((x) => ({ level: x.level, text: VIGI.text(x, now) }));
    }
    return out;
  } catch (e) { console.error("vigilance", e); return null; }
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfgRows, error: cfgErr } = await db.from("app_config").select("key,value");
  if (cfgErr) return Response.json({ error: cfgErr.message }, { status: 500 });
  const cfg = Object.fromEntries((cfgRows ?? []).map((r: any) => [r.key, r.value]));
  if (!cfg.cron_secret || req.headers.get("x-cron-secret") !== cfg.cron_secret) return new Response("forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const dry = sp.get("dry") === "1", test = sp.get("test") === "1", force = sp.get("force") === "1";
  const part = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(new Date()); // AAAA-MM-JJ HH:MM
  const today = part.slice(0, 10), hhmm = part.slice(11, 16), ph = force ? "final" : phase(hhmm);

  let row: any = null;
  if (!test && !dry) {
    if (ph === "wait" || ph === "closed") return Response.json({ skipped: `hors créneau (${hhmm})` });
    const { data, error } = await db.from("alert_log").select("*").eq("day", today).maybeSingle();
    if (error) return Response.json({ error: error.message }, { status: 500 }); // réessai dans 10 min, jamais d'envoi à l'aveugle
    row = data;
    if (row && row.status !== "en_cours" && !force) return Response.json({ skipped: "déjà fait aujourd'hui" });
  }

  const { data: subs, error: subErr } = await db.from("push_subscriptions").select("*");
  if (subErr) return Response.json({ error: subErr.message }, { status: 500 }); // nouvel essai dans 10 min
  const all: Place[] = unique(PLACES, subs ?? []), nowHour = `${today}T${hhmm.slice(0, 2)}`;
  const [vigiDep, found] = await Promise.all([vigilance(all), batches(all, 6, (p: Place) => look(p, nowHour))]);
  const byKey = new Map(all.map((p, k) => [keyOf(p), found[k]]));
  const vigiFor = (places: Place[]) => vigiDep ? Object.fromEntries(places.map((p) => [p.id, (p.dep && vigiDep[p.dep]) || []])) : null;
  const build = (places: Place[], prefs: any, t: boolean) => message(places, pickFor(places, byKey), prefs, t, vigiFor(places) ?? {});
  const missing = found.some((c) => !c), text = summary(PLACES, pickFor(PLACES, byKey), vigiFor(PLACES));
  if (dry) return Response.json({ today, hhmm, text, message: build(PLACES, {}, false), phones: subs?.length ?? 0, places: all.length, missing: found.filter((c) => !c).length, vigilance: vigiDep !== null, results: pickFor(PLACES, byKey) });

  const delivered: number[] = force ? [] : [...(row?.delivered ?? [])];
  const save = async (status: string) => {
    if (test) return;
    const { error } = await db.from("alert_log").upsert({ day: today, summary: text, sent: delivered.length, status, delivered, attempts: (row?.attempts ?? 0) + 1 });
    if (error) console.error("journal", error.message);
  };

  webpush.setVapidDetails(cfg.vapid_subject, cfg.vapid_public, cfg.vapid_private);
  let failed = 0, waiting = 0;
  for (const s of subs ?? []) {
    if (delivered.includes(s.id)) continue;
    const mine: Place[] = s.places?.length ? s.places : PLACES;
    // Météo incomplète pour ce téléphone : on attend le prochain essai, sauf au dernier. Les autres ne sont pas retardés.
    if (ph === "try" && !test && mine.some((p) => !byKey.get(keyOf(p)))) { waiting++; continue; }
    const m = build(mine, s.prefs, test);
    if (!m) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...m, tag: "meteo-" + today, url: "./#meteo" }), { TTL: 6 * 3600, urgency: "high", timeout: 8000 });
      delivered.push(s.id);
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subscriptions").delete().eq("id", s.id); // téléphone désinscrit
      else { failed++; console.error("envoi", s.id, e?.statusCode ?? e?.message); }
    }
  }
  const status = failed || waiting ? (ph === "try" ? "en_cours" : "partiel") : found.every((c) => !c) ? "panne" : missing ? "partiel" : "ok";
  await save(status);
  return Response.json({ today, status, text, subscribers: subs?.length ?? 0, sent: delivered.length, failed, waiting });
});
