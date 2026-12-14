"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Copy, ExternalLink, FileUp, Printer } from "lucide-react";
import { toast } from "sonner";
import { fillExtensionMessage, initComptaPrefs, setComptaPrefs, useComptaPrefs, DEFAULT_EXTENSION_MESSAGE } from "@/lib/client/compta-prefs";
import { copyText, downloadBlob } from "@/lib/client/util";
import { LABEL_SIZES, type LabelOptions, type LabelSizeKey } from "@/lib/label-crop";
import type { Order } from "@/lib/vinted/types";
import { Button } from "../ui/button";
import { Dialog } from "../ui/primitives";

const sel = "focus-ring h-9 w-full rounded-lg border border-white/10 bg-ink-900 px-2.5 text-[13px]";

const ZONES: { value: LabelOptions["zone"]; label: string }[] = [
  { value: "auto", label: "Automatique (moitié haute d'un A4)" },
  { value: "haut", label: "Moitié haute" },
  { value: "bas", label: "Moitié basse" },
  { value: "gauche", label: "Moitié gauche" },
  { value: "droite", label: "Moitié droite" },
  { value: "page", label: "Page entière" },
];
const ROTATIONS: { value: LabelOptions["rotation"]; label: string }[] = [
  { value: "auto", label: "Automatique" },
  { value: 0, label: "Aucune" },
  { value: 270, label: "Quart de tour à droite" },
  { value: 90, label: "Quart de tour à gauche" },
];

/** Recadre un PDF de bordereau selon les réglages mémorisés et le télécharge. */
async function cropAndDownload(pdf: ArrayBuffer, name: string, opts: LabelOptions) {
  const { cropLabels } = await import("@/lib/label-crop");
  const out = await cropLabels(pdf, opts);
  downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), name);
}

/** Recadre le bordereau Vinted d'une commande (API officielle) pour l'imprimante d'étiquettes. */
export async function cropOrderLabel(orderId: string, opts: LabelOptions) {
  const r = await fetch(`/api/vinted/label/${encodeURIComponent(orderId)}`, { cache: "no-store" });
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("pdf")) throw new Error(r.ok ? "Ce bordereau n'est pas un PDF." : await r.text());
  await cropAndDownload(await r.arrayBuffer(), `bordereau-${orderId}-${opts.size}.pdf`, opts);
}

/** Tous les bordereaux Vinted (ZIP de l'API officielle) réunis en un seul PDF d'étiquettes. */
export async function cropAllLabels(opts: LabelOptions): Promise<number> {
  const r = await fetch("/api/vinted/labels", { cache: "no-store" });
  if (!r.ok) throw new Error(await r.text());
  const type = r.headers.get("content-type") ?? "";
  const buf = new Uint8Array(await r.arrayBuffer());
  let pdfs: Uint8Array[];
  if (type.includes("zip")) {
    const { unzipSync } = await import("fflate");
    pdfs = Object.entries(unzipSync(buf))
      .filter(([name]) => /\.pdf$/i.test(name))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  } else if (type.includes("pdf")) pdfs = [buf];
  else throw new Error("Ces bordereaux ne sont pas des PDF (simulateur).");
  if (!pdfs.length) throw new Error("Aucun bordereau PDF à recadrer.");
  const { cropLabelsMany } = await import("@/lib/label-crop");
  const out = await cropLabelsMany(pdfs, opts);
  downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `bordereaux-${opts.size}.pdf`);
  return pdfs.length;
}

