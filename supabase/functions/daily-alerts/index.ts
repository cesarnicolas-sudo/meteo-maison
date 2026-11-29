// Vérifie la météo une fois par jour et envoie une seule notification s'il y a gel ou neige.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const PLACES = [
  { id: "andiol", name: "Saint-Andiol", lat: 43.8336, lon: 4.9456, elev: null as number | null },
  { id: "bauzon", name: "La Croix de Bauzon", lat: 44.6294, lon: 4.0907, elev: 1365 },
];
const f1 = (n: number) => (Math.round(n * 10) / 10).toString().replace(".", ",");

async function alertsFor(p: typeof PLACES[0]) {
  const q = new URLSearchParams({
    latitude: String(p.lat), longitude: String(p.lon), timezone: "Europe/Paris", forecast_days: "2",
    current: "temperature_2m", hourly: "temperature_2m,snowfall", daily: "snowfall_sum",
  });
  if (p.elev) q.set("elevation", String(p.elev));
  const d = await (await fetch("https://api.open-meteo.com/v1/forecast?" + q)).json();
  const now = d.current.time.slice(0, 13), today = d.current.time.slice(0, 10);
  let i = d.hourly.time.findIndex((t: string) => t.slice(0, 13) === now); if (i < 0) i = 0;
  let min = Infinity, at = "";
  for (let k = i; k < Math.min(i + 24, d.hourly.time.length); k++) if (d.hourly.temperature_2m[k] < min) { min = d.hourly.temperature_2m[k]; at = d.hourly.time[k]; }
  const out: { type: string; text: string }[] = [];
  if (d.current.temperature_2m < 0 || min < 0) {
    const m = Math.min(min, d.current.temperature_2m);
    out.push({ type: "frost", text: `gel, jusqu'à ${f1(m)} °C` + (m === min ? ` vers ${parseInt(at.slice(11, 13))} h` : "") });
  }
  const di = d.daily.time.indexOf(today);
  const snow = di >= 0 ? d.daily.snowfall_sum[di] : 0;
  if (snow > 0.05) out.push({ type: "snow", text: `neige, environ ${f1(snow)} cm aujourd'hui` });
  return out;
}

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfgRows } = await db.from("app_config").select("key,value");
  const cfg = Object.fromEntries((cfgRows ?? []).map((r: any) => [r.key, r.value]));
  if (req.headers.get("x-cron-secret") !== cfg.cron_secret) return new Response("forbidden", { status: 403 });
  const url = new URL(req.url);
  const test = url.searchParams.get("test") === "1", force = url.searchParams.get("force") === "1";
  const today = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());

  if (!test && !force) {
    // Jamais avant 7 h 30, heure de Paris (la tâche tourne à 5 h 30 et 6 h 30 UTC pour couvrir l'heure d'été et d'hiver)
    const hhmm = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    if (hhmm < "07:25") return Response.json({ skipped: "trop tôt (" + hhmm + ")" });
    const { data: done } = await db.from("alert_log").select("day").eq("day", today).maybeSingle();
    if (done) return Response.json({ skipped: "déjà fait aujourd'hui" });
  }
  const byPlace: Record<string, { type: string; text: string }[]> = {};
  for (const p of PLACES) { try { byPlace[p.id] = await alertsFor(p); } catch (_) { byPlace[p.id] = []; } }

  webpush.setVapidDetails(cfg.vapid_subject, cfg.vapid_public, cfg.vapid_private);
  const { data: subs } = await db.from("push_subscriptions").select("*");
  let sent = 0; const summary: string[] = [];
  for (const p of PLACES) for (const a of byPlace[p.id]) summary.push(`${p.name} : ${a.text}`);

  for (const s of subs ?? []) {
    const lines: string[] = [];
    if (test) lines.push("Test : les alertes du matin fonctionnent ✓");
    for (const p of PLACES) {
      const mine = byPlace[p.id].filter((a) => s.prefs?.[`${p.id}-${a.type}`] !== false);
      if (mine.length) lines.push(`${p.name} : ${mine.map((a) => a.text).join(" et ")}.`);
    }
    if (!lines.length) continue;
    const hasFrost = !test && lines.join(" ").includes("gel"), hasSnow = !test && lines.join(" ").includes("neige");
    const title = test ? "Météo Maison" : hasFrost && hasSnow ? "Gel et neige aujourd'hui" : hasSnow ? "Neige aujourd'hui" : "Alerte gel";
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body: lines.join("\n"), tag: "meteo-" + today, url: "./#meteo" }), { TTL: 6 * 3600, urgency: "high" });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
    }
  }
  if (!test) await db.from("alert_log").upsert({ day: today, summary: summary.join(" | ") || "aucune alerte", sent });
  return Response.json({ today, alerts: summary, subscribers: subs?.length ?? 0, sent });
});
