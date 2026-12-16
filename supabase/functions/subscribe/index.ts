// Enregistre / met à jour / supprime l'abonnement push d'un téléphone.
import { createClient } from "npm:@supabase/supabase-js@2";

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
  const prefs: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(body?.prefs ?? {})) if (/^(andiol|bauzon)-(frost|snow|wind|rain|storm|vigi)$/.test(k)) prefs[k] = v === true;
  const { error } = await db.from("push_subscriptions").upsert(
    { endpoint, p256dh, auth, prefs, user_agent: (req.headers.get("user-agent") ?? "").slice(0, 200), updated_at: new Date().toISOString() },
    { onConflict: "endpoint" },
  );
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
});
