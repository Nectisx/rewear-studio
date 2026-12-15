"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowLeft, Check, CheckCheck, Download, FlaskConical, Images, Layers, LoaderCircle, PackageCheck, Send, Sparkles, Type } from "lucide-react";
import { toast } from "sonner";
import { useStudio, photoNeedsSegmentation, reviewChecklist, getArticle, missingReasons } from "@/lib/client/store";
import { useVinted } from "@/lib/client/vinted";
import { usePrefs } from "@/lib/client/prefs";
import { useShellCrumbs } from "../shell/app-shell";
import { ArticlePager, useArticleNav } from "./article-nav";
import { ensureShots, generateAll, photosToValidate, validatePhotos } from "@/lib/client/actions";
import { isTextBusy } from "@/lib/client/textgen";
import { Button } from "../ui/button";
import { Dialog } from "../ui/primitives";
import { LifecycleBadge } from "../ui/badges";
import { lifecycleOf, stockOf } from "@/lib/stock";
import type { PhotoInputsHandle } from "../photo-inputs";
import { useArticle, useArticlePhotos, useMediaQuery } from "./hooks";
import { PhotosPanel, StylePicker, type Selection } from "./photos-panel";
import { PreviewPanel } from "./preview-panel";
import { ListingPanel } from "./listing-panel";
import { ExportPanel } from "./export-panel";
import { StockPanel } from "./stock-panel";
import { ProgressSummary } from "./progress";
import { USAGE_LABELS, type UsageKind } from "@/lib/client/usage";

export type Step = "photos" | "presentation" | "annonce" | "export";

const STEPS: { id: Step; label: string; icon: typeof Images }[] = [
  { id: "photos", label: "Photos", icon: Images },
  { id: "presentation", label: "Présentation", icon: Layers },
  { id: "annonce", label: "Annonce", icon: Type },
  { id: "export", label: "Export", icon: PackageCheck },
];

export function Studio({ id }: { id: string }) {
  const ready = useStudio((s) => s.ready);
  const exists = useStudio((s) => !!s.articles[id]);
  if (!ready) {
    return (
      <div className="grid min-h-[60dvh] place-items-center text-sm text-fg-muted" aria-busy="true">
        <span className="inline-flex items-center gap-2">
          <LoaderCircle className="size-4 animate-spin" /> Chargement de l&apos;article…
        </span>
      </div>
    );
  }
  if (!exists) {
    return (
      <div className="grid min-h-[60dvh] place-items-center px-6 text-center">
        <div>
          <p className="text-lg font-semibold">Article introuvable</p>
          <p className="mt-1 text-sm text-fg-muted">Il a peut-être été supprimé, ou il a été créé sur un autre appareil ou navigateur.</p>
          <Link href="/" className="focus-ring mt-5 inline-flex h-11 items-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-fg">
            <ArrowLeft className="size-4" /> Tableau de bord
          </Link>
        </div>
      </div>
    );
  }
  return <StudioView id={id} />;
}

function initialStep(id: string): Step {
  const a = getArticle(id);
  if (a?.listing.generatedAt) return "annonce";
  if (a?.photoIds.length) return "presentation";
  return "photos";
}

/** Articles déjà préparés automatiquement pendant cette session (pas de seconde analyse à chaque visite). */
const autoStarted = new Set<string>();

