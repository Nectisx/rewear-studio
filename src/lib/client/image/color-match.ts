"use client";

import { canvasToBlob, ctx2d, decodeBlob, makeCanvas } from "./canvas";
import type { MaskData } from "./mask";

/**
 * Repassage IA : un modèle génératif peut assombrir ou ternir le vêtement (un t-shirt marine rendu noir).
 * On ramène les couleurs du vêtement repassé à celles de la photo d'origine : moyenne et écart par canal,
 * mesurés sur les seuls pixels du vêtement (masques de détourage). Les plis disparus restent disparus,
 * la teinte annoncée reste celle du vrai vêtement.
 */

interface Stats {
  mean: [number, number, number];
  sd: [number, number, number];
  n: number;
}

function garmentStats(px: Uint8ClampedArray, a: Uint8Array): Stats {
  const sum = [0, 0, 0];
  const sq = [0, 0, 0];
  let n = 0;
  // un pixel sur deux suffit, seulement là où le vêtement est franc (bords exclus)
  for (let i = 0; i < a.length; i += 2) {
    if (a[i] < 200) continue;
    const o = i * 4;
    for (let c = 0; c < 3; c++) {
      const v = px[o + c];
      sum[c] += v;
      sq[c] += v * v;
    }
    n++;
  }
  const mean = sum.map((s) => s / Math.max(1, n)) as Stats["mean"];
  const sd = sq.map((s, c) => Math.sqrt(Math.max(1, s / Math.max(1, n) - mean[c] * mean[c]))) as Stats["sd"];
  return { mean, sd, n };
}

async function pixels(blob: Blob, w: number, h: number) {
  const src = await decodeBlob(blob);
  const canvas = makeCanvas(w, h);
  const x = ctx2d(canvas, { willReadFrequently: true });
  x.drawImage(src, 0, 0, w, h);
  if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) src.close();
  return { canvas, x, img: x.getImageData(0, 0, w, h) };
}

/** Renvoie l'image repassée aux couleurs d'origine, ou null si l'écart est négligeable (ou mesure impossible). */
export async function matchGarmentColors(generated: Blob, genMask: MaskData, original: Blob, origMask: MaskData): Promise<Blob | null> {
  const { w, h } = genMask;
  if (origMask.w !== w || origMask.h !== h) return null;
  const gen = await pixels(generated, w, h);
  const org = await pixels(original, w, h);
  const g = garmentStats(gen.img.data, genMask.a);
  const o = garmentStats(org.img.data, origMask.a);
  if (g.n < 2000 || o.n < 2000) return null;
  const close = [0, 1, 2].every((c) => Math.abs(g.mean[c] - o.mean[c]) < 4 && Math.abs(g.sd[c] / o.sd[c] - 1) < 0.1);
  if (close) return null;
  // contraste plafonné : on corrige une dérive de teinte, on ne réinvente pas la matière
  const k = [0, 1, 2].map((c) => Math.min(2, Math.max(0.5, o.sd[c] / g.sd[c])));
  const d = gen.img.data;
  for (let i = 0; i < genMask.a.length; i++) {
    const t = genMask.a[i] / 255;
    if (t === 0) continue;
    const p = i * 4;
    for (let c = 0; c < 3; c++) {
      const v = (d[p + c] - g.mean[c]) * k[c] + o.mean[c];
      d[p + c] = d[p + c] * (1 - t) + v * t;
    }
  }
  gen.x.putImageData(gen.img, 0, 0);
  return canvasToBlob(gen.canvas, "image/jpeg", 0.94);
}
