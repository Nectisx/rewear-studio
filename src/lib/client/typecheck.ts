import { CLOSEUP_ROLES } from "../constants";
import type { Article, Photo, PhotoRole } from "../types";
import { isOverview, looksLikeLabel } from "./image/shot";

/** Contrôle du type d'article sans IA : la silhouette des vues d'ensemble (haut ou bas) contre le type saisi. */

export type Family = "haut" | "bas";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const TOPS = [
  "t shirt", "tshirt", "tee shirt", "tee", "pull", "sweat", "hoodie", "chemise", "chemisier", "polo", "debardeur", "top",
  "veste", "blouson", "manteau", "gilet", "cardigan", "maillot", "haut", "doudoune", "parka", "blazer", "tunique", "crop top", "jersey",
];
const BOTTOMS = ["short", "bermuda", "pantalon", "jean", "jogging", "jogger", "legging", "pantacourt", "cargo", "chino", "bas de survetement"];

const has = (text: string, words: string[]) => words.some((w) => ` ${text} `.includes(` ${w} `) || ` ${text} `.includes(` ${w}s `));

/** Famille (haut ou bas) d'un type saisi, ou null si on ne sait pas (robe, ensemble, chaussures…). */
export function typeFamily(value: string): Family | null {
  const t = norm(value);
  if (!t) return null;
  const top = has(t, TOPS);
  const bottom = has(t, BOTTOMS);
  return top === bottom ? null : top ? "haut" : "bas";
}

/** Silhouette des vues d'ensemble (face, dos) ; null si inconnue ou contradictoire. */
export function photoSilhouette(photos: Photo[]): Family | null {
  const seen = new Set(
    photos.filter((p) => (p.role === "face" || p.role === "dos") && p.shot?.silhouette).map((p) => p.shot!.silhouette!),
  );
  return seen.size === 1 ? [...seen][0] : null;
}

/** Type saisi contraire à la silhouette des photos, quand l'IA n'a rien observé. Renvoie la famille vue. */
export function localTypeMismatch(a: Article, photos: Photo[]): Family | null {
  if (a.analysis.observed?.type) return null; // l'analyse IA fait foi quand elle existe
  const typed = typeFamily(a.fields.type.value);
  const seen = photoSilhouette(photos);
  return typed && seen && typed !== seen ? seen : null;
}

export const FAMILY_LABELS: Record<Family, string> = {
  haut: "un haut (manches, pas de jambes)",
  bas: "un bas (deux jambes séparées)",
};

export const TYPE_CHOICES: Record<Family, string[]> = {
  haut: ["T-shirt", "Pull", "Sweat", "Chemise", "Veste"],
  bas: ["Short", "Pantalon", "Jean", "Jogging"],
};

export interface MainPhotoIssue {
  kind: "role" | "cadrage";
  /** Meilleure remplaçante (vue d'ensemble de préférence). */
  best: Photo | null;
  /** Rôles à corriger en même temps, quand ceux d'origine étaient inversés. */
  roles?: { best: PhotoRole; main: PhotoRole };
}

/**
 * La photo principale est-elle un mauvais choix de miniature ? Soit son rôle est un gros plan,
 * soit, d'après la lecture sans IA, elle ne montre pas l'article en entier alors qu'une autre photo le fait.
 * Renvoie la meilleure remplaçante et, si les rôles étaient inversés, les rôles à corriger.
 */
export function mainPhotoIssue(a: Article, photos: Photo[]): MainPhotoIssue | null {
  const main = photos[0];
  if (!main) return null;
  const shots = photos.flatMap((p) => (p.shot ? [p.shot] : []));
  const whole = (p: Photo) => !!p.shot && shots.length >= 2 && isOverview(p.shot, shots);
  const closeupRole = CLOSEUP_ROLES.includes(main.role);
  const notWhole = !!main.shot && shots.length >= 2 && !whole(main) && photos.some((p) => p !== main && whole(p));
  if (!closeupRole && !notWhole) return null;
  const others = photos.filter((p) => p !== main);
  // vues d'ensemble d'abord (quel que soit leur rôle), la face puis la plus détaillée (imprimé, logo)
  const wholes = others.filter(whole).sort((x, y) => Number(y.role === "face") - Number(x.role === "face") || y.shot!.texture - x.shot!.texture);
  const best =
    others.find((p) => p.id === a.analysis.mainPhotoId) ??
    wholes[0] ??
    others.find((p) => p.role === "face") ??
    others.find((p) => !CLOSEUP_ROLES.includes(p.role)) ??
    null;
  let roles: MainPhotoIssue["roles"];
  if (best && whole(best)) {
    const overview = (r: PhotoRole) => r === "face" || r === "dos";
    // la remplaçante devient une vue d'ensemble ; l'ancienne principale, si elle n'en est pas une, devient un gros plan
    const bestRole: PhotoRole = overview(best.role) ? best.role : overview(main.role) ? main.role : "face";
    const mainRole: PhotoRole =
      (overview(main.role) || main.role === "autre") && !whole(main) ? (main.shot && looksLikeLabel(main.shot) ? "etiquette" : "detail") : main.role;
    if (bestRole !== best.role || mainRole !== main.role) roles = { best: bestRole, main: mainRole };
  }
  return { kind: closeupRole ? "role" : "cadrage", best, roles };
}
