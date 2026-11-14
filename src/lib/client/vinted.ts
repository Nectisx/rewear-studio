"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { VintedSettings, VintedState } from "../vinted/types";
import { useStudio } from "./store";
import { storageInfo } from "./db";
import { setPrefs, usePrefs } from "./prefs";

/** État du moteur Vinted (stock sur le PC uniquement), rafraîchi régulièrement. */
export const useVinted = create<{ state: VintedState | null; error: string | null; busy: boolean }>(() => ({ state: null, error: null, busy: false }));

/** Les étapes changées par le moteur (publication, vente…) remplacent la copie du navigateur si elles sont plus récentes. */
function mergeStock(stock: VintedState["stock"]) {
  const articles = useStudio.getState().articles;
  let changed = false;
  const next = { ...articles };
  for (const [id, s] of Object.entries(stock)) {
    const a = articles[id];
    if (!a || (s.rev ?? 0) <= (a.stock?.rev ?? 0)) continue;
    next[id] = { ...a, stock: s };
    changed = true;
  }
  if (changed) useStudio.setState({ articles: next });
}

function apply(state: VintedState) {
  mergeStock(state.stock);
  // la marge minimale du plancher est un réglage du PC : il fait foi
  if (usePrefs.getState().minMargin !== state.settings.negotiation.minMargin) setPrefs({ minMargin: state.settings.negotiation.minMargin });
  useVinted.setState({ state, error: null });
}

async function readError(res: Response) {
  try {
    const j = (await res.json()) as { error?: { message?: string; code?: string } };
    return { message: j.error?.message ?? `Erreur ${res.status}`, code: j.error?.code ?? "http" };
  } catch {
    return { message: `Erreur ${res.status}`, code: "http" };
  }
}

export const vintedAvailable = () => storageInfo()?.mode === "pc";

export async function refreshVinted() {
  if (!vintedAvailable()) return;
  try {
    const res = await fetch("/api/vinted/state", { cache: "no-store" });
    if (!res.ok) {
      useVinted.setState({ error: (await readError(res)).message });
      return;
    }
    apply((await res.json()) as VintedState);
  } catch {
    useVinted.setState({ error: "Le PC ne répond pas." });
  }
}

export class VintedActionError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

export async function vintedAction(type: string, payload: Record<string, unknown> = {}) {
  useVinted.setState({ busy: true });
  try {
    const res = await fetch("/api/vinted/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, ...payload }) });
    if (!res.ok) {
      const e = await readError(res);
      throw new VintedActionError(e.message, e.code);
    }
    const state = (await res.json()) as VintedState & { reset?: number };
    apply(state);
    return state;
  } finally {
    useVinted.setState({ busy: false });
  }
}

/** Relier, délier ou mettre à jour le compte Vinted (depuis le PC). */
export async function vintedAccount(action: string, payload: Record<string, unknown> = {}) {
  useVinted.setState({ busy: true });
  try {
    const res = await fetch("/api/vinted/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
    if (!res.ok) {
      const e = await readError(res);
      throw new VintedActionError(e.message, e.code);
    }
    const state = (await res.json()) as VintedState;
    apply(state);
    return state;
  } finally {
    useVinted.setState({ busy: false });
  }
}

export async function saveVintedSettings(settings: VintedSettings) {
  const res = await fetch("/api/vinted/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
  if (!res.ok) throw new VintedActionError((await readError(res)).message, "settings");
  await refreshVinted();
}

/** Rafraîchit l'état tant que l'onglet est visible. */
export function useVintedPolling(enabled: boolean, everyMs = 10_000) {
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    const loop = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") await refreshVinted();
      if (alive) t = setTimeout(loop, everyMs);
    };
    void loop();
    return () => {
      alive = false;
      if (t) clearTimeout(t);
    };
  }, [enabled, everyMs]);
}
