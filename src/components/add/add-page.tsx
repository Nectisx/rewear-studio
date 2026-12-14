"use client";

import { useRef, useState } from "react";
import { setPrefs, usePrefs } from "@/lib/client/prefs";
import Link from "next/link";
import { ArrowRight, Camera, FolderOpen, Images, Layers, Lock, Plus, Smartphone, Upload, Zap } from "lucide-react";
import { useStudio } from "@/lib/client/store";
import { PAGES } from "@/lib/nav";
import { Button } from "../ui/button";
import { DropZone, PhotoInputs, type PhotoInputsHandle } from "../photo-inputs";
import { PhoneLinkDialog } from "../phone-link";
import { PageBody, PageHeader } from "../shell/app-shell";
import { useStartWithFiles } from "./use-start";

/** Ajouter des articles : un seul (jusqu'à 20 photos), tout un dossier (import en masse), ou depuis le téléphone. */
export function AddPage() {
  const storage = useStudio((s) => s.storage);
  const { start, empty } = useStartWithFiles();
  const caps = useStudio((s) => s.caps);
  const inputs = useRef<PhotoInputsHandle>(null);
  /** Le prochain choix de fichiers vient-il de la carte « Photo express » ? */
  const express = useRef(false);
  const perPhoto = usePrefs((s) => s.expressSeries);
  const togglePerPhoto = (v: boolean) => setPrefs({ expressSeries: v });
  const [phoneOpen, setPhoneOpen] = useState(false);
  const phoneOk = storage?.mode === "pc" && storage.local;
  const open = (kind: "gallery" | "camera", isExpress: boolean) => {
    express.current = isExpress;
    if (kind === "camera") inputs.current?.openCamera();
    else inputs.current?.openGallery();
  };
  const paid = !!caps?.retouch.paid;
  const privacy = !caps
    ? null
    : paid
      ? "Le détourage actif est un service en ligne payant : la retouche démarre seulement quand vous cliquez sur « Retoucher », coût affiché avant."
      : caps.retouch.provider === "local"
        ? "Votre photo reste privée : le détourage tourne sur ce PC, rien n'est envoyé ailleurs."
        : "Votre photo reste privée : détourage simulé sur cet appareil (installez le modèle local avec « npm run model » pour un vrai détourage gratuit).";
  return (
    <PageBody>
      <PageHeader title={PAGES.ajouter.label}>{PAGES.ajouter.subtitle}</PageHeader>
      <PhotoInputs
        ref={inputs}
        onFiles={(files, opts) => {
          const isExpress = express.current;
          express.current = false;
          start(files, { ...opts, express: isExpress, perPhoto: isExpress && perPhoto });
        }}
      />
      <DropZone
        onFiles={(files, o) => start(files, { ...o, express: !o?.folder, perPhoto })}
        label="Déposer une photo pour la transformer en photo de studio"
        className="card mb-4 flex flex-col gap-4 border-primary/30 bg-primary/[0.04] p-5 transition-colors sm:flex-row sm:items-center"
        activeClassName="!border-primary/70 bg-primary/[0.08]"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/20 text-primary" aria-hidden>
          <Zap className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-white">Photo express</h2>
          <p className="mt-1 text-[13px] text-fg-muted">
            Prenez l&apos;article tel qu&apos;il est, posé sur le lit ou au sol : fond remplacé, lumière et cadrage corrigés, format Vinted, sans studio ni éclairage. Couleur, coupe, défauts
            et logo restent ceux de la photo. Une note sur 10 dit ce qu&apos;il reste à corriger.
          </p>
          <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-[12.5px] text-fg-muted">
            <input type="checkbox" checked={perPhoto} onChange={(e) => togglePerPhoto(e.target.checked)} className="size-4 accent-[var(--color-primary)]" data-testid="express-series" />
            En série : plusieurs photos = un article par photo (30 au plus)
          </label>
          {privacy && (
            <p className="mt-2 inline-flex items-start gap-1.5 text-[12px] text-fg-subtle">
              <Lock className="mt-0.5 size-3 shrink-0" aria-hidden /> {privacy}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="primary" icon={<Camera className="size-4" />} onClick={() => open("camera", true)} className="sm:hidden">
            Prendre une photo
          </Button>
          <Button variant="primary" icon={<Images className="size-4" />} onClick={() => open("gallery", true)} className="max-sm:hidden">
            Choisir une photo
          </Button>
          <Button icon={<Images className="size-4" />} onClick={() => open("gallery", true)} className="sm:hidden">
            Galerie
          </Button>
        </div>
      </DropZone>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <DropZone
          onFiles={start}
          label="Déposer des photos pour créer un article"
          className="card flex flex-col p-5 transition-colors lg:col-span-2"
          activeClassName="!border-primary/60 bg-primary/[0.05]"
        >
          <h2 className="text-[15px] font-semibold text-white">Un article</h2>
          <p className="mt-1 text-[13px] text-fg-muted">Face, dos, logo, étiquette, défauts : jusqu&apos;à 20 photos d&apos;un même vêtement.</p>
          <div className="mt-4 hidden min-h-36 flex-1 place-items-center rounded-lg border border-dashed border-white/15 bg-black/15 px-6 py-6 text-center sm:grid">
            <div>
              <Upload className="mx-auto size-6 text-primary" aria-hidden />
              <p className="mt-2 text-sm font-medium">Glissez les photos ici</p>
              <p className="mt-1 text-xs text-fg-muted">JPEG, PNG, WebP ou HEIC · 25 Mo max par photo · un dossier part en import en masse</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={<Images className="size-4" />} onClick={() => open("gallery", false)}>
              Choisir des photos
            </Button>
            <Button className="sm:hidden" icon={<Camera className="size-4" />} onClick={() => open("camera", false)}>
              Prendre une photo
            </Button>
            <Button variant="ghost" icon={<Plus className="size-4" />} onClick={empty}>
              Article vide
            </Button>
          </div>
        </DropZone>

        <div className="grid content-start gap-4">
          <Link href="/ajouter/lot" className="focus-ring card group flex items-start gap-3 p-5 transition-colors hover:border-white/20 hover:bg-white/[0.02]" data-testid="add-bulk">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary" aria-hidden>
              <Layers className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 text-[15px] font-semibold text-white">
                Import en masse <ArrowRight className="size-4 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
              </span>
              <span className="mt-1 block text-[13px] text-fg-muted">Un dossier entier ou toute une séance : photos rangées par heure et regroupées par vêtement, à vérifier avant création.</span>
              <span className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-primary">
                <FolderOpen className="size-3.5" aria-hidden /> Choisir un dossier
              </span>
            </span>
          </Link>
          <div className="card flex items-start gap-3 p-5" data-testid="add-phone">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sky-400/15 text-sky-300" aria-hidden>
              <Smartphone className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-white">Depuis mon téléphone</h2>
              <p className="mt-1 text-[13px] text-fg-muted">
                {phoneOk ? "Scannez un QR code avec le téléphone, sur le même Wi-Fi : ses photos arrivent dans l'import en masse." : "Disponible quand l'app tourne sur ce PC avec « npm run start »."}
              </p>
              {phoneOk && (
                <Button size="sm" className="mt-3" icon={<Smartphone className="size-3.5" />} onClick={() => setPhoneOpen(true)}>
                  Relier mon téléphone
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
      {phoneOk && <PhoneLinkDialog open={phoneOpen} onOpenChange={setPhoneOpen} />}
    </PageBody>
  );
}
