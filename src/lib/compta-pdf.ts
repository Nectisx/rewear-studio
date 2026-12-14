import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { Recette } from "./compta";

/** Livre des recettes en PDF (A4), paginé, avec en-tête de l'entreprise et total : à archiver ou à donner au comptable. */

const A4 = { w: 595.28, h: 841.89 };
const M = 40;
const euro = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const dateFr = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};
// Helvetica standard (WinAnsi) : on remplace ce qu'elle ne sait pas écrire
const safe = (s: string) =>
  s
    .replace(/[  ]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7e -ÿ€«»]/g, "?");

function fit(font: PDFFont, text: string, size: number, max: number) {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= max) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`.replace("…", "..."), size) > max) t = t.slice(0, -1);
  return `${t}...`;
}

const COLS = [
  { label: "Date", w: 62 },
  { label: "Référence", w: 62 },
  { label: "Client", w: 92 },
  { label: "Nature de la vente", w: 150 },
  { label: "Montant", w: 64, right: true },
  { label: "Règlement", w: 85 },
];

export async function livreRecettesPdf(recettes: Recette[], year: number, e: { nom: string; siret: string; adresse: string }): Promise<Uint8Array> {
  const list = recettes.filter((r) => new Date(r.date).getFullYear() === year).sort((a, b) => a.date - b.date);
  const doc = await PDFDocument.create();
  doc.setTitle(`Livre des recettes ${year}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.12, 0.16);
  const grey = rgb(0.45, 0.48, 0.53);
  let page: PDFPage;
  let y = 0;
  let n = 0;

  const header = () => {
    page = doc.addPage([A4.w, A4.h]);
    n++;
    y = A4.h - M;
    page.drawText(safe(`Livre des recettes ${year}`), { x: M, y: y - 14, size: 16, font: bold, color: ink });
    const who = [e.nom, e.siret && `SIRET ${e.siret}`, e.adresse].filter(Boolean).join("  ·  ");
    if (who) page.drawText(fit(font, who, 9, A4.w - 2 * M), { x: M, y: y - 30, size: 9, font, color: grey });
    page.drawText(`Page ${n}`, { x: A4.w - M - 40, y: y - 14, size: 9, font, color: grey });
    y -= 52;
    let x = M;
    for (const c of COLS) {
      const w = bold.widthOfTextAtSize(safe(c.label), 8.5);
      page.drawText(safe(c.label), { x: c.right ? x + c.w - w - 4 : x, y, size: 8.5, font: bold, color: ink });
      x += c.w;
    }
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 0.8, color: ink });
    y -= 13;
  };

  header();
  for (const r of list) {
    if (y < M + 30) header();
    const cells = [dateFr(r.date), r.ref, r.client ?? "", r.libelle, euro(r.montant), r.reglement ?? "Vinted"];
    let x = M;
    cells.forEach((v, i) => {
      const c = COLS[i];
      const t = fit(font, v, 8.5, c.w - 6);
      const w = font.widthOfTextAtSize(t, 8.5);
      page.drawText(t, { x: c.right ? x + c.w - w - 4 : x, y, size: 8.5, font, color: ink });
      x += c.w;
    });
    y -= 14;
  }
  if (y < M + 30) header();
  page!.drawLine({ start: { x: M, y: y + 8 }, end: { x: A4.w - M, y: y + 8 }, thickness: 0.5, color: grey });
  const total = euro(list.reduce((t, r) => t + r.montant, 0));
  const tx = M + COLS.slice(0, 5).reduce((t, c) => t + c.w, 0);
  page!.drawText(`Total (${list.length} vente${list.length > 1 ? "s" : ""})`, { x: M + COLS[0].w + COLS[1].w + COLS[2].w, y: y - 6, size: 9, font: bold, color: ink });
  page!.drawText(safe(total), { x: tx - bold.widthOfTextAtSize(safe(total), 9) - 4, y: y - 6, size: 9, font: bold, color: ink });
  return doc.save();
}
