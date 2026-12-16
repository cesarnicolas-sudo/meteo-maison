// Prépare l'envoi quand chaque téléphone a ses propres lieux. Sans réseau ni base : testé par tests/inscription.test.mjs.
/* Lieux à vérifier, une seule fois chacun, même suivis par plusieurs téléphones. La clé tient compte de la position et des seuils. */
export const keyOf = (p) => [p.lat, p.lon, p.elev ?? "", p.gust, p.rain].join("/");
export function unique(defaults, subs) {
  const m = new Map(defaults.map((p) => [keyOf(p), p]));
  for (const s of subs) for (const p of s.places ?? []) if (!m.has(keyOf(p))) m.set(keyOf(p), p);
  return [...m.values()];
}
/* Par petits groupes, pour ménager les services météo gratuits */
export async function batches(list, size, fn) {
  const out = [];
  for (let k = 0; k < list.length; k += size) out.push(...await Promise.all(list.slice(k, k + size).map(fn)));
  return out;
}
/* Résultats rangés par identifiant de lieu, pour un téléphone */
export const pickFor = (places, byKey) => Object.fromEntries(places.map((p) => [p.id, byKey.get(keyOf(p)) ?? null]));
