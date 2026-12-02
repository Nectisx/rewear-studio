"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createArticle, importFiles, processPhotos, type ImportReport } from "@/lib/client/actions";
import { handOffBulkFiles } from "@/lib/client/bulk";
import { getArticle, useStudio } from "@/lib/client/store";
import { MAX_PHOTOS_PER_ARTICLE } from "@/lib/constants";

export function reportImport(r: ImportReport) {
  if (r.added) toast.success(`${r.added} photo${r.added > 1 ? "s" : ""} importée${r.added > 1 ? "s" : ""}.`, r.roles ? { description: r.roles, duration: 7000 } : undefined);
  for (const e of r.errors) toast.error(e.message, { description: e.hint, duration: 9000 });
}

/**
 * Retouche gratuite possible tout de suite ? Détourage local (sur ce PC) ou simulé : rien n'est facturé.
 * Avec un service payant, on ne lance rien sans un clic sur « Retoucher » (coût affiché avant).
 */
function freeRetouch() {
  const caps = useStudio.getState().caps;
  return !!caps && !caps.retouch.paid;
}

/** Photo express : retouche lancée dès l'import, si elle est gratuite. */
function startExpressRetouch(articleId: string, r: ImportReport) {
  if (!r.added) return;
  if (!freeRetouch()) {
    toast.message("Photos prêtes à retoucher", { description: "Le détourage actif est payant : cliquez sur « Retoucher » pour lancer (coût affiché avant).", duration: 8000 });
    return;
  }
  const a = getArticle(articleId);
  if (!a) return;
  const n = processPhotos(articleId, a.photoIds);
  if (n) toast.message(`Retouche lancée sur ${n} photo${n > 1 ? "s" : ""}`, { description: "Fond, lumière et cadrage : quelques secondes par photo. La note sur 10 s'affiche sous l'aperçu." });
}

/** Photos déposées : un article (jusqu'à 20 photos) ou, pour un dossier ou plus de photos, l'import en masse. */
export function useStartWithFiles() {
  const router = useRouter();
  return {
    start(files: File[], opts?: { folder?: boolean; express?: boolean }) {
      if (!opts?.express && (opts?.folder || files.length > MAX_PHOTOS_PER_ARTICLE)) {
        handOffBulkFiles(files);
        router.push("/ajouter/lot");
        return;
      }
      const a = createArticle();
      router.push(`/studio/${a.id}`);
      void importFiles(a.id, files.slice(0, MAX_PHOTOS_PER_ARTICLE)).then((r) => {
        reportImport(r);
        if (opts?.express) startExpressRetouch(a.id, r);
      });
    },
    empty() {
      const a = createArticle();
      router.push(`/studio/${a.id}`);
    },
  };
}
