"use client";

import { create } from "zustand";
import { MAX_FILE_BYTES, MAX_PHOTOS_PER_ARTICLE } from "../constants";
import { groupPhotos, type ImportFeatures } from "../grouping";
import type { ShotInfo } from "../types";
import { createArticleFromPrepared, type PreparedPhotoRef } from "./actions";
import { deleteBlobs, putBlob } from "./db";
import { ImportError, isHeic, prepareImport } from "./image/decode";
import { looksLikeLabel } from "./image/shot";
import { flushNow } from "./store";
import { uid } from "./util";

/**
 * Import en masse : les photos sont préparées et enregistrées une par une (originaux, images de travail,
 * miniatures), puis regroupées par vêtement. Rien n'est créé tant que vous n'avez pas validé les groupes.
 * L'état du lot est gardé dans le navigateur : un rechargement reprend là où vous en étiez.
 */
export interface StagedPhoto extends PreparedPhotoRef {
  id: string;
  time: number | null;
  timeSource: "exif" | "fichier" | null;
  overview: boolean;
  features?: ImportFeatures;
  convertedFromHeic?: boolean;
}

export interface BulkState {
  photos: Record<string, StagedPhoto>;
  /** Groupes validables : listes d'ids, dans l'ordre de prise de vue. */
  groups: string[][];
  /** Photos reconnues comme séparateurs (écartées). */
  separators: string[];
  /** Photos écartées à la main. */
  excluded: string[];
  /** Pour chaque photo écartée : les autres photos de son vêtement au moment où elle a été écartée. */
  excludedFrom: Record<string, string[]>;
  /** Raison affichée au début de chaque groupe (clé : id de la première photo). */
  reasons: Record<string, string>;
  /** Les groupes ont été retouchés à la main : un nouvel ajout ne les recalcule pas. */
  edited: boolean;
  preparing: { done: number; total: number } | null;
  errors: { file: string; message: string; hint?: string }[];
}

const KEY = "rewear-bulk-v1";
const EMPTY: BulkState = { photos: {}, groups: [], separators: [], excluded: [], excludedFrom: {}, reasons: {}, edited: false, preparing: null, errors: [] };

function load(): BulkState {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<BulkState>), preparing: null };
  } catch {
    // lot illisible : on repart de zéro
  }
  return EMPTY;
}

export const useBulk = create<BulkState>(() => EMPTY);
let loaded = false;

/** Charge le lot enregistré (une seule fois, côté navigateur). */
export function initBulk() {
  if (loaded) return;
  loaded = true;
  useBulk.setState(load());
}

function save() {
  try {
    const state: Partial<BulkState> = { ...useBulk.getState() };
    delete state.preparing;
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // stockage plein ou indisponible : le lot reste utilisable pendant la session
  }
}

function set(fn: (s: BulkState) => Partial<BulkState>) {
  useBulk.setState((s) => fn(s));
  save();
}

/** Fichiers transmis par le tableau de bord (dépôt d'un dossier ou de plus de 20 photos). */
let pending: File[] | null = null;
export function handOffBulkFiles(files: File[]) {
  pending = files;
}
export function takeHandOff(): File[] | null {
  const f = pending;
  pending = null;
  return f;
}

const IMAGE_RE = /\.(jpe?g|png|webp|heic|heif)$/i;
export function isImageFile(f: File) {
  return f.type.startsWith("image/") || IMAGE_RE.test(f.name) || isHeic(f);
}

const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

function sortedIds(photos: Record<string, StagedPhoto>, ids: string[]) {
  return [...ids].sort((a, b) => {
    const pa = photos[a],
      pb = photos[b];
    const ta = pa.time ?? Number.MAX_SAFE_INTEGER,
      tb = pb.time ?? Number.MAX_SAFE_INTEGER;
    return ta !== tb ? ta - tb : collator.compare(pa.fileName, pb.fileName);
  });
}

function computeGroups(photos: Record<string, StagedPhoto>, ids: string[]) {
  const order = sortedIds(photos, ids);
  return groupPhotos(
    order.map((id) => {
      const p = photos[id];
      return {
        id,
        time: p.time,
        overview: p.overview,
        features: p.features ?? { lab: [50, 0, 0], hist: [], hash: "0".repeat(16), fgArea: 0, lum: 0, sat: 0, texture: 0, skin: 0, separator: null },
      };
    }),
  );
}

/** Regroupe tout le lot automatiquement (annule les retouches manuelles). */
export function regroupAll() {
  set((s) => {
    const r = computeGroups(s.photos, Object.keys(s.photos));
    return { groups: r.groups, separators: r.separators, reasons: r.reasons, excluded: [], excludedFrom: {}, edited: false };
  });
}

let running = false;

