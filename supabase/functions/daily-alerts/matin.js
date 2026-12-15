// Règles de l'envoi du matin, sans réseau ni base : testées par tests/consensus.test.mjs.
import { frostText, snowText } from "./consensus.js";
export const FIRST = "07:25", LAST = "08:55", CLOSE = "09:15";

/* Que faire à cette heure ? « wait » : trop tôt ; « try » : essai, on peut réessayer ; « final » : dernier essai ; « closed » : trop tard. */
export const phase = (hhmm) => hhmm < FIRST ? "wait" : hhmm < LAST ? "try" : hhmm <= CLOSE ? "final" : "closed";

/* Message d'un téléphone. results : { lieu: consensus | null (météo indisponible) }. null = rien à envoyer. */
export function message(places, results, prefs, test) {
  const on = (id, t) => prefs?.[`${id}-${t}`] !== false, lines = [];
  let frost = false, snow = false, down = 0, followed = 0;
  for (const p of places) {
    if (!on(p.id, "frost") && !on(p.id, "snow")) continue;
    followed++;
    const c = results[p.id];
    if (!c) { down++; lines.push(`${p.name} : météo indisponible ce matin, pensez à vérifier.`); continue; }
    const t = [];
    if (c.frost && on(p.id, "frost")) { t.push(frostText(c)); frost = true; }
    if (c.snow && on(p.id, "snow")) { t.push(snowText(c)); snow = true; }
    if (t.length) lines.push(`${p.name} : ${t.join(" et ")}.`);
  }
  if (test) return { title: "Météo Maison", body: ["Test : les alertes du matin fonctionnent ✓", ...lines].join("\n") };
  if (!lines.length) return null;
  if (down && down === followed) return { title: "Météo indisponible", body: "Impossible de vérifier le gel et la neige ce matin. Pensez à regarder l’appli." };
  return { title: frost && snow ? "Gel et neige" : snow ? "Neige aujourd’hui" : frost ? "Alerte gel" : "Météo incomplète", body: lines.join("\n") };
}
export function summary(places, results) {
  return places.flatMap((p) => {
    const c = results[p.id];
    return c ? [c.frost && `${p.name} : ${frostText(c)}`, c.snow && `${p.name} : ${snowText(c)}`].filter(Boolean) : [`${p.name} : météo indisponible`];
  }).join(" | ") || "aucune alerte";
}
