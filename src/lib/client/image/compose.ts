"use client";

/**
 * Composition fidèle : les pixels de l'article proviennent toujours de la photo d'origine.
 * Seuls changent l'environnement (fond, ombre), le cadrage et, de façon plafonnée,
 * l'exposition et la balance des blancs. Aucun pixel de l'article n'est régénéré.
 */

import { DEFAULT_UNWRINKLE, FRAME_LABELS, MARGIN_LABELS, STYLE_COLORS, STYLE_TEXTURES } from "../../constants";
import type { BackgroundStyle, ExportFrame, Margin, Photo, PhotoAdjust, PhotoVersion } from "../../types";
import { getBlob } from "../db";
import { useStudio } from "../store";
import { ctx2d, decodeBlob, linearToSrgb, loadImage, makeCanvas, resizeTo, sourceSize, srgbToLinear, type Source } from "./canvas";
import { unwrinkleAmount, unwrinkleRgba } from "./unwrinkle";
import { boxBlur, downsampleMask, maskFromSource, maskStats, rotatedBox, type MaskData, type MaskStats } from "./mask";

class LRU<V> {
  private map = new Map<string, V>();
  constructor(
    private max: number,
    private onEvict?: (v: V) => void,
  ) {}
  get(k: string) {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: V) {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) {
      const first = this.map.keys().next().value as string;
      const old = this.map.get(first);
      this.map.delete(first);
      if (old !== undefined) this.onEvict?.(old);
    }
  }
  delete(k: string) {
    this.map.delete(k);
  }
  deletePrefix(prefix: string) {
    for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) this.map.delete(k);
  }
}

const closeSource = (s: Source) => {
  if (typeof ImageBitmap !== "undefined" && s instanceof ImageBitmap) s.close();
};

const sourceCache = new LRU<Promise<Source>>(6, (p) => p.then(closeSource).catch(() => {}));
const maskCache = new LRU<Promise<MaskData>>(6);
const statsCache = new LRU<MaskStats>(30);
const autoCache = new LRU<AutoParams>(60);
const cutoutCache = new LRU<HTMLCanvasElement>(3);
const tonedCache = new LRU<HTMLCanvasElement>(3);
const shadowCache = new LRU<{ ambient: HTMLCanvasElement; contact: HTMLCanvasElement }>(12);
const removedCache = new LRU<HTMLCanvasElement>(2);
const changesCache = new LRU<HTMLCanvasElement>(2);
const textureCache = new Map<string, Promise<HTMLImageElement>>();

export function getSource(key: string): Promise<Source> {
  let p = sourceCache.get(key);
  if (!p) {
    p = getBlob(key).then((b) => {
      if (!b) throw new Error("Fichier introuvable dans le stockage local.");
      return decodeBlob(b);
    });
    p.catch(() => sourceCache.delete(key));
    sourceCache.set(key, p);
  }
  return p;
}

function getMask(version: PhotoVersion, W: number, H: number): Promise<MaskData> {
  const k = `${version.maskKey}:${W}x${H}`;
  let p = maskCache.get(k);
  if (!p) {
    p = getBlob(version.maskKey).then(async (b) => {
      if (!b) throw new Error("Masque introuvable dans le stockage local.");
      const src = await decodeBlob(b);
      const m = maskFromSource(src, W, H);
      closeSource(src);
      return m;
    });
    p.catch(() => maskCache.delete(k));
    maskCache.set(k, p);
  }
  return p;
}

function getStats(version: PhotoVersion, mask: MaskData): MaskStats {
  let s = statsCache.get(version.maskKey);
  if (!s) {
    s = maskStats(mask);
    statsCache.set(version.maskKey, s);
  }
  return s;
}

function getTexture(url: string) {
  let p = textureCache.get(url);
  if (!p) {
    p = loadImage(url);
    p.catch(() => textureCache.delete(url));
    textureCache.set(url, p);
  }
  return p;
}

/** Libère les caches d'une photo (après régénération ou suppression). */
export function forgetPhoto(photoId: string) {
  cutoutCache.deletePrefix(photoId);
  tonedCache.deletePrefix(photoId);
}

/** Pixels de l'article pour une version : image repassée (générative) ou image d'origine. */
function versionSourceKey(photo: Photo, version: PhotoVersion | null) {
  return version?.imageKey ?? photo.workKey;
}

