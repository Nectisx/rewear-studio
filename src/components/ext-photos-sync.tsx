"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { articlePhotos, useStudio } from "@/lib/client/store";
import { useVinted } from "@/lib/client/vinted";
import { prepareVintedPhotos } from "@/lib/client/vinted-pro";
import { lifecycleOf, stockOf } from "@/lib/stock";
import { mappingOf, photosSignature } from "@/lib/vinted/pro";
import type { Article, Photo } from "@/lib/types";

// une préparation à la fois, pour tout l'onglet ; un article en échec n'est pas relancé en boucle
let running = false;
const failed = new Set<string>();

/** Article « Prêt » (ou pris dans un lot de republication) dont l'extension n'a pas (ou plus) les photos finales. */
function needsPhotos(a: Article, photos: Record<string, Photo>, inRun: Set<string>) {
  if (a.demo || failed.has(a.id)) return false;
  const running = inRun.has(a.id);
  if (!running && (lifecycleOf(a) !== "pret" || stockOf(a).stage !== "atelier")) return false;
  const kept = articlePhotos(a, photos).filter((p) => p.includeInExport);
  if (!kept.length || kept.some((p) => p.job.status === "running" || p.job.status === "queued")) return false;
  // lot : on attend les photos en grand de l'annonce (la miniature du dressing ne se republie pas)
  if (running && kept.every((p) => Math.max(p.width, p.height) <= 500)) return false;
  const m = mappingOf(a);
  return m.photos.length === 0 || m.photosSig !== photosSignature(a, kept);
}

/**
 * Mode assisté sur le PC : dès qu'un article passe « Prêt », ses photos finales sont préparées pour l'extension.
 * Ainsi « Prêt » dans REWEAR veut aussi dire « photos prêtes » dans le panneau de Vinted (plus de clic sur « Préparer »).
 */
export function ExtPhotosSync() {
  const on = useStudio((s) => s.ready && s.storage?.mode === "pc");
  const assisted = useVinted((s) => !!s.state?.settings.account.linked && s.state.settings.connector !== "simulateur");
  const articles = useStudio((s) => s.articles);
  const photos = useStudio((s) => s.photos);
  const run = useVinted((s) => s.state?.run ?? null);
  const inRunKey =
    run?.status === "en_cours" && run.kind === "republier"
      ? run.items
          .filter((i) => i.step === "attente" || i.step === "suppression")
          .map((i) => i.articleId)
          .join(",")
      : "";

  useEffect(() => {
    if (!on || !assisted || running) return;
    const inRun = new Set(inRunKey ? inRunKey.split(",") : []);
    const next = Object.values(articles).find((a) => needsPhotos(a, photos, inRun));
    if (!next) return;
    // petit délai : laisse finir une série de validations avant de rendre les photos
    const t = window.setTimeout(async () => {
      if (running) return;
      running = true;
      try {
        const n = await prepareVintedPhotos(next.id);
        toast.success(`${stockOf(next).ref} : ${n} photo${n > 1 ? "s prêtes" : " prête"} pour l'extension.`);
      } catch (e) {
        failed.add(next.id);
        toast.error(`${stockOf(next).ref} : photos non préparées pour l'extension`, {
          description: `${e instanceof Error ? e.message : "Erreur inconnue"} Relancez depuis Publier › « Préparer toutes les photos ».`,
        });
      } finally {
        running = false;
        // l'article mis à jour relance l'effet pour le suivant
        useStudio.setState((s) => ({ articles: { ...s.articles } }));
      }
    }, 2000);
    return () => window.clearTimeout(t);
  }, [on, assisted, articles, photos, inRunKey]);

  return null;
}
