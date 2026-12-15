"use client";

import { PAGES } from "@/lib/nav";
import { PresetsCard } from "../presets";
import { BioCard } from "../dashboard/bio-card";
import { PageBody, PageHeader } from "../shell/app-shell";
import { SettingsNav } from "../shell/sub-nav";
import { DEFAULT_SHIPPING, setPrefs, usePrefs } from "@/lib/client/prefs";
import { useStudio } from "@/lib/client/store";

/** Réglages › Annonces : préréglages de photos et bio de profil (déplacés depuis l'accueil). */
export function ListingSettings() {
  return (
    <PageBody>
      <PageHeader title={PAGES["reglages-annonces"].label}>{PAGES["reglages-annonces"].subtitle}</PageHeader>
      <SettingsNav active="reglages-annonces" />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-6">
        <AutoFillCard />
        <PresetsCard />
        <BioCard />
      </div>
    </PageBody>
  );
}

/** Remplissage automatique par l'IA, format de description et recherche des mesures en ligne. */
function AutoFillCard() {
  const p = usePrefs();
  const caps = useStudio((s) => s.caps);
  const ai = !!caps?.analysis.available;
  const shipping = p.snippets.find((x) => x.id === DEFAULT_SHIPPING.id);
  const row = (id: string, checked: boolean, onChange: (v: boolean) => void, title: string, detail: string) => (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-xl px-1 py-2 hover:bg-white/[0.02]">
      <input id={id} type="checkbox" className="mt-1 size-4 accent-[var(--color-primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[13.5px] font-medium text-white">{title}</span>
        <span className="block text-[12.5px] text-fg-muted">{detail}</span>
      </span>
    </label>
  );
  return (
    <section className="card p-5 md:col-span-6" data-testid="autofill-card">
      <h2 className="font-display text-[17px] font-semibold text-white">Remplissage automatique</h2>
      <p className="mt-1 text-[13px] text-fg-muted">
        {ai
          ? `L'IA (${caps?.analysis.provider ?? "IA"}) regarde toutes les photos d'un article ensemble, lit l'étiquette et le logo, puis remplit la fiche.`
          : "Ajoutez une clé Gemini (gratuite, sur aistudio.google.com) dans Réglages › IA et services pour activer l'analyse des photos et la recherche des mesures."}
      </p>
      <div className="mt-3 grid gap-1">
        {row("pf-auto", p.autoConfirm, (v) => setPrefs({ autoConfirm: v }), "Remplir et valider la fiche avec l'analyse", "Marque, taille, couleur, matière, état approximatif et défauts visibles. Une lecture incertaine reste une proposition. Tout reste modifiable.")}
        {row("pf-measure", p.searchMeasures, (v) => setPrefs({ searchMeasures: v }), "Chercher les mesures sur internet", `Fiche du modèle sur le site de la marque, sinon son guide des tailles, à la taille de l'article. Une seule recherche par article${caps?.analysis.provider?.startsWith("Gemini") ? ", gratuite avec Gemini" : ", environ 0,01 à 0,03 $ avec Claude"}.`)}
        {row("pf-style", p.descriptionStyle === "vinted", (v) => setPrefs({ descriptionStyle: v ? "vinted" : "classique" }), "Description au format Vinted", "Présentation courte avec les mots-clés recherchés, puis la taille et les mesures, puis votre phrase d'envoi.")}
        {row(
          "pf-ship",
          !!shipping?.auto,
          (v) => setPrefs({ snippets: shipping ? p.snippets.map((x) => (x.id === DEFAULT_SHIPPING.id ? { ...x, auto: v } : x)) : [...p.snippets, { ...DEFAULT_SHIPPING, auto: v }] }),
          `Terminer par « ${shipping?.text ?? DEFAULT_SHIPPING.text} »`,
          "Ajouté à la fin de chaque description. Le texte se modifie dans les blocs de description, sous l'annonce.",
        )}
      </div>
      <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-ink-900/70 p-4 font-sans text-[13px] leading-relaxed text-fg-muted" aria-label="Exemple de description">
        {`Jean droit Levi's 501 bleu brut, coupe regular.
Très bon état, pas de défaut constaté.
#jeandroit #levis #levis501 #denim #vintage

Taille : W32 L32
Mesures à plat :
- Tour de taille : 41 cm
- Longueur : 106 cm

${shipping?.text ?? DEFAULT_SHIPPING.text}`}
      </pre>
    </section>
  );
}

