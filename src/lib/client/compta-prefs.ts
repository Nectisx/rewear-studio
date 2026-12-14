"use client";

import { create } from "zustand";
import { DEFAULT_COMPTA, type ComptaSettings, type Depense } from "../compta";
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
  /** Jours ouvrés obtenus, par commande. */
  extensionDaysByOrder: Record<string, number>;
  depenses: Depense[];
  /** Articles à supprimer du stock dès que l'extension a retiré leur annonce sur Vinted. */
  deleteAfterRetire: string[];
  /** Objectif de chiffre d'affaires par mois (null : aucun). */
  objectifMensuel: number | null;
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
  extensionDaysByOrder: {},
  depenses: [],
  deleteAfterRetire: [],
  objectifMensuel: null,
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function parse(raw: unknown): ComptaPrefs {
  try {
    if (!raw || typeof raw !== "object") return DEFAULTS;
    const p = raw as Partial<ComptaPrefs>;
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
      depenses: Array.isArray(p.depenses)
        ? p.depenses
            .filter((d): d is Depense => !!d && typeof d === "object" && typeof d.id === "string" && typeof d.date === "number" && typeof d.montant === "number")
            .slice(-2000)
            .map((d) => ({ id: d.id.slice(0, 40), date: d.date, libelle: str(d.libelle, 120), categorie: str(d.categorie, 40) || "Autre", montant: Math.round(d.montant * 100) / 100 }))
        : [],
      deleteAfterRetire: Array.isArray(p.deleteAfterRetire) ? p.deleteAfterRetire.filter((x): x is string => typeof x === "string").slice(0, 200) : [],
      objectifMensuel: typeof p.objectifMensuel === "number" && p.objectifMensuel > 0 && p.objectifMensuel < 1e7 ? p.objectifMensuel : null,
      extensionDaysByOrder:
        p.extensionDaysByOrder && typeof p.extensionDaysByOrder === "object"
          ? Object.fromEntries(Object.entries(p.extensionDaysByOrder).filter(([, v]) => typeof v === "number" && v >= 0 && v <= 10).slice(-500))
          : {},
    };
  } catch {
    return DEFAULTS;
  }
}

function loadLocal(): ComptaPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parse(JSON.parse(raw)) : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

const SERVER = "/api/store/prefs?k=compta";

/**
 * Copie de référence : le stock du PC (sauvegardé avec lui, partagé entre navigateurs et téléphones reliés).
 * Le navigateur garde une copie pour l'affichage immédiat, et sert seul si le stockage sur le PC est coupé.
 */
async function loadServer() {
  try {
    const r = await fetch(SERVER, { cache: "no-store" });
    if (!r.ok) return;
    const { value } = (await r.json()) as { value: unknown };
    if (value) {
      const next = parse(value);
      useComptaPrefs.setState(next);
      writeLocal();
    } else if (localStorage.getItem(KEY)) {
      // premier lancement avec cette version : les réglages du navigateur partent sur le PC
      void saveServer();
    }
  } catch {
    // PC injoignable : copie du navigateur
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
function saveServer() {
  return fetch(SERVER, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(useComptaPrefs.getState()) }).catch(() => undefined);
}
function writeLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify(useComptaPrefs.getState()));
  } catch {
    // stockage indisponible : réglage gardé pour la session
  }
}

export const useComptaPrefs = create<ComptaPrefs>(() => DEFAULTS);
let loaded = false;
export function initComptaPrefs() {
  if (loaded) return;
  loaded = true;
  useComptaPrefs.setState(loadLocal());
  void loadServer();
}

export function setComptaPrefs(patch: Partial<ComptaPrefs>) {
  useComptaPrefs.setState(patch);
  writeLocal();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void saveServer(), 400);
}

/** Remplit le message de prolongation. */
export function fillExtensionMessage(template: string, v: { pseudo: string; article: string; jours: number }) {
  return template.replaceAll("{pseudo}", v.pseudo).replaceAll("{article}", v.article).replaceAll("{jours}", String(v.jours));
}