// ---------------------------------------------------------------------------
// Lumière et balance des blancs automatiques (modérées, plafonnées)
// ---------------------------------------------------------------------------

export interface AutoParams {
  gains: [number, number, number];
  ev: number;
}

async function getAutoParams(photo: Photo, version: PhotoVersion | null): Promise<AutoParams> {
  const srcKey = versionSourceKey(photo, version);
  const k = `${srcKey}:${version?.maskKey ?? "none"}`;
  const cached = autoCache.get(k);
  if (cached) return cached;
  const work = await getSource(srcKey);
  const small = resizeTo(work, 384);
  const w = small.width;
  const h = small.height;
  const d = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let m: MaskData | null = null;
  if (version) m = downsampleMask(await getMask(version, photo.workWidth, photo.workHeight), Math.max(w, h));

  const lum: number[] = [];
  let sr = 0,
    sg = 0,
    sb = 0,
    count = 0;
  const neutral: { l: number; r: number; g: number; b: number }[] = [];
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const r = srgbToLinear(d[i]);
    const g = srgbToLinear(d[i + 1]);
    const b = srgbToLinear(d[i + 2]);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum.push(l);
    const isBg = m ? m.a[Math.min(m.a.length - 1, j)] < 26 : true;
    if (!isBg) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (l > 0.1 && l < 0.92 && mx > 0 && (mx - mn) / mx < 0.24) neutral.push({ l, r, g, b });
  }
  let gains: [number, number, number] = [1, 1, 1];
  if (neutral.length > lum.length * 0.015) {
    // sans masque : référence = parties claires et neutres (méthode « patch blanc »)
    const ref = m ? neutral : neutral.sort((a, b) => b.l - a.l).slice(0, Math.max(20, Math.floor(neutral.length * 0.2)));
    for (const p of ref) {
      sr += p.r;
      sg += p.g;
      sb += p.b;
      count++;
    }
    const mr = sr / count,
      mg = sg / count,
      mb = sb / count;
    const gray = (mr + mg + mb) / 3;
    const strength = 0.55;
    const clamp = (v: number) => Math.min(1.08, Math.max(0.92, v));
    gains = [clamp(1 + (gray / mr - 1) * strength), clamp(1 + (gray / mg - 1) * strength), clamp(1 + (gray / mb - 1) * strength)];
  }
  lum.sort((a, b) => a - b);
  const p97 = lum[Math.floor(lum.length * 0.97)] ?? 0.7;
  const clipped = lum.filter((v) => v > 0.97).length / lum.length;
  let ev = 0;
  if (p97 < 0.6) ev = Math.min(0.4, Math.log2(0.7 / Math.max(0.05, p97)));
  else if (clipped > 0.06) ev = -0.12;
  const out = { gains, ev: Math.round(ev * 100) / 100 };
  autoCache.set(k, out);
  return out;
}

function buildLuts(gains: [number, number, number], ev: number): Uint8Array[] {
  const e = Math.pow(2, ev);
  return gains.map((g) => {
    const lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      let x = srgbToLinear(v) * g * e;
      // compression douce des hautes lumières (pas d'écrêtage brutal)
      if (x > 0.85) x = 0.85 + 0.15 * (1 - Math.exp(-(x - 0.85) / 0.15));
      lut[v] = linearToSrgb(x);
    }
    return lut;
  });
}

function effectiveTone(adjust: PhotoAdjust, auto: AutoParams) {
  const warm = adjust.warmth / 100;
  // intensité : 0 = pas de correction auto, 1 = correction auto complète (déjà plafonnée)
  const k = adjust.auto ? Math.min(1, Math.max(0, (adjust.intensity ?? 100) / 100)) : 0;
  const base = auto.gains.map((g) => 1 + (g - 1) * k) as [number, number, number];
  const gains: [number, number, number] = [base[0] * (1 + 0.07 * warm), base[1], base[2] * (1 - 0.07 * warm)];
  const ev = auto.ev * k + (adjust.exposure / 100) * 0.7;
  return { gains, ev };
}

const toneKey = (a: PhotoAdjust) => `${a.auto ? 1 : 0}|${a.intensity ?? 100}|${a.exposure}|${a.warmth}`;

