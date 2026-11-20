"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Bookmark, Pencil, Plus, Shirt, SlidersHorizontal, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_PRESET_SETTINGS, FRAME_LABELS, LENGTH_LABELS, MARGIN_LABELS, STYLE_LABELS, STYLE_ORDER } from "@/lib/constants";
import type { Article, BackgroundStyle, DescriptionLength, ExportFormat, ExportFrame, Margin, Photo, Preset, PresetSettings } from "@/lib/types";
import { useStudio } from "@/lib/client/store";
import { applyPreset, deletePreset, savePreset, setDefaultPreset, settingsFromArticle } from "@/lib/client/presets";
import { Button } from "./ui/button";
import { ConfirmDialog, Dialog, Segmented, SliderField, Toggle } from "./ui/primitives";

function presetSummary(s: PresetSettings, sceneLabel?: string): string[] {
  return [
    s.style === "scene" ? (sceneLabel ?? "Scène IA") : STYLE_LABELS[s.style].label,
    `Marge ${MARGIN_LABELS[s.margin].label.toLowerCase()}`,
    s.frame === "portrait" ? "3:4" : s.frame === "carre" ? "Carré" : "Cadrage d'origine",
    s.format.toUpperCase(),
    ...(s.dewrinkle ? ["Repassage IA"] : []),
    ...(!s.adjust.auto ? ["Couleurs strictes"] : []),
  ];
}

/** Éditeur de préréglage (création ou modification). */
function PresetEditor({
  open,
  onOpenChange,
  preset,
  initial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  preset?: Preset | null;
  initial?: PresetSettings;
}) {
  if (!open) return null;
  return <PresetEditorInner key={preset?.id ?? "new"} open={open} onOpenChange={onOpenChange} preset={preset} initial={initial} />;
}

