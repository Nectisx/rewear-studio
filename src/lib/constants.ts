import type { BackgroundStyle, FieldKey, PhotoRole, ExportFrame, DescriptionLength, Margin, PresetSettings } from "./types";

export const MAX_PHOTOS_PER_ARTICLE = 20;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Côté long maximal de l'image de travail envoyée au détourage (reste sous la limite de 4,5 Mo de Vercel). */
export const WORK_MAX_EDGE = 2048;
export const THUMB_MAX_EDGE = 480;
/** Gros plans (étiquette, logo, détail, défaut) : assez grands pour lire le texte d'une étiquette. */
export const ANALYSIS_MAX_EDGE = 1024;
/** Vues d'ensemble : 768 px suffisent pour la forme, la couleur et les défauts visibles, pour moins cher. */
export const ANALYSIS_OVERVIEW_EDGE = 768;
/** Au plus 6 photos par analyse (vues d'ensemble et étiquettes d'abord) : chaque photo envoyée est facturée. */
export const ANALYSIS_MAX_PHOTOS = 6;
export const ACCEPTED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export const ROLE_LABELS: Record<PhotoRole, string> = {
  face: "Face",
  dos: "Dos",
  logo: "Logo",
  etiquette: "Étiquette",
  detail: "Détail",
  defaut: "Défaut",
  autre: "Autre",
};

export const ROLE_ORDER: PhotoRole[] = ["face", "dos", "logo", "etiquette", "detail", "defaut", "autre"];

/** Rôles de gros plan : on garde le fond d'origine par défaut. */
export const CLOSEUP_ROLES: PhotoRole[] = ["logo", "etiquette", "detail", "defaut"];

export const STYLE_LABELS: Record<BackgroundStyle, { label: string; hint: string }> = {
  blanc: { label: "Fond blanc", hint: "Blanc propre, ombre douce" },
  gris: { label: "Gris clair", hint: "Studio neutre" },
  beige: { label: "Beige", hint: "Uni chaud et doux" },
  tapis: { label: "Tapis blanc", hint: "Texture bouclette" },
  "tapis-noir": { label: "Tapis noir", hint: "Texture poils courts" },
  parquet: { label: "Parquet clair", hint: "Chêne clair" },
  beton: { label: "Béton gris", hint: "Béton ciré" },
  pierre: { label: "Pierre claire", hint: "Calcaire naturel" },
  drap: { label: "Drap blanc", hint: "Coton, plis doux" },
  scene: { label: "Scène réaliste", hint: "Générée par IA" },
  original: { label: "Fond d'origine", hint: "Lumière améliorée seulement" },
};

/** Fonds locaux (sans IA), dans l'ordre d'affichage. */
export const STYLE_ORDER: BackgroundStyle[] = ["blanc", "gris", "beige", "tapis", "tapis-noir", "parquet", "beton", "pierre", "drap", "original"];

export const MARGIN_LABELS: Record<Margin, { label: string; pad: number }> = {
  serre: { label: "Serré", pad: 0.04 },
  normal: { label: "Normal", pad: 0.075 },
  large: { label: "Large", pad: 0.12 },
};

/**
 * Scènes réalistes générées une fois par IA (fond seul, sans vêtement), puis réutilisées.
 * Le vêtement est ensuite posé dessus avec ses pixels d'origine.
 */
export const SCENE_CATALOG: { id: string; label: string; hint: string; prompt: string }[] = [
  {
    id: "tapis-noir-plante",
    label: "Tapis noir et plante",
    hint: "Tapis noir, plante verte dans un coin",
    prompt:
      "an empty black shaggy rug filling the whole frame, with one green potted plant (monstera leaves) partially visible in the top right corner",
  },
  { id: "gris-studio", label: "Gris studio", hint: "Fond papier gris, lumière douce", prompt: "a seamless light grey photo studio paper backdrop, smooth and even, with a very soft natural vignette" },
  { id: "beton-reel", label: "Béton réel", hint: "Sol en béton ciré", prompt: "a smooth light grey polished concrete floor with subtle natural texture" },
  { id: "lin-beige", label: "Lin beige", hint: "Drap en lin bien tendu", prompt: "a flat, well stretched natural beige linen bedsheet without folds, with soft fabric texture" },
  { id: "parquet-chevron", label: "Parquet chevron", hint: "Chêne clair en chevrons", prompt: "a light oak herringbone parquet floor" },
  { id: "marbre-blanc", label: "Marbre blanc", hint: "Marbre veiné de gris", prompt: "a white marble surface with soft grey veins" },
];