async function getToned(photo: Photo, version: PhotoVersion | null): Promise<HTMLCanvasElement> {
  const srcKey = versionSourceKey(photo, version);
  const k = `${photo.id}:${srcKey}:${version?.maskKey ?? "-"}:${toneKey(photo.adjust)}`;
  const hit = tonedCache.get(k);
  if (hit) return hit;
  const work = await getSource(srcKey);
  const { w, h } = sourceSize(work);
  const c = makeCanvas(w, h);
  const x = ctx2d(c, { willReadFrequently: true });
  x.drawImage(work, 0, 0);
  const tone = effectiveTone(photo.adjust, await getAutoParams(photo, version));
  if (tone.ev !== 0 || tone.gains.some((g) => g !== 1)) {
    const luts = buildLuts(tone.gains, tone.ev);
    const img = x.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = luts[0][d[i]];
      d[i + 1] = luts[1][d[i + 1]];
      d[i + 2] = luts[2][d[i + 2]];
    }
    x.putImageData(img, 0, 0);
  }
  tonedCache.set(k, c);
  return c;
}

async function getCutout(photo: Photo, version: PhotoVersion): Promise<HTMLCanvasElement> {
  // repassage IA déjà appliqué : pas de défroissage en plus
  const unwrinkle = version.generative ? 0 : unwrinkleAmount(photo.adjust.unwrinkle ?? DEFAULT_UNWRINKLE);
  const k = `${photo.id}:${version.id}:${toneKey(photo.adjust)}:${unwrinkle}`;
  const hit = cutoutCache.get(k);
  if (hit) return hit;
  const toned = await getToned(photo, version);
  const W = toned.width;
  const H = toned.height;
  const mask = await getMask(version, W, H);
  const c = makeCanvas(W, H);
  const x = ctx2d(c, { willReadFrequently: true });
  x.drawImage(toned, 0, 0);
  const img = x.getImageData(0, 0, W, H);
  const d = img.data;
  unwrinkleRgba(d, W, H, mask.a, unwrinkle);
  for (let j = 0, i = 3; j < mask.a.length; j++, i += 4) d[i] = mask.a[j];
  x.putImageData(img, 0, 0);
  cutoutCache.set(k, c);
  return c;
}

function getShadows(version: PhotoVersion, mask: MaskData, stats: MaskStats) {
  const hit = shadowCache.get(version.maskKey);
  if (hit) return hit;
  const small = downsampleMask(mask, 360);
  const f = new Float32Array(small.a.length);
  for (let i = 0; i < f.length; i++) f[i] = small.a[i] / 255;
  const itemPx = Math.max(stats.bbox.w * small.w, stats.bbox.h * small.h);
  const blur = (r: number) => {
    let out: Float32Array = f;
    const rr = Math.max(1, Math.round(r));
    for (let i = 0; i < 3; i++) out = boxBlur(out, small.w, small.h, rr);
    return out;
  };
  const toCanvas = (arr: Float32Array) => {
    const c = makeCanvas(small.w, small.h);
    const x = ctx2d(c);
    const img = x.createImageData(small.w, small.h);
    for (let j = 0, i = 0; j < arr.length; j++, i += 4) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
      img.data[i + 3] = Math.round(Math.min(1, arr[j]) * 255);
    }
    x.putImageData(img, 0, 0);
    return c;
  };
  const res = { ambient: toCanvas(blur(itemPx * 0.02)), contact: toCanvas(blur(itemPx * 0.005)) };
  shadowCache.set(version.maskKey, res);
  return res;
}

function getRemovedOverlay(version: PhotoVersion, mask: MaskData) {
  const hit = removedCache.get(version.maskKey);
  if (hit) return hit;
  const c = makeCanvas(mask.w, mask.h);
  const x = ctx2d(c);
  const img = x.createImageData(mask.w, mask.h);
  for (let j = 0, i = 0; j < mask.a.length; j++, i += 4) {
    img.data[i] = 255;
    img.data[i + 1] = 72;
    img.data[i + 2] = 72;
    img.data[i + 3] = Math.round((255 - mask.a[j]) * 0.55);
  }
  x.putImageData(img, 0, 0);
  removedCache.set(version.maskKey, c);
  return c;
}

