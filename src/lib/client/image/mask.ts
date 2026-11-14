"use client";

import { canvasToBlob, ctx2d, makeCanvas, resizeTo, type Source } from "./canvas";

export interface MaskData {
  w: number;
  h: number;
  /** Opacité 0..255 par pixel, à la résolution de l'image de travail. */
  a: Uint8Array;
}

/**
 * Lit un masque renvoyé par un fournisseur. Selon le fournisseur, le masque est soit
 * une image en niveaux de gris opaque, soit une image avec canal alpha : on gère les deux.
 */
export function maskFromSource(src: Source, w: number, h: number): MaskData {
  const c = makeCanvas(w, h);
  const x = ctx2d(c, { willReadFrequently: true });
  x.clearRect(0, 0, w, h);
  x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let hasAlpha = false;
  for (let i = 3; i < d.length; i += 4 * 97) {
    if (d[i] < 250) {
      hasAlpha = true;
      break;
    }
  }
  const a = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) a[j] = hasAlpha ? d[i + 3] : d[i];
  return { w, h, a };
}

export async function maskToPngBlob(m: MaskData): Promise<Blob> {
  const c = makeCanvas(m.w, m.h);
  const x = ctx2d(c);
  const img = x.createImageData(m.w, m.h);
  for (let j = 0, i = 0; j < m.a.length; j++, i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = m.a[j];
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return canvasToBlob(c, "image/png");
}

/** Version réduite du masque (calculs rapides de géométrie). */
export function downsampleMask(m: MaskData, maxEdge: number): MaskData {
  const s = Math.min(1, maxEdge / Math.max(m.w, m.h));
  const w = Math.max(1, Math.round(m.w * s));
  const h = Math.max(1, Math.round(m.h * s));
  const a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(m.h - 1, Math.floor((y + 0.5) / s));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(m.w - 1, Math.floor((x + 0.5) / s));
      a[y * w + x] = m.a[sy * m.w + sx];
    }
  }
  return { w, h, a };
}

export interface MaskStats {
  area: number; // fraction de l'image
  bbox: { x: number; y: number; w: number; h: number }; // normalisée
  centroid: { x: number; y: number }; // normalisée
  touches: { top: number; bottom: number; left: number; right: number }; // fraction du bord couverte
  /** Points de contour (coordonnées normalisées) pour les calculs de rotation. */
  points: Float32Array;
}

export function maskStats(full: MaskData): MaskStats {
  const m = downsampleMask(full, 320);
  const { w, h, a } = m;
  let minX = w,
    minY = h,
    maxX = -1,
    maxY = -1,
    count = 0,
    sx = 0,
    sy = 0;
  const pts: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x] >= 128;
      if (!v) continue;
      count++;
      sx += x;
      sy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const edge =
        x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
        a[y * w + x - 1] < 128 || a[y * w + x + 1] < 128 || a[(y - 1) * w + x] < 128 || a[(y + 1) * w + x] < 128;
      if (edge) pts.push((x + 0.5) / w, (y + 0.5) / h);
    }
  }
  const edgeCover = (cond: (i: number) => boolean, len: number) => {
    let c = 0;
    for (let i = 0; i < len; i++) if (cond(i)) c++;
    return c / len;
  };
  if (!count) {
    return {
      area: 0,
      bbox: { x: 0, y: 0, w: 1, h: 1 },
      centroid: { x: 0.5, y: 0.5 },
      touches: { top: 0, bottom: 0, left: 0, right: 0 },
      points: new Float32Array(),
    };
  }
  return {
    area: count / (w * h),
    bbox: { x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h },
    centroid: { x: sx / count / w, y: sy / count / h },
    touches: {
      top: edgeCover((i) => a[i] >= 128, w),
      bottom: edgeCover((i) => a[(h - 1) * w + i] >= 128, w),
      left: edgeCover((i) => a[i * w] >= 128, h),
      right: edgeCover((i) => a[i * w + w - 1] >= 128, h),
    },
    points: new Float32Array(pts),
  };
}

