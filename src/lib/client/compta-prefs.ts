"use client";

import { create } from "zustand";
import { DEFAULT_COMPTA, type ComptaSettings } from "../compta";
import { DEFAULT_LABEL_OPTIONS, LABEL_SIZES, type LabelOptions } from "../label-crop";

/** Réglages de la comptabilité, des bordereaux et de la prolongation du délai d'envoi, gardés dans ce navigateur. */
export interface ComptaPrefs {
  compta: ComptaSettings;
  /** En-tête des registres. */
  entreprise: { nom: string; siret: string; adresse: string };
  labels: LabelOptions;
  /** Message envoyé à l'acheteur avec la demande de prolongation. */
  extensionMessage: string;
  extensionDays: number;
  /** Prolongations demandées, par commande (date de la demande). */
  extensions: Record<string, number>;
}

export const DEFAULT_EXTENSION_MESSAGE =
  "Bonjour {pseudo}, merci pour ta commande ! Je te demande quelques jours de plus pour préparer l'envoi de « {article} » : il partira au plus vite. Merci pour ta compréhension !";

const KEY = "rewear-compta-v1";
const DEFAULTS: ComptaPrefs = {
  compta: DEFAULT_COMPTA,
  entreprise: { nom: "", siret: "", adresse: "" },
  labels: DEFAULT_LABEL_OPTIONS,
  extensionMessage: DEFAULT_EXTENSION_MESSAGE,
  extensionDays: 5,
  extensions: {},
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function load(): ComptaPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw) as Partial<ComptaPrefs>;
    const c = (p.compta ?? {}) as Partial<ComptaSettings>;
    const l = (p.labels ?? {}) as Partial<LabelOptions>;
    const e = (p.entreprise ?? {}) as Partial<ComptaPrefs["entreprise"]>;
    return {
      compta: {
        periodicite: c.periodicite === "trimestrielle" ? "trimestrielle" : "mensuelle",
        creation: typeof c.creation === "number" ? c.creation : null,
        acre: !!c.acre,
        versementLiberatoire: !!c.versementLiberatoire,
      },
      entreprise: { nom: str(e.nom, 80), siret: str(e.siret, 20), adresse: str(e.adresse, 160) },
      labels: {
        zone: (["auto", "page", "haut", "bas", "gauche", "droite"] as const).includes(l.zone as never) ? (l.zone as LabelOptions["zone"]) : "auto",
        size: l.size && l.size in LABEL_SIZES ? l.size : "100x150",
        rotation: ([0, 90, 270] as const).includes(l.rotation as never) ? (l.rotation as LabelOptions["rotation"]) : "auto",
        margin: typeof l.margin === "number" && l.margin >= 0 && l.margin <= 10 ? l.margin : 2,
      },
      extensionMessage: str(p.extensionMessage, 400) || DEFAULT_EXTENSION_MESSAGE,
      extensionDays: typeof p.extensionDays === "number" && p.extensionDays >= 1 && p.extensionDays <= 10 ? Math.round(p.extensionDays) : 5,
      extensions: p.extensions && typeof p.extensions === "object" ? Object.fromEntries(Object.entries(p.extensions).filter(([, v]) => typeof v === "number").slice(-500)) : {},
    };
  } catch {
    return DEFAULTS;
  }
}

export const useComptaPrefs = create<ComptaPrefs>(() => DEFAULTS);
let loaded = false;
export function initComptaPrefs() {
  if (loaded) return;
  loaded = true;
  useComptaPrefs.setState(load());
}

export function setComptaPrefs(patch: Partial<ComptaPrefs>) {
  useComptaPrefs.setState(patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(useComptaPrefs.getState()));
  } catch {
    // stockage indisponible : réglage gardé pour la session
  }
}

/** Remplit le message de prolongation. */
export function fillExtensionMessage(template: string, v: { pseudo: string; article: string; jours: number }) {
  return template.replaceAll("{pseudo}", v.pseudo).replaceAll("{article}", v.article).replaceAll("{jours}", String(v.jours));
}
