"use client";

/**
 * File de traitement des photos, côté navigateur.
 * - Une requête courte par étape et par photo (aucune requête ne reste ouverte plusieurs minutes).
 * - Statut persistant par photo (IndexedDB) ; les tâches asynchrones (fal.ai) sont reprises après rechargement.
 * - Concurrence limitée, aucun double traitement d'une même photo.
 * - Repassage IA (facultatif) : l'image est d'abord éditée, puis détourée ; la version est marquée générative.
 */

import { NO_DEWRINKLE_ROLES } from "../constants";
import type { Photo, PhotoVersion, SegmentProvider } from "../types";
import { deleteBlobs, getBlob, putBlob } from "./db";
import { canvasToBlob, ctx2d, decodeBlob, makeCanvas } from "./image/canvas";
import { estimateStraighten, maskFromSource, maskStats, maskToPngBlob, maskWarnings, simulateMask, type MaskData } from "./image/mask";
import { forgetPhoto } from "./image/compose";
import { matchGarmentColors } from "./image/color-match";
import { pollJob, readError, StepError } from "./jobs";
import { getArticle, getPhoto, loadCapabilities, photoUsesCutout, updatePhoto, useStudio } from "./store";
import { sleep, uid } from "./util";
import { recordUsage, type UsageKind } from "./usage";
import { missingDewrinkle } from "@/lib/keys-help";

const SEGMENT_USAGE: Partial<Record<SegmentProvider, UsageKind>> = { local: "segment_local", photoroom: "segment_photoroom", fal: "segment_fal" };

const MAX_CONCURRENT = 2;
const MAX_VERSIONS = 4;
const queue: string[] = [];
const inflight = new Set<string>();
const controllers = new Map<string, AbortController>();
let running = 0;

/**
 * Nouveaux essais automatiques : 2 au plus, espacés, et seulement quand l'erreur garantit
 * que rien n'a été traité (donc rien facturé) : file pleine, limite de débit, service en panne
 * ou injoignable. Avec le détourage local (gratuit), toute erreur temporaire est réessayée.
 */
const MAX_AUTO_RETRIES = 2;
const RETRY_DELAYS = [2000, 6000];
const SAFE_RETRY_CODES = new Set(["busy", "provider_rate", "provider_down", "provider_unreachable"]);
const autoRetries = new Map<string, number>();
const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function isPhotoBusy(id: string) {
  return inflight.has(id) || queue.includes(id) || retryTimers.has(id);
}

const isAbort = (e: unknown, signal: AbortSignal) => signal.aborted || (e instanceof DOMException && e.name === "AbortError");

/**
 * Annule la retouche de photos : celles en attente sortent de la file, celles en cours sont interrompues
 * (requête abandonnée, suivi arrêté). Renvoie le nombre de photos annulées et le fournisseur payant
 * déjà sollicité, le cas échéant (un envoi déjà parti peut être facturé).
 */
export function cancelPhotos(ids: string[]): { cancelled: number; paidInFlight: string | null } {
  let cancelled = 0;
  let paidInFlight: string | null = null;
  for (const id of ids) {
    const qi = queue.indexOf(id);
    if (qi >= 0) queue.splice(qi, 1);
    const timer = retryTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      retryTimers.delete(id);
    }
    autoRetries.delete(id);
    const ctl = controllers.get(id);
    if (ctl) {
      const p = getPhoto(id);
      if (p?.job.provider === "photoroom" || p?.job.provider === "fal" || p?.job.remoteKind === "edit") paidInFlight = p.job.provider === "photoroom" ? "Photoroom" : "fal.ai";
      ctl.abort(new DOMException("Annulé", "AbortError"));
    } else if (qi >= 0 || timer) {
      updatePhoto(id, (p) => void (p.job = { status: "idle", attempts: p.job.attempts, pendingImageKey: p.job.pendingImageKey }));
    }
    if (qi >= 0 || timer || ctl) cancelled++;
  }
  return { cancelled, paidInFlight };
}

export function cancelArticle(articleId: string) {
  return cancelPhotos(getArticle(articleId)?.photoIds ?? []);
}

/** Met des photos en file (action explicite de l'utilisateur). */
export function enqueuePhotos(ids: string[]) {
  for (const id of ids) {
    if (isPhotoBusy(id)) continue;
    autoRetries.delete(id);
    updatePhoto(id, (p) => {
      p.job = { ...p.job, status: "queued", step: "En attente", error: undefined, provider: undefined };
    });
    queue.push(id);
  }
  pump();
}

