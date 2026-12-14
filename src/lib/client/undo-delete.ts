"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { deleteArticle } from "./actions";

/** Délai pendant lequel une suppression peut être annulée, avant l'effacement réel des photos et des textes. */
const UNDO_MS = 10_000;

// articles en attente de suppression : masqués tout de suite, effacés au bout de UNDO_MS
const pending = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();
// la liste est aussi gardée dans le navigateur : une page rechargée pendant le délai termine la suppression
const KEY = "rewear-pending-deletes";
const save = () => {
  try {
    if (pending.size) localStorage.setItem(KEY, JSON.stringify([...pending]));
    else localStorage.removeItem(KEY);
  } catch {
    // stockage du navigateur indisponible : la suppression ne survit pas à un rechargement
  }
};
const emit = () => {
  snapshot = new Set(pending);
  save();
  for (const l of listeners) l();
};

/**
 * Suppressions laissées en attente par une page rechargée ou fermée avant la fin des 10 secondes : vous ne les
 * avez pas annulées, elles sont donc faites maintenant. À appeler une fois le stock chargé.
 */
export async function resumePendingDeletes(exists: (id: string) => boolean) {
  let ids: string[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    ids = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    ids = [];
  }
  const todo = ids.filter((id) => exists(id) && !pending.has(id));
  try {
    localStorage.removeItem(KEY);
  } catch {
    // rien à nettoyer
  }
  if (!todo.length) return 0;
  await Promise.all(todo.map((id) => deleteArticle(id)));
  toast.success(`${todo.length} article${todo.length > 1 ? "s" : ""} supprimé${todo.length > 1 ? "s" : ""}`, { description: "Suppression terminée après le rechargement de la page." });
  return todo.length;
}

/** Articles masqués parce qu'une suppression est en attente (le message « Annuler » est encore affiché). */
export function usePendingDeletes(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => snapshot,
  );
}

/**
 * Supprime des articles avec un message « Annuler » pendant 10 secondes.
 * Si la page est rechargée ou fermée avant la fin du délai, la suppression est terminée à la prochaine ouverture.
 */
export function deleteWithUndo(ids: string[], label: string) {
  const batch = ids.filter((id) => !pending.has(id));
  if (!batch.length) return;
  for (const id of batch) pending.add(id);
  emit();
  let cancelled = false;
  const timer = window.setTimeout(() => {
    if (cancelled) return;
    void Promise.all(batch.map((id) => deleteArticle(id))).finally(() => {
      for (const id of batch) pending.delete(id);
      emit();
    });
  }, UNDO_MS);
  toast.success(label, {
    description: "Effacement définitif dans 10 secondes.",
    duration: UNDO_MS,
    action: {
      label: "Annuler",
      onClick: () => {
        cancelled = true;
        window.clearTimeout(timer);
        for (const id of batch) pending.delete(id);
        emit();
        toast.message("Suppression annulée.");
      },
    },
  });
}