/** Boîte englobante des points de contour après rotation (en pixels de travail). */
export function rotatedBox(points: Float32Array, W: number, H: number, cx: number, cy: number, angleRad: number) {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    const px = points[i] * W - cx;
    const py = points[i + 1] * H - cy;
    const rx = px * cos - py * sin;
    const ry = px * sin + py * cos;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/**
 * Redressement automatique : angle (±10°) minimisant l'aire de la boîte englobante.
 * Renvoie 0 si le gain est négligeable (pas de rotation inutile).
 */
export function estimateStraighten(stats: MaskStats, W: number, H: number): number {
  if (stats.points.length < 40) return 0;
  const cx = stats.centroid.x * W;
  const cy = stats.centroid.y * H;
  const area = (deg: number) => {
    const b = rotatedBox(stats.points, W, H, cx, cy, (deg * Math.PI) / 180);
    return b.w * b.h;
  };
  const base = area(0);
  let best = 0;
  let bestArea = base;
  for (let d = -10; d <= 10; d += 0.5) {
    const v = area(d);
    if (v < bestArea) {
      bestArea = v;
      best = d;
    }
  }
  for (let d = best - 0.5; d <= best + 0.5; d += 0.1) {
    const v = area(d);
    if (v < bestArea) {
      bestArea = v;
      best = d;
    }
  }
  if (Math.abs(best) < 0.8 || (base - bestArea) / base < 0.012) return 0;
  return Math.round(best * 10) / 10;
}

export function maskWarnings(stats: MaskStats): { cutOff: boolean; warning?: string } {
  const t = stats.touches;
  const sides = [t.top, t.bottom, t.left, t.right].filter((v) => v > 0.04).length;
  const cutOff = sides >= 2 || Math.max(t.top, t.bottom, t.left, t.right) > 0.25;
  if (stats.area < 0.03) return { cutOff, warning: "Article à peine détecté : vérifiez le détourage ou gardez la photo d'origine." };
  if (stats.area > 0.93) return { cutOff, warning: "Le détourage couvre presque toute l'image : vérifiez le résultat." };
  if (cutOff) return { cutOff, warning: "L'article semble coupé par le bord de la photo d'origine. Reprenez la photo avec plus de marge." };
  return { cutOff };
}

// ---------------------------------------------------------------------------
// Détourage SIMULÉ (mode démonstration, sans IA)
// Méthode : modèle de couleur du fond appris sur les bords + seuil d'Otsu + remplissage depuis les bords.
// Fonctionne sur fond uni ; résultat approximatif, toujours présenté comme une simulation.
// ---------------------------------------------------------------------------

/** Segmentation simulée (sans IA) : composantes de premier plan sur une version réduite. */
export interface Segmentation {
  w: number;
  h: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  /** Numéro de composante de premier plan par pixel, -1 pour le fond. */
  label: Int32Array;
  sizes: number[];
}

export function segmentSimulated(work: Source, maxEdge: number): Segmentation {
  const small = resizeTo(work, maxEdge);
  const w = small.width;
  const h = small.height;
  const d = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const n = w * h;
  const r = new Float32Array(n),
    g = new Float32Array(n),
    b = new Float32Array(n);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    r[j] = d[i];
    g[j] = d[i + 1];
    b[j] = d[i + 2];
  }
  // échantillons du bord
  const border: number[] = [];
  const bw = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (x < bw || y < bw || x >= w - bw || y >= h - bw) border.push(y * w + x);
  // k-moyennes (k=3) sur les couleurs du bord
  const k = 3;
  const cent = Array.from({ length: k }, (_, i) => {
    const idx = border[Math.floor(((i + 0.5) / k) * border.length)];
    return [r[idx], g[idx], b[idx]];
  });
  const assign = new Int32Array(border.length);
  for (let it = 0; it < 8; it++) {
    const acc = Array.from({ length: k }, () => [0, 0, 0, 0]);
    border.forEach((idx, bi) => {
      let best = 0,
        bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = (r[idx] - cent[c][0]) ** 2 + (g[idx] - cent[c][1]) ** 2 + (b[idx] - cent[c][2]) ** 2;
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      assign[bi] = best;
      acc[best][0] += r[idx];
      acc[best][1] += g[idx];
      acc[best][2] += b[idx];
      acc[best][3]++;
    });
    for (let c = 0; c < k; c++) if (acc[c][3]) cent[c] = [acc[c][0] / acc[c][3], acc[c][1] / acc[c][3], acc[c][2] / acc[c][3]];
  }
  // dispersion par cluster
  const spread = new Float32Array(k).fill(1);
  const cnt = new Float32Array(k);
  border.forEach((idx, bi) => {
    const c = assign[bi];
    spread[c] += (r[idx] - cent[c][0]) ** 2 + (g[idx] - cent[c][1]) ** 2 + (b[idx] - cent[c][2]) ** 2;
    cnt[c]++;
  });
  for (let c = 0; c < k; c++) spread[c] = Math.sqrt(spread[c] / Math.max(1, cnt[c])) + 6;
  const valid = Array.from({ length: k }, (_, c) => cnt[c] / border.length > 0.08);

  const dist = new Float32Array(n);
  let maxD = 0;
  for (let j = 0; j < n; j++) {
    let best = Infinity;
    for (let c = 0; c < k; c++) {
      if (!valid[c]) continue;
      const dd = Math.sqrt((r[j] - cent[c][0]) ** 2 + (g[j] - cent[c][1]) ** 2 + (b[j] - cent[c][2]) ** 2) / spread[c];
      if (dd < best) best = dd;
    }
    dist[j] = best;
    if (best > maxD) maxD = best;
  }
  // seuil d'Otsu
  const bins = 128;
  const hist = new Float32Array(bins);
  for (let j = 0; j < n; j++) hist[Math.min(bins - 1, Math.floor((dist[j] / maxD) * bins))]++;
  let sumAll = 0;
  for (let i = 0; i < bins; i++) sumAll += i * hist[i];
  let wB = 0,
    sumB = 0,
    bestT = 0,
    bestVar = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > bestVar) {
      bestVar = v;
      bestT = i;
    }
  }
  const thr = Math.max(2.2, ((bestT + 0.5) / bins) * maxD);

  // fond = pixels proches de la couleur du fond, connectés au bord
  const bg = new Uint8Array(n);
  const stack: number[] = [];
  for (const idx of border) if (dist[idx] < thr && !bg[idx]) {
    bg[idx] = 1;
    stack.push(idx);
  }
  while (stack.length) {
    const j = stack.pop()!;
    const x = j % w;
    const y = (j - x) / w;
    const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
    for (const q of nb) if (q >= 0 && !bg[q] && dist[q] < thr) {
      bg[q] = 1;
      stack.push(q);
    }
  }
  // plus grande composante de premier plan
  const label = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  for (let j = 0; j < n; j++) {
    if (bg[j] || label[j] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    stack.push(j);
    label[j] = id;
    while (stack.length) {
      const q = stack.pop()!;
      size++;
      const x = q % w;
      const y = (q - x) / w;
      const nb = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
      for (const t of nb) if (t >= 0 && !bg[t] && label[t] < 0) {
        label[t] = id;
        stack.push(t);
      }
    }
    sizes.push(size);
  }
  return { w, h, r, g, b, label, sizes };
}

export async function simulateMask(work: Source, W: number, H: number): Promise<MaskData> {
  const { w, h, label, sizes } = segmentSimulated(work, 384);
  const n = w * h;
  const largest = sizes.length ? Math.max(...sizes) : 0;
  const fg = new Float32Array(n);
  for (let j = 0; j < n; j++) if (label[j] >= 0 && sizes[label[j]] >= Math.max(30, largest * 0.15)) fg[j] = 1;

  // adoucissement des bords
  const soft = boxBlur(boxBlur(fg, w, h, 1), w, h, 1);
  const c = makeCanvas(w, h);
  const x2 = ctx2d(c);
  const img = x2.createImageData(w, h);
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    const v = Math.max(0, Math.min(255, Math.round((soft[j] - 0.25) * 2 * 255)));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x2.putImageData(img, 0, 0);
  return maskFromSource(c, W, H);
}

export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const win = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / win;
      const add = src[y * w + Math.min(w - 1, x + r + 1)];
      const sub = src[y * w + Math.max(0, x - r)];
      acc += add - sub;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / win;
      const add = tmp[Math.min(h - 1, y + r + 1) * w + x];
      const sub = tmp[Math.max(0, y - r) * w + x];
      acc += add - sub;
    }
  }
  return out;
}