/** Reprend le suivi des tâches distantes après un rechargement (aucun nouvel appel payant). */
export function resumeRemoteJobs() {
  const photos = Object.values(useStudio.getState().photos);
  for (const p of photos) {
    if ((p.job.status === "running" || p.job.status === "queued") && p.job.remoteJob && !isPhotoBusy(p.id)) queue.push(p.id);
  }
  pump();
}

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const id = queue.shift()!;
    running++;
    inflight.add(id);
    const ctl = new AbortController();
    controllers.set(id, ctl);
    processPhoto(id, ctl.signal)
      .catch(() => {})
      .finally(() => {
        running--;
        inflight.delete(id);
        controllers.delete(id);
        pump();
      });
  }
}

function setStep(id: string, step: string, extra?: Partial<Photo["job"]>) {
  updatePhoto(id, (p) => {
    p.job = { ...p.job, status: "running", step, ...extra };
  });
}

export function canDewrinkle(p: Photo) {
  return !NO_DEWRINKLE_ROLES.includes(p.role);
}

async function processPhoto(id: string, signal: AbortSignal) {
  const photo = getPhoto(id);
  if (!photo) return;
  const article = getArticle(photo.articleId);
  if (!article) return;
  const caps = useStudio.getState().caps ?? (await loadCapabilities());
  updatePhoto(id, (p) => {
    p.job = { ...p.job, status: "running", step: "Préparation", startedAt: Date.now(), attempts: (p.job.attempts ?? 0) + (p.job.remoteJob ? 0 : 1) };
  });

  try {
    if (!caps) throw new StepError("Serveur injoignable : impossible de savoir quels services IA sont disponibles. Relancez quand la connexion revient.", true);

    const wantGen = photo.dewrinkle && canDewrinkle(photo) && photoUsesCutout(photo, article);
    let imageKey: string | undefined;
    let source: Blob;

    if (wantGen) {
      if (article.demo) throw new StepError("Le repassage IA n'est pas disponible sur l'article d'exemple.", false);
      if (!caps.dewrinkle.available) throw new StepError(`${missingDewrinkle()} Ou désactivez le repassage.`, false);
      imageKey = photo.job.pendingImageKey ?? (await dewrinkle(id, signal));
      const b = await getBlob(imageKey);
      if (!b) throw new StepError("Image repassée introuvable : relancez la photo.", true);
      source = b;
    } else {
      const b = await getBlob(photo.workKey);
      if (!b) throw new StepError("Image de travail introuvable dans le stockage local.", false);
      source = b;
    }

    let maskBlob: Blob;
    let provider: SegmentProvider;
    if (article.demo && photo.demoMaskUrl && !wantGen) {
      setStep(id, "Masque d'exemple (démonstration)", { provider: "exemple" });
      const res = await fetch(photo.demoMaskUrl, { signal });
      if (!res.ok) throw new StepError("Masque d'exemple introuvable.", false);
      maskBlob = await res.blob();
      await sleep(350);
      provider = "exemple";
    } else if (caps.retouch.available) {
      provider = caps.retouch.provider === "fal" ? "fal" : caps.retouch.provider === "local" ? "local" : "photoroom";
      maskBlob = await remoteSegment(id, provider, source, signal);
    } else {
      setStep(id, "Détourage simulé (sans IA)", { provider: "simulation" });
      const src = await decodeBlob(source);
      await sleep(30);
      const m = await simulateMask(src, photo.workWidth, photo.workHeight);
      maskBlob = await maskToPngBlob(m);
      provider = "simulation";
    }

    signal.throwIfAborted();
    setStep(id, "Contrôle qualité");
    const src = await decodeBlob(maskBlob);
    const mask: MaskData = maskFromSource(src, photo.workWidth, photo.workHeight);
    if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) src.close();
    const stats = maskStats(mask);
    const warn = maskWarnings(stats);
    if (stats.area < 0.005) throw new StepError("Aucun article détecté sur cette photo. Gardez la photo d'origine ou reprenez-la sur un fond uni.", false);

    // repassage IA : le vêtement garde les couleurs de la photo d'origine (un modèle génératif peut les ternir)
    if (wantGen && imageKey) {
      setStep(id, "Repassage IA · couleurs d'origine");
      try {
        await keepOriginalColors(id, imageKey, source, mask, provider, signal);
      } catch (e) {
        if (signal.aborted) throw e;
        // correction facultative : en cas d'échec, la comparaison avant validation reste le garde-fou
      }
    }

    const normalized = await maskToPngBlob(mask);
    const maskKey = uid("m_");
    await putBlob(maskKey, normalized);
    const version: PhotoVersion = {
      id: uid("v_"),
      maskKey,
      provider,
      createdAt: Date.now(),
      autoAngle: estimateStraighten(stats, photo.workWidth, photo.workHeight),
      bbox: stats.bbox,
      maskArea: stats.area,
      generative: wantGen || undefined,
      imageKey,
    };

    const dropped: string[] = [];
    const stalePending = !wantGen ? getPhoto(id)?.job.pendingImageKey : undefined;
    if (stalePending) dropped.push(stalePending);
    forgetPhoto(id);
    updatePhoto(id, (p) => {
      p.versions.push(version);
      while (p.versions.length > MAX_VERSIONS) {
        const old = p.versions.shift()!;
        dropped.push(old.maskKey);
        if (old.imageKey) dropped.push(old.imageKey);
      }
      p.activeVersionId = version.id;
      p.choice = "retouche";
      p.review = "pending";
      p.quality = { ...p.quality, cutOff: warn.cutOff, maskWarning: warn.warning };
      p.job = { status: "done", attempts: p.job.attempts, provider };
    });
    autoRetries.delete(id);
    await deleteBlobs(dropped);
  } catch (e) {
    if (isAbort(e, signal)) {
      autoRetries.delete(id);
      updatePhoto(id, (p) => void (p.job = { status: "idle", attempts: p.job.attempts, pendingImageKey: p.job.pendingImageKey }));
      return;
    }
    const err = e instanceof StepError ? e : new StepError(e instanceof Error ? e.message : "Erreur inconnue.", true);
    const current = getPhoto(id)?.job;
    const free = current?.provider === "local" || current?.provider === "simulation" || current?.provider === "exemple";
    const safe = err.retryable && (SAFE_RETRY_CODES.has(err.code ?? "") || (free && current?.remoteKind !== "edit"));
    const done = autoRetries.get(id) ?? 0;
    if (safe && done < MAX_AUTO_RETRIES) {
      const delay = RETRY_DELAYS[done];
      autoRetries.set(id, done + 1);
      updatePhoto(id, (p) => {
        p.job = {
          status: "queued",
          step: `Erreur temporaire : nouvel essai automatique ${done + 1}/${MAX_AUTO_RETRIES} dans ${delay / 1000} s`,
          attempts: p.job.attempts,
          provider: p.job.provider,
          pendingImageKey: p.job.pendingImageKey,
        };
      });
      retryTimers.set(
        id,
        setTimeout(() => {
          retryTimers.delete(id);
          queue.push(id);
          pump();
        }, delay),
      );
      return;
    }
    autoRetries.delete(id);
    const message = done
      ? `${err.message.replace(/[.\s]+$/, "")}, malgré ${done > 1 ? `${done} nouveaux essais automatiques` : "un nouvel essai automatique"}.`
      : err.message;
    updatePhoto(id, (p) => {
      p.job = {
        status: "error",
        error: message,
        retryable: err.retryable,
        attempts: p.job.attempts,
        provider: p.job.provider,
        pendingImageKey: p.job.pendingImageKey,
      };
    });
  }
}

