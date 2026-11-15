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
const emit = () => {
  snapshot = new Set(pending);
  for (const l of listeners) l();
};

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
 * Si l'onglet est fermé avant la fin du délai, rien n'est effacé : l'article reste (côté prudent).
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
