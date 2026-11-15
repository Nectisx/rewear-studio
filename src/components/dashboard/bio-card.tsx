"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Copy, RotateCcw, UserRound } from "lucide-react";
import { toast } from "sonner";
import { BIO_CATEGORIES, checkBio, composeBio, EMPTY_BIO, SHIP_LABELS, type BioInput, type ShipDelay } from "@/lib/listing/bio";
import { copyText } from "@/lib/client/util";
import { Button } from "../ui/button";
import { Dialog, Segmented, Toggle } from "../ui/primitives";

const KEY = "rewear-bio-v1";

interface Saved {
  input: BioInput;
  text: string;
  edited: boolean;
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    return s && s.input ? { ...s, input: { ...EMPTY_BIO, ...s.input } } : null;
  } catch {
    return null;
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    window.dispatchEvent(new Event("rewear-bio"));
  } catch {
    // stockage indisponible : la bio reste utilisable pendant la session
  }
}

const inputCls = "focus-ring h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3.5 text-sm placeholder:text-fg-subtle";

export function BioCard() {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => {
    const read = () => setSaved(load());
    read();
    window.addEventListener("rewear-bio", read);
    return () => window.removeEventListener("rewear-bio", read);
  }, []);

  return (
    <section className="card p-5 md:col-span-6" aria-labelledby="bio-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="bio-title" className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <UserRound className="size-3.5" aria-hidden /> Bio de profil
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            {saved?.text ? <span className="line-clamp-1">{saved.text.split("\n")[0]}…</span> : "Une présentation courte et honnête pour votre profil Vinted, sans promesse que vous n'avez pas choisie."}
          </p>
        </div>
        <Button size="sm" variant="secondary" icon={<UserRound className="size-3.5" />} onClick={() => setOpen(true)}>
          {saved?.text ? "Modifier ma bio" : "Rédiger ma bio"}
        </Button>
      </div>
      {open && <BioDialog open={open} onOpenChange={setOpen} initial={saved} />}
    </section>
  );
}

function BioDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (v: boolean) => void; initial: Saved | null }) {
  const [input, setInput] = useState<BioInput>(initial?.input ?? EMPTY_BIO);
  const [text, setText] = useState(initial?.text || composeBio(initial?.input ?? EMPTY_BIO));
  const [edited, setEdited] = useState(initial?.edited ?? false);

  // enregistré à chaque modification (pas à l'ouverture : ouvrir puis fermer ne crée pas de bio)
  const set = <K extends keyof BioInput>(k: K, v: BioInput[K]) => {
    const next = { ...input, [k]: v };
    const nextText = edited ? text : composeBio(next);
    setInput(next);
    setText(nextText);
    save({ input: next, text: nextText, edited });
  };
  const warnings = useMemo(() => checkBio(text, input), [text, input]);

  async function copy() {
    if (await copyText(text)) toast.success("Bio copiée. Collez-la dans la description de votre profil Vinted.");
    else toast.error("Copie impossible : sélectionnez le texte et copiez-le à la main.");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title="Bio de profil Vinted"
      description="Rédigée par règles, sans IA : seules vos réponses et les engagements que vous cochez y figurent."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          <Button variant="primary" icon={<Copy className="size-4" />} disabledReason={text.trim() ? null : "La bio est vide."} onClick={() => void copy()}>
            Copier la bio
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="grid content-start gap-4">
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Prénom ou pseudo (facultatif)</span>
            <input className={inputCls} value={input.name} maxLength={40} onChange={(e) => set("name", e.target.value)} placeholder="Ex. Johan" />
          </label>
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">Ce que vous vendez</legend>
            <div className="flex flex-wrap gap-1.5">
              {BIO_CATEGORIES.map((c) => {
                const on = input.sells.includes(c.value);
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("sells", on ? input.sells.filter((v) => v !== c.value) : [...input.sells, c.value])}
                    className={clsx(
                      "focus-ring h-9 rounded-full border px-3.5 text-[13px] transition-colors",
                      on ? "border-white/40 bg-white/[0.12] text-fg" : "border-white/10 bg-white/[0.03] text-fg-muted hover:bg-white/[0.07]",
                    )}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Style ou marques (facultatif)</span>
            <input className={inputCls} value={input.styles} maxLength={80} onChange={(e) => set("styles", e.target.value)} placeholder="Ex. vintage et sportswear" />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Tailles (facultatif)</span>
            <input className={inputCls} value={input.sizes} maxLength={60} onChange={(e) => set("sizes", e.target.value)} placeholder="Ex. M et L, 42 en chaussures" />
          </label>
          <fieldset className="grid gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
            <legend className="px-1 text-sm font-medium">Engagements (cochez seulement ce que vous faites vraiment)</legend>
            <label className="grid gap-1.5 text-sm">
              <span className="text-fg-muted">Délai d&apos;envoi</span>
              <select
                className={inputCls}
                value={input.shipDelay}
                onChange={(e) => set("shipDelay", e.target.value as ShipDelay)}
              >
                <option value="">Ne pas en parler</option>
                {(Object.keys(SHIP_LABELS) as Exclude<ShipDelay, "">[]).map((k) => (
                  <option key={k} value={k}>
                    J&apos;envoie {SHIP_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <Toggle checked={input.washed} onChange={(v) => set("washed", v)} label="Vêtements lavés avant l'envoi" />
            <Toggle checked={input.smokeFree} onChange={(v) => set("smokeFree", v)} label="Maison non-fumeur" />
            <Toggle checked={input.petFree} onChange={(v) => set("petFree", v)} label="Sans animaux" />
            <Toggle checked={input.bundles} onChange={(v) => set("bundles", v)} label="Achats en lot possibles" />
            <Toggle checked={input.offers} onChange={(v) => set("offers", v)} label="J'étudie les offres raisonnables" />
            <Toggle checked={input.questions} onChange={(v) => set("questions", v)} label="Inviter à poser des questions par la messagerie Vinted" />
          </fieldset>
          <Segmented
            label="Ton de la bio"
            value={input.tone}
            onChange={(v) => set("tone", v)}
            options={[
              { value: "sobre", label: "Sobre" },
              { value: "chaleureux", label: "Chaleureux" },
            ]}
          />
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Phrase à ajouter (facultatif)</span>
            <textarea className={clsx(inputCls, "h-20 py-2.5")} value={input.extra} maxLength={300} onChange={(e) => set("extra", e.target.value)} />
          </label>
        </div>

        <div className="grid content-start gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="flex items-center justify-between font-medium">
              Votre bio <span className="text-xs font-normal tabular-nums text-fg-subtle">{text.length} caractères</span>
            </span>
            <textarea
              className={clsx(inputCls, "h-72 py-3 leading-relaxed")}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setEdited(true);
                save({ input, text: e.target.value, edited: true });
              }}
            />
          </label>
          {edited && (
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw className="size-3.5" />}
              onClick={() => {
                const t = composeBio(input);
                setText(t);
                setEdited(false);
                save({ input, text: t, edited: false });
              }}
            >
              Recomposer à partir des réponses
            </Button>
          )}
          {warnings.length > 0 && (
            <ul className="grid gap-1.5 rounded-2xl border border-amber-200/20 bg-amber-200/[0.06] p-3 text-[13px] text-amber-50" aria-label="Points à corriger dans la bio">
              {warnings.map((w) => (
                <li key={w.rule} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {w.message}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs leading-relaxed text-fg-subtle">Enregistrée sur cet appareil. Gardez-la courte : quelques lignes suffisent.</p>
        </div>
      </div>
    </Dialog>
  );
}
