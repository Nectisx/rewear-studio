"use client";

import { useMemo, useState } from "react";
import { CircleAlert, CircleCheck, Layers, RotateCcw, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { useStudio } from "@/lib/client/store";
import { batchCandidates, batchProgress, cancelBatch, clearBatch, estimateBatch, startBatch, useBatch, type BatchOpts } from "@/lib/client/batch";
import { retryFailed } from "@/lib/client/actions";
import { buildReview } from "@/lib/client/review";
import Link from "next/link";
import { Button } from "../ui/button";
import { Toggle } from "../ui/primitives";

const DEFAULT_OPTS: BatchOpts = { autoBackground: true, dewrinkleMain: false, write: true };

const usd = (n: number) => `${n.toFixed(n < 0.1 ? 3 : 2).replace(".", ",")} $`;

/** Lance la préparation de plusieurs articles d'un coup (dashboard). */
function launchBatch(ids: string[], opts: BatchOpts = DEFAULT_OPTS) {
  void startBatch(ids, opts);
}

/** Carte « Traitement par lot » : options, coût prévu, puis une seule barre de progression. */
export function BatchCard() {
  const ready = useStudio((s) => s.ready);
  const caps = useStudio((s) => s.caps);
  const articles = useStudio((s) => s.articles);
  const photos = useStudio((s) => s.photos);
  const run = useBatch((s) => s.run);
  const [opts, setOpts] = useState<BatchOpts>(DEFAULT_OPTS);

  const candidates = useMemo(() => (ready ? batchCandidates(Object.values(articles), photos) : []), [ready, articles, photos]);
  const estimate = useMemo(() => estimateBatch(candidates, opts, caps), [candidates, opts, caps]);
  const progress = run ? batchProgress(run, photos, articles) : null;
  const review = useMemo(() => (run?.finishedAt ? buildReview(run.articleIds.map((id) => articles[id]).filter(Boolean)).length : 0), [run, articles]);

  if (!ready || (!run && candidates.length === 0)) return null;

  if (run && progress) {
    const finished = !!run.finishedAt;
    const pct = Math.round(progress.ratio * 100);
    const written = progress.textDone - run.textMissing.length;
    const textTarget = progress.textTotal - run.textMissing.length;
    const failedArticles = run.articleIds.filter((id) => run.photoIds.some((pid) => photos[pid]?.articleId === id && photos[pid]?.job.status === "error"));
    return (
      <section aria-labelledby="batch-title" id="lot" className="card scroll-mt-20 p-5 md:col-span-6" data-testid="batch-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="batch-title" className="flex items-center gap-2 text-sm font-semibold">
            {finished ? (
              progress.failed ? (
                <CircleAlert className="size-4 text-amber-200" aria-hidden />
              ) : (
                <CircleCheck className="size-4 text-emerald-300" aria-hidden />
              )
            ) : (
              <Layers className="size-4" aria-hidden />
            )}
            {finished ? (run.cancelled ? "Lot interrompu" : "Lot terminé") : `Préparation de ${run.articleIds.length} article${run.articleIds.length > 1 ? "s" : ""}`}
          </h2>
          <div className="flex gap-2">
            {!finished && (
              <Button
                size="sm"
                variant="ghost"
                icon={<X className="size-3.5" />}
                onClick={() => {
                  const r = cancelBatch();
                  toast.message("Lot annulé.", {
                    description: r.paidInFlight ? `Les photos déjà envoyées à ${r.paidInFlight} peuvent être facturées.` : "Les photos déjà retouchées sont gardées.",
                  });
                }}
              >
                Annuler le lot
              </Button>
            )}
            {finished && failedArticles.length > 0 && (
              <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => failedArticles.forEach((id) => retryFailed(id))}>
                Relancer les erreurs
              </Button>
            )}
            {finished && review > 0 && (
              <Link href="/revue" className="focus-ring inline-flex h-9 items-center rounded-md glow bg-action px-3.5 text-[13px] font-semibold text-primary-fg hover:brightness-110">
                Revue rapide ({review})
              </Link>
            )}
            {finished && (
              <Button size="sm" variant="ghost" onClick={clearBatch}>
                Fermer
              </Button>
            )}
          </div>
        </div>
        <div className="mt-4" role="status" aria-live="polite">
          <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs text-fg-muted">
            <span>
              {progress.done}/{progress.total} photo{progress.total > 1 ? "s" : ""} retouchée{progress.done > 1 ? "s" : ""}
              {progress.failed > 0 && ` · ${progress.failed} en erreur`}
              {textTarget > 0 && ` · ${written}/${textTarget} annonce${textTarget > 1 ? "s" : ""}`}
              {!finished && progress.current && ` · en cours : ${progress.current}`}
            </span>
            <span className="tabular-nums">{pct} %</span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-white/[0.06]"
            role="progressbar"
            aria-label="Avancement du lot"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          {finished && run.textMissing.length > 0 && (
            <p className="mt-2 text-xs text-amber-100">
              {run.textMissing.length} annonce{run.textMissing.length > 1 ? "s" : ""} à compléter : sans analyse IA, saisissez au moins le type d&apos;article dans
              chacun, puis « Rédiger ».
            </p>
          )}
          {finished && Object.keys(run.backgrounds).length > 0 && (
            <p className="mt-2 text-xs text-fg-subtle">
              Fond choisi selon la couleur : {Object.values(run.backgrounds).filter((b) => b === "blanc").length} blanc,{" "}
              {Object.values(run.backgrounds).filter((b) => b === "gris").length} gris clair. Vérifiez et validez chaque article avant l&apos;export.
            </p>
          )}
        </div>
      </section>
    );
  }

  const ironAvailable = !!caps?.dewrinkle.available;
  return (
    <section aria-labelledby="batch-title" id="lot" className="card scroll-mt-20 p-5 md:col-span-6" data-testid="batch-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="batch-title" className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <Layers className="size-3.5" aria-hidden /> Traitement par lot
          </h2>
          <p className="mt-2 text-sm">
            {candidates.length} article{candidates.length > 1 ? "s" : ""} à préparer
            {estimate.photos > 0 && ` · ${estimate.photos} photo${estimate.photos > 1 ? "s" : ""} à retoucher`}
          </p>
          <p className="mt-1 text-xs text-fg-subtle">Chaque photo : détourage, redressement, recadrage et lumière corrigée de la même façon sur tout le lot.</p>
        </div>
        <Button variant="primary" icon={<Sparkles className="size-4" />} onClick={() => launchBatch(candidates.map((a) => a.id), opts)}>
          Préparer {candidates.length > 1 ? `les ${candidates.length} articles` : "l'article"}
        </Button>
      </div>
      <div className="mt-4 grid gap-1 sm:grid-cols-3 sm:gap-6">
        <Toggle
          checked={opts.autoBackground}
          onChange={(v) => setOpts((o) => ({ ...o, autoBackground: v }))}
          label="Fond selon la couleur"
          hint="Blanc pour un vêtement foncé ou coloré, gris clair pour un vêtement clair. Un fond choisi à la main n'est jamais changé."
        />
        <Toggle
          checked={opts.dewrinkleMain && ironAvailable}
          disabled={!ironAvailable}
          onChange={(v) => setOpts((o) => ({ ...o, dewrinkleMain: v }))}
          label="Repassage IA de la photo principale"
          hint={
            !ironAvailable
              ? "Indisponible : reliez Cloudflare Workers AI (gratuit) ou une clé fal.ai dans Réglages › IA et services."
              : caps?.dewrinkle.paid
                ? "Payant (fal.ai, environ 0,12 $ par article). Les autres photos ne sont pas repassées."
                : "Gratuit (Cloudflare, environ 90 photos par jour). Les autres photos ne sont pas repassées."
          }
        />
        <Toggle
          checked={opts.write}
          onChange={(v) => setOpts((o) => ({ ...o, write: v }))}
          label="Rédiger les annonces"
          hint={caps?.analysis.available ? "Analyse des photos et rédaction par Claude (payant)." : "Par règles, à partir des informations confirmées (gratuit)."}
        />
      </div>
      <p className="mt-3 text-xs text-fg-muted" data-testid="batch-estimate">
        {estimate.lines.join(" · ") || "Rien à faire avec ces options."}
        {estimate.usd !== null && estimate.usd > 0 && <strong className="font-medium text-fg"> · coût estimé ≈ {usd(estimate.usd)}</strong>}
        {estimate.usd === null && <strong className="font-medium text-fg"> · coût total non estimable (prix non publié)</strong>}
        {estimate.usd === 0 && estimate.lines.length > 0 && <strong className="font-medium text-fg"> · gratuit</strong>}
      </p>
    </section>
  );
}
