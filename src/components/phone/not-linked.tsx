"use client";

import { useSearchParams } from "next/navigation";
import { QrCode } from "lucide-react";
import { Notice } from "../ui/primitives";

const ERRORS: Record<string, string> = {
  code: "Ce QR code a expiré ou a déjà servi. Affichez-en un nouveau sur le PC.",
  essais: "Trop d'essais depuis cet appareil. Patientez 10 minutes.",
  serveur: "L'app du PC n'accepte pas d'appareil pour le moment (lancez-la avec « npm run start »).",
};

/** Affiché aux appareils du réseau qui ne sont pas encore reliés au PC. */
export function NotLinked() {
  const err = useSearchParams().get("erreur");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <span className="grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.05]">
        <QrCode className="size-6" aria-hidden />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">Relier cet appareil au PC</h1>
      {err && ERRORS[err] && <Notice tone="warn" className="mt-4" title={ERRORS[err]} />}
      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
        REWEAR STUDIO tourne sur votre PC et garde votre stock chez vous. Pour y accéder depuis ce téléphone :
      </p>
      <ol className="mt-4 grid list-decimal gap-2 pl-5 text-sm leading-relaxed">
        <li>Sur le PC, ouvrez REWEAR STUDIO puis « Import en masse ».</li>
        <li>Cliquez sur « Depuis mon téléphone » : un QR code s&apos;affiche.</li>
        <li>Scannez-le avec l&apos;appareil photo de ce téléphone (même Wi-Fi que le PC).</li>
      </ol>
      <p className="mt-6 text-xs text-fg-subtle">Chaque QR code sert une seule fois et expire au bout de 10 minutes. Vous pouvez retirer un appareil à tout moment depuis le PC.</p>
    </main>
  );
}
