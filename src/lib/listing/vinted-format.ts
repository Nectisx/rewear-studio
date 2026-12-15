import type { ListingFacts, ListingTexts } from "../types";

/**
 * Format « Vinted » d'une description, en trois blocs séparés par une ligne vide :
 *   1. une présentation courte, riche en mots-clés recherchés sur Vinted (rédigée par l'IA ou par règles) ;
 *   2. la taille et les mesures (à plat, prises par vous ; puis celles trouvées en ligne, citées comme telles) ;
 *   3. la phrase d'envoi, ajoutée ensuite par vos blocs automatiques (« Envoi rapide et soigné sous 24h »).
 * Les blocs 2 et 3 sont assemblés par le code, jamais inventés par l'IA.
 */

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Mots-clés en fin de présentation : minuscules, sans accent ni espace, sans doublon, 6 au plus. */
export function keywordLine(words: string[]): string {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const w of words) {
    const t = w
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    if (t.length < 3 || t.length > 24 || seen.has(t)) continue;
    seen.add(t);
    tags.push(`#${t}`);
    if (tags.length === 6) break;
  }
  return tags.join(" ");
}

/** Bloc « Taille » et mesures. Vide si rien n'est connu. */
export function sizeBlock(facts: ListingFacts): string {
  const lines: string[] = [];
  const taille = clean(facts.confirmed.taille ?? "");
  if (taille) lines.push(`Taille : ${taille}`);
  if (facts.measurements.length) {
    lines.push("Mesures à plat :");
    for (const m of facts.measurements) lines.push(`- ${clean(m.label)} : ${clean(m.value)}${/\d$/.test(m.value.trim()) ? " cm" : ""}`);
  }
  const g = facts.sizeGuide;
  if (g && g.rows.length) {
    const who = g.sourceName ? clean(g.sourceName) : clean(facts.confirmed.marque ?? "la marque");
    const sz = g.size ? ` (taille ${clean(g.size)})` : "";
    lines.push(g.kind === "produit" ? `Mesures du modèle, d'après ${who}${sz} :` : `Guide des tailles ${who}${sz} :`);
    for (const r of g.rows.slice(0, 8)) lines.push(`- ${clean(r.label)} : ${clean(r.value)}`);
  }
  return lines.join("\n");
}

/** Assemble chaque longueur : présentation (+ mots-clés), puis taille et mesures. */
export function formatVinted(texts: ListingTexts, facts: ListingFacts, keywords: string[]): ListingTexts {
  const tags = keywordLine(keywords);
  const size = sizeBlock(facts);
  const build = (intro: string) => [[intro.trim(), tags].filter(Boolean).join("\n"), size].filter(Boolean).join("\n\n");
  return { title: texts.title, courte: build(texts.courte), standard: build(texts.standard), detaillee: build(texts.detaillee) };
}

/** Mots-clés de secours (rédaction sans IA) : type, marque, couleur, coupe. */
export function fallbackKeywords(facts: ListingFacts): string[] {
  const v = (k: keyof ListingFacts["confirmed"]) => facts.confirmed[k] ?? facts.visibleUnconfirmed[k] ?? "";
  return [v("type"), facts.confirmed.marque ?? "", v("couleur"), v("coupe")].flatMap((x) => (x ? [x, ...x.split(/\s+/)] : [])).filter(Boolean);
}

/** Présentation par règles (sans IA) au format Vinted : sans taille ni mesures, ajoutées par formatVinted. */
export function rulesIntro(facts: ListingFacts, title: string): ListingTexts {
  const v = (k: keyof ListingFacts["confirmed"]) => clean(facts.confirmed[k] ?? facts.visibleUnconfirmed[k] ?? "");
  const head = [v("type"), clean(facts.confirmed.marque ?? ""), v("couleur").toLowerCase()].filter(Boolean).join(" ");
  const l1 = `${head}${v("coupe") ? `, coupe ${v("coupe").toLowerCase()}` : ""}${facts.confirmed.matiere ? `, ${clean(facts.confirmed.matiere).toLowerCase()}` : ""}.`;
  const etat = facts.confirmed.etat ? `${clean(facts.confirmed.etat)}${facts.noDefectConfirmed ? ", pas de défaut constaté" : ""}.` : "";
  const defs = facts.defects.map((d) => `${d.text}${d.photo ? ` (photo ${d.photo})` : ""}`).join(", ");
  const l3 = [v("details") ? `${v("details")}.` : "", defs ? `À noter : ${defs}.` : ""].filter(Boolean).join(" ");
  return { title, courte: l1, standard: [l1, etat].filter(Boolean).join("\n"), detaillee: [l1, etat, l3].filter(Boolean).join("\n") };
}