function PresetEditorInner({
  open,
  onOpenChange,
  preset,
  initial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  preset?: Preset | null;
  initial?: PresetSettings;
}) {
  const scenes = useStudio((s) => s.scenes);
  const caps = useStudio((s) => s.caps);
  const [name, setName] = useState(preset?.name ?? "");
  const [isDefault, setIsDefault] = useState(preset?.isDefault ?? false);
  const [s, setS] = useState<PresetSettings>(() => structuredClone(preset?.settings ?? initial ?? DEFAULT_PRESET_SETTINGS));
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (fn: (d: PresetSettings) => void) =>
    setS((cur) => {
      const next = structuredClone(cur);
      fn(next);
      return next;
    });

  const bgValue = s.style === "scene" && s.sceneId ? `scene:${s.sceneId}` : s.style;
  const sceneList = Object.values(scenes).sort((a, b) => b.createdAt - a.createdAt);

  async function save() {
    setSaving(true);
    try {
      await savePreset({ id: preset?.id, name: name || "Mon préréglage", settings: s, isDefault });
      toast.success(preset ? "Préréglage mis à jour." : "Préréglage enregistré.");
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={preset ? "Modifier le préréglage" : "Nouveau préréglage"}
      description="Réglages appliqués en un clic à un article et à toutes ses photos."
      footer={
        <>
          {preset && (
            <Button variant="danger" className="mr-auto" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
              Supprimer
            </Button>
          )}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()} disabledReason={name.trim() ? null : "Donnez un nom au préréglage."}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-6">
        <div>
          <label htmlFor="preset-name" className="mb-1.5 block text-[13px] font-medium">
            Nom
          </label>
          <input
            id="preset-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Tapis noir repassé"
            className="focus-ring h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3.5 text-sm"
            autoFocus
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="preset-bg" className="mb-1.5 block text-[13px] font-medium">
              Fond
            </label>
            <select
              id="preset-bg"
              value={bgValue}
              onChange={(e) =>
                set((d) => {
                  const v = e.target.value;
                  if (v.startsWith("scene:")) {
                    d.style = "scene";
                    d.sceneId = v.slice(6);
                  } else {
                    d.style = v as BackgroundStyle;
                    d.sceneId = null;
                  }
                })
              }
              className="focus-ring h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm"
            >
              <optgroup label="Fonds (sans IA)">
                {STYLE_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {STYLE_LABELS[st].label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Scènes réalistes générées">
                {sceneList.length ? (
                  sceneList.map((sc) => (
                    <option key={sc.id} value={`scene:${sc.id}`}>
                      {sc.label}
                    </option>
                  ))
                ) : (
                  <option disabled value="none">
                    Aucune scène générée sur cet appareil
                  </option>
                )}
              </optgroup>
            </select>
            {!sceneList.length && <p className="mt-1.5 text-[11.5px] text-fg-subtle">Générez d&apos;abord une scène dans le studio (section Présentation).</p>}
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Recadrage automatique</p>
            <Segmented
              label="Marge autour de l'article"
              value={s.margin}
              onChange={(v: Margin) => set((d) => void (d.margin = v))}
              options={(Object.keys(MARGIN_LABELS) as Margin[]).map((m) => ({ value: m, label: MARGIN_LABELS[m].label }))}
              className="w-full"
            />
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Cadrage d&apos;export</p>
            <Segmented
              label="Cadrage d'export"
              value={s.frame}
              onChange={(v: ExportFrame) => set((d) => void (d.frame = v))}
              options={(Object.keys(FRAME_LABELS) as ExportFrame[]).map((f) => ({ value: f, label: f === "original" ? "Origine" : f === "carre" ? "Carré" : "3:4" }))}
              className="w-full"
            />
          </div>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Format</p>
            <Segmented
              label="Format de fichier"
              value={s.format}
              onChange={(v: ExportFormat) => set((d) => void (d.format = v))}
              options={[
                { value: "jpeg", label: "JPEG" },
                { value: "png", label: "PNG" },
              ]}
              className="w-full"
            />
          </div>
        </div>

        <div className="grid gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:grid-cols-2">
          <SliderField label="Luminosité" value={s.adjust.exposure} min={-60} max={60} onChange={(v) => set((d) => void (d.adjust.exposure = v))} format={(v) => (v > 0 ? `+${v}` : String(v))} />
          <SliderField label="Chaleur" value={s.adjust.warmth} min={-50} max={50} onChange={(v) => set((d) => void (d.adjust.warmth = v))} format={(v) => (v > 0 ? `+${v}` : String(v))} />
          <Toggle checked={s.adjust.auto} onChange={(v) => set((d) => void (d.adjust.auto = v))} label="Lumière et blancs automatiques" />
          <Toggle checked={s.adjust.autoStraighten} onChange={(v) => set((d) => void (d.adjust.autoStraighten = v))} label="Redressement automatique" />
          <Toggle
            checked={s.closeupsKeepBackground}
            onChange={(v) => set((d) => void (d.closeupsKeepBackground = v))}
            label="Gros plans avec leur fond d'origine"
            hint="Étiquette, logo, détail et défaut restent tels quels."
          />
          <Toggle
            checked={s.dewrinkle}
            onChange={(v) => set((d) => void (d.dewrinkle = v))}
            label={
              <span className="inline-flex items-center gap-1.5">
                <Shirt className="size-4" aria-hidden /> Repassage IA
              </span>
            }
            hint={
              caps?.dewrinkle.available
                ? `Retire les plis (génératif, ${caps.dewrinkle.paid ? "payant" : "gratuit"}, à valider photo par photo). Jamais sur les gros plans.`
                : "Nécessite Cloudflare Workers AI (gratuit) ou une clé fal.ai (Réglages › IA et services)."
            }
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Longueur de description</p>
            <Segmented
              label="Longueur de description"
              value={s.length}
              onChange={(v: DescriptionLength) => set((d) => void (d.length = v))}
              options={(Object.keys(LENGTH_LABELS) as DescriptionLength[]).map((l) => ({ value: l, label: LENGTH_LABELS[l] }))}
              className="w-full"
            />
          </div>
          <div className="grid content-start gap-1">
            <Toggle checked={s.includeText} onChange={(v) => set((d) => void (d.includeText = v))} label="Annonce (.txt) dans le ZIP" />
            <Toggle checked={s.includeOriginals} onChange={(v) => set((d) => void (d.includeOriginals = v))} label="Originaux dans le ZIP" />
          </div>
        </div>

        <Toggle
          checked={isDefault}
          onChange={setIsDefault}
          label={
            <span className="inline-flex items-center gap-1.5">
              <Star className="size-4" aria-hidden /> Préréglage par défaut
            </span>
          }
          hint="Appliqué automatiquement à chaque nouvel article."
        />
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer ce préréglage ?"
        description="Les articles déjà préparés ne changent pas."
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          setConfirmDelete(false);
          if (preset) void deletePreset(preset.id).then(() => toast.success("Préréglage supprimé."));
          onOpenChange(false);
        }}
      />
    </Dialog>
  );
}

/** Carte du tableau de bord : les préréglages enregistrés. */
export function PresetsCard() {
  const presetsMap = useStudio((s) => s.presets);
  const scenes = useStudio((s) => s.scenes);
  const ready = useStudio((s) => s.ready);
  const [editing, setEditing] = useState<Preset | null | "new">(null);
  const presets = useMemo(
    () => Object.values(presetsMap).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name, "fr")),
    [presetsMap],
  );

  return (
    <section className="card p-5 md:col-span-6" aria-labelledby="presets-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="presets-title" className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <Bookmark className="size-3.5" aria-hidden /> Préréglages
          </h2>
          <p className="mt-1 text-sm text-fg-muted">Fond, recadrage, lumière, repassage et export, prêts à réappliquer.</p>
        </div>
        <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setEditing("new")}>
          Nouveau préréglage
        </Button>
      </div>
      {ready && presets.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-white/10 px-4 py-5 text-center text-sm text-fg-subtle">
          Aucun préréglage. Créez-en un ici, ou depuis un article avec « Enregistrer comme préréglage ».
        </p>
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((p) => (
            <li key={p.id} className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
              <button
                type="button"
                onClick={() => void setDefaultPreset(p.isDefault ? null : p.id).then(() => toast.success(p.isDefault ? "Plus de préréglage par défaut." : `« ${p.name} » par défaut.`))}
                className={clsx("focus-ring mt-0.5 grid size-8 shrink-0 place-items-center rounded-full", p.isDefault ? "text-amber-200" : "text-fg-subtle hover:text-fg")}
                aria-label={p.isDefault ? `Retirer « ${p.name} » comme préréglage par défaut` : `Définir « ${p.name} » par défaut`}
                aria-pressed={p.isDefault}
              >
                <Star className={clsx("size-4", p.isDefault && "fill-current")} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {p.name}
                  {p.isDefault && <span className="ml-1.5 text-[11px] font-normal text-amber-100">par défaut</span>}
                </p>
                <p className="mt-1 flex flex-wrap gap-1">
                  {presetSummary(p.settings, p.settings.sceneId ? scenes[p.settings.sceneId]?.label : undefined).map((t) => (
                    <span key={t} className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[11px] text-fg-muted">
                      {t}
                    </span>
                  ))}
                </p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Modifier ${p.name}`} onClick={() => setEditing(p)}>
                <Pencil className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <PresetEditor open={editing !== null} onOpenChange={(v) => !v && setEditing(null)} preset={editing === "new" ? null : editing} />
    </section>
  );
}

/** Barre du studio : appliquer un préréglage, enregistrer les réglages actuels. */
export function PresetPicker({ article, photos }: { article: Article; photos: Photo[] }) {
  const presetsMap = useStudio((s) => s.presets);
  const presets = useMemo(() => Object.values(presetsMap).sort((a, b) => a.name.localeCompare(b.name, "fr")), [presetsMap]);
  const [choice, setChoice] = useState<string>("");
  const [editorOpen, setEditorOpen] = useState(false);
  const current = article.presetId ? presetsMap[article.presetId] : undefined;
  const selected = choice || current?.id || "";

  const apply = () => {
    const p = presetsMap[selected];
    if (!p) return;
    const warning = applyPreset(article.id, p);
    toast.success(`Préréglage « ${p.name} » appliqué à ${photos.length} photo${photos.length > 1 ? "s" : ""}.`, { description: warning ?? undefined });
  };

  return (
    <div className="mb-4 grid gap-2">
      <div className="flex items-center gap-2">
        <label htmlFor={`preset-${article.id}`} className="sr-only">
          Préréglage
        </label>
        <select
          id={`preset-${article.id}`}
          value={selected}
          onChange={(e) => setChoice(e.target.value)}
          className="focus-ring h-9 min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[13px]"
        >
          <option value="">{presets.length ? "Choisir un préréglage…" : "Aucun préréglage"}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.isDefault ? " (par défaut)" : ""}
            </option>
          ))}
        </select>
        <Button size="sm" variant="primary" icon={<SlidersHorizontal className="size-3.5" />} onClick={apply} disabledReason={selected ? null : presets.length ? "Choisissez un préréglage." : "Créez d'abord un préréglage."}>
          Appliquer
        </Button>
      </div>
      <button
        type="button"
        onClick={() => setEditorOpen(true)}
        className="focus-ring inline-flex items-center gap-1.5 justify-self-start rounded-full px-1 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline"
      >
        <Bookmark className="size-3.5" aria-hidden /> Enregistrer ces réglages comme préréglage
      </button>
      {current && !choice && <p className="text-[11.5px] text-fg-subtle">Dernier préréglage appliqué : {current.name}</p>}
      <PresetEditor open={editorOpen} onOpenChange={setEditorOpen} initial={settingsFromArticle(article, photos)} />
    </div>
  );
}
