"use client";

import { useEffect, useRef, useState } from "react";
import { addBulkFiles } from "./bulk";

/**
 * Récupère, sur le PC, les photos envoyées depuis le téléphone et les ajoute au lot d'import en masse.
 * Chaque photo est d'abord téléchargée, puis « réservée » sur le serveur (un seul onglet la prend),
 * ajoutée au lot, et enfin effacée de la boîte d'envoi.
 */

interface InboxItem {
  id: string;
  blobKey: string;
  fileName: string;
  size: number;
  mime: string;
  modifiedAt: number | null;
  createdAt: number;
  from: string;
}

const POLL_MS = 2500;

async function pullOnce(busy: Set<string>): Promise<number> {
  const res = await fetch("/api/inbox", { cache: "no-store" });
  if (!res.ok) return 0;
  const { items } = (await res.json()) as { items: InboxItem[] };
  const fresh = items.filter((i) => !busy.has(i.id));
  if (!fresh.length) return 0;
  fresh.forEach((i) => busy.add(i.id));
  const files: File[] = [];
  const keys: string[] = [];
  try {
    for (const item of fresh) {
      const r = await fetch(`/api/store/blob/${encodeURIComponent(item.blobKey)}`, { cache: "no-store" });
      if (!r.ok) continue;
      const blob = await r.blob();
      const claim = await fetch(`/api/inbox?id=${encodeURIComponent(item.id)}&garder=1`, { method: "DELETE" });
      const claimed = claim.ok && ((await claim.json()) as { claimed?: boolean }).claimed;
      if (!claimed) continue; // déjà prise par un autre onglet
      files.push(new File([blob], item.fileName, { type: item.mime || blob.type, lastModified: item.modifiedAt ?? item.createdAt }));
      keys.push(item.blobKey);
    }
    if (files.length) await addBulkFiles(files);
    // les photos sont maintenant dans le lot (copiées sous de nouvelles clés) : l'envoi brut n'est plus utile
    await Promise.all(keys.map((k) => fetch(`/api/store/blob/${encodeURIComponent(k)}`, { method: "DELETE" }).catch(() => undefined)));
  } finally {
    fresh.forEach((i) => busy.delete(i.id));
  }
  return files.length;
}

/** Tant que « enabled » est vrai et que l'onglet est visible, vérifie la boîte d'envoi toutes les 2,5 s. */
export function useInboxPull(enabled: boolean) {
  const [received, setReceived] = useState(0);
  const busy = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") {
        try {
          const n = await pullOnce(busy.current);
          if (n && alive) setReceived((r) => r + n);
        } catch {
          // PC momentanément injoignable : nouvel essai au prochain passage
        }
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [enabled]);

  return received;
}