/** Étape 1 (facultative) : repassage IA. Le résultat est ramené aux dimensions de l'image de travail. */
async function dewrinkle(id: string, signal: AbortSignal): Promise<string> {
  const photo = getPhoto(id)!;
  let job = photo.job.remoteKind === "edit" ? photo.job.remoteJob : undefined;
  // Cloudflare (gratuit) répond directement avec l'image ; fal.ai (payant) passe par une file d'attente
  let direct: Blob | null = null;
  if (!job) {
    setStep(id, "Repassage IA · envoi", { provider: undefined });
    const work = await getBlob(photo.workKey);
    if (!work) throw new StepError("Image de travail introuvable.", false);
    const form = new FormData();
    form.append("image", work, "photo.jpg");
    form.append("ratio", String(photo.workWidth / photo.workHeight));
    form.append("requestId", uid("r_"));
    let res: Response;
    try {
      res = await fetch("/api/dewrinkle", { method: "POST", body: form, signal });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new StepError("Connexion au serveur impossible.", true, "network");
    }
    if (res.status === 200 && (res.headers.get("content-type") ?? "").startsWith("image/")) {
      direct = await res.blob();
      recordUsage("dewrinkle_free");
    } else {
      if (res.status !== 202) throw await readError(res, "Repassage impossible");
      job = ((await res.json()) as { job: string }).job;
      updatePhoto(id, (p) => void (p.job = { ...p.job, remoteJob: job, remoteKind: "edit", step: "Repassage IA · en file d'attente" }));
    }
  }
  let blob: Blob;
  if (direct) blob = direct;
  else {
    try {
      blob = await pollJob(job!, (s) => setStep(id, s.running ? "Repassage IA en cours" : "Repassage IA · en file d'attente"), undefined, signal);
      recordUsage("dewrinkle");
    } finally {
      updatePhoto(id, (p) => void (p.job = { ...p.job, remoteJob: undefined, remoteKind: undefined }));
    }
  }
  setStep(id, "Repassage IA · alignement");
  const src = await decodeBlob(blob);
  const c = makeCanvas(photo.workWidth, photo.workHeight);
  ctx2d(c).drawImage(src, 0, 0, photo.workWidth, photo.workHeight);
  if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) src.close();
  const key = uid("g_");
  await putBlob(key, await canvasToBlob(c, "image/jpeg", 0.94));
  updatePhoto(id, (p) => void (p.job = { ...p.job, pendingImageKey: key }));
  return key;
}

