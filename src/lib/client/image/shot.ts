import type { ShotInfo } from "@/lib/types";
import { segmentSimulated } from "./mask";
import type { Source } from "./canvas";

/**
 * Lecture rapide d'une photo, sans IA : l'article est-il vu en entier (vue d'ensemble)
 * ou de près (gros plan) ? Quelle silhouette (haut ou bas) ? Quelle texture ?
 * Sert à deviner les rôles à l'import et à repérer un type incohérent quand l'analyse IA n'est pas disponible.
 */
export function analyzeShot(work: Source): ShotInfo {
  const { w, h, r, g, b, label, sizes } = segmentSimulated(work, 192);
  const n = w * h;
  const largest = sizes.length ? Math.max(...sizes) : 0;
  const big = sizes.indexOf(largest);
  const fg = new Uint8Array(n);
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1;
  for (let j = 0; j < n; j++) {
    if (label[j] !== big || big < 0) continue;
    fg[j] = 1;
    const x = j % w;
    const y = (j - x) / w;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!largest) return { area: 0, bboxW: 0, bboxH: 0, texture: 0, lum: 0, sat: 0, silhouette: null };

  // texture (gradient de luminance), luminosité et saturation à l'intérieur de l'article
  let grad = 0,
    lum = 0,
    sat = 0,
    count = 0;
  const L = (j: number) => 0.299 * r[j] + 0.587 * g[j] + 0.114 * b[j];
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const j = y * w + x;
      if (!(fg[j] && fg[j - 2] && fg[j + 2] && fg[j - 2 * w] && fg[j + 2 * w])) continue;
      grad += Math.abs(L(j + 1) - L(j - 1)) + Math.abs(L(j + w) - L(j - w));
      lum += L(j);
      const mx = Math.max(r[j], g[j], b[j]);
      sat += mx ? (mx - Math.min(r[j], g[j], b[j])) / mx : 0;
      count++;
    }
  }
  const c = Math.max(1, count);

  // silhouette : largeur et nombre de « morceaux » par ligne, relatifs à la boîte de l'article
  const bw = maxX - minX + 1;
  const row = (fy: number) => {
    const y = Math.min(h - 1, Math.round(minY + fy * (maxY - minY)));
    let width = 0,
      runs = 0,
      prev = 0;
    for (let x = minX; x <= maxX; x++) {
      const v = fg[y * w + x];
      width += v;
      if (v && !prev) runs++;
      prev = v;
    }
    return { width: width / bw, runs };
  };
  const r15 = row(0.15),
    r30 = row(0.3),
    r50 = row(0.5),
    r70 = row(0.7),
    r85 = row(0.85);
  let silhouette: ShotInfo["silhouette"] = null;
  // deux jambes séparées dans le bas : short, pantalon
  if (r70.runs >= 2 && r85.runs >= 2) silhouette = "bas";
  // manches nettement plus larges que le corps, corps d'un seul tenant : t-shirt, pull, veste
  else if (r70.runs === 1 && r85.runs === 1 && Math.max(r15.width, r30.width) - (r50.width + r70.width + r85.width) / 3 >= 0.25)
    silhouette = "haut";

  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    area: round(largest / n),
    bboxW: round(bw / w),
    bboxH: round((maxY - minY + 1) / h),
    texture: round(grad / c),
    lum: round(lum / c / 255),
    sat: round(sat / c),
    silhouette,
  };
}

/** Une photo montre-t-elle l'article en entier ? Comparé aux autres photos du même article. */
export function isOverview(shot: ShotInfo, all: ShotInfo[]): boolean {
  const ref = Math.max(...all.map((s) => s.area), 0);
  return shot.area >= Math.max(0.12, ref * 0.7) && Math.max(shot.bboxW, shot.bboxH) >= 0.5;
}

/** Gros plan clair, neutre et chargé de texte : très probablement une étiquette. */
export function looksLikeLabel(shot: ShotInfo): boolean {
  return shot.lum >= 0.6 && shot.sat <= 0.15 && shot.texture >= 15;
}
