"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Combine, FolderOpen, Images, RotateCcw, Scissors, Smartphone, Sparkles, Trash2, Undo2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { MAX_PHOTOS_PER_ARTICLE, ROLE_LABELS } from "@/lib/constants";
import { getArticle, useStudio } from "@/lib/client/store";
import { estimateBatch, startBatch } from "@/lib/client/batch";
import {
  addBulkFiles,
  clearErrors,
  createArticlesFromBulk,
  discardBulk,
  groupProblems,
  initBulk,
  mergeWithPrevious,
  movePhoto,
  regroupAll,
  splitGroup,
  takeHandOff,
  toggleExcluded,
  useBulk,
  type StagedPhoto,
} from "@/lib/client/bulk";
import { looksLikeLabel } from "@/lib/client/image/shot";
import { Button } from "../ui/button";
import { ConfirmDialog, Notice } from "../ui/primitives";
import { StoredImage } from "../stored-image";
import { DropZone, PhotoInputs, type PhotoInputsHandle } from "../photo-inputs";
import { PageHeader } from "../shell/app-shell";
import { PhoneLinkDialog } from "../phone-link";
import { useInboxPull } from "@/lib/client/inbox";

const time = (ms: number | null) => (ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null);
const day = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : null);

function labToCss(lab?: [number, number, number]) {
  if (!lab) return "#777";
  const [L, a, b] = lab;
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047,
    Y = inv(fy),
    Z = inv(fz) * 1.08883;
  const lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  const c = lin.map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function guessTag(p: StagedPhoto) {
  if (p.features?.separator) return p.features.separator === "feuille" ? "Séparateur (feuille)" : "Séparateur (main)";
  if (p.shot && looksLikeLabel(p.shot)) return ROLE_LABELS.etiquette;
  return p.overview ? "Vue d'ensemble" : "Gros plan";
}

export function BulkImport() {
  const router = useRouter();
  const ready = useStudio((s) => s.ready);
  const bulk = useBulk();
  const inputs = useRef<PhotoInputsHandle>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overGroup, setOverGroup] = useState<number | "new" | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [creating, setCreating] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const storage = useStudio((s) => s.storage);
  const pcHere = storage?.mode === "pc" && storage.local;
  const received = useInboxPull(ready && pcHere);
  const lastReceived = useRef(0);

  useEffect(() => {
    if (received > lastReceived.current) {
      const n = received - lastReceived.current;
      if (!phoneOpen) toast.success(`${n} photo${n > 1 ? "s" : ""} reçue${n > 1 ? "s" : ""} du téléphone.`);
      lastReceived.current = received;
    }
  }, [received, phoneOpen]);

  useEffect(() => {
    initBulk();
    const handed = takeHandOff();
    if (handed?.length) void addBulkFiles(handed);
  }, []);

  const photos = bulk.photos;
  const total = Object.keys(photos).length;
  const problems = useMemo(() => groupProblems(bulk.groups), [bulk.groups]);
  const inGroups = bulk.groups.reduce((n, g) => n + g.length, 0);
  const blocked = problems.some(Boolean);
  const preparing = bulk.preparing;
  const exifShare = total ? Object.values(photos).filter((p) => p.timeSource === "exif").length / total : 0;

  async function create(prepare = false) {
    setCreating(true);
    try {
      const { ids, photos: n } = await createArticlesFromBulk();
      const created = `${ids.length} article${ids.length > 1 ? "s" : ""} créé${ids.length > 1 ? "s" : ""} (${n} photos).`;
      if (prepare) {
        // « Tout préparer » : lancé tout de suite seulement si rien n'est payant ; sinon le coût s'affiche sur l'accueil avant le clic
        const opts = { autoBackground: true, dewrinkleMain: false, write: true };
        const est = estimateBatch(ids.map((id) => getArticle(id)).filter((a) => !!a), opts, useStudio.getState().caps);
        if (est.usd === 0) {
          void startBatch(ids, opts);
          toast.success(created, { description: "Préparation lancée : détourage, lumière, cadrage et annonces. Suivez la barre sur l'accueil.", duration: 7000 });
        } else
          toast.message(created, {
            description: "La préparation utilise un service payant : le coût prévu s'affiche dans « Traitement par lot », lancez-la d'un clic.",
            duration: 9000,
          });
      } else
        toast.success(created, {
          description: "Rôles devinés d'après les photos. Lancez la préparation du lot depuis « Traitement par lot ».",
          duration: 7000,
        });
      router.push("/");
    } catch (e) {
      toast.error("Création impossible.", { description: e instanceof Error ? e.message : undefined });
      setCreating(false);
    }
  }

  const onFiles = (files: File[]) => void addBulkFiles(files);

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-32 pt-5 sm:px-6 lg:pt-6">
        <PageHeader title="Import en masse">
          <span className="block max-w-2xl">
            Déposez un dossier entier ou toutes les photos d&apos;une séance. Elles sont rangées par heure de prise de vue et regroupées par vêtement ; vous
            vérifiez les groupes avant de créer les articles.
          </span>
        </PageHeader>

        <PhotoInputs ref={inputs} onFiles={onFiles} acceptHeic />

        <DropZone
          onFiles={onFiles}
          label="Déposer un dossier ou des photos pour l'import en masse"
          className="card mt-6 p-5 transition-colors sm:p-6"
          activeClassName="!border-primary/60 bg-primary/[0.05]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.05]">
                <Upload className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-medium">{total ? "Ajouter d'autres photos au lot" : "Glissez un dossier ou des photos ici"}</p>
                <p className="text-xs text-fg-subtle">JPEG, PNG, WebP ou HEIC (converti automatiquement) · 25 Mo max par photo · sans limite de nombre</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button icon={<FolderOpen className="size-4" />} onClick={() => inputs.current?.openFolder()} disabled={!ready}>
                Choisir un dossier
              </Button>
              <Button icon={<Images className="size-4" />} onClick={() => inputs.current?.openGallery()} disabled={!ready}>
                Choisir des photos
              </Button>
              {pcHere && (
                <Button icon={<Smartphone className="size-4" />} onClick={() => setPhoneOpen(true)} disabled={!ready}>
                  Depuis mon téléphone
                </Button>
              )}
            </div>
          </div>
          {!total && (
            <p className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs leading-relaxed text-fg-muted">
              <strong className="text-fg">Astuce :</strong> photographiez une feuille blanche (ou votre main) entre deux vêtements. Cette photo
              « séparateur » rend le tri presque parfait, puis elle est écartée automatiquement.
            </p>
          )}
        </DropZone>

        {preparing && (
          <div className="mt-4" role="status" aria-live="polite">
            <div className="mb-1.5 flex justify-between text-xs text-fg-muted">
              <span>Préparation des photos</span>
              <span className="tabular-nums">
                {preparing.done}/{preparing.total}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(preparing.done / Math.max(1, preparing.total)) * 100}%` }} />
            </div>
          </div>
        )}

        {bulk.errors.length > 0 && (
          <Notice tone="warn" className="mt-4" title={`${bulk.errors.length} fichier(s) non importé(s)`}>
            <ul className="mt-1 grid gap-0.5 text-[13px]">
              {bulk.errors.slice(0, 6).map((e, i) => (
                <li key={i}>
                  {e.message} {e.hint && <span className="text-fg-subtle">{e.hint}</span>}
                </li>
              ))}
            </ul>
            <Button size="sm" variant="ghost" className="mt-2" icon={<X className="size-3.5" />} onClick={clearErrors}>
              Masquer
            </Button>
          </Notice>
        )}

        {total > 0 && (
          <section className="mt-8" aria-labelledby="groups-title">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="groups-title" className="text-lg font-semibold tracking-tight">
                  {bulk.groups.length} vêtement{bulk.groups.length > 1 ? "s" : ""} · {inGroups} photo{inGroups > 1 ? "s" : ""}
                </h2>
                <p className="mt-0.5 text-xs text-fg-subtle">
                  {bulk.separators.length > 0 && `${bulk.separators.length} séparateur${bulk.separators.length > 1 ? "s" : ""} écarté${bulk.separators.length > 1 ? "s" : ""} · `}
                  {bulk.excluded.length > 0 && `${bulk.excluded.length} photo${bulk.excluded.length > 1 ? "s" : ""} écartée${bulk.excluded.length > 1 ? "s" : ""} · `}
                  {exifShare < 0.5 ? "heure de prise de vue absente de la plupart des photos : tri par date de fichier, vérifiez les groupes" : "triées par heure de prise de vue"}
                </p>
              </div>
              {bulk.edited && (
                <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={regroupAll}>
                  Refaire le regroupement automatique
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-fg-subtle">Glissez une photo vers un autre groupe, coupez un groupe avec les ciseaux, ou fusionnez-le avec le précédent.</p>

            <ol className="mt-4 grid gap-3">
              {bulk.groups.map((g, gi) => {
                const first = photos[g[0]];
                const ref = g.map((id) => photos[id]).find((p) => p?.overview) ?? first;
                const reason = bulk.reasons[g[0]];
                return (
                  <li
                    key={g[0]}
                    aria-label={`Vêtement ${gi + 1}, ${g.length} photo${g.length > 1 ? "s" : ""}`}
                    className={clsx("card p-3.5 transition-colors sm:p-4", overGroup === gi && "!border-white/40 bg-white/[0.04]")}
                    onDragOver={(e) => {
                      if (!dragId) return;
                      e.preventDefault();
                      setOverGroup(gi);
                    }}
                    onDragLeave={() => setOverGroup((v) => (v === gi ? null : v))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragId) movePhoto(dragId, gi);
                      setDragId(null);
                      setOverGroup(null);
                    }}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="size-3.5 shrink-0 rounded-full border border-white/20" style={{ background: labToCss(ref?.features?.lab) }} aria-hidden />
                        <h3 className="shrink-0 whitespace-nowrap text-sm font-medium">Vêtement {gi + 1}</h3>
                        <span className="text-xs text-fg-subtle">
                          {g.length} photo{g.length > 1 ? "s" : ""}
                          {first?.time && ` · ${day(first.time)} ${time(first.time)}`}
                          {reason && gi > 0 && ` · séparé : ${reason}`}
                        </span>
                      </div>
                      {gi > 0 && (
                        <Button size="sm" variant="ghost" icon={<Combine className="size-3.5" />} onClick={() => mergeWithPrevious(gi)} aria-label={`Fusionner le vêtement ${gi + 1} avec le vêtement ${gi}`}>
                          Fusionner avec le précédent
                        </Button>
                      )}
                    </div>
                    {problems[gi] && (
                      <p className="mb-2 rounded-lg bg-red-400/10 px-3 py-1.5 text-xs text-red-100" role="alert">
                        {problems[gi]}
                      </p>
                    )}
                    <ul className="flex flex-wrap items-start gap-1.5">
                      {g.map((id, pi) => {
                        const p = photos[id];
                        if (!p) return null;
                        return (
                          <li key={id} className="flex items-start gap-1.5">
                            {pi > 0 && (
                              <button
                                type="button"
                                className="focus-ring mt-9 grid size-7 place-items-center rounded-full text-fg-subtle opacity-60 transition hover:bg-white/[0.08] hover:text-fg hover:opacity-100 focus-visible:opacity-100"
                                aria-label={`Couper le vêtement ${gi + 1} avant la photo ${pi + 1}`}
                                title="Couper ici : les photos suivantes forment un nouveau vêtement"
                                onClick={() => splitGroup(gi, pi)}
                              >
                                <Scissors className="size-3.5" aria-hidden />
                              </button>
                            )}
                            <Thumb
                              photo={p}
                              dragging={dragId === id}
                              onDragStart={() => setDragId(id)}
                              onDragEnd={() => {
                                setDragId(null);
                                setOverGroup(null);
                              }}
                              groups={bulk.groups.length}
                              groupIndex={gi}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })}
              {dragId && (
                <li
                  className={clsx(
                    "grid place-items-center rounded-2xl border border-dashed border-white/15 p-6 text-sm text-fg-muted transition-colors",
                    overGroup === "new" && "!border-white/40 bg-white/[0.04] text-fg",
                  )}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverGroup("new");
                  }}
                  onDragLeave={() => setOverGroup((v) => (v === "new" ? null : v))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragId) movePhoto(dragId, { newAfter: bulk.groups.length - 1 });
                    setDragId(null);
                    setOverGroup(null);
                  }}
                >
                  Déposer ici pour créer un nouveau vêtement
                </li>
              )}
            </ol>

            {(bulk.separators.length > 0 || bulk.excluded.length > 0) && (
              <details className="mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <summary className="cursor-pointer text-sm text-fg-muted">
                  Photos écartées ({bulk.separators.length + bulk.excluded.length})
                </summary>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {[...bulk.separators, ...bulk.excluded].map((id) => {
                    const p = photos[id];
                    if (!p) return null;
                    return (
                      <li key={id} className="w-24">
                        <StoredImage blobKey={p.thumbKey} alt={p.fileName} className="aspect-[3/4] rounded-lg opacity-70" />
                        <p className="mt-1 truncate text-[11px] text-fg-subtle">{bulk.separators.includes(id) ? guessTag(p) : "Écartée"}</p>
                        <button type="button" className="focus-ring mt-0.5 inline-flex items-center gap-1 rounded text-[11px] text-fg-muted underline-offset-2 hover:underline" onClick={() => toggleExcluded(id)}>
                          <Undo2 className="size-3" aria-hidden /> Réintégrer
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </section>
        )}
      </main>

      {total > 0 && (
        <div className="shell-fixed-bottom fixed right-0 bottom-0 z-30 border-t border-white/[0.07] bg-ink-900/90 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDiscard(true)} disabled={!!preparing || creating}>
              Tout annuler
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button
                size="lg"
                loading={creating}
                onClick={() => void create()}
                disabledReason={preparing ? "Préparation des photos en cours." : blocked ? `Un groupe dépasse ${MAX_PHOTOS_PER_ARTICLE} photos.` : !bulk.groups.length ? "Aucun groupe." : null}
                data-testid="bulk-create"
              >
                Créer seulement
              </Button>
              <Button
                variant="primary"
                size="lg"
                icon={<Sparkles className="size-4" />}
                loading={creating}
                onClick={() => void create(true)}
                disabledReason={preparing ? "Préparation des photos en cours." : blocked ? `Un groupe dépasse ${MAX_PHOTOS_PER_ARTICLE} photos.` : !bulk.groups.length ? "Aucun groupe." : null}
                data-testid="bulk-create-prepare"
              >
                Créer {bulk.groups.length} article{bulk.groups.length > 1 ? "s" : ""} et tout préparer
              </Button>
            </div>
          </div>
        </div>
      )}

      {pcHere && <PhoneLinkDialog open={phoneOpen} onOpenChange={setPhoneOpen} received={received} />}
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Annuler l'import en masse ?"
        description={`Les ${total} photos préparées pour ce lot seront supprimées de l'app. Vos fichiers d'origine ne sont pas touchés.`}
        confirmLabel="Annuler le lot"
        danger
        onConfirm={() => {
          setConfirmDiscard(false);
          void discardBulk();
        }}
      />
    </div>
  );
}

function Thumb({
  photo,
  dragging,
  onDragStart,
  onDragEnd,
  groups,
  groupIndex,
}: {
  photo: StagedPhoto;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  groups: number;
  groupIndex: number;
}) {
  return (
    <div className={clsx("w-[92px] sm:w-[104px]", dragging && "opacity-40")}>
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", photo.id);
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        className="cursor-grab active:cursor-grabbing"
        title={`${photo.fileName}${photo.time ? ` · ${time(photo.time)}` : ""}`}
      >
        <StoredImage blobKey={photo.thumbKey} alt={photo.fileName} className="aspect-[3/4] rounded-lg" />
      </div>
      <p className="mt-1 truncate text-[11px] text-fg-subtle">{guessTag(photo)}</p>
      <label className="sr-only" htmlFor={`move-${photo.id}`}>
        Déplacer {photo.fileName}
      </label>
      <select
        id={`move-${photo.id}`}
        className="focus-ring mt-0.5 w-full rounded-md border border-white/10 bg-black/30 px-1 py-0.5 text-[11px] text-fg-muted"
        value=""
        onChange={(e) => {
          const v = e.target.value;
          if (v === "new") movePhoto(photo.id, { newAfter: groupIndex });
          else if (v === "out") toggleExcluded(photo.id);
          else if (v !== "") movePhoto(photo.id, Number(v));
        }}
      >
        <option value="">Déplacer…</option>
        {Array.from({ length: groups }, (_, i) =>
          i === groupIndex ? null : (
            <option key={i} value={i}>
              Vers le vêtement {i + 1}
            </option>
          ),
        )}
        <option value="new">Nouveau vêtement</option>
        <option value="out">Écarter</option>
      </select>
    </div>
  );
}

