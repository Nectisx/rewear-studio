"use client";

import { create } from "zustand";
import { adviseBackground, CLOSEUP_ROLES, NO_DEWRINKLE_ROLES } from "../constants";
import type { Article, Capabilities, Photo } from "../types";
import { stockOf } from "../stock";
import { buildFacts } from "../listing/facts";
import { hasEnoughFacts } from "../listing/compose";
import { generateAll, photosToProcess } from "./actions";
import { garmentTone } from "./image/compose";
import { cancelPhotos, enqueuePhotos } from "./processing";
import { articlePhotos, flushNow, getArticle, photoNeedsSegmentation, updateArticle, updatePhoto, useStudio } from "./store";
import { USAGE_LABELS } from "./usage";
import { sleep } from "./util";

/**
 * Traitement par lot : prépare plusieurs articles d'un coup, avec une seule barre de progression.
 * - détourage de toutes les photos (même file que pour un article : 2 photos à la fois) ;
 * - fond choisi selon la couleur du vêtement, sauf si l'utilisateur ou un préréglage l'a déjà choisi ;
 * - repassage IA (payant) sur la seule photo principale, si demandé ;
 * - rédaction des annonces, article par article.
 * Rien ne part avant le clic ; le coût prévu est affiché avant.
 */

export interface BatchOpts {
  autoBackground: boolean;
  dewrinkleMain: boolean;
  write: boolean;
}

export interface BatchRun {
  articleIds: string[];
  photoIds: string[];
  opts: BatchOpts;
  startedAt: number;
  finishedAt: number | null;
  cancelled: boolean;
  /** Articles dont le texte est fait (ou non demandé). */
  textDone: string[];
  /** Articles sans assez d'informations pour une annonce par règles. */
  textMissing: string[];
  /** Article en cours de rédaction. */
  writing: string | null;
  backgrounds: Record<string, "blanc" | "gris">;
}

export const useBatch = create<{ run: BatchRun | null }>(() => ({ run: null }));

const patch = (fn: (r: BatchRun) => Partial<BatchRun>) =>
  useBatch.setState((s) => (s.run ? { run: { ...s.run, ...fn(s.run) } } : s));

/** Articles à préparer : à l'atelier, avec des photos, et quelque chose à faire (détourage ou texte). */
export function batchCandidates(articles = Object.values(useStudio.getState().articles), photos = useStudio.getState().photos): Article[] {
  return articles
    .filter((a) => !a.demo && stockOf(a).stage === "atelier" && a.photoIds.length > 0)
    .filter((a) => {
      const ps = articlePhotos(a, photos);
      const todo = ps.some((p) => photoNeedsSegmentation(p, a) && p.job.status !== "queued" && p.job.status !== "running");
      // texte : seulement s'il n'a jamais été tenté (un échec « informations manquantes » se règle dans l'article)
      return todo || (!a.listing.generatedAt && a.writing.status === "idle");
    })
    .sort((x, y) => x.createdAt - y.createdAt);
}

function mainPhoto(a: Article, photos: Record<string, Photo>) {
  return articlePhotos(a, photos).find((p) => !CLOSEUP_ROLES.includes(p.role)) ?? null;
}

export interface BatchEstimate {
  /** Annonces impossibles à rédiger par règles : aucune information confirmée. */
  missing: number;
  articles: number;
  photos: number;
  dewrinkle: number;
  analyses: number;
  writings: number;
  /** Montant estimé quand tous les prix sont publiés ; null si un service sans prix public est utilisé. */
  usd: number | null;
  lines: string[];
}