/** Défroissage sans IA par défaut (0..100) : plis atténués, logo et défauts gardés. */
export const DEFAULT_UNWRINKLE = 70;

export const DEFAULT_PRESET_SETTINGS: PresetSettings = {
  style: "blanc",
  sceneId: null,
  margin: "normal",
  frame: "portrait",
  format: "jpeg",
  includeOriginals: false,
  includeText: true,
  length: "standard",
  adjust: { auto: true, exposure: 0, warmth: 0, autoStraighten: true },
  dewrinkle: false,
  closeupsKeepBackground: true,
};

export const STYLE_COLORS: Partial<Record<BackgroundStyle, string>> = {
  blanc: "#ffffff",
  gris: "#e9e9e7",
  beige: "#ece4d6",
};

export const STYLE_TEXTURES: Partial<Record<BackgroundStyle, string>> = {
  tapis: "/backgrounds/tapis-blanc.jpg",
  "tapis-noir": "/backgrounds/tapis-noir.jpg",
  parquet: "/backgrounds/parquet-clair.jpg",
  beton: "/backgrounds/beton-gris.jpg",
  pierre: "/backgrounds/pierre-claire.jpg",
  drap: "/backgrounds/drap-blanc.jpg",
};

/** Rôles sur lesquels le repassage IA est interdit (le détail doit rester strictement d'origine). */
export const NO_DEWRINKLE_ROLES: PhotoRole[] = ["logo", "etiquette", "detail", "defaut"];

export const FRAME_LABELS: Record<ExportFrame, { label: string; ratio: number | null }> = {
  original: { label: "Cadrage d'origine", ratio: null },
  carre: { label: "Carré 1:1", ratio: 1 },
  portrait: { label: "Portrait 3:4", ratio: 3 / 4 },
};

export const LENGTH_LABELS: Record<DescriptionLength, string> = {
  courte: "Courte",
  standard: "Standard",
  detaillee: "Détaillée",
};

export const FIELD_DEFS: { key: FieldKey; label: string; placeholder: string; sensitive: boolean; visual: boolean }[] = [
  { key: "type", label: "Type d'article", placeholder: "Short, pull, veste…", sensitive: false, visual: true },
  { key: "marque", label: "Marque", placeholder: "À confirmer", sensitive: true, visual: false },
  { key: "taille", label: "Taille", placeholder: "À confirmer", sensitive: true, visual: false },
  { key: "couleur", label: "Couleur", placeholder: "Bleu marine…", sensitive: false, visual: true },
  { key: "etat", label: "État", placeholder: "À confirmer", sensitive: true, visual: false },
  { key: "matiere", label: "Matière", placeholder: "À confirmer", sensitive: true, visual: false },
  { key: "coupe", label: "Coupe", placeholder: "Droite, oversize…", sensitive: false, visual: true },
  { key: "details", label: "Détails visibles", placeholder: "Logo brodé, cordon de serrage…", sensitive: false, visual: true },
  { key: "infos", label: "Informations complémentaires", placeholder: "Porté deux fois, envoi sous 48 h…", sensitive: false, visual: false },
];

export const SENSITIVE_FIELDS: FieldKey[] = FIELD_DEFS.filter((f) => f.sensitive).map((f) => f.key);
export const VISUAL_FIELDS: FieldKey[] = FIELD_DEFS.filter((f) => f.visual).map((f) => f.key);

/** États Vinted. */
export const CONDITIONS = ["Neuf avec étiquette", "Neuf sans étiquette", "Très bon état", "Bon état", "Satisfaisant"] as const;

export const MEASUREMENT_PRESETS = ["Largeur aisselles", "Longueur", "Tour de taille", "Longueur d'entrejambe", "Longueur de manche"];

/** Fond conseillé selon le vêtement : gris clair pour un vêtement clair (blanc, crème), blanc sinon. */
export function adviseBackground(tone: { lum: number; sat: number }): { style: "blanc" | "gris"; reason: string } {
  const light = tone.lum > 0.68 && tone.sat < 0.22;
  return light
    ? { style: "gris", reason: "vêtement clair : le gris le fait ressortir" }
    : { style: "blanc", reason: "vêtement foncé ou coloré : le blanc le fait ressortir" };
}
