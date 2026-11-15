import type { Article } from "./types";
import { lifecycleOf, marginOf, stockOf } from "./stock";
import { STATUSES } from "./status";

type Cell = string | number | null | undefined;

/** Une cellule CSV : point-virgule comme séparateur (Excel en français), virgule décimale, guillemets si besoin. */
function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  const t = typeof v === "number" ? String(v).replace(".", ",") : v;
  // une formule glissée dans un titre ne doit pas s'exécuter à l'ouverture dans un tableur
  const safe = /^[=+\-@\t\r]/.test(t) && typeof v !== "number" ? `'${t}` : t;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Fichier CSV complet, avec la marque UTF-8 (BOM) qu'Excel attend pour afficher les accents. */
export function toCsv(rows: Cell[][]): string {
  return `﻿${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}

const day = (t: number | null | undefined) => (t ? new Date(t).toLocaleDateString("fr-FR") : "");

/** Stock et ventes : une ligne par article, les montants en euros. */
export function stockCsv(articles: Article[]): string {
  const head = ["Référence", "Titre", "Marque", "Taille", "Statut", "Emplacement", "Entré en stock", "Prix d'achat", "Prix demandé", "Mis en ligne", "Vendu le", "Prix de vente", "Marge", "Expédié le"];
  const rows = articles.map((a) => {
    const s = stockOf(a);
    return [
      s.ref,
      a.listing.title || [a.fields.type.value, a.fields.marque.value].filter(Boolean).join(" "),
      a.fields.marque.status === "confirmed" ? a.fields.marque.value : "",
      a.fields.taille.status === "confirmed" ? a.fields.taille.value : "",
      STATUSES[lifecycleOf(a)].label,
      s.location,
      day(a.createdAt),
      s.purchasePrice,
      a.pricing?.askingPrice ?? null,
      day(s.listedAt),
      day(s.soldAt),
      s.salePrice,
      marginOf(s),
      day(s.shippedAt),
    ];
  });
  return toCsv([head, ...rows]);
}
