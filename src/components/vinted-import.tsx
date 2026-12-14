"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { createArticle, deletePhotos, importFiles, updatePhotos } from "@/lib/client/actions";
import { flushNow, getArticle, updateArticle, useStudio } from "@/lib/client/store";
import { useVinted } from "@/lib/client/vinted";
import type { Article, FieldKey } from "@/lib/types";
import type { VintedImport } from "@/lib/vinted/types";

/**
 * Mode assisté sur le PC : les annonces relevées sur vinted.fr par l'extension (votre dressing, la page d'une
 * annonce) deviennent des articles REWEAR « En ligne », avec leurs photos, leur texte et leurs informations.
 * Ouvrir ensuite la page d'une annonce complète l'article (description et toutes les photos).
 */

let running = false;
const failed = new Set<string>();
const EVERY = 20_000;

const RAYONS = ["Femmes", "Hommes", "Enfants"] as const;

/** Libellé de type à partir de la catégorie Vinted (« Jeans » → « Jean », « T-shirts » → « T-shirt »). */
function typeOf(rec: VintedImport) {
  const leaf = rec.category[rec.category.length - 1] ?? "";
  if (!leaf) return "";
  return leaf.split(" ").length === 1 && /[^s]s$/i.test(leaf) ? leaf.slice(0, -1) : leaf;
}

/** Ce qui manque à l'article pour refléter l'annonce : rien, la création, ou la version complète. */
function todo(rec: VintedImport, articles: Record<string, Article>): "creer" | "completer" | null {
  if (failed.has(rec.itemId)) return null;
  // déjà importée puis supprimée du stock par vous : elle n'est plus recréée (sinon tout revient au rechargement)
  if (rec.articleId && !articles[rec.articleId]) return null;
  if (!rec.articleId) return rec.photos.length || rec.thumb ? "creer" : null;
  if (rec.importedLevel !== "complet" && rec.detailedAt && rec.photos.length) return "completer";
  return null;
}