/** Réglage du recadrage, mémorisé, et import de n'importe quel PDF de bordereau. */
export function LabelTools() {
  useEffect(() => initComptaPrefs(), []);
  const opts = useComptaPrefs((s) => s.labels);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<LabelOptions>) => setComptaPrefs({ labels: { ...opts, ...patch } });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      await cropAndDownload(await f.arrayBuffer(), f.name.replace(/\.pdf$/i, "") + `-${opts.size}.pdf`, opts);
      toast.success("Bordereau recadré", { description: `${LABEL_SIZES[opts.size].label} : à imprimer à 100 %, sans « ajuster à la page ».` });
    } catch {
      toast.error("PDF illisible", { description: "Vérifiez que c'est bien le bordereau téléchargé sur Vinted (PDF)." });
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };

  return (
    <section className="card p-4" aria-labelledby="label-tools-title" data-testid="label-tools">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="label-tools-title" className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <Printer className="size-4 text-primary" aria-hidden /> Bordereaux pour imprimante d&apos;étiquettes
          </h2>
          <p className="mt-0.5 text-[12px] text-fg-subtle">
            Garde la zone utile du bordereau Vinted, la tourne et la met au format de l&apos;étiquette. Le code-barres reste net. Réglage mémorisé.
          </p>
        </div>
        <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} data-testid="label-input" />
        <Button size="sm" variant="primary" icon={<FileUp className="size-3.5" />} loading={busy} onClick={() => file.current?.click()}>
          Importer un PDF
        </Button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-[13px]">
          <span className="text-xs text-fg-muted">Format de l&apos;étiquette</span>
          <select value={opts.size} onChange={(e) => set({ size: e.target.value as LabelSizeKey })} className={sel}>
            {(Object.keys(LABEL_SIZES) as LabelSizeKey[]).map((k) => (
              <option key={k} value={k}>
                {LABEL_SIZES[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[13px]">
          <span className="text-xs text-fg-muted">Zone à garder</span>
          <select value={opts.zone} onChange={(e) => set({ zone: e.target.value as LabelOptions["zone"] })} className={sel}>
            {ZONES.map((z) => (
              <option key={z.value} value={z.value}>
                {z.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[13px]">
          <span className="text-xs text-fg-muted">Rotation</span>
          <select value={String(opts.rotation)} onChange={(e) => set({ rotation: e.target.value === "auto" ? "auto" : (Number(e.target.value) as 0 | 90 | 270) })} className={sel}>
            {ROTATIONS.map((r) => (
              <option key={String(r.value)} value={String(r.value)}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

/**
 * Prolongation du délai d'envoi, en mode assisté : l'app prépare le message à l'acheteur, vous faites la demande
 * vous-même sur Vinted (page de la commande), puis vous la notez ici.
 */
function ExtendDialog({ order, articleName, open, onOpenChange }: { order: Order; articleName: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { extensionMessage, extensionDays, extensions, extensionDaysByOrder } = useComptaPrefs();
  const text = fillExtensionMessage(extensionMessage, { pseudo: order.buyer, article: articleName, jours: extensionDays });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Prolonger le délai d'envoi"
      description={`Commande de ${order.buyer}. Sur Vinted, ouvrez la conversation de la commande et demandez la prolongation : l'acheteur doit l'accepter, et une seule demande est possible par vente.`}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              setComptaPrefs({ extensions: { ...extensions, [order.id]: Date.now() }, extensionDaysByOrder: { ...extensionDaysByOrder, [order.id]: extensionDays } });
              toast.success("Prolongation notée", { description: `+${extensionDays} jours ouvrés : la nouvelle date limite s'affiche sur la commande.` });
              onOpenChange(false);
            }}
            data-testid="extend-done"
          >
            C&apos;est demandé
          </Button>
          <a href="https://www.vinted.fr/inbox" target="_blank" rel="noreferrer" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/10 px-3.5 text-[13px] text-fg-muted hover:text-fg">
            <ExternalLink className="size-4" aria-hidden /> Ouvrir mes messages Vinted
          </a>
          <Button
            variant="primary"
            icon={<Copy className="size-4" />}
            onClick={() => void copyText(text).then((ok) => (ok ? toast.success("Message copié") : toast.error("Copie impossible : sélectionnez le texte.")))}
          >
            Copier le message
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <label className="grid gap-1 text-[13px]">
          <span className="text-xs text-fg-muted">Jours ouvrés demandés (parmi ceux proposés par Vinted)</span>
          <input
            type="number"
            min={1}
            max={10}
            value={extensionDays}
            onChange={(e) => setComptaPrefs({ extensionDays: Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 1))) })}
            className="focus-ring h-10 w-32 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm"
          />
        </label>
        <label className="grid gap-1 text-[13px]">
          <span className="flex items-center justify-between text-xs text-fg-muted">
            Message à l&apos;acheteur
            <button type="button" className="text-primary hover:underline" onClick={() => setComptaPrefs({ extensionMessage: DEFAULT_EXTENSION_MESSAGE })}>
              Remettre le modèle
            </button>
          </span>
          <textarea
            value={extensionMessage}
            onChange={(e) => setComptaPrefs({ extensionMessage: e.target.value.slice(0, 400) })}
            rows={4}
            className="focus-ring w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm"
          />
          <span className="text-[11.5px] text-fg-subtle">Variables : {"{pseudo}"}, {"{article}"}, {"{jours}"}</span>
        </label>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[13px]">
          <p className="text-[11px] text-fg-subtle">Aperçu</p>
          <p className="mt-1 whitespace-pre-wrap" data-testid="extend-preview">
            {text}
          </p>
        </div>
      </div>
    </Dialog>
  );
}

/** Bouton « Prolonger » d'une commande à expédier, avec l'état de la demande. */
export function ExtendButton({ order, articleName }: { order: Order; articleName: string }) {
  useEffect(() => initComptaPrefs(), []);
  const at = useComptaPrefs((s) => s.extensions[order.id]);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" icon={<CalendarPlus className="size-3.5" />} onClick={() => setOpen(true)} data-testid="extend-open">
        {at ? "Prolongation demandée" : "Prolonger"}
      </Button>
      {open && <ExtendDialog order={order} articleName={articleName} open={open} onOpenChange={setOpen} />}
    </>
  );
}