/** Ce que le lot va faire, et ce que cela coûte, avant tout clic. */
export function estimateBatch(articles: Article[], opts: BatchOpts, caps: Capabilities | null): BatchEstimate {
  const photosMap = useStudio.getState().photos;
  let photos = 0;
  let dewrinkle = 0;
  let writings = 0;
  let missing = 0;
  for (const a of articles) {
    const main = mainPhoto(a, photosMap);
    const ironMain = !!(opts.dewrinkleMain && caps?.dewrinkle.available && main && !NO_DEWRINKLE_ROLES.includes(main.role) && !main.versions.some((v) => v.generative));
    const ps = articlePhotos(a, photosMap).filter((p) => (photoNeedsSegmentation(p, a) && !(p.dewrinkle && p.id !== main?.id && opts.dewrinkleMain)) || (ironMain && p.id === main?.id));
    photos += ps.length;
    if (ironMain) dewrinkle++;
    if (opts.write && !a.listing.generatedAt && a.writing.status === "idle") {
      // sans analyse IA, la rédaction par règles a besoin d'au moins le type, la marque ou la couleur
      if (caps?.analysis.available || hasEnoughFacts(buildFacts(a, articlePhotos(a, photosMap)))) writings++;
      else missing++;
    }
  }
  const analyses = caps?.analysis.available ? writings : 0;
  const provider = caps?.retouch.available ? caps.retouch.provider : null;
  const lines: string[] = [];
  let usd: number | null = 0;
  const add = (n: number, unit: number | null) => {
    if (unit === null) usd = null;
    else if (usd !== null) usd += n * unit;
  };
  if (photos) {
    if (!provider) lines.push(`${photos} détourage${photos > 1 ? "s" : ""} simulé${photos > 1 ? "s" : ""} (sans IA)`);
    else if (provider === "local") lines.push(`${photos} détourage${photos > 1 ? "s" : ""} IA sur ce PC, gratuit${photos > 1 ? "s" : ""}`);
    else if (provider === "photoroom") {
      lines.push(`${photos} détourage${photos > 1 ? "s" : ""} Photoroom (payant${photos > 1 ? "s" : ""})`);
      add(photos, USAGE_LABELS.segment_photoroom.unitUsd);
    } else {
      lines.push(`${photos} détourage${photos > 1 ? "s" : ""} fal.ai (payant${photos > 1 ? "s" : ""}, prix non publié)`);
      add(photos, USAGE_LABELS.segment_fal.unitUsd);
    }
  }
  if (dewrinkle) {
    if (caps?.dewrinkle.provider === "cloudflare") {
      lines.push(`${dewrinkle} repassage${dewrinkle > 1 ? "s" : ""} IA Cloudflare (gratuit${dewrinkle > 1 ? "s" : ""}, photo principale seulement${dewrinkle > 90 ? ", au-delà de ~90 par jour : la suite le lendemain" : ""})`);
    } else {
      lines.push(`${dewrinkle} repassage${dewrinkle > 1 ? "s" : ""} IA fal.ai (photo principale seulement)`);
      add(dewrinkle, USAGE_LABELS.dewrinkle.unitUsd);
    }
  }
  if (writings) {
    if (analyses) {
      lines.push(`${analyses} analyse${analyses > 1 ? "s" : ""} et ${writings} rédaction${writings > 1 ? "s" : ""} Claude`);
      add(analyses, USAGE_LABELS.analysis.unitUsd);
      add(writings, USAGE_LABELS.writing.unitUsd);
    } else lines.push(`${writings} annonce${writings > 1 ? "s" : ""} rédigée${writings > 1 ? "s" : ""} par règles (gratuit)`);
  }
  if (missing) lines.push(`${missing} annonce${missing > 1 ? "s" : ""} à compléter à la main (type, marque ou couleur à saisir)`);
  return { articles: articles.length, photos, dewrinkle, analyses, writings, missing, usd, lines };
}

/** Le fond peut-il être choisi automatiquement ? Jamais par-dessus un choix de l'utilisateur ou d'un préréglage. */
function backgroundIsAuto(a: Article) {
  if (a.styleSource === "utilisateur" || a.styleSource === "preset") return false;
  return a.styleSource === "auto" || a.style === "blanc" || a.style === "gris";
}

async function applyAutoBackground(articleId: string): Promise<"blanc" | "gris" | null> {
  const a = getArticle(articleId);
  if (!a || !backgroundIsAuto(a)) return null;
  const ref = articlePhotos(a).find((p) => !CLOSEUP_ROLES.includes(p.role) && p.versions.length > 0);
  if (!ref) return null;
  const version = ref.versions.find((v) => v.id === ref.activeVersionId) ?? ref.versions[ref.versions.length - 1];
  const { style } = adviseBackground(await garmentTone(ref, version));
  updateArticle(articleId, (d) => {
    if (!backgroundIsAuto(d)) return;
    d.style = style;
    d.styleSource = "auto";
  });
  return style;
}

const settled = (p: Photo | undefined) => !p || (p.job.status !== "queued" && p.job.status !== "running");