function StudioView({ id }: { id: string }) {
  const caps = useStudio((s) => s.caps);
  const importing = useStudio((s) => s.importing[id]);
  const article = useArticle(id);
  const photos = useArticlePhotos(article);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [step, setStep] = useState<Step>(() => initialStep(id));
  const [exportOpen, setExportOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const nav = useArticleNav(id);
  const storage = useStudio((s) => s.storage);
  const linked = useVinted((s) => !!s.state?.settings.account.linked);
  const ref = article ? stockOf(article).ref : "";
  const name = article ? article.listing.title || article.fields.type.value || "Article sans titre" : "";
  // fil d'Ariane : Stock (› filtre d'origine) › R-0001 · titre
  useEffect(() => {
    if (!ref) return;
    const mine = [{ label: "Stock", href: "/stock" }, ...(nav.backLabel ? [{ label: nav.backLabel, href: nav.back }] : []), { label: `${ref} · ${name}` }];
    useShellCrumbs.setState({ crumbs: mine });
    // la fiche précédente, gardée en mémoire par Next, ne doit pas effacer le fil de la nouvelle
    return () => {
      if (useShellCrumbs.getState().crumbs === mine) useShellCrumbs.setState({ crumbs: null });
    };
  }, [ref, name, nav.back, nav.backLabel]);
  // titre de l'onglet : la référence et le nom de l'article
  const tabTitle = article ? [stockOf(article).ref, article.listing.title || article.fields.type.value].filter(Boolean).join(" · ") : "";
  useEffect(() => {
    if (!tabTitle) return;
    const before = document.title;
    document.title = `${tabTitle} · REWEAR STUDIO`;
    return () => {
      document.title = before;
    };
  }, [tabTitle]);
  // contrôles sans IA (silhouette, vue d'ensemble) pour les photos importées avant cette version
  useEffect(() => {
    void ensureShots(id);
  }, [id]);
  // préparation automatique : dès que les photos sont importées, l'analyse lit marque, taille, logo et étiquette,
  // les mesures sont cherchées en ligne et l'annonce est rédigée, sans clic (une seule fois par article)
  const autoPrepare = usePrefs((s) => s.autoConfirm);
  const photoCount = photos.length;
  const analysisIdle = article?.analysis.status === "idle";
  useEffect(() => {
    if (!autoPrepare || !analysisIdle || importing || !photoCount || article?.demo || !caps?.analysis.available || autoStarted.has(id)) return;
    autoStarted.add(id);
    // détourage compris seulement s'il est gratuit (modèle local) ; un service payant reste à lancer vous-même
    void generateAll(id, { photos: caps.retouch.available && !caps.retouch.paid, text: true });
    toast.message("Préparation automatique lancée", { description: "Analyse des photos, mesures en ligne, puis rédaction de l'annonce." });
  }, [autoPrepare, analysisIdle, importing, photoCount, caps, id, article?.demo]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const inputs = useRef<PhotoInputsHandle>(null);

  const active = photos.find((p) => p.id === activeId) ?? photos[0];
  const liveSelected = useMemo(() => new Set([...selectedIds].filter((id) => photos.some((p) => p.id === id))), [selectedIds, photos]);
  const selection: Selection = {
    mode: selectMode,
    ids: liveSelected,
    setMode: (v) => {
      setSelectMode(v);
      if (!v) setSelectedIds(new Set());
    },
    toggle: (id) =>
      setSelectedIds((cur) => {
        const next = new Set(cur);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    setAll: (ids) => setSelectedIds(new Set(ids)),
  };
  const targets = selectMode && liveSelected.size && active ? [...new Set([...liveSelected, active.id])] : active ? [active.id] : [];

  const progress = useMemo(() => {
    if (!article) return null;
    const toSegment = photos.filter((p) => photoNeedsSegmentation(p, article));
    const toDewrinkle = toSegment.filter((p) => p.dewrinkle && p.job.status !== "queued" && p.job.status !== "running" && p.job.status !== "error" && !p.job.pendingImageKey).length;
    const runningPhotos = photos.filter((p) => p.job.status === "queued" || p.job.status === "running");
    const textBusy = article.analysis.status === "running" || article.writing.status === "running";
    return {
      toSegment: toSegment.filter((p) => p.job.status !== "error" && p.job.status !== "queued" && p.job.status !== "running").length,
      running: runningPhotos.length,
      busy: runningPhotos.length > 0 || textBusy,
      needsText: !article.listing.generatedAt,
      validated: photos.filter((p) => p.review === "validated").length,
      toDewrinkle,
    };
  }, [article, photos]);

  if (!article || !progress) return null;

  const nothingToGenerate = progress.toSegment === 0 && !progress.needsText;
  const textBusy = isTextBusy(article.id, "analysis") || isTextBusy(article.id, "writing");
  const costParts: string[] = [];
  // coût affiché avant le clic : fournisseur nommé, prix unitaire publié quand il existe (jamais de bascule silencieuse)
  const priced = (n: number, kind: UsageKind) => {
    const unit = USAGE_LABELS[kind].unitUsd;
    return unit ? `≈ ${(unit * n).toFixed(unit * n < 0.01 ? 4 : 2).replace(".", ",")} $` : n > 1 ? "payants" : "payant";
  };
  if (progress.toSegment) {
    const n = progress.toSegment;
    const s = n > 1 ? "s" : "";
    const provider = caps?.retouch.provider;
    const kind =
      !caps?.retouch.available || article.demo
        ? ` simulé${s}`
        : provider === "local"
          ? s
            ? " IA locaux, gratuits"
            : " IA local, gratuit"
          : provider === "fal"
            ? ` IA (fal.ai, ${priced(n, "segment_fal")})`
            : ` IA (Photoroom, ${priced(n, "segment_photoroom")})`;
    costParts.push(`${n} détourage${s}${kind}`);
  }
  if (progress.toDewrinkle)
    costParts.unshift(
      `${progress.toDewrinkle} repassage${progress.toDewrinkle > 1 ? "s" : ""} IA (${caps?.dewrinkle.provider === "cloudflare" ? `Cloudflare, gratuit${progress.toDewrinkle > 1 ? "s" : ""}` : `fal.ai, ${priced(progress.toDewrinkle, "dewrinkle")}`})`,
    );
  if (progress.needsText) {
    if (!article.demo && caps?.analysis.available) costParts.push("1 analyse IA (Claude, payante)");
    costParts.push(!article.demo && caps?.writing.available ? "1 rédaction IA (Claude)" : "rédaction par règles");
  }

  const generate = () => {
    if (!photos.length) {
      inputs.current?.openGallery();
      return;
    }
    void generateAll(article.id, { photos: true, text: progress.needsText });
    if (!desktop) setStep("presentation");
  };

  const generateReason = progress.busy
    ? "Un traitement est déjà en cours."
    : !photos.length
      ? null
      : nothingToGenerate
        ? "Tout est déjà généré. Utilisez « Régénérer » sur une photo ou sur la description."
        : importing
          ? "Import des photos en cours."
          : null;

  // grand écran : les trois colonnes sont déjà affichées, l'étape cliquée est amenée à l'écran et signalée
  const showColumn = (s: Step) => {
    const node = document.getElementById(`col-${s}`);
    if (!node) return;
    node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    node.scrollTo({ top: 0, behavior: "smooth" });
    node.setAttribute("data-flash", "1");
    node.focus({ preventScroll: true }); // la colonne elle-même (tabIndex -1) : le lecteur d'écran annonce son nom
    window.setTimeout(() => node.removeAttribute("data-flash"), 1200);
  };

  const stepDone: Record<Step, boolean> = {
    photos: photos.length > 0,
    presentation: photos.length > 0 && progress.toSegment === 0 && progress.validated === photos.length,
    annonce: reviewChecklist(article, photos)
      .filter((c) => ["fields", "etat", "defects", "text", "rules"].includes(c.id))
      .every((c) => c.ok),
    export: false,
  };

  const primary = (
    <Button
      variant="primary"
      size="md"
      className="min-w-0 flex-1 lg:flex-none"
      icon={progress.busy ? undefined : photos.length ? <Sparkles className="size-4" /> : <Images className="size-4" />}
      loading={progress.busy || textBusy}
      disabledReason={generateReason}
      onClick={generate}
    >
      {progress.busy ? "Traitement en cours…" : !photos.length ? "Importer des photos" : nothingToGenerate ? "Tout est généré" : "Améliorer et rédiger"}
    </Button>
  );

  const reasons = missingReasons(article, photos);
  const quickValidate = photosToValidate(article, photos);
  const current = Math.max(0, STEPS.findIndex((st) => !stepDone[st.id]));
  const go = (st: Step) => (desktop ? showColumn(st) : setStep(st));
  const next: { kind: "import" | "generate" | "check" | "listing" | "publish" | "export"; node: React.ReactNode } = !photos.length
    ? { kind: "import", node: primary }
    : progress.busy || !nothingToGenerate
      ? { kind: "generate", node: primary }
      : !stepDone.presentation
        ? {
            kind: "check",
            node: (
              <span className="flex gap-2">
                {quickValidate.length > 0 && (
                  <Button
                    variant="secondary"
                    icon={<CheckCheck className="size-4" />}
                    title="Les photos repassées par IA restent à comparer et valider une par une."
                    data-testid="validate-all"
                    onClick={() => {
                      validatePhotos(article.id, quickValidate.map((p) => p.id));
                      toast.success(`${quickValidate.length} photo${quickValidate.length > 1 ? "s validées" : " validée"}.`);
                    }}
                  >
                    Tout valider ({quickValidate.length})
                  </Button>
                )}
                <Button variant="primary" icon={<Layers className="size-4" />} onClick={() => go("presentation")}>
                  Vérifier les photos
                </Button>
              </span>
            ),
          }
        : !stepDone.annonce
          ? {
              kind: "listing",
              node: (
                <Button variant="primary" icon={<Type className="size-4" />} onClick={() => go("annonce")}>
                  Compléter l&apos;annonce
                </Button>
              ),
            }
          : storage?.mode === "pc" && linked && stockOf(article).stage === "atelier"
            ? {
                kind: "publish",
                node: (
                  <Link href="/vinted/poster" className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-md glow bg-action px-4 text-sm font-semibold text-primary-fg hover:brightness-110">
                    <Send className="size-4" aria-hidden /> Publier
                  </Link>
                ),
              }
            : {
                kind: "export",
                node: (
                  <Button variant="primary" icon={<Download className="size-4" />} onClick={() => (desktop ? setExportOpen(true) : setStep("export"))}>
                    Exporter
                  </Button>
                ),
              };

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
      <header className="sticky top-14 z-30 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-xl lg:top-0">
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-3 py-2.5 sm:px-5">
          <Link href={nav.back} className="focus-ring grid size-10 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-white/[0.06] hover:text-fg" aria-label="Retour au stock">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold tracking-tight">{article.listing.title || "Article sans titre"}</h1>
            <div className="mt-0.5 flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
              <LifecycleBadge value={lifecycleOf(article)} busy={article.status === "traitement"} className="h-5 px-2 text-[10.5px]" />
              <span className="text-[11px] text-fg-subtle">{stockOf(article).ref}</span>
              {article.demo && (
                <span className="inline-flex items-center gap-1 text-[11px] text-sky-100">
                  <FlaskConical className="size-3" /> Exemple de démonstration
                </span>
              )}
            </div>
          </div>

          <nav aria-label="Parcours" className="hidden items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.02] p-1 md:flex lg:hidden xl:flex">
            {STEPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => (s.id === "export" && desktop ? setExportOpen(true) : desktop ? showColumn(s.id) : setStep(s.id))}
                aria-current={!desktop && step === s.id ? "step" : undefined}
                className={clsx(
                  "focus-ring inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                  !desktop && step === s.id ? "bg-primary text-primary-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                <span
                  className={clsx(
                    "grid size-4 place-items-center rounded-full text-[9px]",
                    stepDone[s.id] ? "bg-emerald-300/90 text-black" : "border border-current",
                  )}
                  aria-hidden
                >
                  {stepDone[s.id] ? <Check className="size-2.5" strokeWidth={3} /> : i + 1}
                </span>
                {s.label}
                {stepDone[s.id] && <span className="sr-only"> (terminé)</span>}
              </button>
            ))}
          </nav>

          <ArticlePager nav={nav} />
        </div>

        {/* Étapes mobiles */}
        <nav aria-label="Étapes" className="grid grid-cols-4 gap-1 px-3 pb-2 md:hidden">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              aria-current={step === s.id ? "step" : undefined}
              className={clsx(
                "focus-ring flex h-11 flex-col items-center justify-center rounded-lg text-[11px] font-medium transition-colors",
                step === s.id ? "bg-primary text-primary-fg" : "text-fg-muted hover:bg-white/[0.05]",
              )}
            >
              <span className="flex items-center gap-1">
                {stepDone[s.id] ? <Check className="size-3" strokeWidth={3} aria-hidden /> : <span className="font-mono text-[10px] opacity-70">{i + 1}</span>}
                {s.label}
              </span>
            </button>
          ))}
        </nav>
      </header>

      {desktop ? (
        <div className="mx-auto grid min-h-0 w-full max-w-[1600px] flex-1 grid-cols-[300px_minmax(0,1fr)_270px] gap-4 p-4 xl:grid-cols-[320px_minmax(0,1fr)_300px] 2xl:grid-cols-[340px_minmax(0,1fr)_440px]">
          <aside id="col-photos" tabIndex={-1} className="scrollbar-thin card min-h-0 overflow-y-auto p-4 transition-shadow data-[flash]:ring-2 data-[flash]:ring-primary/70" aria-label="Photos et fond">
            <PhotosPanel article={article} photos={photos} activeId={active?.id ?? null} onSelect={setActiveId} inputsRef={inputs} importing={importing} selection={selection} />
            <div className="mt-6">
              <StylePicker article={article} photos={photos} />
            </div>
            <div className="mt-6 border-t border-white/[0.06] pt-5">
              <StockPanel article={article} />
            </div>
          </aside>
          <main id="col-presentation" tabIndex={-1} className="scrollbar-thin min-h-0 overflow-y-auto rounded-3xl transition-shadow data-[flash]:ring-2 data-[flash]:ring-primary/70" aria-label="Aperçu">
            <ProgressSummary article={article} photos={photos} costHint={!progress.busy && !nothingToGenerate && photos.length ? costParts.join(" · ") : null} />
            <PreviewPanel article={article} photos={photos} photo={active} onSelect={setActiveId} targets={targets} />
          </main>
          <aside id="col-annonce" tabIndex={-1} className="scrollbar-thin card min-h-0 overflow-y-auto p-4 transition-shadow data-[flash]:ring-2 data-[flash]:ring-primary/70" aria-label="Annonce">
            <ListingPanel article={article} photos={photos} />
          </aside>
        </div>
      ) : (
        <div className="mx-auto grid w-full min-w-0 max-w-2xl flex-1 grid-cols-[minmax(0,1fr)] content-start px-3 pb-32 pt-3 sm:px-5">
          <ProgressSummary article={article} photos={photos} costHint={!progress.busy && !nothingToGenerate && photos.length ? costParts.join(" · ") : null} />
          {step === "photos" && (
            <div className="card p-4">
              <PhotosPanel
                article={article}
                photos={photos}
                activeId={active?.id ?? null}
                onSelect={(pid) => {
                  setActiveId(pid);
                  if (!selectMode) setStep("presentation");
                }}
                inputsRef={inputs}
                importing={importing}
                selection={selection}
              />
            </div>
          )}
          {step === "presentation" && (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
              <div className="card p-3">
                <StylePicker article={article} photos={photos} />
              </div>
              <PreviewPanel article={article} photos={photos} photo={active} onSelect={setActiveId} targets={targets} />
            </div>
          )}
          {step === "annonce" && (
            <div className="card p-4">
              <ListingPanel article={article} photos={photos} />
            </div>
          )}
          {step === "export" && (
            <div className="grid gap-4">
              <div className="card p-4">
                <ExportPanel article={article} photos={photos} />
              </div>
              <div className="card p-4">
                <StockPanel article={article} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barre d'action : une seule action principale, selon ce qu'il reste à faire */}
      <div
        className={clsx(
          "z-30 border-t border-white/[0.07] bg-ink-950/90 px-3 backdrop-blur-xl",
          desktop ? "shrink-0 py-2.5" : "safe-bottom fixed inset-x-0 bottom-0 pt-3",
        )}
        data-testid="action-bar"
      >
        <div className={clsx("mx-auto flex items-center gap-3", desktop ? "max-w-[1600px] px-1" : "max-w-2xl")}>
          {desktop && (
            <p className="min-w-0 flex-1 truncate text-[13px] text-fg-muted" data-testid="action-hint">
              <span className="font-medium text-fg">
                Étape {current + 1} sur 4 · {STEPS[current].label}
              </span>
              {reasons.length ? ` · ${reasons.slice(0, 3).join(" · ")}` : " · fiche complète"}
            </p>
          )}
          {next.kind !== "export" && (
            <Button
              variant={desktop ? "ghost" : "secondary"}
              size={desktop ? "md" : "icon"}
              icon={<Download className="size-4" />}
              aria-label="Exporter"
              onClick={() => (desktop ? setExportOpen(true) : setStep("export"))}
              disabledReason={photos.length ? null : "Importez d'abord des photos."}
            >
              {desktop ? "Exporter" : null}
            </Button>
          )}
          <div className={clsx(!desktop && "flex flex-1 [&>*]:flex-1")}>{next.node}</div>
        </div>
      </div>

      {desktop && (
        <Dialog open={exportOpen} onOpenChange={setExportOpen} wide title="Export" description="Photos numérotées, prêtes à publier manuellement sur Vinted.">
          <ExportPanel article={article} photos={photos} />
        </Dialog>
      )}
      {importing && (
        <span className="sr-only" role="status">
          Import en cours : {importing.done} sur {importing.total}
        </span>
      )}
      <ToastOnErrors articleId={article.id} />
    </div>
  );
}

/** Signale une fois chaque nouvelle erreur de traitement. */
function ToastOnErrors({ articleId }: { articleId: string }) {
  const article = useArticle(articleId);
  const photos = useArticlePhotos(article);
  const seen = useRef(new Set<string>());
  const first = useRef(true);
  useEffect(() => {
    for (const p of photos) {
      if (p.job.status !== "error" || !p.job.error) continue;
      const key = `${p.id}:${p.job.error}:${p.job.attempts}`;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      if (!first.current) toast.error(`Photo ${article ? article.photoIds.indexOf(p.id) + 1 : ""} : ${p.job.error}`);
    }
    for (const t of [article?.analysis, article?.writing]) {
      if (t?.status === "error" && t.error) {
        const key = `t:${t.error}:${t.at ?? ""}`;
        if (!seen.current.has(key)) {
          seen.current.add(key);
          if (!first.current) toast.error(t.error);
        }
      }
    }
    first.current = false;
  }, [photos, article]);
  return null;
}
