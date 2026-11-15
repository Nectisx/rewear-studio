"use client";

import { useEffect, useState } from "react";
import { Dialog } from "../ui/primitives";

const GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: "Partout",
    keys: [
      ["Ctrl + K", "Chercher un article ou aller à une page"],
      ["?", "Afficher cette aide"],
      ["Échap", "Fermer une fenêtre"],
    ],
  },
  {
    title: "Fiche d'un article",
    keys: [
      ["J ou →", "Article suivant de la liste"],
      ["K ou ←", "Article précédent"],
    ],
  },
  {
    title: "Revue rapide",
    keys: [
      ["Entrée", "Valider la valeur"],
      ["↓ / ↑", "Passer / revenir"],
      ["1 à 5", "Choisir l'état (Neuf avec étiquette … Satisfaisant)"],
      ["Échap", "Quitter la revue"],
    ],
  },
  {
    title: "Panneau de l'extension sur vinted.fr",
    keys: [["Échap", "Replier le panneau"]],
  },
];

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

/** La touche « ? » ouvre la liste des raccourcis clavier (hors saisie). */
export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("[role=dialog],[role=alertdialog]")) return;
      e.preventDefault();
      setOpen(true);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("rewear:shortcuts", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("rewear:shortcuts", onOpen);
    };
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Raccourcis clavier">
      <div className="grid gap-4" data-testid="shortcuts">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-1.5 text-[12px] font-medium uppercase tracking-wide text-fg-subtle">{g.title}</h3>
            <dl className="grid gap-1">
              {g.keys.map(([k, what]) => (
                <div key={k + what} className="flex items-baseline justify-between gap-4 text-[13px]">
                  <dt>
                    <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[12px]">{k}</kbd>
                  </dt>
                  <dd className="text-right text-fg-muted">{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
