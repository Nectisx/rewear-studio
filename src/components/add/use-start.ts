"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createArticle, importFiles, type ImportReport } from "@/lib/client/actions";
import { handOffBulkFiles } from "@/lib/client/bulk";
import { MAX_PHOTOS_PER_ARTICLE } from "@/lib/constants";

export function reportImport(r: ImportReport) {
  if (r.added) toast.success(`${r.added} photo${r.added > 1 ? "s" : ""} importée${r.added > 1 ? "s" : ""}.`, r.roles ? { description: r.roles, duration: 7000 } : undefined);
  for (const e of r.errors) toast.error(e.message, { description: e.hint, duration: 9000 });
}

/** Photos déposées : un article (jusqu'à 20 photos) ou, pour un dossier ou plus de photos, l'import en masse. */
export function useStartWithFiles() {
  const router = useRouter();
  return {
    start(files: File[], opts?: { folder?: boolean }) {
      if (opts?.folder || files.length > MAX_PHOTOS_PER_ARTICLE) {
        handOffBulkFiles(files);
        router.push("/ajouter/lot");
        return;
      }
      const a = createArticle();
      router.push(`/studio/${a.id}`);
      void importFiles(a.id, files).then(reportImport);
    },
    empty() {
      const a = createArticle();
      router.push(`/studio/${a.id}`);
    },
  };
}
