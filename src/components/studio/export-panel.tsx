"use client";

import { useState } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, Copy, Download, FileText, FolderArchive, LoaderCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { FRAME_LABELS } from "@/lib/constants";
import type { Article, ExportFormat, ExportFrame, Photo } from "@/lib/types";
import { isGenerativeChoice, reviewChecklist, updateArticle } from "@/lib/client/store";
import { buildZip, exportPhotoBlob, listingDescription, listingText, photoFileName, articleSlug } from "@/lib/client/export";
import { effectiveStyle } from "@/lib/client/image/compose";
import { copyText, downloadBlob } from "@/lib/client/util";
import { Button } from "../ui/button";
import { ConfirmDialog, Notice, SectionTitle, Segmented, Toggle } from "../ui/primitives";
import { FinalThumb } from "../final-thumb";

export function ExportPanel({ article, photos }: { article: Article; photos: Photo[] }) {
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [confirm, setConfirm] = useState<null | (() => void)>(null);
  const prefs = article.exportPrefs;
  const includedAll = photos.filter((p) => p.includeInExport);
  // Photos repassées par IA non validées : jamais exportées tant que l'utilisateur ne les a pas comparées et validées.
  const blockedGen = includedAll.filter((p) => isGenerativeChoice(p, article) && p.review !== "validated");
  const included = includedAll.filter((p) => !blockedGen.includes(p));
  const checklist = reviewChecklist(article, photos);
  const unvalidated = included.filter((p) => p.review !== "validated");
  const busyPhotos = photos.some((p) => p.job.status === "running" || p.job.status === "queued");
  const description = listingDescription(article);
  const canShare = typeof navigator !== "undefined" && "canShare" in navigator;

  const setPrefs = (fn: (p: Article["exportPrefs"]) => void) => updateArticle(article.id, (a) => void fn(a.exportPrefs));

  const guarded = (fn: () => void) => {
    if (unvalidated.length) setConfirm(() => fn);
    else fn();
  };

  async function zip() {
    setProgress({ done: 0, total: included.length, label: "Préparation des photos" });
    try {
      const blob = await buildZip(article, included, prefs, (done, total) => setProgress({ done, total, label: "Préparation des photos" }));
      downloadBlob(blob, `${articleSlug(article)}-photos.zip`);
      toast.success("Archive ZIP téléchargée.");
    } catch (e) {
      toast.error("Export impossible.", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setProgress(null);
    }
  }

  async function single(p: Photo, i: number) {
    setProgress({ done: 0, total: 1, label: `Photo ${i + 1}` });
    try {
      const blob = await exportPhotoBlob(article, p, prefs.format, prefs.frame);
      downloadBlob(blob, photoFileName(article, p, i, prefs.format));
    } catch (e) {
      toast.error("Export impossible.", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setProgress(null);
    }
  }

  async function share() {
    setProgress({ done: 0, total: included.length, label: "Préparation du partage" });
    try {
      const files: File[] = [];
      for (let i = 0; i < included.length; i++) {
        const blob = await exportPhotoBlob(article, included[i], prefs.format, prefs.frame);
        files.push(new File([blob], photoFileName(article, included[i], i, prefs.format), { type: blob.type }));
        setProgress({ done: i + 1, total: included.length, label: "Préparation du partage" });
      }
      if (!navigator.canShare?.({ files })) {
        toast.error("Le partage de fichiers n'est pas pris en charge ici. Utilisez le téléchargement ZIP.");
        return;
      }
      await navigator.share({ files, title: article.listing.title || "Photos de l'article" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error("Partage impossible.", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setProgress(null);
    }
  }

  const exportReason = busyPhotos
    ? "Attendez la fin des traitements en cours."
    : progress
      ? "Export en cours."
      : !included.length
        ? "Aucune photo à exporter (toutes exclues ou aucune importée)."
        : null;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-7">
      <section aria-labelledby="check-title">
        <SectionTitle id="check-title">Vérifications</SectionTitle>
        <ul className="grid gap-1.5">
          {checklist.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-[13px]">
              {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-200" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-200" aria-hidden />}
              <span className={c.ok ? "text-fg-muted" : "text-fg"}>
                {c.label}
                <span className="sr-only">{c.ok ? " (ok)" : " (à faire)"}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="opts-title" className="grid gap-4">
        <SectionTitle id="opts-title">Format</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs text-fg-muted">Fichier</p>
            <Segmented
              label="Format de fichier"
              value={prefs.format}
              onChange={(v: ExportFormat) => setPrefs((p) => void (p.format = v))}
              options={[
                { value: "jpeg", label: "JPEG" },
                { value: "png", label: "PNG" },
              ]}
              className="w-full"
            />
          </div>
          <div>
            <p className="mb-2 text-xs text-fg-muted">Cadrage (sans couper l&apos;article)</p>
            <Segmented
              label="Cadrage"
              value={prefs.frame}
              onChange={(v: ExportFrame) => setPrefs((p) => void (p.frame = v))}
              options={(Object.keys(FRAME_LABELS) as ExportFrame[]).map((f) => ({ value: f, label: f === "original" ? "Origine" : f === "carre" ? "Carré" : "3:4", title: FRAME_LABELS[f].label }))}
              className="w-full"
            />
          </div>
        </div>
        <div className="grid gap-1">
          <Toggle checked={prefs.includeText} onChange={(v) => setPrefs((p) => void (p.includeText = v))} label="Ajouter l'annonce (.txt) dans le ZIP" />
          <Toggle checked={prefs.includeOriginals} onChange={(v) => setPrefs((p) => void (p.includeOriginals = v))} label="Ajouter les originaux dans le ZIP" hint="Dossier « originaux » : pixels intacts, position GPS et autres métadonnées retirées." />
        </div>
      </section>

      <section aria-labelledby="files-title">
        <SectionTitle id="files-title">Photos · {included.length}</SectionTitle>
        {blockedGen.length > 0 && (
          <Notice tone="danger" icon={<AlertTriangle />} className="mb-3" title={`${blockedGen.length} photo${blockedGen.length > 1 ? "s" : ""} repassée${blockedGen.length > 1 ? "s" : ""} par IA non exportée${blockedGen.length > 1 ? "s" : ""}`}>
            Comparez-les avec l&apos;original (vues « Comparer » et « Modifié ») puis validez-les, ou choisissez la version « Originale ». Photos concernées :{" "}
            {blockedGen.map((p) => photos.indexOf(p) + 1).join(", ")}.
          </Notice>
        )}
        {unvalidated.length > 0 && (
          <Notice tone="warn" icon={<AlertTriangle />} className="mb-3">
            {unvalidated.length} photo{unvalidated.length > 1 ? "s" : ""} pas encore validée{unvalidated.length > 1 ? "s" : ""}. Comparez avec l&apos;original avant de publier.
          </Notice>
        )}
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {included.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2 pr-3">
              <FinalThumb photo={p} article={article} alt="" className="size-12 shrink-0 rounded-lg" maxEdge={160} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-[12px] text-fg">{photoFileName(article, p, i, prefs.format)}</p>
                <p className="text-[11.5px] text-fg-subtle">
                  {p.choice === "original" ? "Version d'origine" : effectiveStyle(p, article.style) === "original" ? "Fond d'origine, lumière améliorée" : p.versions.length ? "Retouchée" : "Non retouchée (original)"}
                  {" · "}
                  <span className={p.review === "validated" ? "text-emerald-100" : "text-amber-100"}>{p.review === "validated" ? "validée" : "à vérifier"}</span>
                </p>
              </div>
              <Button size="icon-sm" variant="secondary" aria-label={`Télécharger la photo ${i + 1}`} disabledReason={exportReason} onClick={() => guarded(() => void single(p, i))}>
                <Download className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="dl-title" className="grid gap-3">
        <SectionTitle id="dl-title">Télécharger et copier</SectionTitle>
        {progress && (
          <p className="flex items-center gap-2 text-[13px] text-fg" role="status">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Export en cours · {progress.label} {progress.done}/{progress.total}
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="primary" icon={<FolderArchive className="size-4" />} disabledReason={exportReason} onClick={() => guarded(() => void zip())}>
            Tout télécharger (ZIP)
          </Button>
          {canShare && (
            <Button variant="secondary" icon={<Share2 className="size-4" />} disabledReason={exportReason} onClick={() => guarded(() => void share())}>
              Partager les photos
            </Button>
          )}
          <Button
            variant="secondary"
            icon={<Copy className="size-4" />}
            disabledReason={article.listing.title ? null : "Aucun titre : rédigez d'abord l'annonce."}
            onClick={() => void copyText(article.listing.title).then((ok) => (ok ? toast.success("Titre copié.") : toast.error("Copie impossible.")))}
          >
            Copier le titre
          </Button>
          <Button
            variant="secondary"
            icon={<Copy className="size-4" />}
            disabledReason={description ? null : "Aucune description : rédigez d'abord l'annonce."}
            onClick={() => void copyText(description).then((ok) => (ok ? toast.success("Description copiée.") : toast.error("Copie impossible.")))}
          >
            Copier la description
          </Button>
          <Button
            variant="ghost"
            className={clsx(!canShare && "sm:col-span-2")}
            icon={<FileText className="size-4" />}
            disabledReason={article.listing.title || description ? null : "Rien à exporter : rédigez d'abord l'annonce."}
            onClick={() => downloadBlob(new Blob([listingText(article)], { type: "text/plain;charset=utf-8" }), `${articleSlug(article)}-annonce.txt`)}
          >
            Exporter l&apos;annonce (.txt)
          </Button>
        </div>
        <p className="text-[11.5px] leading-relaxed text-fg-subtle">
          Publication manuelle : ouvrez Vinted, ajoutez les photos dans l&apos;ordre (01 = principale), puis collez le titre et la description. Aucune connexion à votre compte Vinted.
        </p>
      </section>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Exporter des photos non vérifiées ?"
        description={`${unvalidated.length} photo(s) n'ont pas été validées. Vérifiez avec le comparateur que l'article (couleurs, logos, défauts) est fidèle avant de publier.`}
        confirmLabel="Exporter quand même"
        cancelLabel="Vérifier d'abord"
        onConfirm={() => {
          const fn = confirm;
          setConfirm(null);
          fn?.();
        }}
      />
    </div>
  );
}
