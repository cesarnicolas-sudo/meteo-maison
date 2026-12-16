// Règles de l'envoi du soir, sans réseau ni base : testées par tests/consensus.test.mjs.
import { frostText, riskText, snowText } from "./consensus.js";
export const FIRST = "18:25", LAST = "19:55", CLOSE = "20:15";

/* Que faire à cette heure ? « wait » : trop tôt ; « try » : essai, on peut réessayer ; « final » : dernier essai ; « closed » : trop tard. */
export const phase = (hhmm) => hhmm < FIRST ? "wait" : hhmm < LAST ? "try" : hhmm <= CLOSE ? "final" : "closed";

/* Message d'un téléphone. results : { lieu: consensus | null (météo indisponible) }. null = rien à envoyer. */
export function message(places, results, prefs, test) {
  const on = (id, t) => prefs?.[`${id}-${t}`] !== false, lines = [];
  let frost = false, risk = false, snow = false, down = 0, followed = 0;
  for (const p of places) {
    if (!on(p.id, "frost") && !on(p.id, "snow")) continue;
    followed++;
    const c = results[p.id];
    if (!c) { down++; lines.push(`${p.name} : météo indisponible ce soir, pensez à vérifier.`); continue; }
    const t = [];
    if (c.frost && on(p.id, "frost")) { t.push(frostText(c)); frost = true; }
    else if (c.risk && on(p.id, "frost")) { t.push(riskText(c)); risk = true; }
    if (c.snow && on(p.id, "snow")) { t.push(snowText(c)); snow = true; }
    if (t.length) lines.push(`${p.name} : ${t.join(" et ")}.`);
  }
  if (test) return { title: "Météo Maison", body: ["Test : les alertes du soir fonctionnent ✓", ...lines].join("\n") };
  if (!lines.length) return null;
  if (down && down === followed) return { title: "Météo indisponible", body: "Impossible de vérifier le gel et la neige ce soir. Pensez à regarder l’appli." };
  return { title: (frost || risk) && snow ? "Gel et neige" : snow ? "Neige à venir" : frost ? "Alerte gel" : risk ? "Risque de gel" : "Météo incomplète", body: lines.join("\n") };
}
export function summary(places, results) {
  return places.flatMap((p) => {
    const c = results[p.id];
    return c ? [c.frost && `${p.name} : ${frostText(c)}`, c.risk && `${p.name} : ${riskText(c)}`, c.snow && `${p.name} : ${snowText(c)}`].filter(Boolean) : [`${p.name} : météo indisponible`];
  }).join(" | ") || "aucune alerte";
}