/** Carte des pixels modifiés par le repassage IA (différence avec la photo d'origine), dans l'article. */
async function getChangesOverlay(photo: Photo, version: PhotoVersion, mask: MaskData) {
  const hit = changesCache.get(version.id);
  if (hit) return hit;
  const W = mask.w;
  const H = mask.h;
  const read = async (key: string) => {
    const src = await getSource(key);
    const c = makeCanvas(W, H);
    const x = ctx2d(c, { willReadFrequently: true });
    x.drawImage(src, 0, 0, W, H);
    return x.getImageData(0, 0, W, H).data;
  };
  const [a, b] = await Promise.all([read(photo.workKey), read(version.imageKey ?? photo.workKey)]);
  const diff = new Float32Array(W * H);
  for (let j = 0, i = 0; j < diff.length; j++, i += 4) {
    const d = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    diff[j] = mask.a[j] > 64 ? d / 3 : 0;
  }
  const soft = boxBlur(diff, W, H, 2);
  const c = makeCanvas(W, H);
  const x = ctx2d(c);
  const img = x.createImageData(W, H);
  for (let j = 0, i = 0; j < soft.length; j++, i += 4) {
    const v = Math.min(1, Math.max(0, (soft[j] - 6) / 40));
    img.data[i] = 255;
    img.data[i + 1] = 196;
    img.data[i + 2] = 40;
    img.data[i + 3] = Math.round(v * 220);
  }
  x.putImageData(img, 0, 0);
  changesCache.set(version.id, c);
  return c;
}

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

export type RenderMode = "final" | "before" | "removed" | "changes";

/** Réglages de présentation de l'article utiles au rendu. */
export interface Stage {
  style: BackgroundStyle;
  sceneId: string | null;
  margin: Margin;
}

export interface RenderRequest {
  photo: Photo;
  stage: Stage;
  frame: ExportFrame;
  maxEdge: number;
  mode?: RenderMode;
  /** Exporter la photo d'origine (aucun ajustement, aucun changement de fond). */
  useOriginal?: boolean;
}

function outputSize(frame: ExportFrame, srcRatio: number, maxEdge: number) {
  const ratio = FRAME_LABELS[frame].ratio ?? srcRatio;
  return ratio >= 1 ? { w: maxEdge, h: Math.round(maxEdge / ratio) } : { w: Math.round(maxEdge * ratio), h: maxEdge };
}

export function activeVersion(photo: Photo): PhotoVersion | null {
  return photo.versions.find((v) => v.id === photo.activeVersionId) ?? photo.versions[photo.versions.length - 1] ?? null;
}

export function effectiveStyle(photo: Photo, articleStyle: BackgroundStyle): BackgroundStyle {
  return photo.keepOriginalBackground || photo.detailCrop ? "original" : articleStyle;
}

export async function renderPhoto(req: RenderRequest): Promise<HTMLCanvasElement> {
  const { photo, frame, maxEdge } = req;
  const mode = req.mode ?? "final";
  const style = effectiveStyle(photo, req.stage.style);
  const version = activeVersion(photo);
  if (req.useOriginal || style === "original" || !version) {
    return renderLightOnly(photo, version?.generative ? null : version, frame, maxEdge, req.useOriginal || mode !== "final");
  }
  return renderCutout(photo, version, { ...req.stage, style }, frame, maxEdge, mode);
}

