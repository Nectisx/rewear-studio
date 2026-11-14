import type { ImportFeatures } from "@/lib/grouping";
import { ctx2d, makeCanvas, resizeTo, type Source } from "./canvas";
import { segmentSimulated } from "./mask";

/**
 * Signature d'une photo pour le regroupement par vêtement, sans IA :
 * couleur de l'article, histogramme de ses couleurs, empreinte visuelle, et photo « séparateur »
 * (feuille blanche ou main photographiée entre deux vêtements).
 */
export function computeFeatures(work: Source): ImportFeatures {
  const seg = segmentSimulated(work, 128);
  const { w, h, r, g, b, label, sizes } = seg;
  const n = w * h;
  const largest = sizes.length ? Math.max(...sizes) : 0;
  const big = sizes.indexOf(largest);
  const fgArea = largest / n;

  // couleurs de l'article (ou de toute l'image si rien n'est détecté)
  const hist = new Array<number>(64).fill(0);
  let sr = 0,
    sg = 0,
    sb = 0,
    cnt = 0;
  const useAll = fgArea < 0.03;
  for (let j = 0; j < n; j++) {
    if (!useAll && label[j] !== big) continue;
    sr += r[j];
    sg += g[j];
    sb += b[j];
    cnt++;
    hist[((r[j] >> 6) << 4) | ((g[j] >> 6) << 2) | (b[j] >> 6)]++;
  }
  const c = Math.max(1, cnt);
  for (let k = 0; k < 64; k++) hist[k] = Math.round((hist[k] / c) * 1000) / 1000;

  // statistiques de l'image entière : luminosité, saturation, texture ; peau au centre et sur les bords
  let lum = 0,
    sat = 0,
    grad = 0,
    skinCenter = 0,
    nCenter = 0,
    skinBorder = 0,
    nBorder = 0;
  const L = (j: number) => 0.299 * r[j] + 0.587 * g[j] + 0.114 * b[j];
  const bx = Math.round(w * 0.12),
    by = Math.round(h * 0.12);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const j = y * w + x;
      const l = L(j);
      lum += l;
      const mx = Math.max(r[j], g[j], b[j]);
      sat += mx ? (mx - Math.min(r[j], g[j], b[j])) / mx : 0;
      grad += Math.abs(L(j + 1) - L(j - 1)) + Math.abs(L(j + w) - L(j - w));
      // règle YCbCr classique de détection de peau
      const cb = 128 - 0.168736 * r[j] - 0.331264 * g[j] + 0.5 * b[j];
      const cr = 128 + 0.5 * r[j] - 0.418688 * g[j] - 0.081312 * b[j];
      const isSkin = cb >= 77 && cb <= 127 && cr >= 137 && cr <= 173 && l > 60 ? 1 : 0;
      if (x < bx || x >= w - bx || y < by || y >= h - by) {
        skinBorder += isSkin;
        nBorder++;
      } else if (x >= w * 0.25 && x < w * 0.75 && y >= h * 0.25 && y < h * 0.75) {
        skinCenter += isSkin;
        nCenter++;
      }
    }
  }
  const m = Math.max(1, (w - 2) * (h - 2));
  lum /= m * 255;
  sat /= m;
  grad /= m;
  const center = skinCenter / Math.max(1, nCenter);
  const border = skinBorder / Math.max(1, nBorder);

  const shot = shotTexture(seg, big);
  let separator: ImportFeatures["separator"] = null;
  // feuille blanche : image claire, neutre et lisse, sans silhouette de vêtement
  if (lum >= 0.62 && sat <= 0.1 && grad <= 4 && shot <= 3) separator = "feuille";
  // main : de la peau au centre de l'image mais pas sur les bords (un parquet a la couleur de la peau partout)
  else if (center >= 0.45 && border <= 0.15) separator = "main";

  return {
    lab: rgbToLab(sr / c, sg / c, sb / c),
    hist,
    hash: dHash(work),
    fgArea: Math.round(fgArea * 1000) / 1000,
    lum: Math.round(lum * 1000) / 1000,
    sat: Math.round(sat * 1000) / 1000,
    texture: Math.round(grad * 10) / 10,
    skin: Math.round(center * 1000) / 1000,
    separator,
  };
}

/** Empreinte de 64 bits (dHash) : deux vues très proches du même article ont des empreintes voisines. */
function dHash(work: Source): string {
  const small = makeCanvas(9, 8);
  const x = ctx2d(small, { willReadFrequently: true });
  x.drawImage(resizeTo(work, 64), 0, 0, 9, 8);
  const d = x.getImageData(0, 0, 9, 8).data;
  let bits = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = (y * 9 + x) * 4;
      const a = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      const bb = d[i + 4] * 0.299 + d[i + 5] * 0.587 + d[i + 6] * 0.114;
      bits += a > bb ? "1" : "0";
    }
  }
  let hex = "";
  for (let k = 0; k < 64; k += 4) hex += parseInt(bits.slice(k, k + 4), 2).toString(16);
  return hex;
}

function rgbToLab(R: number, G: number, B: number): [number, number, number] {
  const lin = (v: number) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const r = lin(R),
    g = lin(G),
    b = lin(B);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const round = (v: number) => Math.round(v * 10) / 10;
  return [round(116 * f(Y) - 16), round(500 * (f(X) - f(Y))), round(200 * (f(Y) - f(Z)))];
}

/** Texture moyenne à l'intérieur de l'objet principal (0 si rien n'est détecté). */
function shotTexture(seg: ReturnType<typeof segmentSimulated>, big: number): number {
  const { w, h, r, g, b, label } = seg;
  if (big < 0) return 0;
  const L = (j: number) => 0.299 * r[j] + 0.587 * g[j] + 0.114 * b[j];
  let grad = 0,
    n = 0;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const j = y * w + x;
      if (label[j] !== big || label[j - 2] !== big || label[j + 2] !== big || label[j - 2 * w] !== big || label[j + 2 * w] !== big) continue;
      grad += Math.abs(L(j + 1) - L(j - 1)) + Math.abs(L(j + w) - L(j - w));
      n++;
    }
  }
  return n ? grad / n : 0;
}