/**
 * Ramène les couleurs du vêtement repassé à celles de la photo d'origine. Masque d'origine : celui d'une
 * version non générative déjà faite, sinon un détourage local (gratuit) de l'originale. Jamais d'appel payant.
 */
async function keepOriginalColors(id: string, imageKey: string, generated: Blob, genMask: MaskData, provider: SegmentProvider, signal: AbortSignal) {
  const photo = getPhoto(id)!;
  const original = await getBlob(photo.workKey);
  if (!original) return;
  const prev = [...photo.versions].reverse().find((v) => !v.generative);
  let origMask: MaskData | null = null;
  if (prev) {
    const b = await getBlob(prev.maskKey);
    if (b) {
      const s = await decodeBlob(b);
      origMask = maskFromSource(s, photo.workWidth, photo.workHeight);
      if (typeof ImageBitmap !== "undefined" && s instanceof ImageBitmap) s.close();
    }
  }
  if (!origMask && provider === "local") {
    const s = await decodeBlob(await remoteSegment(id, "local", original, signal));
    origMask = maskFromSource(s, photo.workWidth, photo.workHeight);
    if (typeof ImageBitmap !== "undefined" && s instanceof ImageBitmap) s.close();
  }
  if (!origMask) return;
  const fixed = await matchGarmentColors(generated, genMask, original, origMask);
  if (fixed) await putBlob(imageKey, fixed);
}

/** Étape 2 : détourage (masque seul) de l'image source (d'origine ou repassée). */
async function remoteSegment(id: string, provider: SegmentProvider, source: Blob, signal: AbortSignal): Promise<Blob> {
  const photo = getPhoto(id)!;
  const label = provider === "fal" ? "fal.ai" : provider === "local" ? "local, sur cet ordinateur" : "Photoroom";
  let job = photo.job.remoteKind === "mask" ? photo.job.remoteJob : undefined;

  if (!job) {
    setStep(id, `Détourage IA (${label})`, { provider });
    const form = new FormData();
    form.append("image", source, "photo.jpg");
    form.append("requestId", uid("r_"));
    let res: Response;
    try {
      res = await fetch("/api/retouch", { method: "POST", body: form, signal });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new StepError("Connexion au serveur impossible. Vérifiez votre réseau.", true, "network");
    }
    if (res.status === 200) {
      const b = await res.blob();
      if (SEGMENT_USAGE[provider]) recordUsage(SEGMENT_USAGE[provider]);
      return b;
    }
    if (res.status !== 202) throw await readError(res, "Service de détourage indisponible");
    job = ((await res.json()) as { job: string }).job;
    updatePhoto(id, (p) => void (p.job = { ...p.job, remoteJob: job, remoteKind: "mask", step: "En file d'attente" }));
  }
  try {
    const b = await pollJob(
      job,
      (s) => setStep(id, s.running ? `Détourage IA (${label})` : s.position != null ? `En file d'attente (position ${s.position + 1})` : "En file d'attente"),
      undefined,
      signal,
    );
    if (SEGMENT_USAGE[provider]) recordUsage(SEGMENT_USAGE[provider]);
    return b;
  } finally {
    updatePhoto(id, (p) => void (p.job = { ...p.job, remoteJob: undefined, remoteKind: undefined }));
  }
}