async function renderCutout(
  photo: Photo,
  version: PhotoVersion,
  stage: Stage,
  frame: ExportFrame,
  maxEdge: number,
  mode: RenderMode,
): Promise<HTMLCanvasElement> {
  const style = stage.style;
  const W = photo.workWidth;
  const H = photo.workHeight;
  const mask = await getMask(version, W, H);
  const stats = getStats(version, mask);
  const angle = (((photo.adjust.autoStraighten ? version.autoAngle : 0) + photo.adjust.rotation) * Math.PI) / 180;
  const cx = stats.centroid.x * W;
  const cy = stats.centroid.y * H;
  const rb = rotatedBox(stats.points, W, H, cx, cy, angle);
  const margin = Math.max(W, H) * 0.004;
  const bw = Math.max(8, rb.w + margin * 2);
  const bh = Math.max(8, rb.h + margin * 2);

  const out = outputSize(frame, W / H, maxEdge);
  const c = makeCanvas(out.w, out.h);
  const x = ctx2d(c);
  const pad = MARGIN_LABELS[stage.margin]?.pad ?? 0.075;
  const s = Math.min((out.w * (1 - 2 * pad)) / bw, (out.h * (1 - 2 * pad)) / bh, (2.5 * Math.max(out.w, out.h)) / Math.max(W, H));
  const qcx = (rb.minX + rb.maxX) / 2;
  const qcy = (rb.minY + rb.maxY) / 2;

  const place = (ox = 0, oy = 0) => {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.translate(out.w / 2 + ox, out.h / 2 + oy);
    x.scale(s, s);
    x.translate(-qcx, -qcy);
    x.rotate(angle);
    x.translate(-cx, -cy);
  };

  if (mode !== "final") {
    // Avant : la photo d'origine avec exactement la même géométrie, pour une comparaison pixel à pixel.
    x.fillStyle = "#18181b";
    x.fillRect(0, 0, out.w, out.h);
    const work = await getSource(photo.workKey);
    place();
    x.drawImage(work, 0, 0, W, H);
    if (mode === "removed") x.drawImage(getRemovedOverlay(version, mask), 0, 0, W, H);
    if (mode === "changes" && version.generative) x.drawImage(await getChangesOverlay(photo, version, mask), 0, 0, W, H);
    x.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  await drawBackground(x, stage, out.w, out.h);
  const shadows = getShadows(version, mask, stats);
  const itemOut = Math.max(bw, bh) * s;
  const textured = !!STYLE_TEXTURES[style] || style === "scene";
  const plain = style === "gris" || style === "beige";
  const ambientAlpha = style === "blanc" ? 0.2 : plain ? 0.24 : 0.34;
  const contactAlpha = style === "blanc" ? 0.2 : plain ? 0.24 : 0.32;
  x.globalAlpha = ambientAlpha;
  place(itemOut * 0.004, itemOut * 0.016);
  x.drawImage(shadows.ambient, 0, 0, W, H);
  x.globalAlpha = contactAlpha;
  place(0, itemOut * 0.004);
  x.drawImage(shadows.contact, 0, 0, W, H);
  x.globalAlpha = 1;

  const cutout = await getCutout(photo, version);
  place();
  x.drawImage(cutout, 0, 0, W, H);
  x.setTransform(1, 0, 0, 1, 0, 0);

  if (textured) {
    const g = x.createRadialGradient(out.w / 2, out.h / 2, Math.min(out.w, out.h) * 0.35, out.w / 2, out.h / 2, Math.max(out.w, out.h) * 0.75);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.07)");
    x.fillStyle = g;
    x.fillRect(0, 0, out.w, out.h);
  }
  return c;
}

async function drawBackground(x: CanvasRenderingContext2D, stage: Stage, w: number, h: number) {
  const style = stage.style;
  if (style === "scene") {
    const scene = stage.sceneId ? useStudio.getState().scenes[stage.sceneId] : undefined;
    if (scene) {
      const img = await getSource(scene.blobKey);
      const { w: iw, h: ih } = sourceSize(img);
      const sc = Math.max(w / iw, h / ih);
      x.drawImage(img, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
      return;
    }
    // scène supprimée : repli sur fond blanc
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, w, h);
    return;
  }
  const tex = STYLE_TEXTURES[style];
  if (tex) {
    const img = await getTexture(tex);
    const sc = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * sc;
    const dh = img.naturalHeight * sc;
    x.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return;
  }
  x.fillStyle = STYLE_COLORS[style] ?? "#ffffff";
  x.fillRect(0, 0, w, h);
  if (style === "gris") {
    // très léger dégradé de studio
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0.04)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
}

