"use client";

import { PAGES } from "@/lib/nav";
import { PresetsCard } from "../presets";
import { BioCard } from "../dashboard/bio-card";
import { PageBody, PageHeader } from "../shell/app-shell";
import { SettingsNav } from "../shell/sub-nav";

/** Réglages › Annonces : préréglages de photos et bio de profil (déplacés depuis l'accueil). */
export function ListingSettings() {
  return (
    <PageBody>
      <PageHeader title={PAGES["reglages-annonces"].label}>{PAGES["reglages-annonces"].subtitle}</PageHeader>
      <SettingsNav active="reglages-annonces" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-6">
        <PresetsCard />
        <BioCard />
      </div>
    </PageBody>
  );
}
