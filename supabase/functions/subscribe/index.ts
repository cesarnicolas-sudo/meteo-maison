// Enregistre / met à jour / supprime l'abonnement push d'un téléphone.
import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanPlaces, cleanPrefs } from "./lieux.js";

const MAX_PHONES = 300; // garde-fou : services météo gratuits

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.mozilla\.com$/, /\.notify\.windows\.com$/, /^android\.googleapis\.com$/];
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const sub = body?.subscription ?? body;
  const endpoint = String(sub?.endpoint ?? "");
  let host = "";
  try { const u = new URL(endpoint); if (u.protocol !== "https:") throw 0; host = u.hostname; } catch { return json({ error: "endpoint invalide" }, 400); }
  if (!PUSH_HOSTS.some((r) => r.test(host))) return json({ error: "service push non reconnu" }, 400);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (req.method === "DELETE") {
    await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
    return json({ ok: true });
  }
  if (req.method !== "POST") return json({ error: "méthode" }, 405);
  const p256dh = String(sub?.keys?.p256dh ?? ""), auth = String(sub?.keys?.auth ?? "");
  if (!p256dh || !auth || p256dh.length > 200 || auth.length > 100) return json({ error: "clés invalides" }, 400);
  const { count } = await db.from("push_subscriptions").select("id", { count: "exact", head: true }).neq("endpoint", endpoint);
  if ((count ?? 0) >= MAX_PHONES) return json({ error: "trop de téléphones inscrits" }, 429);
  const prefs = cleanPrefs(body?.prefs), places = cleanPlaces(body?.places);
  const { error } = await db.from("push_subscriptions").upsert(
    { endpoint, p256dh, auth, prefs, places, user_agent: (req.headers.get("user-agent") ?? "").slice(0, 200), updated_at: new Date().toISOString() },
    { onConflict: "endpoint" },
  );
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
});
