"use client";

import { useEffect, useId, useRef, useState } from "react";
import clsx from "clsx";
import { Dialog as RDialog } from "radix-ui";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Crop,
  FlaskConical,
  Layers,
  Shirt,
  ImageIcon,
  LoaderCircle,
  Maximize2,
  RotateCcw,
  ScanEye,
  Sparkles,
  SunMedium,
  Wallpaper,
  X,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_UNWRINKLE, FRAME_LABELS, ROLE_LABELS } from "@/lib/constants";
import type { Article, ExportFrame, Photo, PhotoVersion } from "@/lib/types";
import { updateArticle, updatePhoto, photoNeedsSegmentation, photoUsesCutout, useStudio } from "@/lib/client/store";
import { activeVersion, effectiveStyle, type RenderMode } from "@/lib/client/image/compose";
import { canDewrinkle, enqueuePhotos, isPhotoBusy } from "@/lib/client/processing";
import { photosToValidate, processPhotos, setDewrinkle, updatePhotos, validatePhotos } from "@/lib/client/actions";
import { getBlob } from "@/lib/client/db";
import { storedBlobUrl } from "@/lib/client/preview";
import { formatDate } from "@/lib/client/util";
import { Button } from "../ui/button";
import { Notice, Segmented, SliderField, Toggle } from "../ui/primitives";
import { FinalThumb } from "../final-thumb";
import { useMediaQuery, usePreview } from "./hooks";
import { PhotoScoreCard, ScoreBadge } from "./photo-score";
import { missingDewrinkle } from "@/lib/keys-help";

type View = "final" | "compare" | "removed" | "changes";

const PROVIDER_LABEL: Record<PhotoVersion["provider"], string> = {
  local: "Détourage IA local · gratuit, sur cet ordinateur",
  photoroom: "Détourage IA · Photoroom",
  fal: "Détourage IA · fal.ai BiRefNet",
  simulation: "Détourage simulé · sans IA",
  exemple: "Masque d'exemple · démonstration",
};

