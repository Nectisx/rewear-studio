export interface MeasureAnswer {
  kind: "produit" | "guide" | "aucune";
  source_url: string | null;
  source_name: string | null;
  size: string | null;
  rows: { label: string; value: string }[];
}

/** « Taille de Taille », « Taille de Hanches » (libellés de guides traduits) → « Tour de taille », « Tour de hanches ». */
function niceLabel(label: string) {
  const l = label.replace(/\s+/g, " ").trim();
  const m = /^(?:taille|tour) de (?:la |les )?(.+)$/i.exec(l);
  if (!m) return l.charAt(0).toUpperCase() + l.slice(1);
  const part = m[1].toLowerCase().replace(/^cuisses$/, "cuisse").replace(/^poitrines$/, "poitrine");
  return `Tour de ${part}`;
}

/** Extrait le premier objet JSON d'un texte (la réponse finale de Claude après ses recherches). */
export function parseMeasureAnswer(text: string): MeasureAnswer | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(text.slice(start, end + 1)) as Partial<MeasureAnswer>;
    const kind = o.kind === "produit" || o.kind === "guide" ? o.kind : "aucune";
    const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
    const rows = Array.isArray(o.rows)
      ? o.rows
          .map((r) => ({ label: str((r as { label?: unknown })?.label, 40) ?? "", value: str((r as { value?: unknown })?.value, 30) ?? "" }))
          // une mesure doit contenir un nombre (cm) : le reste est écarté
          // une mesure de vêtement tient sous 150 cm : au-delà, c'est la stature de la personne, écartée
          .filter((r) => r.label && /\d/.test(r.value) && Math.max(...(r.value.match(/\d+(?:[.,]\d+)?/g) ?? ["0"]).map((n) => parseFloat(n.replace(",", ".")))) < 150 && !/stature|hauteur|poids/i.test(r.label))
          .map((r) => ({ label: niceLabel(r.label), value: /cm\b/i.test(r.value) ? r.value : `${r.value} cm` }))
          .slice(0, 8)
      : [];
    const url = str(o.source_url, 400);
    return {
      kind: rows.length ? kind : "aucune",
      source_url: url && /^https?:\/\//i.test(url) ? url : null,
      source_name: str(o.source_name, 40),
      size: str(o.size, 20),
      rows: kind === "aucune" ? [] : rows,
    };
  } catch {
    return null;
  }
}

