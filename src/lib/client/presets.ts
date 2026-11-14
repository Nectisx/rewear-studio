"use client";

import { CLOSEUP_ROLES, DEFAULT_PRESET_SETTINGS, NO_DEWRINKLE_ROLES } from "../constants";
import type { Article, Photo, Preset, PresetSettings } from "../types";
import { putPreset, removePreset } from "./db";
import { articlePhotos, getArticle, matchingVersions, updateArticle, updatePhoto, useStudio } from "./store";
import { uid } from "./util";

export function presetList(): Preset[] {
  return Object.values(useStudio.getState().presets).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name, "fr"));
}

export function defaultPreset(): Preset | undefined {
  return Object.values(useStudio.getState().presets).find((p) => p.isDefault);
}

async function persist(p: Preset) {
  useStudio.setState((s) => ({ presets: { ...s.presets, [p.id]: p } }));
  await putPreset(p);
}

export async function savePreset(input: { id?: string; name: string; settings: PresetSettings; isDefault?: boolean }): Promise<Preset> {
  const now = Date.now();
  const existing = input.id ? useStudio.getState().presets[input.id] : undefined;
  const preset: Preset = {
    id: existing?.id ?? uid("pr_"),
    name: input.name.trim() || "Préréglage",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    isDefault: input.isDefault ?? existing?.isDefault ?? false,
    settings: structuredClone(input.settings),
  };
  if (preset.isDefault) await clearOtherDefaults(preset.id);
  await persist(preset);
  return preset;
}

async function clearOtherDefaults(keep: string) {
  for (const p of Object.values(useStudio.getState().presets)) {
    if (p.id !== keep && p.isDefault) await persist({ ...p, isDefault: false });
  }
}

export async function setDefaultPreset(id: string | null) {
  for (const p of Object.values(useStudio.getState().presets)) {
    const want = p.id === id;
    if (p.isDefault !== want) await persist({ ...p, isDefault: want });
  }
}

export async function deletePreset(id: string) {
  useStudio.setState((s) => {
    const presets = { ...s.presets };
    delete presets[id];
    return { presets };
  });
  await removePreset(id);
}

/** Réglages actuels d'un article, pour créer un préréglage. */
export function settingsFromArticle(a: Article, photos: Photo[]): PresetSettings {
  const ref = photos.find((p) => !CLOSEUP_ROLES.includes(p.role)) ?? photos[0];
  return {
    style: a.style,
    sceneId: a.sceneId,
    margin: a.margin,
    frame: a.exportPrefs.frame,
    format: a.exportPrefs.format,
    includeOriginals: a.exportPrefs.includeOriginals,
    includeText: a.exportPrefs.includeText,
    length: a.listing.length,
    adjust: ref
      ? { auto: ref.adjust.auto, exposure: ref.adjust.exposure, warmth: ref.adjust.warmth, autoStraighten: ref.adjust.autoStraighten }
      : { ...DEFAULT_PRESET_SETTINGS.adjust },
    dewrinkle: ref ? ref.dewrinkle : false,
    closeupsKeepBackground: photos.length ? photos.filter((p) => CLOSEUP_ROLES.includes(p.role)).every((p) => p.keepOriginalBackground) : true,
  };
}

/** Réglages photo d'un préréglage, appliqués à une photo (sans toucher à sa rotation ni à son recadrage). */
export function applyPhotoSettings(p: Photo, s: PresetSettings, opts: { demo?: boolean }) {
  p.adjust = { ...p.adjust, auto: s.adjust.auto, exposure: s.adjust.exposure, warmth: s.adjust.warmth, autoStraighten: s.adjust.autoStraighten };
  const closeup = CLOSEUP_ROLES.includes(p.role);
  if (!p.detailCrop) p.keepOriginalBackground = s.closeupsKeepBackground ? closeup : false;
  p.dewrinkle = !opts.demo && s.dewrinkle && !NO_DEWRINKLE_ROLES.includes(p.role);
  const m = matchingVersions(p);
  if (m.length) p.activeVersionId = m[m.length - 1].id;
  p.review = "pending";
}

/** Applique un préréglage à un article et à toutes ses photos. Renvoie un avertissement éventuel. */
export function applyPreset(articleId: string, preset: Preset): string | null {
  const a = getArticle(articleId);
  if (!a) return null;
  const s = preset.settings;
  let warning: string | null = null;
  const sceneOk = s.style !== "scene" || (s.sceneId && useStudio.getState().scenes[s.sceneId]);
  if (!sceneOk) warning = "La scène de ce préréglage n'existe plus sur cet appareil : fond blanc utilisé.";
  if (a.demo && s.dewrinkle) warning = "Repassage IA non appliqué à l'article d'exemple.";
  updateArticle(articleId, (d) => {
    d.style = sceneOk ? s.style : "blanc";
    d.styleSource = "preset";
    d.sceneId = sceneOk ? s.sceneId : null;
    d.margin = s.margin;
    d.exportPrefs = { format: s.format, frame: s.frame, includeOriginals: s.includeOriginals, includeText: s.includeText };
    d.listing.length = s.length;
    d.presetId = preset.id;
  });
  for (const p of articlePhotos(getArticle(articleId)!)) updatePhoto(p.id, (d) => applyPhotoSettings(d, s, { demo: a.demo }));
  return warning;
}

export function describePreset(s: PresetSettings, sceneLabel?: string) {
  const parts: string[] = [];
  parts.push(s.style === "scene" ? sceneLabel ?? "Scène IA" : s.style);
  parts.push(`marge ${s.margin}`);
  parts.push(s.frame === "portrait" ? "3:4" : s.frame === "carre" ? "carré" : "cadrage d'origine");
  if (s.dewrinkle) parts.push("repassage IA");
  return parts;
}
