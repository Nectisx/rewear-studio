import { degrees, PDFDocument } from "pdf-lib";

/**
 * Bordereau prêt pour une imprimante d'étiquettes : garde la zone utile de la page (par exemple la moitié haute
 * d'un A4 de Vinted), la tourne si besoin et la met à la taille de l'étiquette, sans la redessiner
 * (le contenu vectoriel du PDF est repris tel quel : code-barres net à l'impression).
 */

export type LabelZone = "auto" | "page" | "haut" | "bas" | "gauche" | "droite";
export type LabelRotation = "auto" | 0 | 90 | 270;

export const LABEL_SIZES = {
  "100x150": { label: "Thermique 100 × 150 mm", w: 100, h: 150 },
  "102x152": { label: "Thermique 4 × 6 pouces (102 × 152 mm)", w: 101.6, h: 152.4 },
  a6: { label: "A6 (105 × 148 mm)", w: 105, h: 148 },
} as const;
export type LabelSizeKey = keyof typeof LABEL_SIZES;

export interface LabelOptions {
  zone: LabelZone;
  size: LabelSizeKey;
  rotation: LabelRotation;
  /** Marge intérieure en mm. */
  margin?: number;
}

export const DEFAULT_LABEL_OPTIONS: LabelOptions = { zone: "auto", size: "100x150", rotation: "auto", margin: 2 };

const MM = 72 / 25.4;
const A4 = { w: 595.28, h: 841.89 };

const near = (a: number, b: number) => Math.abs(a - b) < 12;

/** Zone retenue en mode automatique : moitié haute d'un A4 portrait, moitié gauche d'un A4 paysage, sinon la page. */
export function autoZone(w: number, h: number): Exclude<LabelZone, "auto"> {
  if (near(w, A4.w) && near(h, A4.h)) return "haut";
  if (near(w, A4.h) && near(h, A4.w)) return "gauche";
  return "page";
}

function zoneBox(zone: Exclude<LabelZone, "auto">, w: number, h: number) {
  switch (zone) {
    case "haut":
      return { left: 0, bottom: h / 2, right: w, top: h };
    case "bas":
      return { left: 0, bottom: 0, right: w, top: h / 2 };
    case "gauche":
      return { left: 0, bottom: 0, right: w / 2, top: h };
    case "droite":
      return { left: w / 2, bottom: 0, right: w, top: h };
    default:
      return { left: 0, bottom: 0, right: w, top: h };
  }
}

/** Recadre chaque page du PDF et renvoie un nouveau PDF, une étiquette par page. */
export async function cropLabels(pdf: Uint8Array | ArrayBuffer, opts: LabelOptions = DEFAULT_LABEL_OPTIONS): Promise<Uint8Array> {
  return cropLabelsMany([pdf], opts);
}

/** Plusieurs bordereaux (un PDF par commande) réunis dans un seul PDF d'étiquettes, prêt à imprimer d'un coup. */
export async function cropLabelsMany(pdfs: (Uint8Array | ArrayBuffer)[], opts: LabelOptions = DEFAULT_LABEL_OPTIONS): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const pdf of pdfs) await addLabels(out, pdf, opts);
  return out.save();
}

async function addLabels(out: PDFDocument, pdf: Uint8Array | ArrayBuffer, opts: LabelOptions) {
  const src = await PDFDocument.load(pdf, { ignoreEncryption: true });
  const size = LABEL_SIZES[opts.size];
  const W = size.w * MM;
  const H = size.h * MM;
  const m = (opts.margin ?? 2) * MM;

  for (const page of src.getPages()) {
    const { width, height } = page.getSize();
    const zone = opts.zone === "auto" ? autoZone(width, height) : opts.zone;
    const box = zoneBox(zone, width, height);
    const zw = box.right - box.left;
    const zh = box.top - box.bottom;
    const rot = opts.rotation === "auto" ? (zw > zh ? 270 : 0) : opts.rotation;
    const turned = rot === 90 || rot === 270;
    const rw = turned ? zh : zw;
    const rh = turned ? zw : zh;
    const s = Math.min((W - 2 * m) / rw, (H - 2 * m) / rh);
    const ox = (W - rw * s) / 2;
    const oy = (H - rh * s) / 2;

    const p = out.addPage([W, H]);
    if (!page.node.Contents()) continue; // page sans contenu : étiquette vide
    const embedded = await out.embedPage(page, box);
    // drawPage tourne autour du coin bas gauche, dans le sens inverse des aiguilles d'une montre
    if (rot === 0) p.drawPage(embedded, { x: ox, y: oy, xScale: s, yScale: s });
    else if (rot === 90) p.drawPage(embedded, { x: ox + rw * s, y: oy, xScale: s, yScale: s, rotate: degrees(90) });
    else p.drawPage(embedded, { x: ox, y: oy + rh * s, xScale: s, yScale: s, rotate: degrees(-90) });
  }
}