/** Fond d'origine : lumière et rotation manuelle seulement, cadrage sans couper l'article. */
async function renderLightOnly(
  photo: Photo,
  version: PhotoVersion | null,
  frame: ExportFrame,
  maxEdge: number,
  raw: boolean | undefined,
): Promise<HTMLCanvasElement> {
  const W = photo.workWidth;
  const H = photo.workHeight;
  const src: Source = raw ? await getSource(photo.workKey) : await getToned(photo, version);
  const crop = photo.detailCrop;
  let rx = 0,
    ry = 0,
    rw = W,
    rh = H;
  if (crop) {
    rx = crop.x * W;
    ry = crop.y * H;
    rw = Math.max(16, crop.w * W);
    rh = Math.max(16, crop.h * H);
  }
  const out = outputSize(frame, rw / rh, maxEdge);
  const ratio = out.w / out.h;

  // Fenêtre au bon format contenant l'article (si sa position est connue), sinon cadrage « contenir ».
  let fit: "exact" | "contain" = frame === "original" ? "exact" : "contain";
  if (frame !== "original" && version && !crop) {
    const b = version.bbox;
    const m = 0.06;
    const bx = Math.max(0, (b.x - m) * W);
    const by = Math.max(0, (b.y - m) * H);
    const bx2 = Math.min(W, (b.x + b.w + m) * W);
    const by2 = Math.min(H, (b.y + b.h + m) * H);
    let ww = Math.max(bx2 - bx, (by2 - by) * ratio);
    let hh = ww / ratio;
    if (ww <= W && hh <= H) {
      // agrandir au maximum dans l'image tout en restant centré sur l'article
      const grow = Math.min(W / ww, H / hh);
      ww *= grow;
      hh *= grow;
      const ccx = (bx + bx2) / 2;
      const ccy = (by + by2) / 2;
      rx = Math.min(Math.max(0, ccx - ww / 2), W - ww);
      ry = Math.min(Math.max(0, ccy - hh / 2), H - hh);
      rw = ww;
      rh = hh;
      fit = "exact";
    }
  } else if (frame !== "original" && crop) {
    // agrandir la zone de détail au bon format, à l'intérieur de la photo
    const ww = Math.max(rw, rh * ratio);
    const hh = ww / ratio;
    if (ww <= W && hh <= H) {
      const ccx = rx + rw / 2;
      const ccy = ry + rh / 2;
      rx = Math.min(Math.max(0, ccx - ww / 2), W - ww);
      ry = Math.min(Math.max(0, ccy - hh / 2), H - hh);
      rw = ww;
      rh = hh;
      fit = "exact";
    }
  }

  const c = makeCanvas(out.w, out.h);
  const x = ctx2d(c);
  const rot = ((raw ? 0 : photo.adjust.rotation) * Math.PI) / 180;

  if (fit === "contain") {
    // fond flou issu de la même photo : rien n'est inventé, et l'article n'est jamais coupé
    const tiny = makeCanvas(24, Math.max(1, Math.round(24 / ratio)));
    ctx2d(tiny).drawImage(src, rx, ry, rw, rh, 0, 0, tiny.width, tiny.height);
    x.drawImage(tiny, -out.w * 0.05, -out.h * 0.05, out.w * 1.1, out.h * 1.1);
    x.fillStyle = "rgba(0,0,0,0.06)";
    x.fillRect(0, 0, out.w, out.h);
    const sc = Math.min(out.w / rw, out.h / rh);
    x.save();
    x.translate(out.w / 2, out.h / 2);
    x.rotate(rot);
    x.drawImage(src, rx, ry, rw, rh, (-rw * sc) / 2, (-rh * sc) / 2, rw * sc, rh * sc);
    x.restore();
  } else {
    const sc = Math.max(out.w / rw, out.h / rh);
    const cover = rot ? Math.abs(Math.cos(rot)) + Math.abs(Math.sin(rot)) * Math.max(ratio, 1 / ratio) : 1;
    x.save();
    x.translate(out.w / 2, out.h / 2);
    x.rotate(rot);
    x.scale(cover, cover);
    x.drawImage(src, rx, ry, rw, rh, (-rw * sc) / 2, (-rh * sc) / 2, rw * sc, rh * sc);
    x.restore();
  }
  return c;
}

/** Clarté et saturation moyennes du vêtement (pixels du masque), pour conseiller un fond. */
const toneCache = new Map<string, { lum: number; sat: number }>();
export async function garmentTone(photo: Photo, version: PhotoVersion): Promise<{ lum: number; sat: number }> {
  const hit = toneCache.get(version.id);
  if (hit) return hit;
  const src = await getSource(versionSourceKey(photo, version));
  const small = resizeTo(src, 200);
  const w = small.width;
  const h = small.height;
  const d = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const m = downsampleMask(await getMask(version, photo.workWidth, photo.workHeight), Math.max(w, h));
  let lum = 0,
    sat = 0,
    n = 0;
  for (let j = 0, i = 0; j < w * h; j++, i += 4) {
    if ((m.a[Math.min(m.a.length - 1, j)] ?? 0) < 200) continue;
    const r = d[i] / 255,
      g = d[i + 1] / 255,
      b = d[i + 2] / 255;
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sat += mx > 0 ? (mx - mn) / mx : 0;
    n++;
  }
  const out = n ? { lum: lum / n, sat: sat / n } : { lum: 0.5, sat: 0.5 };
  toneCache.set(version.id, out);
  return out;
}
