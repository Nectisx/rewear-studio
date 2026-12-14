"use client";

import { mainPhotoIssue } from "@/lib/client/typecheck";
import { useEffect, useState, type RefObject } from "react";
import clsx from "clsx";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DropdownMenu } from "radix-ui";
import {
  AlertCircle,
  ArrowDownUp,
  Check,
  Lightbulb,
  ListChecks,
  Shirt,
  Sparkles,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  GripVertical,
  Images,
  LoaderCircle,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  Wallpaper,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { adviseBackground, CLOSEUP_ROLES, MARGIN_LABELS, MAX_PHOTOS_PER_ARTICLE, ROLE_LABELS, ROLE_ORDER, SCENE_CATALOG, STYLE_COLORS, STYLE_LABELS, STYLE_ORDER, STYLE_TEXTURES } from "@/lib/constants";
import type { Article, BackgroundStyle, Margin, Photo, PhotoRole, Scene } from "@/lib/types";
import { deleteScene, generateScene, sceneForCatalog } from "@/lib/client/scenes";
import { garmentTone } from "@/lib/client/image/compose";
import { PresetPicker } from "../presets";
import {
  deletePhoto,
  deletePhotos,
  importFiles,
  movePhoto,
  processPhotos,
  reorderPhotos,
  setDewrinkle,
  setMainPhoto,
  setRole,
  sortByRole,
  updatePhotos,
  validatePhotos,
} from "@/lib/client/actions";
import { photoNeedsSegmentation, photoUsesCutout, updateArticle, updatePhoto, useStudio } from "@/lib/client/store";
import { Button } from "../ui/button";
import { ConfirmDialog, Dialog, SectionTitle, Segmented } from "../ui/primitives";
import { StoredImage } from "../stored-image";
import { DropZone, PhotoInputs, type PhotoInputsHandle } from "../photo-inputs";
import { reportImport } from "../dashboard/dashboard";
import { missingDewrinkle } from "@/lib/keys-help";

export interface Selection {
  mode: boolean;
  ids: Set<string>;
  setMode: (v: boolean) => void;
  toggle: (id: string) => void;
  setAll: (ids: string[]) => void;
}

export function PhotosPanel({
  article,
  photos,
  activeId,
  onSelect,
  inputsRef,
  importing,
  selection,
}: {
  article: Article;
  photos: Photo[];
  activeId: string | null;
  onSelect: (id: string) => void;
  inputsRef: RefObject<PhotoInputsHandle | null>;
  importing?: { done: number; total: number };
  selection: Selection;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const full = photos.length >= MAX_PHOTOS_PER_ARTICLE;

  const onFiles = (files: File[]) => {
    void importFiles(article.id, files).then(reportImport);
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const ids = article.photoIds;
    reorderPhotos(article.id, arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  return (
    <section aria-labelledby="photos-title">
      <PhotoInputs ref={inputsRef} onFiles={onFiles} />
      <SectionTitle
        id="photos-title"
        action={
          photos.length > 0 ? (
            <div className="flex gap-1">
              {photos.length > 1 && !selection.mode && (
                <Button size="sm" variant="ghost" icon={<ArrowDownUp className="size-3.5" />} onClick={() => sortByRole(article.id)} title="Face, dos, logo, étiquette, détails, défauts">
                  Trier
                </Button>
              )}
              <Button
                size="sm"
                variant={selection.mode ? "primary" : "ghost"}
                icon={<ListChecks className="size-3.5" />}
                aria-pressed={selection.mode}
                onClick={() => selection.setMode(!selection.mode)}
              >
                {selection.mode ? "Terminer" : "Sélectionner"}
              </Button>
            </div>
          ) : null
        }
      >
        Photos · {photos.length}/{MAX_PHOTOS_PER_ARTICLE}
      </SectionTitle>

      <DropZone
        onFiles={onFiles}
        label="Déposer des photos dans cet article"
        className="rounded-2xl border border-dashed border-white/12 bg-black/20 p-3 transition-colors"
        activeClassName="!border-white/50 bg-white/[0.06]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<Images className="size-3.5" />}
            onClick={() => inputsRef.current?.openGallery()}
            disabledReason={full ? `Limite de ${MAX_PHOTOS_PER_ARTICLE} photos atteinte.` : null}
          >
            Galerie
          </Button>
          <Button size="sm" className="lg:hidden" icon={<Camera className="size-3.5" />} onClick={() => inputsRef.current?.openCamera()} disabledReason={full ? "Limite de photos atteinte." : null}>
            Prendre une photo
          </Button>
          <span className="hidden items-center gap-1.5 text-xs text-fg-subtle lg:inline-flex">
            <Upload className="size-3.5" aria-hidden /> ou glissez-déposez
          </span>
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-fg-subtle">JPEG, PNG, WebP · 25 Mo max · HEIC : utilisez « Galerie » sur iPhone (conversion automatique).</p>
        {importing && (
          <p className="mt-2 flex items-center gap-2 text-xs text-fg" role="status">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Import en cours : {importing.done}/{importing.total}
          </p>
        )}
      </DropZone>

      {selection.mode && photos.length > 0 && <BulkBar article={article} photos={photos} selection={selection} />}

      {photos.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center">
          <Images className="mx-auto size-5 text-fg-subtle" aria-hidden />
          <p className="mt-3 text-sm font-medium">Aucune photo</p>
          <p className="mt-1 text-xs leading-relaxed text-fg-subtle">Ajoutez la face, le dos, le logo, l&apos;étiquette et les éventuels défauts du même article.</p>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={article.photoIds} strategy={rectSortingStrategy}>
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-2" aria-label="Photos de l'article (glisser pour réordonner)">
              {photos.map((p, i) => (
                <PhotoTile
                  key={p.id}
                  photo={p}
                  index={i}
                  count={photos.length}
                  article={article}
                  active={p.id === activeId}
                  selectMode={selection.mode}
                  selected={selection.ids.has(p.id)}
                  onSelect={() => {
                    if (selection.mode) selection.toggle(p.id);
                    onSelect(p.id);
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      {photos.length > 0 && <MainCloseupWarning article={article} photos={photos} />}
      {photos.length > 0 && (
        <p className="mt-2 text-[11.5px] text-fg-subtle">La première photo est la photo principale. Glissez la poignée pour réordonner.</p>
      )}
    </section>
  );
}

function PhotoTile({
  photo,
  index,
  count,
  article,
  active,
  onSelect,
  selectMode,
  selected,
}: {
  photo: Photo;
  index: number;
  count: number;
  article: Article;
  active: boolean;
  onSelect: () => void;
  selectMode: boolean;
  selected: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  const job = photo.job;
  const busy = job.status === "running" || job.status === "queued";
  const segments = photoUsesCutout(photo, article);

  let status: React.ReactNode = null;
  if (busy)
    status = (
      <span className="flex items-center gap-1 text-[10.5px]">
        <LoaderCircle className="size-3 animate-spin" aria-hidden /> {job.status === "queued" ? "En attente" : job.step ?? "En cours"}
      </span>
    );
  else if (job.status === "error")
    status = (
      <span className="flex items-center gap-1 text-[10.5px] text-red-100">
        <AlertCircle className="size-3" aria-hidden /> Échec
      </span>
    );
  else if (photo.review === "validated")
    status = (
      <span className="flex items-center gap-1 text-[10.5px] text-emerald-100">
        <CheckCircle2 className="size-3" aria-hidden /> Validée
      </span>
    );
  else if (segments && photoNeedsSegmentation(photo, article)) status = <span className="text-[10.5px] text-fg-muted">{photo.dewrinkle ? "À repasser" : "À retoucher"}</span>;
  else status = <span className="text-[10.5px] text-amber-100">À valider</span>;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx("group relative", isDragging && "z-10 opacity-80")}
    >
      <div
        className={clsx(
          "overflow-hidden rounded-2xl border bg-ink-800 transition-[border-color,box-shadow]",
          selectMode && selected
            ? "border-primary shadow-[0_0_0_2px_rgba(26,187,156,0.9)]"
            : active
              ? "border-white/70 shadow-[0_0_0_1px_rgba(255,255,255,0.5)]"
              : "border-white/[0.08] hover:border-white/25",
          !photo.includeInExport && "opacity-55",
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          className="focus-ring relative block aspect-square w-full touch-manipulation"
          aria-label={
            selectMode
              ? `Photo ${index + 1}, ${ROLE_LABELS[photo.role]} : ${selected ? "sélectionnée" : "non sélectionnée"}`
              : `Photo ${index + 1}, ${ROLE_LABELS[photo.role]}${index === 0 ? ", photo principale" : ""}. Ouvrir l'aperçu`
          }
          aria-pressed={selectMode ? selected : active}
        >
          <StoredImage blobKey={photo.thumbKey} alt="" className="h-full w-full" />
          <span className="absolute left-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-black/70 px-1 font-mono text-[10px] text-white backdrop-blur">
            {index + 1}
          </span>
          {selectMode ? (
            <span
              className={clsx(
                "absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full border-2",
                selected ? "border-primary bg-primary text-primary-fg" : "border-white/80 bg-black/40 text-transparent",
              )}
              aria-hidden
            >
              <Check className="size-3.5" strokeWidth={3} />
            </span>
          ) : (
            index === 0 && (
              <span className="absolute right-1.5 top-1.5 inline-flex h-5 items-center gap-0.5 rounded-full bg-white px-1.5 text-[9.5px] font-semibold text-black">
                <Star className="size-2.5 fill-current" aria-hidden /> Principale
              </span>
            )
          )}
          {photo.quality.otherItem && (
            <span className="absolute inset-x-1.5 top-8 inline-flex items-center justify-center gap-0.5 rounded-full bg-red-400/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-black">
              <AlertCircle className="size-2.5" aria-hidden /> Autre article ?
            </span>
          )}
          {photo.dewrinkle && (
            <span className="absolute bottom-1.5 left-1.5 inline-flex h-5 items-center gap-0.5 rounded-full bg-amber-300/90 px-1.5 text-[9.5px] font-semibold text-black">
              <Shirt className="size-2.5" aria-hidden /> Repassage
            </span>
          )}
          {!photo.includeInExport && (
            <span className="absolute inset-x-1.5 bottom-1.5 inline-flex items-center justify-center gap-1 rounded-full bg-black/70 py-0.5 text-[10px] text-fg-muted">
              <EyeOff className="size-3" aria-hidden /> Exclue
            </span>
          )}
        </button>
        <div className="flex items-center gap-1 px-1.5 pb-1.5 pt-1">
          <button
            type="button"
            className="focus-ring grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-fg-subtle hover:bg-white/[0.06] hover:text-fg active:cursor-grabbing"
            aria-label={`Réordonner la photo ${index + 1} (espace puis flèches)`}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
          <label className="sr-only" htmlFor={`role-${photo.id}`}>
            Rôle de la photo {index + 1}
          </label>
          <select
            id={`role-${photo.id}`}
            value={photo.role}
            onChange={(e) => setRole(photo.id, e.target.value as PhotoRole)}
            className="focus-ring h-8 min-w-0 flex-1 cursor-pointer appearance-none rounded-lg border border-white/[0.06] bg-white/[0.04] px-2 text-[12px] text-fg"
          >
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <PhotoMenu photo={photo} index={index} count={count} />
        </div>
        <div className="px-2 pb-1.5" aria-live="polite">
          {status}
        </div>
      </div>
    </li>
  );
}

function MainCloseupWarning({ article, photos }: { article: Article; photos: Photo[] }) {
  const issue = mainPhotoIssue(article, photos);
  if (!issue) return null;
  const best = issue.best;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200/20 bg-amber-200/[0.06] px-3 py-2.5 text-[12.5px] text-amber-50/90" role="status">
      <AlertCircle className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        {issue.kind === "role"
          ? `La photo principale est un gros plan (${ROLE_LABELS[photos[0].role].toLowerCase()})`
          : "La photo principale ne montre pas l'article en entier (gros plan ?)"}{" "}
        : c&apos;est elle qui servira de miniature à l&apos;annonce.
      </p>
      {best && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const mainId = photos[0].id;
            setMainPhoto(article.id, best.id);
            if (issue.roles) {
              setRole(best.id, issue.roles.best);
              setRole(mainId, issue.roles.main);
            }
          }}
        >
          {issue.roles
            ? `Mettre la photo ${photos.indexOf(best) + 1} en principale (${ROLE_LABELS[issue.roles.best].toLowerCase()}) et la photo 1 en ${ROLE_LABELS[issue.roles.main].toLowerCase()}`
            : `Mettre la photo ${photos.indexOf(best) + 1} (${ROLE_LABELS[best.role].toLowerCase()}) en principale`}
        </Button>
      )}
    </div>
  );
}

function BulkBar({ article, photos, selection }: { article: Article; photos: Photo[]; selection: Selection }) {
  const caps = useStudio((s) => s.caps);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const ids = photos.filter((p) => selection.ids.has(p.id)).map((p) => p.id);
  const sel = photos.filter((p) => selection.ids.has(p.id));
  const all = ids.length === photos.length;
  const none = ids.length === 0;
  const noneReason = none ? "Sélectionnez au moins une photo." : null;
  const allDewrinkle = sel.length > 0 && sel.every((p) => p.dewrinkle);
  const allKeep = sel.length > 0 && sel.every((p) => p.keepOriginalBackground);
  const allExcluded = sel.length > 0 && sel.every((p) => !p.includeInExport);
  const toProcess = sel.filter((p) => photoNeedsSegmentation(p, article) || p.job.status === "error").length;
  const dewrinkleReason = noneReason ?? (article.demo ? "Indisponible sur l'article d'exemple." : !caps?.dewrinkle.available ? missingDewrinkle() : null);

  return (
    <div className="mt-3 grid gap-2 rounded-2xl border border-white/15 bg-white/[0.04] p-2.5" role="toolbar" aria-label="Actions sur les photos sélectionnées">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => selection.setAll(all ? [] : photos.map((p) => p.id))}
          className="focus-ring inline-flex h-9 items-center gap-2 rounded-full px-2 text-[13px] font-medium hover:bg-white/[0.06]"
          aria-pressed={all}
        >
          <span className={clsx("grid size-5 place-items-center rounded-md border-2", all ? "border-primary bg-primary text-primary-fg" : "border-white/60")}>
            {all ? <Check className="size-3" strokeWidth={3} /> : ids.length ? <span className="h-0.5 w-2.5 bg-white" /> : null}
          </span>
          {all ? "Tout désélectionner" : "Tout sélectionner"}
        </button>
        <span className="text-xs text-fg-muted" aria-live="polite">
          {ids.length}/{photos.length} sélectionnée{ids.length > 1 ? "s" : ""}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="primary"
          icon={<Sparkles className="size-3.5" />}
          disabledReason={noneReason}
          onClick={() => {
            if (toProcess) {
              const n = processPhotos(article.id, ids);
              toast.message(n ? `${n} photo${n > 1 ? "s" : ""} en cours de traitement.` : "Rien à traiter dans la sélection (fond d'origine).");
            } else setConfirmRegen(true);
          }}
          title={toProcess ? "Retoucher les photos sélectionnées" : "Toutes sont déjà retouchées : régénérer"}
        >
          {toProcess ? `Retoucher (${toProcess})` : "Régénérer"}
        </Button>
        <Button
          size="sm"
          icon={<Shirt className="size-3.5" />}
          aria-pressed={allDewrinkle}
          disabledReason={dewrinkleReason}
          onClick={() => {
            const skipped = setDewrinkle(ids, !allDewrinkle);
            toast.message(allDewrinkle ? "Repassage IA désactivé." : "Repassage IA activé : lancez « Retoucher ».", {
              description: skipped ? `${skipped} gros plan${skipped > 1 ? "s" : ""} ignoré${skipped > 1 ? "s" : ""} (étiquette, logo, détail, défaut).` : undefined,
            });
          }}
        >
          {allDewrinkle ? "Sans repassage" : "Repasser"}
        </Button>
        <Button
          size="sm"
          icon={<Wallpaper className="size-3.5" />}
          aria-pressed={allKeep}
          disabledReason={noneReason}
          onClick={() => updatePhotos(ids, (p) => void ((p.keepOriginalBackground = !allKeep), (p.review = "pending"), allKeep && (p.detailCrop = null)))}
        >
          {allKeep ? "Fond de l'article" : "Fond d'origine"}
        </Button>
        <Button
          size="sm"
          icon={<CheckCircle2 className="size-3.5" />}
          disabledReason={noneReason}
          onClick={() => {
            validatePhotos(article.id, ids);
            toast.success("Photos sélectionnées validées.");
          }}
        >
          Valider
        </Button>
        <Button size="sm" icon={<EyeOff className="size-3.5" />} disabledReason={noneReason} onClick={() => updatePhotos(ids, (p) => void (p.includeInExport = allExcluded))}>
          {allExcluded ? "Inclure" : "Exclure"}
        </Button>
        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} disabledReason={noneReason} onClick={() => setConfirmDelete(true)}>
          Supprimer
        </Button>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Supprimer ${ids.length} photo${ids.length > 1 ? "s" : ""} ?`}
        description="Les originaux et toutes les retouches de ces photos seront effacés de cet appareil."
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          setConfirmDelete(false);
          void deletePhotos(ids).then((failed) => {
            selection.setAll([]);
            if (failed) toast.error(`${failed} photo(s) en cours de traitement n'ont pas été supprimées.`);
            else toast.success("Photos supprimées.");
          });
        }}
      />
      <ConfirmDialog
        open={confirmRegen}
        onOpenChange={setConfirmRegen}
        title={`Régénérer ${ids.length} photo${ids.length > 1 ? "s" : ""} ?`}
        description={
          caps?.retouch.available && !article.demo
            ? "Chaque photo détourée sera traitée à nouveau par l'IA (appels payants). Les versions actuelles restent disponibles."
            : "Chaque photo détourée sera traitée à nouveau (détourage simulé, sans IA)."
        }
        confirmLabel="Régénérer"
        onConfirm={() => {
          setConfirmRegen(false);
          const n = processPhotos(article.id, ids, true);
          toast.message(n ? `${n} photo${n > 1 ? "s" : ""} en cours de régénération.` : "Aucune photo détourée dans la sélection.");
        }}
      />
    </div>
  );
}

function PhotoMenu({ photo, index, count }: { photo: Photo; index: number; count: number }) {
  const item =
    "focus-ring flex h-10 cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 text-[13px] text-fg outline-none data-[highlighted]:bg-white/[0.08] data-[disabled]:pointer-events-none data-[disabled]:opacity-40";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="focus-ring grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-white/[0.06] hover:text-fg" aria-label={`Actions pour la photo ${index + 1}`}>
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-56 rounded-2xl border border-white/10 bg-ink-750 p-1.5 shadow-2xl data-[state=open]:animate-fade-in">
          <DropdownMenu.Item className={item} disabled={index === 0} onSelect={() => setMainPhoto(photo.articleId, photo.id)}>
            <Star className="size-4" /> Définir comme principale
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} disabled={index === 0} onSelect={() => movePhoto(photo.articleId, photo.id, -1)}>
            <ChevronLeft className="size-4" /> Déplacer avant
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} disabled={index === count - 1} onSelect={() => movePhoto(photo.articleId, photo.id, 1)}>
            <ChevronRight className="size-4" /> Déplacer après
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-white/[0.07]" />
          <DropdownMenu.CheckboxItem
            className={item}
            checked={photo.keepOriginalBackground}
            onCheckedChange={(v) => updatePhoto(photo.id, (p) => void (p.keepOriginalBackground = v))}
          >
            <Wallpaper className="size-4" /> Garder le fond d&apos;origine
            <DropdownMenu.ItemIndicator className="ml-auto">
              <CheckCircle2 className="size-4" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem
            className={item}
            checked={!photo.includeInExport}
            onCheckedChange={(v) => updatePhoto(photo.id, (p) => void (p.includeInExport = !v))}
          >
            <EyeOff className="size-4" /> Exclure de l&apos;export
            <DropdownMenu.ItemIndicator className="ml-auto">
              <CheckCircle2 className="size-4" />
            </DropdownMenu.ItemIndicator>
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.Separator className="my-1 h-px bg-white/[0.07]" />
          <DropdownMenu.Item
            className={clsx(item, "text-red-100")}
            onSelect={() =>
              void deletePhoto(photo.id)
                .then(() => toast.success("Photo supprimée (original et retouches)."))
                .catch((e) => toast.error(e instanceof Error ? e.message : "Suppression impossible."))
            }
          >
            <Trash2 className="size-4" /> Supprimer la photo
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---------------------------------------------------------------------------
// Choix du fond, scènes réalistes et recadrage
// ---------------------------------------------------------------------------

