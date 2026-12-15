"use client";

import { create } from "zustand";
import type { Rayon } from "../listing/category";

/** Bloc de texte réutilisable (conditions d'envoi, lots, entretien…), ajouté en un clic à une description. */
export interface Snippet {
  id: string;
  name: string;
  text: string;
  /** Ajouté tout seul à la fin de chaque description rédigée. */
  auto: boolean;
}

export const SNIPPET_MAX = 12;
export const SNIPPET_TEXT_MAX = 600;

/** Préférences d'annonce, gardées dans ce navigateur. */
export interface ListingPrefs {
  /** Blocs de description réutilisables. */
  snippets: Snippet[];
  /** Rayon par défaut des nouveaux articles (la plupart des vendeurs ont un rayon principal). */
  defaultRayon: Rayon | null;
  /** Marge minimale au-dessus du prix d'achat, en euros : le prix conseillé ne descend jamais en dessous. */
  minMargin: number;
  /** Photo express en série : un article par photo. */
  expressSeries: boolean;
  /** Description : « vinted » (présentation + mots-clés, taille et mesures, envoi) ou « classique ». */
  descriptionStyle: "vinted" | "classique";
  /** L'analyse remplit et valide marque, taille, couleur, état… (modifiables ensuite). */
  autoConfirm: boolean;
  /** Avant la rédaction, chercher les mesures du vêtement sur internet (≈ 0,01 à 0,03 $ par article). */
  searchMeasures: boolean;
}

/** Phrase de fin proposée par défaut, en bloc automatique. */
export const DEFAULT_SHIPPING: Snippet = { id: "sn_envoi", name: "Envoi", text: "Envoi rapide et soigné sous 24h", auto: true };

const KEY = "rewear-prefs-v1";
const DEFAULTS: ListingPrefs = { snippets: [DEFAULT_SHIPPING], defaultRayon: null, minMargin: 3, expressSeries: false, descriptionStyle: "vinted", autoConfirm: true, searchMeasures: true };

function cleanSnippets(v: unknown): Snippet[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Snippet => !!x && typeof x === "object" && typeof (x as Snippet).id === "string" && typeof (x as Snippet).text === "string")
    .slice(0, SNIPPET_MAX)
    .map((x) => ({ id: x.id.slice(0, 40), name: String(x.name ?? "").slice(0, 40), text: x.text.slice(0, SNIPPET_TEXT_MAX), auto: !!x.auto }));
}

/** Ajoute des blocs à la fin d'une description, sans doublon. */
export function appendSnippets(text: string, snippets: Snippet[]): string {
  let out = text.trimEnd();
  for (const sn of snippets) {
    const t = sn.text.trim();
    if (!t || out.includes(t)) continue;
    out = out ? `${out}\n\n${t}` : t;
  }
  return out;
}

/** Les blocs « automatiques », pour la rédaction (lus hors React). */
export const autoSnippets = () => usePrefs.getState().snippets.filter((x) => x.auto && x.text.trim());

function load(): ListingPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ListingPrefs> & { shippingSeeded?: boolean };
      const snippets = cleanSnippets(p.snippets);
      // phrase d'envoi ajoutée une fois aux réglages existants (vous pouvez la modifier ou la retirer ensuite)
      if (!p.shippingSeeded && !snippets.some((x) => x.id === DEFAULT_SHIPPING.id) && snippets.length < SNIPPET_MAX) snippets.push(DEFAULT_SHIPPING);
      return {
        snippets,
        defaultRayon: p.defaultRayon === "Femmes" || p.defaultRayon === "Hommes" || p.defaultRayon === "Enfants" ? p.defaultRayon : null,
        minMargin: typeof p.minMargin === "number" && p.minMargin >= 0 && p.minMargin < 1000 ? p.minMargin : DEFAULTS.minMargin,
        expressSeries: p.expressSeries === true,
        descriptionStyle: p.descriptionStyle === "classique" ? "classique" : "vinted",
        autoConfirm: p.autoConfirm !== false,
        searchMeasures: p.searchMeasures !== false,
      };
    }
  } catch {
    // préférences illisibles : valeurs par défaut
  }
  return DEFAULTS;
}

export const usePrefs = create<ListingPrefs>(() => DEFAULTS);
let loaded = false;
export function initPrefs() {
  if (loaded) return;
  loaded = true;
  usePrefs.setState(load());
}

export function setPrefs(patch: Partial<ListingPrefs>) {
  usePrefs.setState(patch);
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...usePrefs.getState(), shippingSeeded: true }));
  } catch {
    // stockage indisponible : réglage gardé pour la session
  }
}