async function download(urls: string[], itemId: string): Promise<File[]> {
  const files: File[] = [];
  for (const [i, u] of urls.entries()) {
    const res = await fetch(`/api/vinted/imports/photo?u=${encodeURIComponent(u)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`photo ${i + 1} non téléchargée (${res.status})`);
    const blob = await res.blob();
    const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
    files.push(new File([blob], `vinted-${itemId}-${String(i + 1).padStart(2, "0")}.${ext}`, { type: blob.type }));
  }
  return files;
}

function applyListing(d: Article, rec: VintedImport) {
  const conf = (k: FieldKey, v: string) => {
    if (v.trim()) d.fields[k] = { value: v.trim(), status: "confirmed", source: "utilisateur" };
  };
  conf("type", typeOf(rec));
  conf("marque", rec.brand);
  conf("taille", rec.size);
  conf("etat", rec.etat);
  conf("couleur", rec.couleur);
  conf("matiere", rec.matiere);
  const desc = rec.description ?? d.listing.standard;
  d.listing = {
    ...d.listing,
    title: rec.title,
    courte: desc,
    standard: desc,
    detaillee: desc,
    length: "standard",
    titleEdited: true,
    editedLengths: ["courte", "standard", "detaillee"],
    generatedAt: d.listing.generatedAt ?? Date.now(),
  };
  d.pricing = { comparablesText: d.pricing?.comparablesText ?? "", askingPrice: rec.price };
  const rayon = RAYONS.find((r) => r === rec.category[0]) ?? null;
  d.vinted = {
    ...d.vinted,
    rayon: rayon ?? d.vinted?.rayon ?? null,
    category: rec.category.length ? rec.category.join(" › ") : (d.vinted?.category ?? null),
    categoryConfirmed: rec.category.length > 0,
    itemId: rec.itemId,
    url: rec.url,
  };
  const sold = rec.status === "vendue";
  const prev = d.stock?.stage;
  // déjà vendue quand on la découvre : vente passée (date inconnue), traitée sur Vinted ; pas de colis à préparer ni de CA daté d'aujourd'hui
  const pastSale = sold && (!prev || prev === "atelier");
  d.stock = {
    ...d.stock!,
    stage: pastSale ? "expedie" : sold ? (prev === "expedie" ? "expedie" : "vendu") : prev === "atelier" || !prev ? "en_ligne" : prev,
    listedAt: d.stock?.listedAt ?? Date.now(),
    soldAt: pastSale ? (d.stock?.soldAt ?? null) : sold ? (d.stock?.soldAt ?? Date.now()) : (d.stock?.soldAt ?? null),
    salePrice: sold ? (d.stock?.salePrice ?? rec.price) : (d.stock?.salePrice ?? null),
    views: rec.views ?? d.stock?.views ?? null,
    favorites: rec.favorites ?? d.stock?.favorites ?? null,
  };
}

/** Les photos de l'annonce en ligne sont gardées telles quelles (fond d'origine, déjà validées par vous). */
function keepAsOnline(articleId: string) {
  const a = getArticle(articleId);
  if (!a) return;
  updatePhotos(a.photoIds, (p) => {
    p.keepOriginalBackground = true;
    p.review = "validated";
    // la photo reste celle de Vinted : ni correction de lumière ni redressement automatiques
    p.adjust = { ...p.adjust, auto: false, autoStraighten: false };
  });
  updateArticle(articleId, (d) => {
    d.style = "original";
    d.styleSource = "utilisateur";
  });
}

async function importOne(rec: VintedImport, action: "creer" | "completer") {
  const level = rec.detailedAt && rec.photos.length ? "complet" : "miniature";
  const urls = level === "complet" ? rec.photos : rec.thumb ? [rec.thumb] : [];
  const files = await download(urls, rec.itemId);
  let articleId = rec.articleId && getArticle(rec.articleId) ? rec.articleId : null;
  if (action === "creer" || !articleId) {
    const a = createArticle();
    articleId = a.id;
  } else {
    // la miniature du dressing laisse la place aux photos en grand de l'annonce
    const a = getArticle(articleId)!;
    const fromVinted = Object.values(useStudio.getState().photos).filter((p) => a.photoIds.includes(p.id) && p.fileName.startsWith(`vinted-${rec.itemId}-`));
    if (fromVinted.length === a.photoIds.length) await deletePhotos(fromVinted.map((p) => p.id));
  }
  const id = articleId;
  updateArticle(id, (d) => applyListing(d, rec));
  const report = await importFiles(id, files);
  keepAsOnline(id);
  await flushNow();
  const res = await fetch("/api/vinted/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: rec.itemId, articleId: id, level }) });
  if (!res.ok) throw new Error(`liaison refusée (${res.status})`);
  return { id, added: report.added, level };
}

/** Composant invisible : surveille les relevés de l'extension et crée ou complète les articles. */
export function VintedImportSync() {
  const on = useStudio((s) => s.ready && s.storage?.mode === "pc");
  const assisted = useVinted((s) => !!s.state?.settings.account.linked && s.state.settings.connector === "assiste");
  // pendant un lot, les photos en grand relevées par l'extension sont attendues : passage toutes les 4 s
  const fast = useVinted((s) => s.state?.run?.status === "en_cours");

  useEffect(() => {
    if (!on || !assisted) return;
    let alive = true;
    const tick = async () => {
      if (running || !alive) return;
      running = true;
      try {
        const res = await fetch("/api/vinted/imports", { cache: "no-store" });
        if (!res.ok) return;
        const { imports } = (await res.json()) as { imports: VintedImport[] };
        const articles = useStudio.getState().articles;
        const work = imports.map((r) => ({ r, t: todo(r, articles) })).filter((x): x is { r: VintedImport; t: "creer" | "completer" } => !!x.t);
        let created = 0;
        let completed = 0;
        for (const { r, t } of work) {
          if (!alive) break;
          try {
            await importOne(r, t);
            if (t === "creer") created++;
            else completed++;
          } catch (e) {
            failed.add(r.itemId);
            toast.error(`Annonce Vinted « ${r.title} » non importée`, { description: e instanceof Error ? e.message : undefined });
          }
        }
        if (created || completed)
          toast.success(
            [created ? `${created} annonce${created > 1 ? "s" : ""} Vinted importée${created > 1 ? "s" : ""}` : "", completed ? `${completed} complétée${completed > 1 ? "s" : ""} (description et photos)` : ""]
              .filter(Boolean)
              .join(" · "),
            { description: created ? "Elles sont dans Stock, à l'étape « En ligne »." : undefined },
          );
      } catch {
        // PC injoignable : nouvel essai au prochain passage
      } finally {
        running = false;
      }
    };
    void tick();
    const t = window.setInterval(() => void tick(), fast ? 4_000 : EVERY);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [on, assisted, fast]);

  return null;
}