export function PreviewPanel({
  article,
  photos,
  photo,
  onSelect,
  targets,
}: {
  article: Article;
  photos: Photo[];
  photo: Photo | undefined;
  onSelect: (id: string) => void;
  /** Photos auxquelles s'appliquent les réglages (sélection multiple), photo affichée incluse. */
  targets: string[];
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [view, setView] = useState<View>("final");
  const [zoom, setZoom] = useState(false);
  const [cropping, setCropping] = useState(false);
  const frame = article.exportPrefs.frame;
  const maxEdge = desktop ? 1400 : 1000;

  const style = photo ? effectiveStyle(photo, article.style) : article.style;
  const version = photo ? activeVersion(photo) : null;
  const cutout = !!version && style !== "original";
  const generative = cutout && !!version?.generative;
  const effectiveView: View = (view === "removed" && !cutout) || (view === "changes" && !generative) ? "final" : view;
  const showOriginal = photo?.choice === "original";

  const after = usePreview(photo, article, frame, maxEdge, "final", !!photo && !cropping);
  const before = usePreview(photo, article, frame, maxEdge, "before", !!photo && !cropping && effectiveView === "compare");
  const removed = usePreview(photo, article, frame, maxEdge, "removed", !!photo && !cropping && effectiveView === "removed");
  const changes = usePreview(photo, article, frame, maxEdge, "changes", !!photo && !cropping && effectiveView === "changes");
  const original = usePreview(photo, article, frame, maxEdge, "final", !!photo && !cropping && showOriginal && effectiveView === "final", true);

  if (!photo) {
    return (
      <div className="card grid aspect-[4/3] place-items-center p-8 text-center">
        <div>
          <ImageIcon className="mx-auto size-6 text-fg-subtle" aria-hidden />
          <p className="mt-3 font-medium">Aucune photo</p>
          <p className="mt-1 text-sm text-fg-subtle">Importez des photos pour voir l&apos;aperçu et la comparaison avant/après.</p>
        </div>
      </div>
    );
  }

  const index = article.photoIds.indexOf(photo.id);
  const ratio = (FRAME_LABELS[frame].ratio ?? (photo.detailCrop ? (photo.detailCrop.w * photo.workWidth) / (photo.detailCrop.h * photo.workHeight) : photo.workWidth / photo.workHeight)) || 0.75;
  const busy = photo.job.status === "running" || photo.job.status === "queued";
  const needs = photoNeedsSegmentation(photo, article);
  const notes = article.analysis.photoNotes?.filter((n) => n.photo === index + 1) ?? [];
  const mainUrl = effectiveView === "removed" ? removed.url : effectiveView === "changes" ? changes.url : showOriginal ? original.url : after.url;
  const viewLoading =
    after.loading || (effectiveView === "compare" && before.loading) || (effectiveView === "removed" && removed.loading) || (effectiveView === "changes" && changes.loading);

  const viewOptions: { value: View; label: string; title: string }[] = [
    { value: "final", label: "Après", title: "Résultat retouché" },
    { value: "compare", label: "Comparer", title: "Comparateur avant / après" },
    { value: "removed", label: "Retiré", title: "Affiche en rouge ce qui a été retiré de la photo d'origine" },
  ];
  if (generative) viewOptions.push({ value: "changes", label: "Modifié", title: "Affiche en jaune les pixels du vêtement modifiés par le repassage IA" });

  return (
    <div className="grid gap-4">
      <section className="card min-w-0 overflow-hidden" aria-label={`Aperçu de la photo ${index + 1}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5 sm:px-4">
          <p className="min-w-0 truncate text-sm">
            <span className="font-mono text-fg-subtle">{String(index + 1).padStart(2, "0")}</span>{" "}
            <span className="font-medium">{ROLE_LABELS[photo.role]}</span>
            <span className="hidden text-fg-subtle sm:inline"> · {photo.fileName}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              size="sm"
              label="Cadrage"
              value={frame}
              onChange={(f: ExportFrame) => updateArticle(article.id, (a) => void (a.exportPrefs.frame = f))}
              options={[
                { value: "original", label: "Origine", title: "Cadrage d'origine" },
                { value: "carre", label: "1:1", title: "Carré" },
                { value: "portrait", label: "3:4", title: "Portrait 3:4" },
              ]}
            />
            <Segmented
              size="sm"
              label="Affichage"
              value={effectiveView}
              onChange={(v: View) => {
                if (v === "removed" && !cutout) {
                  toast.message("Indisponible", { description: "Cette photo garde son fond d'origine : aucune zone n'est retirée." });
                  return;
                }
                setView(v);
              }}
              options={viewOptions}
            />
            <Button size="icon-sm" variant="ghost" aria-label="Agrandir la photo" onClick={() => setZoom(true)}>
              <Maximize2 className="size-4" />
            </Button>
          </div>
        </div>

        <div className="checker relative">
          <div className="relative mx-auto w-full" style={{ aspectRatio: String(ratio), maxHeight: desktop ? "max(340px, calc(100dvh - 330px))" : "70dvh", maxWidth: desktop ? `calc(max(340px, calc(100dvh - 330px)) * ${ratio})` : undefined }}>
            {cropping ? (
              <CropEditor photo={photo} onDone={() => setCropping(false)} />
            ) : effectiveView === "compare" ? (
              <Comparator before={before.url} after={after.url} />
            ) : mainUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mainUrl} alt={`Photo ${index + 1} ${showOriginal ? "d'origine" : "retouchée"}`} className="absolute inset-0 h-full w-full object-contain" draggable={false} onDoubleClick={() => setZoom(true)} />
            ) : (
              // premier rendu : un squelette et un message, plutôt qu'un damier vide
              <div className="absolute inset-0 grid place-items-center bg-ink-850" role="status" data-testid="preview-skeleton">
                <div className="absolute inset-6 animate-pulse-soft rounded-lg bg-white/[0.04]" aria-hidden />
                <span className="relative inline-flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[12.5px] text-fg">
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Préparation de l&apos;aperçu…
                </span>
              </div>
            )}
            {!cropping && !viewLoading && !busy && effectiveView === "final" && <ScoreBadge photo={photo} article={article} />}
            {!cropping && viewLoading && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white backdrop-blur">
                <LoaderCircle className="size-3 animate-spin" aria-hidden /> Rendu…
              </span>
            )}
            {busy && (
              <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-2xl bg-black/75 px-3 py-2 text-[12.5px] text-white backdrop-blur" role="status">
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
                {photo.job.status === "queued" ? "En attente de traitement" : photo.job.step ?? "Traitement"}
              </div>
            )}
            {after.error && <p className="absolute inset-x-3 bottom-3 rounded-lg bg-red-500/20 px-3 py-2 text-xs text-red-50">{after.error}</p>}
            {effectiveView === "removed" && !cropping && (
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white backdrop-blur">
                <span className="mr-1.5 inline-block size-2 rounded-full bg-[#ff4848]" aria-hidden /> Retiré de la photo d&apos;origine
              </span>
            )}
            {effectiveView === "changes" && !cropping && (
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white backdrop-blur">
                <span className="mr-1.5 inline-block size-2 rounded-full bg-[#ffc428]" aria-hidden /> Pixels modifiés par le repassage IA
              </span>
            )}
            {showOriginal && effectiveView === "final" && !cropping && (
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white backdrop-blur">Version d&apos;origine conservée</span>
            )}
            {generative && !showOriginal && effectiveView === "final" && !cropping && (
              <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-300/90 px-2.5 py-1 text-[11px] font-medium text-black">
                <Shirt className="size-3" aria-hidden /> Repassé par IA
              </span>
            )}
          </div>
        </div>

        <PhotoStatusBar article={article} photo={photo} version={version} cutout={cutout} needs={needs} busy={busy} />
      </section>

      <PhotoScoreCard photo={photo} article={article} photos={photos} />

      {generative && !showOriginal && photo.review !== "validated" && (
        <Notice tone="warn" icon={<Shirt />} title="Version repassée par IA : à vérifier">
          Le vêtement a été redessiné pour retirer les plis. Contrôlez logos, couleurs, coutures et défauts avec « Comparer » et « Modifié ». L&apos;export de
          cette photo reste bloqué tant que vous ne l&apos;avez pas validée. En cas de doute, choisissez « Originale ».
        </Notice>
      )}

      {photo.quality.otherItem && (
        <Notice tone="danger" icon={<AlertTriangle />} title="Cette photo montre peut-être un autre article">
          {photo.quality.otherItem} Vérifiez qu&apos;elle appartient bien à cet article, sinon supprimez-la ou excluez-la de l&apos;export.
        </Notice>
      )}

      {notes.length > 0 || photo.quality.maskWarning || photo.quality.isDark || (photo.quality.isBlurry && ["etiquette", "logo", "detail", "defaut"].includes(photo.role)) ? (
        <div className="grid gap-2">
          {photo.quality.maskWarning && (
            <Notice tone="warn" icon={<AlertTriangle />}>
              {photo.quality.maskWarning} Si un détail est douteux, gardez la version d&apos;origine.
            </Notice>
          )}
          {photo.quality.isBlurry && ["etiquette", "logo", "detail", "defaut"].includes(photo.role) && (
            <Notice tone="warn" icon={<AlertTriangle />}>
              Photo peut-être floue : un texte ou un détail risque d&apos;être illisible. Reprenez une photo plus nette si besoin.
            </Notice>
          )}
          {photo.quality.isDark && (
            <Notice tone="neutral" icon={<SunMedium />}>
              Photo sombre : la lumière est relevée avec modération. Une nouvelle prise près d&apos;une fenêtre donnera un meilleur résultat.
            </Notice>
          )}
          {notes.map((n, i) => (
            <Notice key={i} tone="neutral" icon={article.analysis.mode === "exemple" ? <FlaskConical /> : <Sparkles />}>
              {n.note}
            </Notice>
          ))}
        </div>
      ) : null}

      <PhotoControls article={article} photo={photo} version={version} cutout={cutout} onCrop={() => setCropping(true)} targets={targets} />

      <Filmstrip article={article} photos={photos} activeId={photo.id} onSelect={onSelect} />

      <Lightbox
        open={zoom}
        onOpenChange={setZoom}
        photo={photo}
        article={article}
        mode={effectiveView === "removed" ? "removed" : effectiveView === "changes" ? "changes" : "final"}
        useOriginal={showOriginal && effectiveView === "final"}
      />
    </div>
  );
}

function PhotoStatusBar({ article, photo, version, cutout, needs, busy }: { article: Article; photo: Photo; version: PhotoVersion | null; cutout: boolean; needs: boolean; busy: boolean }) {
  const caps = useStudio((s) => s.caps);
  const style = effectiveStyle(photo, article.style);
  let label: React.ReactNode;
  if (style === "original") label = photo.detailCrop ? "Fond d'origine · recadrage de détail" : "Fond d'origine · lumière améliorée";
  else if (version) label = `${version.generative ? "Repassé par IA · " : ""}${PROVIDER_LABEL[version.provider]}`;
  else label = "Pas encore retouchée";
  const simulated = cutout && (version?.provider === "simulation" || version?.provider === "exemple");
  const validated = photo.review === "validated";
  const gen = cutout && !!version?.generative && photo.choice !== "original";

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] px-3 py-2.5 sm:px-4">
      <span className={clsx("inline-flex items-center gap-1.5 text-[12.5px]", gen ? "text-amber-100" : simulated ? "text-sky-100" : "text-fg-muted")}>
        {gen ? <Shirt className="size-3.5" aria-hidden /> : simulated ? <FlaskConical className="size-3.5" aria-hidden /> : cutout ? <Sparkles className="size-3.5" aria-hidden /> : <Wallpaper className="size-3.5" aria-hidden />}
        {label}
        {version && cutout && <span className="hidden text-fg-subtle sm:inline"> · {formatDate(version.createdAt)}</span>}
      </span>
      <span className="flex-1" />
      {photo.job.status === "error" && (
        <span className="inline-flex items-center gap-1 text-[12.5px] text-red-100">
          <AlertTriangle className="size-3.5" aria-hidden /> {photo.job.error}
        </span>
      )}
      {needs && !busy && (
        <Button
          size="sm"
          variant="primary"
          icon={photo.dewrinkle ? <Shirt className="size-3.5" /> : <Sparkles className="size-3.5" />}
          onClick={() => enqueuePhotos([photo.id])}
          title={photo.dewrinkle ? (caps?.dewrinkle.paid ? "Repassage IA puis détourage (appels payants)" : "Repassage IA gratuit (Cloudflare) puis détourage") : caps?.retouch.available && !article.demo ? "Lance un détourage IA (appel payant)" : "Détourage simulé, sans IA"}
        >
          {photo.job.status === "error" ? "Relancer" : photo.dewrinkle ? "Repasser et détourer" : "Retoucher cette photo"}
        </Button>
      )}
      {!needs && (
        <Button
          size="sm"
          variant={validated ? "secondary" : "primary"}
          icon={validated ? <CheckCircle2 className="size-3.5" /> : <Check className="size-3.5" />}
          disabledReason={busy ? "Traitement en cours." : null}
          onClick={() => updatePhoto(photo.id, (p) => void (p.review = validated ? "pending" : "validated"))}
          aria-pressed={validated}
        >
          {validated ? "Photo validée" : gen ? "J'ai comparé, valider" : "Valider cette photo"}
        </Button>
      )}
    </div>
  );
}

function PhotoControls({
  article,
  photo,
  version,
  cutout,
  onCrop,
  targets,
}: {
  article: Article;
  photo: Photo;
  version: PhotoVersion | null;
  cutout: boolean;
  onCrop: () => void;
  targets: string[];
}) {
  const caps = useStudio((s) => s.caps);
  const ids = targets.length ? targets : [photo.id];
  const multi = ids.length > 1;
  const busy = isPhotoBusy(photo.id) || photo.job.status === "running" || photo.job.status === "queued";
  const setAll = (fn: (p: Photo) => void) => updatePhotos(ids, fn);
  const setOne = (fn: (p: Photo) => void) => updatePhoto(photo.id, (p) => void fn(p));
  const style = effectiveStyle(photo, article.style);
  const canSegment = photoUsesCutout(photo, article);
  const regenReason = busy && !multi ? "Traitement en cours." : !multi && !canSegment ? "Cette photo garde son fond d'origine : aucun détourage à régénérer." : null;

  const dewrinkleReason = article.demo
    ? "Le repassage IA n'est pas disponible sur l'article d'exemple."
    : !caps?.dewrinkle.available
      ? missingDewrinkle()
      : !multi && !canDewrinkle(photo)
        ? "Pas de repassage sur les photos d'étiquette, de logo, de détail ou de défaut : elles doivent rester strictement d'origine."
        : !multi && !canSegment
          ? "Le repassage s'applique aux photos détourées (fond de l'article)."
          : null;

  return (
    <section className="card grid gap-5 p-4" aria-label="Réglages de la photo">
      {multi && (
        <Notice tone="ok" icon={<Layers />} title={`Réglages appliqués aux ${ids.length} photos sélectionnées`}>
          Version, lumière, chaleur, repassage et fond s&apos;appliquent à toute la sélection. La rotation et le recadrage de détail restent propres à la photo affichée.
        </Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-xs text-fg-muted">Version à exporter</p>
          <Segmented
            label="Version à exporter"
            value={photo.choice}
            onChange={(v: Photo["choice"]) => setAll((p) => void ((p.choice = v), (p.review = "pending")))}
            options={[
              { value: "retouche", label: style === "original" ? "Améliorée" : "Retouchée" },
              { value: "original", label: "Originale" },
            ]}
            className="w-full"
          />
        </div>
        <div>
          <p className="mb-2 text-xs text-fg-muted">Détourage</p>
          <div className="flex gap-2">
            {photo.versions.length > 1 && !multi && (
              <>
                <label className="sr-only" htmlFor={`ver-${photo.id}`}>
                  Choisir la version de détourage
                </label>
                <select
                  id={`ver-${photo.id}`}
                  value={photo.activeVersionId ?? ""}
                  onChange={(e) =>
                    setOne((p) => {
                      p.activeVersionId = e.target.value;
                      p.dewrinkle = !!p.versions.find((v) => v.id === e.target.value)?.generative;
                      p.review = "pending";
                    })
                  }
                  className="focus-ring h-9 min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[13px]"
                >
                  {photo.versions.map((v, i) => (
                    <option key={v.id} value={v.id}>
                      Version {i + 1} · {v.generative ? "repassée · " : ""}
                      {v.provider === "local" ? "locale" : v.provider === "photoroom" ? "Photoroom" : v.provider === "fal" ? "fal.ai" : v.provider === "exemple" ? "exemple" : "simulée"}
                    </option>
                  ))}
                </select>
              </>
            )}
            <Button
              size="sm"
              variant="secondary"
              icon={<RotateCcw className="size-3.5" />}
              disabledReason={regenReason}
              onClick={() => {
                if (multi) {
                  const n = processPhotos(article.id, ids, true);
                  toast.message(n ? `${n} photo${n > 1 ? "s" : ""} en cours de régénération.` : "Aucune photo détourée dans la sélection.");
                } else enqueuePhotos([photo.id]);
              }}
              title={caps?.retouch.available && !article.demo ? "Nouveau traitement IA (appel payant)" : "Nouveau détourage simulé"}
              className={photo.versions.length > 1 && !multi ? "" : "w-full"}
            >
              {multi ? `Régénérer (${ids.length})` : "Régénérer"}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
        <Toggle
          checked={photo.dewrinkle}
          disabled={!!dewrinkleReason}
          onChange={(v) => {
            const skipped = setDewrinkle(ids, v);
            if (skipped) toast.message(`${skipped} gros plan${skipped > 1 ? "s" : ""} ignoré${skipped > 1 ? "s" : ""}`, { description: "Pas de repassage sur étiquette, logo, détail ou défaut." });
          }}
          label={
            <span className="inline-flex items-center gap-1.5">
              <Shirt className="size-4" aria-hidden /> Repassage IA (retirer les plis)
            </span>
          }
          hint={
            dewrinkleReason ??
            (caps?.dewrinkle.paid
              ? "Modèle génératif : le vêtement est redessiné sans plis. Une image IA payante par photo. Résultat à comparer puis valider avant l'export ; taches et défauts doivent rester visibles."
              : "Modèle génératif gratuit (Cloudflare, environ 90 photos par jour) : le vêtement est redessiné sans plis, en définition réduite, couleurs recalées sur l'original. Les photos avec un logo bien visible sont refusées par Cloudflare. À comparer puis valider avant l'export ; taches et défauts doivent rester visibles.")
          }
        />
      </div>

      {(Math.abs(photo.adjust.warmth) >= 20 || Math.abs(photo.adjust.exposure) >= 35) && (
        <Notice
          tone="warn"
          icon={<AlertTriangle />}
          title="Réglage fort : couleurs possiblement faussées"
          action={
            <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => setAll((p) => void ((p.adjust.warmth = 0), (p.adjust.exposure = 0)))}>
              Remettre lumière et chaleur à 0{multi ? ` (${ids.length})` : ""}
            </Button>
          }
        >
          {Math.abs(photo.adjust.warmth) >= 20 ? `Chaleur ${photo.adjust.warmth > 0 ? "+" : ""}${photo.adjust.warmth} : la couleur du vêtement change (un bleu marine tire vers le gris ou le violet). ` : ""}
          {Math.abs(photo.adjust.exposure) >= 35 ? `Luminosité ${photo.adjust.exposure > 0 ? "+" : ""}${photo.adjust.exposure} : les tons sont faussés. ` : ""}
          Comparez avec l&apos;original avant d&apos;exporter.
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SliderField
          label="Luminosité"
          value={photo.adjust.exposure}
          min={-60}
          max={60}
          onChange={(v) => setAll((p) => void (p.adjust.exposure = v))}
          format={(v) => (v > 0 ? `+${v}` : String(v))}
        />
        <SliderField
          label="Chaleur (balance des blancs)"
          value={photo.adjust.warmth}
          min={-50}
          max={50}
          onChange={(v) => setAll((p) => void (p.adjust.warmth = v))}
          format={(v) => (v > 0 ? `+${v}` : String(v))}
        />
        <SliderField
          label={`Rotation${multi ? " (cette photo)" : ""}${cutout && photo.adjust.autoStraighten && version?.autoAngle ? ` (auto ${version.autoAngle > 0 ? "+" : ""}${version.autoAngle}°)` : ""}`}
          value={photo.adjust.rotation}
          min={-15}
          max={15}
          step={0.5}
          onChange={(v) => setOne((p) => void (p.adjust.rotation = v))}
          format={(v) => `${v > 0 ? "+" : ""}${v}°`}
        />
        {(cutout || multi) && (
          <SliderField
            label="Défroissage (sans IA)"
            value={photo.adjust.unwrinkle ?? DEFAULT_UNWRINKLE}
            min={0}
            max={100}
            step={5}
            onChange={(v) => setAll((p) => void (p.adjust.unwrinkle = v))}
            format={(v) => (v === 0 ? "aucun" : `${v} %`)}
          />
        )}
        <div className="grid content-start gap-1">
          <Toggle
            checked={photo.adjust.auto}
            onChange={(v) => setAll((p) => void (p.adjust.auto = v))}
            label="Lumière et blancs automatiques"
            hint="Correction modérée et plafonnée. Désactivez pour des couleurs strictement d'origine."
          />
          {photo.adjust.auto && (
            <SliderField
              label="Intensité de la correction auto"
              value={photo.adjust.intensity ?? 100}
              min={0}
              max={100}
              step={10}
              onChange={(v) => setAll((p) => void (p.adjust.intensity = v))}
              format={(v) => `${v} %`}
            />
          )}
          {(cutout || multi) && (
            <Toggle checked={photo.adjust.autoStraighten} onChange={(v) => setAll((p) => void (p.adjust.autoStraighten = v))} label="Redressement automatique" />
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
        <Button
          size="sm"
          variant="ghost"
          icon={<RotateCcw className="size-3.5" />}
          onClick={() => setAll((p) => void (p.adjust = { auto: true, exposure: 0, warmth: 0, rotation: 0, autoStraighten: true }))}
        >
          {multi ? `Réinitialiser (${ids.length})` : "Réinitialiser les réglages"}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Wallpaper className="size-3.5" />}
          aria-pressed={photo.keepOriginalBackground}
          onClick={() => {
            const next = !photo.keepOriginalBackground;
            setAll((p) => void ((p.keepOriginalBackground = next), (p.review = "pending"), !next && (p.detailCrop = null)));
          }}
        >
          {photo.keepOriginalBackground ? "Utiliser le fond de l'article" : "Garder le fond d'origine"}
          {multi ? ` (${ids.length})` : ""}
        </Button>
        {!multi && (
          <Button size="sm" variant="ghost" icon={<Crop className="size-3.5" />} onClick={onCrop}>
            {photo.detailCrop ? "Modifier le recadrage de détail" : "Recadrer un détail"}
          </Button>
        )}
      </div>
    </section>
  );
}

function Filmstrip({ article, photos, activeId, onSelect }: { article: Article; photos: Photo[]; activeId: string; onSelect: (id: string) => void }) {
  // les photos repassées par IA ne sont pas validées d'un clic : à comparer une par une
  const pending = photosToValidate(article, photos);
  if (photos.length < 2 && !pending.length) return null;
  return (
    <section className="card p-3" aria-label="Toutes les photos">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <p className="text-xs text-fg-muted">
          {photos.filter((p) => p.review === "validated").length}/{photos.length} validées
        </p>
        <Button
          size="sm"
          variant="secondary"
          icon={<ScanEye className="size-3.5" />}
          disabledReason={pending.length ? null : "Aucune photo prête à valider d'un clic (retouchez d'abord ; les photos repassées par IA se valident une par une)."}
          onClick={() => {
            validatePhotos(article.id, pending.map((p) => p.id));
            toast.success(`${pending.length} photo${pending.length > 1 ? "s" : ""} validée${pending.length > 1 ? "s" : ""}.`);
          }}
        >
          Tout valider ({pending.length})
        </Button>
      </div>
      <ul className="scrollbar-thin flex gap-2 overflow-x-auto pb-1">
        {photos.map((p, i) => (
          <li key={p.id} className="shrink-0">
            <button
              type="button"
              onClick={() => onSelect(p.id)}
              aria-label={`Photo ${i + 1}, ${ROLE_LABELS[p.role]}`}
              aria-current={p.id === activeId}
              className={clsx("focus-ring relative block size-16 overflow-hidden rounded-lg border", p.id === activeId ? "border-white/80" : "border-white/10")}
            >
              <FinalThumb photo={p} article={article} alt="" className="h-full w-full" maxEdge={160} />
              <span
                className={clsx(
                  "absolute bottom-1 right-1 size-2.5 rounded-full ring-2 ring-black/60",
                  p.job.status === "error" ? "bg-red-300" : p.review === "validated" ? "bg-emerald-300" : p.job.status === "running" || p.job.status === "queued" ? "animate-pulse-soft bg-white" : "bg-amber-300",
                )}
                aria-hidden
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Comparateur avant / après (images alignées pixel à pixel)
// ---------------------------------------------------------------------------

function Comparator({ before, after }: { before: string | null; after: string | null }) {
  const [pos, setPos] = useState(50);
  const rangeId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const update = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={ref}
      className="absolute inset-0 touch-pan-y select-none"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        update(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && update(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {before && <img src={before} alt="Avant : photo d'origine" className="absolute inset-0 h-full w-full object-contain" draggable={false} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {after && <img src={after} alt="Après : photo retouchée" className="absolute inset-0 h-full w-full object-contain" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} draggable={false} />}
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }} aria-hidden>
        <div className="absolute inset-y-0 -left-px w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.6)]" />
        <div className="absolute left-1/2 top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-fg shadow-xl">
          <span className="text-[11px] font-semibold">⟷</span>
        </div>
      </div>
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white">Avant</span>
      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white">Après</span>
      <label className="sr-only" htmlFor={rangeId}>
        Position du comparateur avant/après
      </label>
      <input
        id={rangeId}
        type="range"
        min={0}
        max={100}
        value={Math.round(pos)}
        onChange={(e) => setPos(Number(e.target.value))}
        className="absolute inset-x-6 bottom-3 h-6 cursor-pointer opacity-0 focus:opacity-100"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recadrage de détail (uniquement les pixels de cette photo)
// ---------------------------------------------------------------------------

function CropEditor({ photo, onDone }: { photo: Photo; onDone: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [rect, setRect] = useState(photo.detailCrop ?? { x: 0.3, y: 0.3, w: 0.4, h: 0.4 });
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "draw"; sx: number; sy: number; r: typeof rect } | null>(null);

  useEffect(() => {
    let alive = true;
    void storedBlobUrl(photo.workKey, () => getBlob(photo.workKey)).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [photo.workKey]);

  const ratio = photo.workWidth / photo.workHeight;
  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };

  return (
    <div className="absolute inset-0 grid place-items-center bg-black/80 p-3">
      <div className="relative" style={{ aspectRatio: String(ratio), height: "100%", maxWidth: "100%" }}>
        <div
          ref={box}
          className="absolute inset-0 touch-none"
          onPointerDown={(e) => {
            const p = point(e);
            const inside = p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;
            drag.current = { mode: inside ? "move" : "draw", sx: p.x, sy: p.y, r: rect };
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const p = point(e);
            if (d.mode === "move") {
              const nx = Math.max(0, Math.min(1 - d.r.w, d.r.x + p.x - d.sx));
              const ny = Math.max(0, Math.min(1 - d.r.h, d.r.y + p.y - d.sy));
              setRect({ ...d.r, x: nx, y: ny });
            } else {
              setRect({ x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) });
            }
          }}
          onPointerUp={() => (drag.current = null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="Photo d'origine à recadrer" className="h-full w-full object-contain" draggable={false} />}
          <div
            className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
            style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
          />
        </div>
      </div>
      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-black/70 px-3 py-1 text-[11.5px] text-white">Tracez le cadre sur le logo ou l&apos;étiquette · pixels de cette photo uniquement</span>
      </div>
      <div className="absolute inset-x-3 bottom-3 flex flex-wrap justify-end gap-2">
        {photo.detailCrop && (
          <Button
            size="sm"
            variant="ghost"
            className="bg-black/60"
            icon={<X className="size-3.5" />}
            onClick={() => {
              updatePhoto(photo.id, (p) => void ((p.detailCrop = null), (p.review = "pending")));
              onDone();
            }}
          >
            Retirer
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={onDone}>
          Annuler
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={<Check className="size-3.5" />}
          disabledReason={rect.w < 0.05 || rect.h < 0.05 ? "Cadre trop petit : tracez une zone plus grande." : null}
          onClick={() => {
            updatePhoto(photo.id, (p) => void ((p.detailCrop = rect), (p.keepOriginalBackground = true), (p.review = "pending")));
            onDone();
          }}
        >
          Appliquer
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Agrandissement
// ---------------------------------------------------------------------------

function Lightbox({
  open,
  onOpenChange,
  photo,
  article,
  mode,
  useOriginal,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  photo: Photo;
  article: Article;
  mode: RenderMode;
  useOriginal: boolean;
}) {
  const [actual, setActual] = useState(false);
  const big = usePreview(photo, article, article.exportPrefs.frame, 2048, mode, open, useOriginal);
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-black/95 data-[state=open]:animate-fade-in" />
        <RDialog.Content className="fixed inset-0 z-50 flex flex-col focus:outline-none">
          <div className="flex items-center justify-between gap-2 p-3">
            <RDialog.Title className="text-sm font-medium">Photo {article.photoIds.indexOf(photo.id) + 1} · {useOriginal ? "originale" : mode === "final" ? "retouchée" : mode === "removed" ? "zones retirées" : mode === "changes" ? "pixels modifiés" : "avant"}</RDialog.Title>
            <RDialog.Description className="sr-only">Agrandissement de la photo</RDialog.Description>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" icon={<ZoomIn className="size-3.5" />} onClick={() => setActual((v) => !v)} aria-pressed={actual}>
                {actual ? "Ajuster à l'écran" : "Taille réelle"}
              </Button>
              <RDialog.Close asChild>
                <Button size="icon-sm" variant="secondary" aria-label="Fermer">
                  <X className="size-4" />
                </Button>
              </RDialog.Close>
            </div>
          </div>
          <div className={clsx("scrollbar-thin min-h-0 flex-1", actual ? "overflow-auto" : "grid place-items-center overflow-hidden p-3")}>
            {big.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={big.url} alt="Agrandissement" className={actual ? "max-w-none" : "max-h-full max-w-full object-contain"} draggable={false} />
            ) : (
              <span className="inline-flex items-center gap-2 text-sm text-fg-muted">
                <LoaderCircle className="size-4 animate-spin" /> Rendu en haute définition…
              </span>
            )}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
