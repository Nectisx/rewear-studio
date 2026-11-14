"use client";

import clsx from "clsx";
import { CheckCircle2, CircleDashed, LoaderCircle, RotateCcw, TriangleAlert, Info, X } from "lucide-react";
import { toast } from "sonner";
import type { Article, Photo } from "@/lib/types";
import { photoNeedsSegmentation, photoUsesCutout } from "@/lib/client/store";
import { retryFailed } from "@/lib/client/actions";
import { cancelArticle } from "@/lib/client/processing";
import { Button } from "../ui/button";

function Line({ state, label, detail }: { state: "idle" | "running" | "done" | "error" | "wait"; label: string; detail?: string }) {
  const icon =
    state === "running" ? (
      <LoaderCircle className="size-4 animate-spin text-fg" />
    ) : state === "done" ? (
      <CheckCircle2 className="size-4 text-emerald-200" />
    ) : state === "error" ? (
      <TriangleAlert className="size-4 text-red-200" />
    ) : (
      <CircleDashed className="size-4 text-fg-subtle" />
    );
  return (
    <li className="flex items-start gap-2.5 py-1">
      <span className="mt-0.5 shrink-0" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 text-[13px]">
        <span className={clsx("font-medium", state === "error" ? "text-red-100" : "text-fg")}>{label}</span>
        {detail ? <span className="text-fg-muted"> · {detail}</span> : null}
      </span>
    </li>
  );
}

/** Progression réelle par étapes (aucun faux pourcentage). */
export function ProgressSummary({ article, photos, costHint }: { article: Article; photos: Photo[]; costHint: string | null }) {
  const seg = photos.filter((p) => photoUsesCutout(p, article));
  const done = seg.filter((p) => !photoNeedsSegmentation(p, article) && p.job.status !== "running" && p.job.status !== "queued").length;
  const running = photos.filter((p) => p.job.status === "running");
  const queued = photos.filter((p) => p.job.status === "queued");
  const failed = photos.filter((p) => p.job.status === "error");
  const retryable = failed.filter((p) => p.job.retryable !== false);
  const busy = running.length + queued.length > 0 || article.analysis.status === "running" || article.writing.status === "running";
  const showAnything = busy || failed.length > 0;

  if (!showAnything) {
    return costHint ? (
      <p className="mb-3 flex items-center gap-2 px-1 text-xs text-fg-subtle">
        <Info className="size-3.5 shrink-0" aria-hidden /> Prochaine génération : {costHint}. Rien n&apos;est envoyé avant votre clic.
      </p>
    ) : null;
  }

  const photoState = running.length || queued.length ? "running" : failed.length ? "error" : seg.every((p) => !photoNeedsSegmentation(p, article)) ? "done" : "wait";
  const runningStep = running[0]?.job.step;
  const retryStep = queued.find((p) => p.job.step?.startsWith("Erreur temporaire"))?.job.step;
  const photoDetail = [
    `${done}/${seg.length} terminée${done > 1 ? "s" : ""}`,
    running.length ? `${running.length} en cours${runningStep ? ` (${runningStep})` : ""}` : "",
    queued.length ? `${queued.length} en attente${retryStep ? ` (${retryStep.toLowerCase()})` : ""}` : "",
    failed.length ? `${failed.length} en échec` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const a = article.analysis;
  const w = article.writing;

  return (
    <section className="card mb-4 p-4" aria-live="polite" aria-label="Progression du traitement">
      <ul>
        {seg.length > 0 && <Line state={photoState} label="Retouche des photos" detail={photoDetail} />}
        {(a.status !== "idle" || busy) && (
          <Line
            state={a.status === "running" ? "running" : a.status === "done" ? "done" : a.status === "error" ? "error" : "wait"}
            label={a.mode === "exemple" ? "Analyse (exemple)" : "Analyse des photos"}
            detail={a.status === "running" ? "lecture des photos et des étiquettes" : a.status === "error" ? a.error : a.status === "done" ? "propositions à confirmer" : "en attente"}
          />
        )}
        {(w.status !== "idle" || busy) && (
          <Line
            state={w.status === "running" ? "running" : w.status === "done" ? "done" : w.status === "error" ? "error" : "wait"}
            label="Rédaction de l'annonce"
            detail={w.status === "running" ? "titre et trois descriptions" : w.status === "error" ? w.error : w.status === "done" ? (w.mode === "ia" ? "rédigée par l'IA, vérifiée" : "rédigée par règles") : "en attente"}
          />
        )}
      </ul>
      {(running.length > 0 || queued.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
          <Button
            size="sm"
            variant="ghost"
            icon={<X className="size-3.5" />}
            onClick={() => {
              const r = cancelArticle(article.id);
              if (!r.cancelled) return;
              toast.success(`Retouche annulée (${r.cancelled} photo${r.cancelled > 1 ? "s" : ""}).`, {
                description: r.paidInFlight ? `Une photo déjà envoyée à ${r.paidInFlight} peut être facturée.` : undefined,
              });
            }}
          >
            Annuler la retouche
          </Button>
        </div>
      )}
      {failed.length > 0 && !running.length && !queued.length && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
          <p className="min-w-0 flex-1 text-xs text-fg-muted">
            {failed[0].job.error}
            {retryable.length === 0 && " Corrigez la cause (clé, crédits…) puis relancez la photo depuis l'aperçu, ou gardez la version d'origine."}
          </p>
          {retryable.length > 0 && (
            <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => retryFailed(article.id)}>
              Relancer les échecs ({retryable.length})
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
