import type { BackgroundStyle, Photo, PhotoRole } from "./types";

/**
 * Note de qualité d'une photo, sur 10, sans IA ni appel réseau.
 * Elle reprend les contrôles déjà faits par l'app (détourage, lumière, cadrage, netteté)
 * et dit, pour chaque point, ce qui va et ce qu'il faut corriger.
 *
 * Barème : fond 3 · lumière 3 · cadrage 2 · netteté 2.
 */

export type ScoreAxis = "fond" | "lumiere" | "cadrage" | "nettete";

export interface ScoreItem {
  axis: ScoreAxis;
  label: string;
  points: number;
  max: number;
  ok: boolean;
  /** Ce qui va, ou la correction à faire. */
  advice: string;
}

export interface PhotoScore {
  /** Note entière de 0 à 10. */
  score: number;
  items: ScoreItem[];
  /** La retouche n'est pas encore faite : la note est provisoire. */
  provisional: boolean;
}

const CLOSEUPS: PhotoRole[] = ["logo", "etiquette", "detail", "defaut"];
const BLUR_LIMIT = 12;
const SMALL_ITEM_AREA = 0.12;

function versionOf(photo: Photo) {
  return photo.versions.find((v) => v.id === photo.activeVersionId) ?? photo.versions[photo.versions.length - 1] ?? null;
}

function item(axis: ScoreAxis, label: string, max: number, points: number, advice: string): ScoreItem {
  return { axis, label, max, points, ok: points === max, advice };
}

export function scorePhoto(photo: Photo, articleStyle: BackgroundStyle): PhotoScore {
  const q = photo.quality;
  const closeupBackground = photo.keepOriginalBackground || !!photo.detailCrop;
  const isCloseupRole = CLOSEUPS.includes(photo.role);
  const usesCutout = !closeupBackground && articleStyle !== "original";
  const matching = photo.versions.filter((v) => !!v.generative === !!photo.dewrinkle);
  const busy = photo.job.status === "queued" || photo.job.status === "running";
  const provisional = usesCutout && (matching.length === 0 || busy) && photo.job.status !== "error";
  const version = versionOf(photo);

  // Fond
  let fond: ScoreItem;
  if (closeupBackground) fond = item("fond", "Fond", 3, 3, "Gros plan : le fond d'origine est gardé, c'est voulu.");
  else if (articleStyle === "original") fond = item("fond", "Fond", 3, 1, "Fond d'origine gardé : choisissez un fond (blanc, pierre, drap…) pour faire ressortir l'article.");
  else if (photo.job.status === "error") fond = item("fond", "Fond", 3, 0, "La retouche a échoué : relancez-la.");
  else if (provisional) fond = item("fond", "Fond", 3, 0, busy ? "Retouche en cours…" : "Pas encore retouchée : lancez la retouche pour remplacer le fond.");
  else if (photo.choice === "original") fond = item("fond", "Fond", 3, 1, "Version d'origine choisie pour l'export : le fond n'est pas remplacé.");
  else if (version && (version.maskArea < 0.03 || version.maskArea > 0.93))
    fond = item("fond", "Fond", 3, 1, "Détourage douteux : vérifiez la vue « Retiré » ou gardez l'originale.");
  else fond = item("fond", "Fond", 3, 3, "Fond remplacé, article détouré.");

  // Lumière
  const strong = Math.abs(photo.adjust.warmth) >= 20 || Math.abs(photo.adjust.exposure) >= 35;
  let lumiere: ScoreItem;
  if (strong) lumiere = item("lumiere", "Lumière", 3, 1, "Réglage fort : les couleurs risquent d'être faussées. Revenez vers 0.");
  else if (q.isDark && !photo.adjust.auto) lumiere = item("lumiere", "Lumière", 3, 1, "Photo sombre et correction automatique coupée : activez-la ou reprenez la photo à la lumière du jour.");
  else if (q.isDark) lumiere = item("lumiere", "Lumière", 3, 2, "Photo sombre, relevée avec modération. Près d'une fenêtre, ce sera mieux.");
  else lumiere = item("lumiere", "Lumière", 3, 3, "Lumière correcte.");

  // Cadrage
  let cadrage: ScoreItem;
  if (q.cutOff) cadrage = item("cadrage", "Cadrage", 2, 0, "Article coupé par le bord de la photo : reprenez-la avec plus de marge.");
  else if (!closeupBackground && version && version.bbox.w * version.bbox.h < SMALL_ITEM_AREA)
    cadrage = item("cadrage", "Cadrage", 2, 1, "Article petit dans la photo : rapprochez-vous pour garder plus de détails.");
  else cadrage = item("cadrage", "Cadrage", 2, 2, closeupBackground ? "Gros plan bien cadré." : "Article entier, recadré et centré.");

  // Netteté
  let nettete: ScoreItem;
  const blurry = q.isBlurry ?? (q.blurScore !== undefined && q.blurScore < BLUR_LIMIT);
  if (blurry && isCloseupRole) nettete = item("nettete", "Netteté", 2, 0, "Gros plan flou : le texte ou le détail risque d'être illisible. Reprenez-le.");
  else if (blurry) nettete = item("nettete", "Netteté", 2, 1, "Photo un peu floue : tenez le téléphone immobile ou posez-le.");
  else nettete = item("nettete", "Netteté", 2, 2, "Photo nette.");

  const items = [fond, lumiere, cadrage, nettete];
  return { score: items.reduce((s, i) => s + i.points, 0), items, provisional };
}

/** Moyenne des photos exportées (une décimale), ou null s'il n'y en a aucune. */
export function scoreArticle(photos: Photo[], articleStyle: BackgroundStyle): number | null {
  const list = photos.filter((p) => p.includeInExport);
  if (!list.length) return null;
  const total = list.reduce((s, p) => s + scorePhoto(p, articleStyle).score, 0);
  return Math.round((total / list.length) * 10) / 10;
}

export function scoreTone(score: number): "good" | "fair" | "poor" {
  return score >= 8 ? "good" : score >= 5 ? "fair" : "poor";
}
