"use client";

import type { ExportFrame, Photo } from "../types";
import { canvasToBlob } from "./image/canvas";
import { renderPhoto, type RenderMode, type Stage } from "./image/compose";

/** Cache des aperçus rendus (URL d'objets), pour un affichage instantané lors des allers-retours. */
const urls = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const MAX = 40;

export function previewKey(photo: Photo, stage: Stage, frame: ExportFrame, maxEdge: number, mode: RenderMode, useOriginal = false) {
  return [
    photo.id,
    photo.workKey,
    photo.activeVersionId ?? "-",
    photo.versions.length,
    photo.keepOriginalBackground ? 1 : 0,
    photo.detailCrop ? `${photo.detailCrop.x.toFixed(4)},${photo.detailCrop.y.toFixed(4)},${photo.detailCrop.w.toFixed(4)},${photo.detailCrop.h.toFixed(4)}` : "-",
    photo.adjust.auto ? 1 : 0,
    photo.adjust.exposure,
    photo.adjust.warmth,
    photo.adjust.intensity ?? 100,
    photo.adjust.unwrinkle ?? "d",
    photo.adjust.rotation,
    photo.adjust.autoStraighten ? 1 : 0,
    stage.style,
    stage.sceneId ?? "-",
    stage.margin,
    frame,
    maxEdge,
    mode,
    useOriginal ? 1 : 0,
  ].join("|");
}

export function cachedPreview(key: string) {
  return urls.get(key);
}

export function renderPreview(
  photo: Photo,
  stage: Stage,
  frame: ExportFrame,
  maxEdge: number,
  mode: RenderMode = "final",
  useOriginal = false,
): Promise<string> {
  const key = previewKey(photo, stage, frame, maxEdge, mode, useOriginal);
  const hit = urls.get(key);
  if (hit) return Promise.resolve(hit);
  const inflight = pending.get(key);
  if (inflight) return inflight;
  const p = (async () => {
    const canvas = await renderPhoto({ photo, stage, frame, maxEdge, mode, useOriginal });
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
    const url = URL.createObjectURL(blob);
    urls.set(key, url);
    if (urls.size > MAX) {
      const first = urls.keys().next().value as string;
      URL.revokeObjectURL(urls.get(first)!);
      urls.delete(first);
    }
    return url;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/** URL d'objet pour un fichier stocké (miniatures). */
const blobUrls = new Map<string, Promise<string>>();
export function storedBlobUrl(key: string, loader: () => Promise<Blob | undefined>): Promise<string> {
  let p = blobUrls.get(key);
  if (!p) {
    p = loader().then((b) => {
      if (!b) throw new Error("introuvable");
      return URL.createObjectURL(b);
    });
    p.catch(() => blobUrls.delete(key));
    blobUrls.set(key, p);
  }
  return p;
}
