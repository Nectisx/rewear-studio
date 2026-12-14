import { boxBlur } from "./mask";

/**
 * Défroissage sans IA (« repassage » non génératif) : atténue les ombres douces des plis sur le vêtement
 * détouré, sans redessiner l'article.
 *
 * Méthode : filtre guidé (He et al.) sur la luminance, limité au masque du vêtement. Les variations douces
 * et peu contrastées (plis, froissures) sont lissées ; les contours nets et contrastés (logo, impression,
 * coutures, taches) sont gardés. Le grain fin du tissu est remis par-dessus, et l'éclairage d'ensemble
 * (très basse fréquence) est conservé. La correction est ajoutée à la luminance seulement : les couleurs
 * ne bougent pas.
 *
 * @param d pixels RGBA modifiés sur place
 * @param alpha masque du vêtement (0..255), même taille que l'image
 * @param strength force 0..1 (0 = aucun effet)
 */
export function unwrinkleRgba(d: Uint8ClampedArray, w: number, h: number, alpha: ArrayLike<number>, strength: number) {
  if (strength <= 0 || w < 8 || h < 8) return;
  const n = w * h;
  let x0 = w,
    x1 = -1,
    y0 = h,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (alpha[y * w + x] > 127) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return;
  const size = Math.max(x1 - x0, y1 - y0);

  const L = new Float32Array(n);
  const m = new Float32Array(n);
  const Lm = new Float32Array(n);
  const LLm = new Float32Array(n);
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const a = alpha[j] / 255;
    L[j] = l;
    m[j] = a;
    Lm[j] = l * a;
    LLm[j] = l * l * a;
  }

  // filtre guidé pondéré par le masque (le fond ne déteint pas sur le vêtement)
  const r = Math.max(2, Math.round(size * 0.06));
  const sig = 0.08 * Math.min(1, strength);
  const eps = sig * sig;
  const mm = boxBlur(m, w, h, r);
  const sI = boxBlur(Lm, w, h, r);
  const sII = boxBlur(LLm, w, h, r);
  const am = new Float32Array(n);
  const bm = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const wsum = mm[j] + 1e-6;
    const mean = sI[j] / wsum;
    const v = Math.max(0, sII[j] / wsum - mean * mean);
    const a = v / (v + eps);
    am[j] = a * m[j];
    bm[j] = (mean - a * mean) * m[j];
  }
  const sa = boxBlur(am, w, h, r);
  const sb = boxBlur(bm, w, h, r);
  const q = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const wsum = mm[j] + 1e-6;
    q[j] = (sa[j] / wsum) * L[j] + sb[j] / wsum;
  }

  // grain fin du tissu remis (petite amplitude seulement : les plis marqués ne reviennent pas)
  const FINE_CAP = 0.02;
  const Lb = boxBlur(L, w, h, 1);
  const qb = boxBlur(q, w, h, 1);
  const out = new Float32Array(n);
  const outm = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const fine = Math.max(-FINE_CAP, Math.min(FINE_CAP, L[j] - Lb[j]));
    out[j] = qb[j] + fine;
    outm[j] = out[j] * m[j];
  }

  // éclairage d'ensemble conservé (moyenne locale très large inchangée)
  const R = Math.max(4, Math.round(size * 0.25));
  const gm = boxBlur(m, w, h, R);
  const gIn = boxBlur(Lm, w, h, R);
  const gOut = boxBlur(outm, w, h, R);
  const blend = Math.min(1, strength * 1.5);
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    const a = m[j];
    if (a <= 0.5) continue;
    const k = Math.min(1, (a - 0.5) * 4) * blend;
    const wsum = gm[j] + 1e-6;
    const target = out[j] + (gIn[j] - gOut[j]) / wsum;
    const delta = (target - L[j]) * k * 255;
    d[i] = d[i] + delta;
    d[i + 1] = d[i + 1] + delta;
    d[i + 2] = d[i + 2] + delta;
  }
}

/** Réglage 0..100 de l'interface vers la force du défroissage. */
export const unwrinkleAmount = (v: number) => Math.min(1, Math.max(0, v / 100));