function Swatch({ style }: { style: BackgroundStyle }) {
  const tex = STYLE_TEXTURES[style];
  if (tex) return <span className="block h-full w-full bg-cover bg-center" style={{ backgroundImage: `url(${tex})` }} />;
  if (style === "original")
    return (
      <span className="block h-full w-full bg-[linear-gradient(135deg,#cfc6b5,#a89f8d)]">
        <span className="block h-full w-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.45),transparent_60%)]" />
      </span>
    );
  return <span className="block h-full w-full" style={{ background: STYLE_COLORS[style] ?? "#ffffff" }} />;
}

export function StylePicker({ article, photos }: { article: Article; photos: Photo[] }) {
  return (
    <section aria-labelledby="style-title">
      <SectionTitle id="style-title">Présentation</SectionTitle>
      <PresetPicker article={article} photos={photos} />
      <BackgroundAdvice article={article} photos={photos} />
      <div role="radiogroup" aria-labelledby="style-title" className="grid grid-cols-4 gap-1.5 sm:gap-2 lg:grid-cols-2">
        {STYLE_ORDER.map((s) => {
          const on = article.style === s;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => updateArticle(article.id, (a) => void ((a.style = s), (a.styleSource = "utilisateur")))}
              className={clsx(
                "focus-ring group flex flex-col overflow-hidden rounded-2xl border text-left transition-[border-color,background-color]",
                on ? "border-white/70 bg-white/[0.06]" : "border-white/[0.08] bg-white/[0.02] hover:border-white/25",
                s === "original" && "lg:col-span-2",
              )}
            >
              <span className="relative block h-11 overflow-hidden border-b border-white/[0.06] sm:h-14">
                <Swatch style={s} />
                {on && (
                  <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black text-white">
                    <CheckCircle2 className="size-3.5" aria-hidden />
                  </span>
                )}
              </span>
              <span className="px-1.5 py-1.5 sm:px-2.5 sm:py-2">
                <span className="block text-[11px] font-medium leading-tight sm:text-[12.5px]">{STYLE_LABELS[s].label}</span>
                <span className="hidden text-[11px] text-fg-subtle sm:block">{STYLE_LABELS[s].hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <ScenePicker article={article} />

      <div className="mt-5">
        <p className="mb-2 text-xs text-fg-muted">Recadrage automatique (marge autour de l&apos;article)</p>
        <Segmented
          label="Marge de recadrage"
          value={article.margin}
          onChange={(m: Margin) => updateArticle(article.id, (a) => void (a.margin = m))}
          options={(Object.keys(MARGIN_LABELS) as Margin[]).map((m) => ({ value: m, label: MARGIN_LABELS[m].label }))}
          className="w-full"
        />
      </div>
      <p className="mt-3 hidden text-[11.5px] leading-relaxed text-fg-subtle sm:block">
        Même fond et même cadrage pour toutes les photos de l&apos;article. Les gros plans ({CLOSEUP_ROLES.map((r) => ROLE_LABELS[r].toLowerCase()).join(", ")}) gardent leur fond
        d&apos;origine par défaut. Changer de fond ne relance aucun détourage.
      </p>
    </section>
  );
}

/** Fond conseillé selon la couleur du vêtement : blanc pour le foncé ou le coloré, gris clair pour le clair. */
function BackgroundAdvice({ article, photos }: { article: Article; photos: Photo[] }) {
  const ref = photos.find((p) => !CLOSEUP_ROLES.includes(p.role) && p.versions.length > 0);
  const version = ref ? (ref.versions.find((v) => v.id === ref.activeVersionId) ?? ref.versions[ref.versions.length - 1]) : null;
  const [tone, setTone] = useState<{ key: string; lum: number; sat: number } | null>(null);
  useEffect(() => {
    if (!ref || !version) return;
    let alive = true;
    void garmentTone(ref, version)
      .then((t) => alive && setTone({ key: version.id, ...t }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ref, version]);
  if (!version || tone?.key !== version.id) return null;
  const { style: advice, reason } = adviseBackground(tone);
  const already = article.style === advice;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[12px] text-fg-muted">
      <Lightbulb className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        Conseillé : <strong className="font-medium text-fg">{STYLE_LABELS[advice].label}</strong> ({reason})
      </span>
      {!already && (
        <button
          type="button"
          onClick={() => updateArticle(article.id, (a) => void ((a.style = advice), (a.styleSource = "utilisateur")))}
          aria-label={`Appliquer le fond conseillé : ${STYLE_LABELS[advice].label}`}
          className="focus-ring rounded-full px-2 py-0.5 text-[12px] font-medium text-fg underline-offset-2 hover:underline"
        >
          Appliquer
        </button>
      )}
    </div>
  );
}

function ScenePicker({ article }: { article: Article }) {
  const caps = useStudio((s) => s.caps);
  const scenesMap = useStudio((s) => s.scenes);
  const sceneJobs = useStudio((s) => s.sceneJobs);
  const [customOpen, setCustomOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Scene | null>(null);
  const available = !!caps?.scenes.available;
  const custom = Object.values(scenesMap)
    .filter((s) => s.catalogId === "perso")
    .sort((a, b) => b.createdAt - a.createdAt);

  const applyScene = (scene: Scene) => updateArticle(article.id, (a) => void ((a.style = "scene"), (a.sceneId = scene.id), (a.styleSource = "utilisateur")));

  const generate = async (catalogId: string, description?: string, label?: string) => {
    if (!available) {
      toast.message("Scènes IA indisponibles", { description: "Ajoutez une clé fal.ai dans Réglages › IA et services pour générer des fonds réalistes. Les fonds sans IA restent disponibles." });
      return;
    }
    try {
      const scene = await generateScene({ catalogId, description, label });
      applyScene(scene);
      toast.success(`Scène « ${scene.label} » générée et appliquée.`, { description: "Elle reste disponible pour tous vos articles." });
    } catch (e) {
      toast.error("Génération de la scène impossible.", { description: e instanceof Error ? e.message : undefined });
    }
  };

  const tile = (key: string, label: string, hint: string, scene: Scene | undefined, onGenerate: () => void) => {
    const on = article.style === "scene" && !!scene && article.sceneId === scene.id;
    const job = sceneJobs[key];
    return (
      <div key={key} className={clsx("group relative overflow-hidden rounded-2xl border transition-colors", on ? "border-white/70 bg-white/[0.06]" : "border-white/[0.08] bg-white/[0.02] hover:border-white/25")}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => (scene ? applyScene(scene) : onGenerate())}
          disabled={!!job}
          className="focus-ring block w-full text-left"
          aria-label={scene ? `${label} : utiliser cette scène` : `${label} : générer cette scène (1 image IA)`}
        >
          <span className="relative block h-14 overflow-hidden border-b border-white/[0.06] sm:h-16">
            {scene ? (
              <StoredImage blobKey={scene.blobKey} alt="" className="h-full w-full" />
            ) : (
              <span className="grid h-full w-full place-items-center bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.03)_0_8px,transparent_8px_16px)] text-fg-subtle">
                {job ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Wand2 className="size-4" aria-hidden />}
              </span>
            )}
            {on && (
              <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black text-white">
                <CheckCircle2 className="size-3.5" aria-hidden />
              </span>
            )}
          </span>
          <span className="block px-2 py-1.5">
            <span className="block truncate text-[11.5px] font-medium sm:text-[12.5px]">{label}</span>
            <span className="block truncate text-[10.5px] text-fg-subtle sm:text-[11px]">{job ?? (scene ? hint : available ? "Générer · 1 image IA" : "Clé IA requise")}</span>
          </span>
        </button>
        {scene && !job && (
          <div className="absolute left-1 top-1 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={onGenerate}
              className="focus-ring grid size-7 place-items-center rounded-full bg-black/70 text-white"
              aria-label={`Générer une autre variante de ${label}`}
              title="Autre variante (1 image IA)"
            >
              <RefreshCw className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setToDelete(scene)}
              className="focus-ring grid size-7 place-items-center rounded-full bg-black/70 text-white"
              aria-label={`Supprimer la scène ${label}`}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs text-fg-muted">
          <Wand2 className="size-3.5" aria-hidden /> Scènes réalistes (fond généré par IA)
        </p>
        <button
          type="button"
          onClick={() => (available ? setCustomOpen(true) : void generate("perso"))}
          className="focus-ring inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-fg-muted hover:bg-white/[0.06] hover:text-fg"
        >
          <Plus className="size-3.5" aria-hidden /> Personnalisée
        </button>
      </div>
      <div role="radiogroup" aria-label="Scènes réalistes" className="grid grid-cols-3 gap-1.5 sm:gap-2 lg:grid-cols-2">
        {SCENE_CATALOG.map((c) => tile(c.id, c.label, c.hint, sceneForCatalog(c.id), () => void generate(c.id)))}
        {custom.map((sc) => tile(sc.id, sc.label, sc.prompt, sc, () => void generate("perso", sc.prompt, sc.label)))}
      </div>
      <p className="mt-2 text-[11.5px] leading-relaxed text-fg-subtle">
        Seul le décor est généré, une fois, puis réutilisé pour tous vos articles. Le vêtement y est posé avec ses pixels d&apos;origine.
      </p>
      <CustomSceneDialog open={customOpen} onOpenChange={setCustomOpen} onGenerate={(desc, label) => void generate("perso", desc, label)} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title="Supprimer cette scène ?"
        description="Les articles qui l'utilisent reviendront au fond blanc."
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          const sc = toDelete;
          setToDelete(null);
          if (sc) void deleteScene(sc.id).then(() => toast.success("Scène supprimée."));
        }}
      />
    </div>
  );
}

function CustomSceneDialog({ open, onOpenChange, onGenerate }: { open: boolean; onOpenChange: (v: boolean) => void; onGenerate: (desc: string, label: string) => void }) {
  const [label, setLabel] = useState("");
  const [desc, setDesc] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Scène personnalisée"
      description="Décrivez uniquement le décor, vu de dessus. Le vêtement n'est jamais généré."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            variant="primary"
            icon={<Wand2 className="size-4" />}
            disabledReason={desc.trim().length >= 3 ? null : "Décrivez la scène en quelques mots."}
            onClick={() => {
              onGenerate(desc.trim(), label.trim() || desc.trim().slice(0, 28));
              onOpenChange(false);
              setDesc("");
              setLabel("");
            }}
          >
            Générer · 1 image IA
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div>
          <label htmlFor="scene-label" className="mb-1.5 block text-[13px] font-medium">
            Nom
          </label>
          <input id="scene-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. Tapis noir et plante" className="focus-ring h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3.5 text-sm" />
        </div>
        <div>
          <label htmlFor="scene-desc" className="mb-1.5 block text-[13px] font-medium">
            Décor
          </label>
          <textarea
            id="scene-desc"
            value={desc}
            maxLength={300}
            rows={3}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Ex. un tapis noir à poils ras avec une plante verte dans un coin, lumière du jour"
            className="focus-ring w-full rounded-lg border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm leading-relaxed"
          />
          <p className="mt-1 text-[11.5px] text-fg-subtle">{desc.length}/300 · le centre de l&apos;image est laissé libre pour le vêtement.</p>
        </div>
      </div>
    </Dialog>
  );
}
