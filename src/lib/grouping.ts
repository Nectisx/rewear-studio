/**
 * Regroupement des photos d'un lot par vêtement, sans IA.
 *
 * Les photos d'un même vêtement sont prises à la suite : on parcourt le lot dans l'ordre de prise de vue
 * et on coupe quand un indice fort apparaît :
 * - une photo « séparateur » (feuille blanche, main) : coupure certaine, la photo est écartée ;
 * - un long écart de temps ;
 * - une vue d'ensemble dont les couleurs diffèrent nettement de l'article en cours.
 * Les gros plans (étiquette, détail) suivent l'article en cours : leur couleur ne compte pas.
 */
export interface ImportFeatures {
  /** Couleur moyenne de l'article en L*a*b*. */
  lab: [number, number, number];
  /** Histogramme RGB 4×4×4 normalisé des pixels de l'article. */
  hist: number[];
  /** Empreinte visuelle de 64 bits (hexadécimal). */
  hash: string;
  fgArea: number;
  lum: number;
  sat: number;
  texture: number;
  skin: number;
  separator: "feuille" | "main" | null;
}

export interface GroupInput {
  id: string;
  /** Heure de prise de vue en ms, ou null si inconnue. */
  time: number | null;
  /** Vue d'ensemble de l'article (et non gros plan). */
  overview: boolean;
  features: ImportFeatures;
}

export interface GroupingResult {
  groups: string[][];
  separators: string[];
  /** Raison de chaque coupure, pour l'expliquer à l'écran (clé : id de la première photo du groupe). */
  reasons: Record<string, string>;
}

/** Distance de couleur entre deux photos, de 0 (identiques) à 1 (très différentes). */
export function colorDistance(a: ImportFeatures, b: ImportFeatures): number {
  const dE = Math.hypot(a.lab[0] - b.lab[0], a.lab[1] - b.lab[1], a.lab[2] - b.lab[2]);
  let bc = 0;
  for (let k = 0; k < 64; k++) bc += Math.sqrt((a.hist[k] ?? 0) * (b.hist[k] ?? 0));
  const histDist = Math.min(1, Math.max(0, 1 - bc));
  return 0.5 * Math.min(1, dE / 35) + 0.5 * histDist;
}

export function hashDistance(a: string, b: string): number {
  let d = 0;
  for (let k = 0; k < Math.min(a.length, b.length); k++) {
    let x = parseInt(a[k], 16) ^ parseInt(b[k], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function groupPhotos(items: GroupInput[]): GroupingResult {
  const groups: string[][] = [];
  const separators: string[] = [];
  const reasons: Record<string, string> = {};
  let current: string[] = [];
  let ref: ImportFeatures | null = null; // première vue d'ensemble du vêtement en cours
  let prev: GroupInput | null = null;
  let afterSeparator = false;

  const close = () => {
    if (current.length) groups.push(current);
    current = [];
    ref = null;
  };

  for (const it of items) {
    if (it.features.separator) {
      separators.push(it.id);
      close();
      afterSeparator = true;
      prev = null;
      continue;
    }
    if (current.length && prev) {
      const dt = it.time != null && prev.time != null ? Math.abs(it.time - prev.time) / 1000 : null;
      const nearDuplicate = hashDistance(it.features.hash, prev.features.hash) <= 8;
      const timeScore = dt == null ? 0 : clamp((dt - 30) / 150);
      const cd = ref && it.overview ? colorDistance(it.features, ref) : 0;
      const colorScore = it.overview && ref ? clamp((cd - 0.25) / 0.35) : 0;
      let reason: string | null = null;
      if (dt != null && dt > 900) reason = `${Math.round(dt / 60)} min d'écart`;
      else if (!nearDuplicate && timeScore + colorScore >= 1) {
        reason =
          colorScore >= 0.5 && timeScore >= 0.5
            ? "couleurs différentes et temps écoulé"
            : colorScore >= timeScore
              ? "couleurs différentes"
              : `${Math.round((dt ?? 0) / 60) || 1} min d'écart`;
      }
      if (reason) {
        close();
        reasons[it.id] = reason;
      }
    } else if (afterSeparator) {
      reasons[it.id] = "photo séparateur";
    }
    afterSeparator = false;
    current.push(it.id);
    if (!ref && it.overview) ref = it.features;
    prev = it;
  }
  close();
  return { groups, separators, reasons };
}
