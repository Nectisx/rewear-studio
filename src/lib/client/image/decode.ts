"use client";

import { ACCEPTED_MIME, MAX_FILE_BYTES, THUMB_MAX_EDGE, WORK_MAX_EDGE } from "../../constants";
import type { ShotInfo } from "../../types";
import { canvasToBlob, ctx2d, decodeBlob, resizeTo, sourceSize, srgbToLinear } from "./canvas";
import { analyzeShot } from "./shot";
import { readCaptureTime } from "./exif-time";
import { computeFeatures } from "./features";
import type { ImportFeatures } from "../../grouping";

export class ImportError extends Error {
  constructor(
    message: string,
    public hint?: string,
  ) {
    super(message);
  }
}

export function isHeic(file: File) {
  return /image\/hei(c|f)/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

const HEIC_HINT =
  "La conversion automatique a échoué. Sur iPhone : Réglages › Appareil photo › Formats › « Le plus compatible » pour les prochaines photos, ou importez-la depuis la galerie avec le bouton « Galerie » (iOS la convertit en JPEG).";

/** Convertit une photo HEIC (iPhone) en JPEG dans le navigateur. Le convertisseur (3 Mo) n'est chargé qu'au besoin. */
async function heicToJpeg(file: File): Promise<File> {
  const { heicTo } = await import("heic-to/next");
  const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.93 });
  return new File([jpeg], file.name.replace(/\.(heic|heif)$/i, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
}

export interface PreparedImport {
  original: Blob;
  mime: string;
  width: number;
  height: number;
  work: Blob;
  workWidth: number;
  workHeight: number;
  thumb: Blob;
  blurScore: number;
  isDark: boolean;
  shot?: ShotInfo;
  /** Heure de prise de vue (EXIF), sinon date du fichier. */
  time: number | null;
  timeSource: "exif" | "fichier" | null;
  /** Signature pour le regroupement par vêtement (import en masse). */
  features?: ImportFeatures;
  /** Le fichier d'origine était en HEIC et a été converti en JPEG. */
  convertedFromHeic?: boolean;
}

export function validateFile(file: File): void {
  const heic = isHeic(file);
  const accepted = (ACCEPTED_MIME as readonly string[]).includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!accepted && !heic) {
    throw new ImportError(`« ${file.name} » n'est pas une image prise en charge.`, "Formats acceptés : JPEG, PNG et WebP.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new ImportError(`« ${file.name} » dépasse ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} Mo.`, "Réduisez la photo ou exportez-la en JPEG.");
  }
  if (file.size === 0) throw new ImportError(`« ${file.name} » est vide.`);
}

export async function prepareImport(file: File, opts?: { features?: boolean }): Promise<PreparedImport> {
  validateFile(file);
  const heic = isHeic(file);
  // l'heure est lue sur le fichier d'origine : la conversion HEIC ne garde pas les métadonnées
  const exifTime = await readCaptureTime(file);
  let src;
  let converted = false;
  try {
    src = await decodeBlob(file);
  } catch {
    if (!heic) throw new ImportError(`Impossible de lire « ${file.name} ».`, "Le fichier est peut-être corrompu. Réexportez-le en JPEG.");
    try {
      file = await heicToJpeg(file);
      src = await decodeBlob(file);
      converted = true;
    } catch {
      throw new ImportError(`La photo HEIC « ${file.name} » n'a pas pu être convertie.`, HEIC_HINT);
    }
  }
  const { w, h } = sourceSize(src);
  if (w < 200 || h < 200) throw new ImportError(`« ${file.name} » est trop petite (${w}×${h}).`, "Utilisez une photo d'au moins 800 px de côté.");

  const work = resizeTo(src, WORK_MAX_EDGE, { flatten: "#ffffff" });
  const thumb = resizeTo(work, THUMB_MAX_EDGE);
  if ("close" in src && typeof src.close === "function") src.close();

  const [workBlob, thumbBlob] = await Promise.all([canvasToBlob(work, "image/jpeg", 0.92), canvasToBlob(thumb, "image/jpeg", 0.82)]);
  const { blurScore, mean } = measure(work);
  let shot: ShotInfo | undefined;
  let features: ImportFeatures | undefined;
  try {
    shot = analyzeShot(work);
    if (opts?.features) features = computeFeatures(work);
  } catch {
    // la lecture rapide est un plus : l'import ne doit jamais échouer à cause d'elle
  }

  return {
    original: file,
    mime: converted ? "image/jpeg" : heic ? "image/heic" : file.type || "image/jpeg",
    width: w,
    height: h,
    work: workBlob,
    workWidth: work.width,
    workHeight: work.height,
    thumb: thumbBlob,
    blurScore,
    isDark: mean < 0.07,
    shot,
    time: exifTime ?? (file.lastModified || null),
    timeSource: exifTime ? "exif" : file.lastModified ? "fichier" : null,
    features,
    convertedFromHeic: converted || undefined,
  };
}

/** Netteté (variance du laplacien) et luminosité moyenne, mesurées sur une version réduite. */
function measure(work: HTMLCanvasElement) {
  const small = resizeTo(work, 512);
  const { width: w, height: h } = small;
  const d = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    g[j] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    sum += 0.2126 * srgbToLinear(d[i]) + 0.7152 * srgbToLinear(d[i + 1]) + 0.0722 * srgbToLinear(d[i + 2]);
  }
  let m = 0;
  let m2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      m += lap;
      m2 += lap * lap;
      n++;
    }
  }
  const mean = m / n;
  return { blurScore: m2 / n - mean * mean, mean: sum / (w * h) };
}
