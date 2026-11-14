"use client";

import { categoryInfo } from "./vinted-info";
import { euros } from "../stock";
import { stripMetadata } from "./image/metadata";
import { zipSync, strToU8 } from "fflate";
import { FIELD_DEFS, LENGTH_LABELS, ROLE_LABELS } from "../constants";
import type { Article, ExportFormat, ExportFrame, Photo } from "../types";
import { getBlob } from "./db";
import { canvasToBlob } from "./image/canvas";
import { renderPhoto } from "./image/compose";
import { slugify } from "./util";

export const EXPORT_MAX_EDGE = 2048;

export function articleSlug(a: Article) {
  const fallback = [a.fields.type.value, a.fields.marque.status === "confirmed" ? a.fields.marque.value : "", a.fields.couleur.value].filter(Boolean).join(" ");
  return slugify(a.listing.title || fallback || "article");
}

export function photoFileName(a: Article, p: Photo, index: number, format: ExportFormat) {
  const n = String(index + 1).padStart(2, "0");
  return `${articleSlug(a)}-${n}-${slugify(ROLE_LABELS[p.role])}.${format === "png" ? "png" : "jpg"}`;
}

export async function exportPhotoBlob(a: Article, p: Photo, format: ExportFormat, frame: ExportFrame): Promise<Blob> {
  const canvas = await renderPhoto({
    photo: p,
    stage: { style: a.style, sceneId: a.sceneId, margin: a.margin },
    frame,
    maxEdge: EXPORT_MAX_EDGE,
    useOriginal: p.choice === "original",
  });
  return canvasToBlob(canvas, format === "png" ? "image/png" : "image/jpeg", 0.93);
}

export function listingDescription(a: Article) {
  return a.listing[a.listing.length] || a.listing.standard || a.listing.courte || a.listing.detaillee;
}

export function listingText(a: Article) {
  const lines = [a.listing.title, "", listingDescription(a)];
  const confirmed = FIELD_DEFS.filter((f) => f.key !== "infos" && a.fields[f.key].status === "confirmed" && a.fields[f.key].value.trim());
  if (confirmed.length || a.measurements.length) {
    lines.push("", "—", "Informations confirmées :");
    for (const f of confirmed) lines.push(`${f.label} : ${a.fields[f.key].value.trim()}`);
    for (const m of a.measurements.filter((m) => m.label && m.value)) lines.push(`${m.label} : ${m.value} cm`);
  }
  const cat = categoryInfo(a);
  const extra: string[] = [];
  if (cat.value && cat.confirmed) extra.push(`Catégorie Vinted : ${cat.value}`);
  if (a.pricing?.askingPrice != null) extra.push(`Prix : ${euros(a.pricing.askingPrice)}`);
  if (a.stock?.ref) extra.push(`Référence : ${a.stock.ref}${a.stock.location ? ` · ${a.stock.location}` : ""}`);
  if (extra.length) lines.push("", "—", "Pour la mise en ligne (à ne pas copier dans l'annonce) :", ...extra);
  lines.push("", `Description ${LENGTH_LABELS[a.listing.length].toLowerCase()} · préparée avec REWEAR STUDIO`);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export async function buildZip(
  a: Article,
  photos: Photo[],
  opts: { format: ExportFormat; frame: ExportFrame; includeOriginals: boolean; includeText: boolean },
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  const total = photos.length + (opts.includeOriginals ? photos.length : 0);
  let done = 0;
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const blob = await exportPhotoBlob(a, p, opts.format, opts.frame);
    files[photoFileName(a, p, i, opts.format)] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
    onProgress?.(++done, total);
    await new Promise((r) => setTimeout(r, 0));
  }
  if (opts.includeOriginals) {
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      const orig = await getBlob(p.originalKey);
      if (orig) {
        const ext = (p.fileName.split(".").pop() || "jpg").toLowerCase();
        // métadonnées retirées (position GPS, appareil, date) sans toucher aux pixels
        files[`originaux/${String(i + 1).padStart(2, "0")}-${slugify(p.fileName.replace(/\.[^.]+$/, ""), "photo")}.${ext}`] = [
          stripMetadata(new Uint8Array(await orig.arrayBuffer())),
          { level: 0 },
        ];
      }
      onProgress?.(++done, total);
    }
  }
  if (opts.includeText) files[`${articleSlug(a)}-annonce.txt`] = [strToU8(listingText(a)), { level: 6 }];
  const zipped = zipSync(files);
  return new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" });
}