/** Lance le lot. Un seul lot à la fois. */
export async function startBatch(articleIds: string[], opts: BatchOpts) {
  if (useBatch.getState().run && !useBatch.getState().run!.finishedAt) return;
  const caps = useStudio.getState().caps;
  const photosMap = useStudio.getState().photos;
  const all: string[] = [];
  for (const id of articleIds) {
    const a = getArticle(id);
    if (!a) continue;
    // repassage : uniquement la photo principale (le plus cher, le plus visible)
    if (opts.dewrinkleMain && caps?.dewrinkle.available) {
      const main = mainPhoto(a, photosMap);
      for (const p of articlePhotos(a)) {
        const want = !!main && p.id === main.id && !NO_DEWRINKLE_ROLES.includes(p.role);
        if (p.dewrinkle !== want && (want || !p.versions.some((v) => v.generative)))
          updatePhoto(p.id, (d) => {
            d.dewrinkle = want;
            d.choice = "retouche";
            d.review = "pending";
          });
      }
    }
    all.push(...photosToProcess(id));
  }
  useBatch.setState({
    run: {
      articleIds,
      photoIds: all,
      opts,
      startedAt: Date.now(),
      finishedAt: null,
      cancelled: false,
      textDone: opts.write ? [] : [...articleIds],
      textMissing: [],
      writing: null,
      backgrounds: {},
    },
  });
  if (all.length) enqueuePhotos(all);
  // fermer l'onglet arrêterait le lot : le navigateur demande confirmation tant qu'il tourne
  if (typeof window !== "undefined") window.addEventListener("beforeunload", warnBeforeLeaving);

  // rédaction, un article après l'autre, en parallèle des photos
  const writer = (async () => {
    if (!opts.write) return;
    for (const id of articleIds) {
      if (useBatch.getState().run?.cancelled) return;
      const a = getArticle(id);
      const caps = useStudio.getState().caps;
      const possible = !!a && (caps?.analysis.available || a.demo || hasEnoughFacts(buildFacts(a, articlePhotos(a))));
      // même sans informations, on tente : l'article affiche alors « renseignez au moins le type »
      if (a && !a.listing.generatedAt && a.writing.status !== "running") {
        patch(() => ({ writing: id }));
        try {
          await generateAll(id, { photos: false, text: true });
        } catch {
          // l'erreur est affichée dans l'article ; le lot continue
        }
      }
      patch((r) => ({ textDone: [...r.textDone, id], textMissing: possible ? r.textMissing : [...r.textMissing, id], writing: null }));
    }
  })();

  // fond automatique dès que la photo de référence est détourée, puis fin du lot
  const pending = new Set(opts.autoBackground ? articleIds : []);
  for (;;) {
    const run = useBatch.getState().run;
    if (!run || run.cancelled) break;
    for (const id of [...pending]) {
      const a = getArticle(id);
      if (!a) {
        pending.delete(id);
        continue;
      }
      const ref = articlePhotos(a).find((p) => !CLOSEUP_ROLES.includes(p.role));
      if (!ref || (settled(ref) && ref.versions.length === 0)) {
        pending.delete(id);
        continue;
      }
      if (ref.versions.length > 0 && settled(ref)) {
        pending.delete(id);
        try {
          const style = await applyAutoBackground(id);
          if (style) patch((r) => ({ backgrounds: { ...r.backgrounds, [id]: style } }));
        } catch {
          // pas de conseil possible : le fond reste tel quel
        }
      }
    }
    const photosNow = useStudio.getState().photos;
    const photosDone = run.photoIds.every((pid) => settled(photosNow[pid]));
    if (photosDone && pending.size === 0 && run.textDone.length >= run.articleIds.length) break;
    await sleep(600);
  }
  await writer;
  // « Lot terminé » veut dire enregistré : on n'attend pas la sauvegarde différée
  await flushNow();
  patch(() => ({ finishedAt: Date.now(), writing: null }));
  if (typeof window !== "undefined") window.removeEventListener("beforeunload", warnBeforeLeaving);
}

function warnBeforeLeaving(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = "";
}

export function cancelBatch() {
  const run = useBatch.getState().run;
  if (!run || run.finishedAt) return { cancelled: 0, paidInFlight: null as string | null };
  patch(() => ({ cancelled: true }));
  return cancelPhotos(run.photoIds);
}

export function clearBatch() {
  const run = useBatch.getState().run;
  if (run && !run.finishedAt) return;
  useBatch.setState({ run: null });
}

export interface BatchProgress {
  total: number;
  done: number;
  failed: number;
  active: number;
  textTotal: number;
  textDone: number;
  /** Fraction globale, photos et textes confondus. */
  ratio: number;
  current: string | null;
}

export function batchProgress(run: BatchRun, photos: Record<string, Photo>, articles: Record<string, Article>): BatchProgress {
  let done = 0,
    failed = 0,
    active = 0;
  let current: string | null = null;
  for (const id of run.photoIds) {
    const p = photos[id];
    if (!p) {
      done++;
      continue;
    }
    if (p.job.status === "error") failed++;
    else if (p.job.status === "queued" || p.job.status === "running") {
      active++;
      if (!current && p.job.status === "running") current = articles[p.articleId] ? stockOf(articles[p.articleId]).ref : null;
    } else done++;
  }
  const textTotal = run.opts.write ? run.articleIds.length : 0;
  const textDone = run.opts.write ? run.textDone.length : 0;
  const units = run.photoIds.length + textTotal;
  const ratio = units ? (done + failed + textDone) / units : 1;
  if (!current && run.writing && articles[run.writing]) current = stockOf(articles[run.writing]).ref;
  return { total: run.photoIds.length, done, failed, active, textTotal, textDone, ratio, current };
}
