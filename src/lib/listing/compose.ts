import type { ListingFacts, ListingTexts } from "../types";
import { tidyText } from "./rules";

/**
 * Rédaction par règles, sans IA : utilisée en mode démonstration et en secours
 * si la rédaction IA échoue ou ne respecte pas les règles.
 * N'utilise que les faits fournis : rien n'est inventé.
 */

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const lower = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** « NEUF » saisi en majuscules devient « Neuf » ; les sigles courts (« TBE ») restent tels quels. */
const calm = (s: string) => (s.length > 3 && s === s.toUpperCase() && /[A-ZÀ-Ý]/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase() : s);
const endDot = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

function photoRef(photo: number | null, count: number) {
  if (!photo) return "";
  if (photo === count && count > 1) return "visible sur la dernière photo";
  return `visible sur la photo ${photo}`;
}

function pick(facts: ListingFacts, key: keyof ListingFacts["confirmed"]) {
  return facts.confirmed[key] ?? facts.visibleUnconfirmed[key] ?? "";
}

export function composeTitle(facts: ListingFacts): string {
  const type = cap(pick(facts, "type")) || (facts.confirmed.marque || pick(facts, "couleur") ? "Article" : "");
  if (!type) return "";
  const brand = facts.confirmed.marque ?? "";
  const color = lower(pick(facts, "couleur"));
  const size = facts.confirmed.taille ?? "";
  let title = [type, brand, color].filter(Boolean).join(" ");
  if (size) title += ` – Taille ${size}`;
  return title.slice(0, 90);
}

function firstLine(facts: ListingFacts) {
  const type = cap(pick(facts, "type"));
  const brand = facts.confirmed.marque ?? "";
  const color = lower(pick(facts, "couleur"));
  const size = facts.confirmed.taille ?? "";
  const head = [type || "Article", brand, color].filter(Boolean).join(" ");
  return endDot(size ? `${head}, taille ${size}` : head);
}

function conditionLine(facts: ListingFacts) {
  const etat = calm(facts.confirmed.etat ?? "");
  const defects = facts.defects.map((d) => {
    const ref = photoRef(d.photo, facts.photoCount);
    return ref ? `${lower(d.text.replace(/\.$/, ""))} ${ref}` : lower(d.text.replace(/\.$/, ""));
  });
  if (etat && defects.length) return endDot(`${cap(etat)}, ${defects.join(" ; ")}`);
  if (etat && facts.noDefectConfirmed) return endDot(`${cap(etat)}, pas de défaut constaté`);
  if (etat) return endDot(cap(etat));
  if (defects.length) return endDot(`Défaut : ${defects.join(" ; ")}`);
  if (facts.noDefectConfirmed) return "Pas de défaut constaté.";
  return "";
}

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function detailsLine(facts: ListingFacts) {
  const details = calm(pick(facts, "details"));
  if (!details) return "";
  // « NEUF » dans les détails alors que l'état dit déjà « Neuf sans étiquette » : on ne le répète pas
  const etat = fold(facts.confirmed.etat ?? "");
  if (etat && etat.includes(fold(details))) return "";
  return endDot(cap(details));
}

/** Synonymes exacts, tapés tels quels dans la recherche Vinted. */
const SYNONYMS: Record<string, string[]> = {
  "t shirt": ["tee-shirt", "tshirt"],
  "tee shirt": ["t-shirt"],
  sweat: ["sweat-shirt"],
  pull: ["pull-over"],
  jean: ["denim"],
  doudoune: ["puffer"],
};

/** Ligne de mots-clés tirée des seules informations confirmées (rien d'ajouté), utile à la recherche Vinted. */
function keywordsLine(facts: ListingFacts) {
  const c = facts.confirmed;
  const type = c.type ?? "";
  const low = (w: string) => lower(calm(w.trim()));
  const words = [low(type), ...(SYNONYMS[fold(type)] ?? []), (c.marque ?? "").trim(), low(c.couleur ?? ""), low(c.matiere ?? ""), c.taille ? `taille ${c.taille}` : ""].filter(Boolean);
  const seen = new Set<string>();
  const uniq = words.filter((w) => !seen.has(fold(w)) && seen.add(fold(w)));
  return uniq.length >= 3 ? endDot(`Mots-clés : ${uniq.join(", ")}`) : "";
}

function fitMaterialLine(facts: ListingFacts) {
  const fit = pick(facts, "coupe");
  const material = facts.confirmed.matiere ?? "";
  const parts = [fit ? `Coupe ${lower(fit.replace(/^coupe\s+/i, ""))}` : "", material ? `${fit ? "matière" : "Matière"} : ${lower(calm(material))}` : ""].filter(Boolean);
  return parts.length ? endDot(parts.join(", ")) : "";
}

function measuresBlock(facts: ListingFacts) {
  if (!facts.measurements.length) return "";
  const lines = facts.measurements.map((m) => `- ${cap(m.label)} : ${/cm$/i.test(m.value) ? m.value : `${m.value} cm`}`);
  return ["Mesures à plat :", ...lines].join("\n");
}

export function hasEnoughFacts(facts: ListingFacts) {
  return !!(pick(facts, "type") || facts.confirmed.marque || pick(facts, "couleur"));
}

export function composeListing(facts: ListingFacts): ListingTexts {
  if (!hasEnoughFacts(facts)) return { title: "", courte: "", standard: "", detaillee: "" };
  const l1 = firstLine(facts);
  const details = detailsLine(facts);
  const fit = fitMaterialLine(facts);
  const condition = conditionLine(facts);
  const infos = facts.confirmed.infos ? endDot(cap(calm(facts.confirmed.infos))) : "";
  const keywords = keywordsLine(facts);
  const measures = measuresBlock(facts);

  const courte = tidyText([l1, condition].filter(Boolean).join("\n"));
  const standard = tidyText([[l1, details, fit, condition].filter(Boolean).join("\n"), measures, [infos, keywords].filter(Boolean).join("\n")].filter(Boolean).join("\n\n"));
  const detailleeTop = [l1, fit, details].filter(Boolean).join("\n");
  const detaillee = tidyText([detailleeTop, condition, measures, infos, keywords].filter(Boolean).join("\n\n"));

  return { title: composeTitle(facts), courte, standard, detaillee };
}
