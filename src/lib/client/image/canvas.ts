"use client";

export type Source = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

export function sourceSize(s: Source) {
  if (s instanceof HTMLImageElement) return { w: s.naturalWidth, h: s.naturalHeight };
  return { w: s.width, h: s.height };
}

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings) {
  const x = c.getContext("2d", opts);
  if (!x) throw new Error("Canvas 2D indisponible");
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  return x;
}

export function canvasToBlob(c: HTMLCanvasElement, type = "image/jpeg", quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Conversion de l'image impossible"))), type, quality);
  });
}

/** Décode une image en respectant l'orientation EXIF. */
export async function decodeBlob(blob: Blob): Promise<Source> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

/** Redimensionnement de qualité (réductions successives par 2 pour éviter le crénelage). */
export function resizeTo(src: Source, maxEdge: number, opts?: { flatten?: string }): HTMLCanvasElement {
  const { w, h } = sourceSize(src);
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  let cur: Source = src;
  let cw = w;
  let ch = h;
  while (cw / 2 > tw && ch / 2 > th) {
    const nw = Math.round(cw / 2);
    const nh = Math.round(ch / 2);
    const step = makeCanvas(nw, nh);
    ctx2d(step).drawImage(cur, 0, 0, nw, nh);
    cur = step;
    cw = nw;
    ch = nh;
  }
  const out = makeCanvas(tw, th);
  const x = ctx2d(out);
  if (opts?.flatten) {
    x.fillStyle = opts.flatten;
    x.fillRect(0, 0, tw, th);
  }
  x.drawImage(cur, 0, 0, tw, th);
  return out;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image introuvable : ${url}`));
    img.src = url;
  });
}

// sRGB <-> linéaire (tables)
const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  S2L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
export const srgbToLinear = (i: number) => S2L[i];
export function linearToSrgb(x: number) {
  const v = x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}
