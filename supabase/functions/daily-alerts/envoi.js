// Règles de l'envoi du soir, sans réseau ni base : testées par tests/consensus.test.mjs.
import { frostText, rainText, riskText, snowText, stormText, windText } from "./consensus.js";
export const FIRST = "18:25", LAST = "19:55", CLOSE = "20:15";

/* Que faire à cette heure ? « wait » : trop tôt ; « try » : essai, on peut réessayer ; « final » : dernier essai ; « closed » : trop tard. */
export const phase = (hhmm) => hhmm < FIRST ? "wait" : hhmm < LAST ? "try" : hhmm <= CLOSE ? "final" : "closed";

// Dans l'ordre du message : clé du vote, réglage du téléphone, texte, mot du titre, titre quand l'alerte est seule.
const KINDS = [
  ["frost", "frost", frostText, "gel", "Alerte gel"], ["risk", "frost", riskText, "gel", "Risque de gel"], ["snow", "snow", snowText, "neige", "Neige à venir"],
  ["wind", "wind", windText, "vent", "Vent fort"], ["rain", "rain", rainText, "pluie", "Grosses pluies"], ["storm", "storm", stormText, "orage", "Risque d’orage"],
];
const join = (a) => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " et " + a.at(-1);

/* Message d'un téléphone. results : { lieu: consensus | null (météo indisponible) } ; vigi : { lieu: [{ level, text }] }, orange et rouge. null = rien à envoyer. */
export function message(places, results, prefs, test, vigi = {}) {
  const on = (id, t) => prefs?.[`${id}-${t}`] !== false, lines = [], hit = new Map();
  let down = 0, followed = 0, top = 0;
  for (const p of places) {
    const v = on(p.id, "vigi") ? vigi[p.id] ?? [] : [];
    for (const x of v) { top = Math.max(top, x.level); lines.push(`${p.name} : ${x.text}.`); }
    if (!KINDS.some((k) => on(p.id, k[1]))) continue;
    followed++;
    const c = results[p.id];
    if (!c) { down++; lines.push(`${p.name} : météo indisponible ce soir, pensez à vérifier.`); continue; }
    const t = KINDS.filter((k) => c[k[0]] && on(p.id, k[1])).map((k) => { hit.set(k[0], k); return k[2](c); });
    if (t.length) lines.push(`${p.name} : ${t.join(" ; ")}.`);
  }
  if (test) return { title: "Météo Maison", body: ["Test : les alertes du soir fonctionnent ✓", ...lines].join("\n") };
  if (!lines.length) return null;
  if (down && down === followed && !top) return { title: "Météo indisponible", body: "Impossible de vérifier la météo ce soir. Pensez à regarder l’appli." };
  const kinds = KINDS.filter((k) => hit.has(k[0])), words = [...new Set(kinds.map((k) => k[3]))];
  const title = !kinds.length ? "Météo incomplète" : words.length === 1 ? kinds[0][4] : join(words).replace(/^./, (x) => x.toUpperCase());
  if (top) return { title: top === 4 ? "Vigilance rouge" : "Vigilance orange", body: lines.join("\n") };
  return { title, body: lines.join("\n") };
}
export function summary(places, results, vigi) {
  return (vigi === null ? ["vigilance indisponible"] : []).concat(places.flatMap((p) => {
    const c = results[p.id];
    const v = (vigi?.[p.id] ?? []).map((x) => `${p.name} : ${x.text}`);
    return v.concat(c ? KINDS.filter((k) => c[k[0]]).map((k) => `${p.name} : ${k[2](c)}`) : [`${p.name} : météo indisponible`]);
  })).join(" | ") || "aucune alerte";
}