/** Ajoute des fichiers au lot : préparation, enregistrement, puis regroupement. */
export async function addBulkFiles(files: File[]) {
  const s0 = useBulk.getState();
  const known = new Set(Object.values(s0.photos).map((p) => `${p.fileName}|${p.size}`));
  const list = files.filter((f) => isImageFile(f) && !known.has(`${f.name}|${f.size}`));
  const ignored = files.length - list.length;
  if (!list.length) {
    if (ignored) set((s) => ({ errors: [...s.errors, { file: `${ignored} fichier(s)`, message: "Déjà dans le lot ou pas une photo : ignoré(s)." }] }));
    return;
  }
  if (running) {
    // un import est déjà en cours : on attend sa fin avant d'enchaîner
    await new Promise<void>((resolve) => {
      const unsub = useBulk.subscribe((s) => {
        if (!s.preparing) {
          unsub();
          resolve();
        }
      });
    });
  }
  running = true;
  const added: string[] = [];
  const errors: BulkState["errors"] = [];
  let done = 0;
  useBulk.setState({ preparing: { done: 0, total: list.length } });

  const worker = async (queue: File[]) => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      try {
        if (f.size > MAX_FILE_BYTES) throw new ImportError(`« ${f.name} » dépasse ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} Mo.`, "Réduisez la photo ou exportez-la en JPEG.");
        const prep = await prepareImport(f, { features: true });
        const id = uid("s_");
        const staged: StagedPhoto = {
          id,
          fileName: prep.original instanceof File ? prep.original.name : f.name,
          mime: prep.mime,
          size: f.size,
          width: prep.width,
          height: prep.height,
          originalKey: uid("o_"),
          workKey: uid("w_"),
          thumbKey: uid("t_"),
          workWidth: prep.workWidth,
          workHeight: prep.workHeight,
          blurScore: prep.blurScore,
          isDark: prep.isDark,
          shot: prep.shot,
          time: prep.time,
          timeSource: prep.timeSource,
          overview: isOverviewShot(prep.shot),
          features: prep.features,
          convertedFromHeic: prep.convertedFromHeic,
        };
        await Promise.all([putBlob(staged.originalKey, prep.original), putBlob(staged.workKey, prep.work), putBlob(staged.thumbKey, prep.thumb)]);
        added.push(id);
        useBulk.setState((s) => ({ photos: { ...s.photos, [id]: staged } }));
      } catch (e) {
        errors.push(e instanceof ImportError ? { file: f.name, message: e.message, hint: e.hint } : { file: f.name, message: `Import de « ${f.name} » impossible.` });
      }
      done++;
      useBulk.setState({ preparing: { done, total: list.length } });
    }
  };
  const queue = [...list];
  await Promise.all([worker(queue), worker(queue)]);

  set((s) => {
    const errs = [...s.errors, ...errors];
    if (ignored) errs.push({ file: `${ignored} fichier(s)`, message: "Déjà dans le lot ou pas une photo : ignoré(s)." });
    if (!s.edited) {
      const r = computeGroups(s.photos, Object.keys(s.photos));
      return { groups: r.groups, separators: r.separators, reasons: r.reasons, excluded: [], excludedFrom: {}, preparing: null, errors: errs };
    }
    // groupes retouchés à la main : les nouvelles photos forment leurs propres groupes, à la suite
    const r = computeGroups(s.photos, added);
    return { groups: [...s.groups, ...r.groups], separators: [...s.separators, ...r.separators], reasons: { ...s.reasons, ...r.reasons }, preparing: null, errors: errs };
  });
  running = false;
}

/** Vue d'ensemble : l'article tient une bonne part de l'image et n'a pas l'allure d'une étiquette. */
function isOverviewShot(shot?: ShotInfo) {
  if (!shot) return true;
  return shot.area >= 0.12 && Math.max(shot.bboxW, shot.bboxH) >= 0.5 && !looksLikeLabel(shot);
}

// ---- retouches manuelles des groupes ----

const tidy = (groups: string[][]) => groups.filter((g) => g.length);

/** Déplace une photo vers un groupe (index), ou vers un nouveau groupe placé après « afterGroup ». */
export function movePhoto(photoId: string, target: number | { newAfter: number }) {
  set((s) => {
    const groups = s.groups.map((g) => g.filter((id) => id !== photoId));
    const separators = s.separators.filter((id) => id !== photoId);
    const excluded = s.excluded.filter((id) => id !== photoId);
    if (typeof target === "number") groups[target]?.push(photoId);
    else groups.splice(target.newAfter + 1, 0, [photoId]);
    // garder l'ordre de prise de vue dans le groupe d'arrivée
    const sorted = groups.map((g) => sortedIds(s.photos, g));
    const excludedFrom = { ...s.excludedFrom };
    delete excludedFrom[photoId];
    return { groups: tidy(sorted), separators, excluded, excludedFrom, edited: true };
  });
}

