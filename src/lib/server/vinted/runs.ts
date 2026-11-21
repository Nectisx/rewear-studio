import "server-only";
import type { Run, RunItem, RunStep, VintedImport } from "@/lib/vinted/types";
import { proTitle } from "@/lib/vinted/pro";
import { clock, getArticle, getSettings, imports, journal, listings, patchStock, runs, tasks, vid } from "./db";

/**
 * Lots « Republier » et « Retirer » du mode assisté. REWEAR prépare la liste ; l'extension l'exécute dans
 * l'onglet vinted.fr où vous la démarrez : elle supprime l'ancienne annonce, remplit la nouvelle (mêmes
 * photos, même prix, même texte), vous cliquez « Ajouter », puis elle passe à l'article suivant.
 */

const FINAL: RunStep[] = ["fait", "erreur", "annule"];
const ITEM_ID = /\/items\/(\d{3,15})(?:[-/?#]|$)/;

export class RunError extends Error {}

export function currentRun(): Run | null {
  return runs.all().find((r) => r.status === "en_cours") ?? null;
}

/** Dernier lot (en cours ou terminé), pour l'écran de progression. */
export function lastRun(): Run | null {
  return runs.all()[0] ?? null;
}

export function startRun(kind: Run["kind"], articleIds: string[], now = clock()): { run: Run; skipped: string[] } {
  const s = getSettings();
  if (!s.account.linked || s.connector !== "assiste") throw new RunError("Reliez d'abord votre compte en « mode assisté » (Vinted › Compte).");
  if (currentRun()) throw new RunError("Un lot est déjà en cours : terminez-le ou arrêtez-le d'abord.");
  const runId = vid("run");
  const items: RunItem[] = [];
  const skipped: string[] = [];
  for (const id of [...new Set(articleIds)].slice(0, 100)) {
    const a = getArticle(id);
    const l = a ? listings.ofArticle(id).find((x) => x.status === "en_ligne") : null;
    const ref = a?.stock?.ref ?? "Article";
    if (!a || !l) {
      skipped.push(`${ref} : pas d'annonce en ligne`);
      continue;
    }
    if (!l.url || !ITEM_ID.test(l.url)) {
      skipped.push(`${ref} : adresse de l'annonce inconnue (ouvrez-la une fois sur vinted.fr, ou votre dressing)`);
      continue;
    }
    // republication à l'identique : même titre, même prix, mêmes photos dans le même ordre
    const task = {
      id: vid("t"),
      at: now,
      kind: kind === "republier" ? ("republier" as const) : ("retirer" as const),
      articleId: id,
      title: `${kind === "republier" ? "Republier" : "Retirer"} ${ref} sur Vinted (lot)`,
      detail: "Exécuté par l'extension dans votre onglet vinted.fr.",
      payload:
        kind === "republier"
          ? { title: l.title || proTitle(a), price: l.price, photoOrder: [...a.photoIds], republishOf: l.id, round: 0, run: runId }
          : { listingId: l.id, run: runId },
      status: "a_faire" as const,
    };
    tasks.put(task);
    // une republication ou un retrait demandé avant (bouton isolé) est remplacé par ce lot
    for (const old of tasks.all()) if (old.status === "a_faire" && old.articleId === id && old.id !== task.id && (old.kind === "republier" || old.kind === "retirer")) tasks.put({ ...old, status: "annule" });
    items.push({ articleId: id, ref, title: l.title || proTitle(a), oldUrl: l.url, listingId: l.id, taskId: task.id, step: "attente", error: null, newUrl: null, at: now });
  }
  if (!items.length) throw new RunError(skipped.length ? `Rien à faire. ${skipped.join(" ; ")}.` : "Aucun article sélectionné.");
  const run: Run = { id: runId, at: now, kind, status: "en_cours", items, startedAt: null, endedAt: null };
  runs.put(run);
  journal(now, "vous", kind === "republier" ? "Lot de republication" : "Lot de retrait", null, `${items.length} article(s) ; à lancer depuis vinted.fr.`);
  return { run, skipped };
}

function finish(run: Run, now: number) {
  if (run.items.every((i) => FINAL.includes(i.step))) {
    run.status = "termine";
    run.endedAt = now;
    const ok = run.items.filter((i) => i.step === "fait").length;
    journal(now, "vous", run.kind === "republier" ? "Lot republié" : "Lot retiré", null, `${ok}/${run.items.length} fait(s).`);
  }
}

export function cancelRun(now = clock()): Run | null {
  const run = currentRun();
  if (!run) return null;
  for (const i of run.items) {
    if (FINAL.includes(i.step)) continue;
    i.step = "annule";
    const t = tasks.get(i.taskId);
    if (t && t.status === "a_faire") tasks.put({ ...t, status: "annule" });
  }
  run.status = "annule";
  run.endedAt = now;
  runs.put(run);
  journal(now, "vous", "Lot arrêté", null, `${run.items.filter((i) => i.step === "fait").length}/${run.items.length} fait(s) avant l'arrêt.`);
  return run;
}

function retireOld(item: RunItem, now: number) {
  const l = listings.get(item.listingId);
  if (l && l.status === "en_ligne") listings.put({ ...l, status: "retiree", endedAt: now });
  const oldId = ITEM_ID.exec(item.oldUrl)?.[1];
  const rec = oldId ? imports.get(oldId) : null;
  if (rec) imports.put({ ...rec, status: "masquee" }, now);
}

/** L'extension signale où elle en est pour un article du lot. */
export function advanceRun(
  articleId: string,
  step: "start" | "suppression" | "supprimee" | "remplissage" | "a_ajouter" | "fait" | "erreur",
  extra: { url?: string; error?: string; manual?: boolean },
  now = clock(),
): Run {
  const run = currentRun();
  if (!run) throw new RunError("Aucun lot en cours.");
  if (step === "start") {
    run.startedAt = run.startedAt ?? now;
    runs.put(run);
    return run;
  }
  const item = run.items.find((i) => i.articleId === articleId);
  if (!item) throw new RunError("Article absent du lot.");
  if (FINAL.includes(item.step)) return run;
  const task = tasks.get(item.taskId);
  item.at = now;
  if (step === "erreur") {
    item.step = "erreur";
    item.error = (extra.error ?? "Erreur inconnue").slice(0, 300);
    if (task && task.status === "a_faire") tasks.put({ ...task, status: "annule" });
    journal(now, "systeme", "Lot : article en échec", articleId, `${item.ref} : ${item.error}`);
  } else if (step === "supprimee") {
    retireOld(item, now);
    if (run.kind === "retirer") {
      item.step = "fait";
      patchStock(articleId, { stage: "atelier" }, now);
      if (task) tasks.put({ ...task, status: "fait" });
      journal(now, "vous", "Retiré de Vinted", articleId, `${item.ref} : annonce supprimée sur vinted.fr (lot).`);
    } else item.step = "remplissage";
  } else if (step === "fait") {
    const newId = extra.url ? (ITEM_ID.exec(extra.url)?.[1] ?? null) : null;
    if (run.kind !== "republier") throw new RunError("Ce lot ne republie pas.");
    // confirmé à la main sans adresse : la nouvelle annonce sera reliée à l'ouverture du dressing (même titre)
    if (!newId && !extra.manual) throw new RunError("Adresse de la nouvelle annonce manquante.");
    const url = newId ? `https://www.vinted.fr/items/${newId}` : null;
    retireOld(item, now);
    const a = getArticle(articleId);
    const p = (task?.payload ?? {}) as { title?: string; price?: number; photoOrder?: string[] };
    listings.put({
      id: newId ? `vl_${newId}` : vid("man"),
      articleId,
      status: "en_ligne",
      title: p.title ?? item.title,
      price: p.price ?? a?.pricing?.askingPrice ?? 0,
      photoOrder: p.photoOrder ?? a?.photoIds ?? [],
      publishedAt: now,
      endedAt: null,
      views: 0,
      favorites: 0,
      republishOf: item.listingId,
      manual: true,
      url,
    });
    // la nouvelle annonce est déjà reliée à cet article : le dressing ne la réimportera pas
    const oldId = ITEM_ID.exec(item.oldUrl)?.[1];
    const prev = oldId ? imports.get(oldId) : null;
    const rec: VintedImport | null = newId && url ? {
      itemId: newId,
      url,
      title: p.title ?? item.title,
      description: prev?.description ?? null,
      price: p.price ?? prev?.price ?? 0,
      brand: prev?.brand ?? "",
      size: prev?.size ?? "",
      etat: prev?.etat ?? "",
      couleur: prev?.couleur ?? "",
      matiere: prev?.matiere ?? "",
      category: prev?.category ?? [],
      photos: [],
      thumb: null,
      views: 0,
      favorites: 0,
      status: "en_ligne",
      seenAt: now,
      detailedAt: now,
      articleId,
      importedLevel: "complet",
    } : null;
    if (rec) imports.put(rec, now);
    if (a?.stock?.stage !== "en_ligne") patchStock(articleId, { stage: "en_ligne", listedAt: a?.stock?.listedAt ?? now }, now);
    if (task) tasks.put({ ...task, status: "fait" });
    item.step = "fait";
    item.newUrl = url;
    journal(now, "vous", "Republié sur Vinted", articleId, `${item.ref} : ${url ? `nouvelle annonce ${url}` : "publiée (confirmé par vous)"} (lot).`);
  } else item.step = step;
  finish(run, now);
  runs.put(run);
  return run;
}
