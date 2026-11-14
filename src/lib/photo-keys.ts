import type { Photo } from "./types";

/** Tous les fichiers rattachés à une photo : original, image de travail, miniature, masques, retouches. */
export function photoBlobKeys(p: Photo): string[] {
  return [
    p.originalKey,
    p.workKey,
    p.thumbKey,
    p.job?.pendingImageKey ?? "",
    ...(p.versions ?? []).flatMap((v) => [v.maskKey, v.imageKey ?? ""]),
  ].filter(Boolean);
}