export function mergeWithPrevious(groupIndex: number) {
  set((s) => {
    if (groupIndex <= 0 || groupIndex >= s.groups.length) return {};
    const groups = [...s.groups];
    groups[groupIndex - 1] = sortedIds(s.photos, [...groups[groupIndex - 1], ...groups[groupIndex]]);
    groups.splice(groupIndex, 1);
    return { groups, edited: true };
  });
}

/** Coupe un groupe : la photo à la position « at » et les suivantes forment un nouveau groupe. */
export function splitGroup(groupIndex: number, at: number) {
  set((s) => {
    const g = s.groups[groupIndex];
    if (!g || at <= 0 || at >= g.length) return {};
    const groups = [...s.groups];
    groups.splice(groupIndex, 1, g.slice(0, at), g.slice(at));
    const reasons = { ...s.reasons, [g[at]]: "coupé à la main" };
    return { groups, reasons, edited: true };
  });
}

/** Écarte une photo du lot (ou la réintègre dans le groupe le plus proche dans le temps). */
export function toggleExcluded(photoId: string) {
  set((s) => {
    if (s.excluded.includes(photoId) || s.separators.includes(photoId)) {
      const groups = s.groups.map((g) => [...g]);
      const t = s.photos[photoId]?.time ?? 0;
      const peers = s.excludedFrom[photoId];
      const home = peers?.length ? groups.findIndex((g) => g.some((id) => peers.includes(id))) : -1;
      if (home >= 0) {
        // retour dans le vêtement d'où elle a été écartée
        groups[home] = sortedIds(s.photos, [...groups[home], photoId]);
      } else if (peers && peers.length === 0) {
        // elle formait un vêtement à elle seule : il est recréé à sa place dans l'ordre de prise de vue
        const at = groups.findIndex((g) => (s.photos[g[0]]?.time ?? Number.MAX_SAFE_INTEGER) > t);
        groups.splice(at < 0 ? groups.length : at, 0, [photoId]);
      } else {
        // séparateur réintégré, ou vêtement d'origine disparu : le vêtement le plus proche dans le temps
        let best = 0,
          bestD = Infinity;
        groups.forEach((g, i) => {
          for (const id of g) {
            const d = Math.abs((s.photos[id]?.time ?? 0) - t);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        });
        if (groups.length) groups[best] = sortedIds(s.photos, [...groups[best], photoId]);
        else groups.push([photoId]);
      }
      const excludedFrom = { ...s.excludedFrom };
      delete excludedFrom[photoId];
      return { groups, excluded: s.excluded.filter((id) => id !== photoId), excludedFrom, separators: s.separators.filter((id) => id !== photoId), edited: true };
    }
    const peers = (s.groups.find((g) => g.includes(photoId)) ?? []).filter((id) => id !== photoId);
    return {
      groups: tidy(s.groups.map((g) => g.filter((id) => id !== photoId))),
      excluded: [...s.excluded, photoId],
      excludedFrom: { ...s.excludedFrom, [photoId]: peers },
      edited: true,
    };
  });
}

export function clearErrors() {
  set(() => ({ errors: [] }));
}

/** Abandonne le lot : les fichiers enregistrés pour lui sont supprimés. */
export async function discardBulk() {
  const s = useBulk.getState();
  const keys = Object.values(s.photos).flatMap((p) => [p.originalKey, p.workKey, p.thumbKey]);
  set(() => ({ ...EMPTY }));
  await deleteBlobs(keys);
}

export function groupProblems(groups: string[][]) {
  return groups.map((g) => (g.length > MAX_PHOTOS_PER_ARTICLE ? `${g.length} photos : Vinted en accepte ${MAX_PHOTOS_PER_ARTICLE} au plus, coupez ce groupe.` : null));
}

/** Crée un article par groupe ; les photos écartées et les séparateurs sont supprimés. */
export async function createArticlesFromBulk(): Promise<{ ids: string[]; photos: number }> {
  const s = useBulk.getState();
  if (groupProblems(s.groups).some(Boolean)) throw new Error("Un groupe dépasse la limite de photos.");
  const ids: string[] = [];
  let count = 0;
  for (const g of s.groups) {
    const refs = g.map((id) => s.photos[id]).filter(Boolean);
    if (!refs.length) continue;
    ids.push(createArticleFromPrepared(refs).id);
    count += refs.length;
  }
  await flushNow();
  const used = new Set(s.groups.flat());
  const dropped = Object.values(s.photos).filter((p) => !used.has(p.id));
  set(() => ({ ...EMPTY }));
  await deleteBlobs(dropped.flatMap((p) => [p.originalKey, p.workKey, p.thumbKey]));
  return { ids, photos: count };
}
