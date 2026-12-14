"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CATEGORIES_DEPENSE, type Depense } from "@/lib/compta";
import { setComptaPrefs, useComptaPrefs } from "@/lib/client/compta-prefs";
import { euros, parseEuros } from "@/lib/stock";
import { Button } from "../ui/button";
import { Panel } from "../shell/app-shell";

const input = "focus-ring h-10 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Dépenses hors marchandise : ajout en une ligne, liste de l'année, suppression. */
export function DepensesPanel({ year }: { year: number }) {
  const depenses = useComptaPrefs((s) => s.depenses);
  const [date, setDate] = useState(today);
  const [categorie, setCategorie] = useState<string>(CATEGORIES_DEPENSE[0]);
  const [libelle, setLibelle] = useState("");
  const [montant, setMontant] = useState("");
  const amount = parseEuros(montant);
  const valid = amount !== null && !Number.isNaN(amount) && amount > 0 && !!date;
  const list = depenses.filter((d) => new Date(d.date).getFullYear() === year).sort((a, b) => b.date - a.date);
  const total = list.reduce((t, d) => t + d.montant, 0);

  const add = () => {
    if (!valid) return;
    const [y, m, d] = date.split("-").map(Number);
    const item: Depense = { id: `dep_${Date.now().toString(36)}`, date: new Date(y, m - 1, d, 12).getTime(), categorie, libelle: libelle.trim().slice(0, 120), montant: Math.round(amount * 100) / 100 };
    setComptaPrefs({ depenses: [...depenses, item] });
    setLibelle("");
    setMontant("");
  };

  return (
    <Panel title={`Dépenses ${year}`} subtitle="Emballages, envois, frais… : déduites du bénéfice réel (pas de l'Urssaf)" id="depenses" testId="compta-depenses">
      <form
        className="grid gap-2 sm:grid-cols-[9.5rem_9rem_minmax(0,1fr)_7rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} aria-label="Date" />
        <select value={categorie} onChange={(e) => setCategorie(e.target.value)} className={`${input} bg-ink-900`} aria-label="Catégorie">
          {CATEGORIES_DEPENSE.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="ex. 50 enveloppes" className={input} aria-label="Libellé" />
        <input value={montant} onChange={(e) => setMontant(e.target.value)} inputMode="decimal" placeholder="€" className={`${input} tabular-nums`} aria-label="Montant en euros" data-testid="depense-montant" />
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />} disabledReason={valid ? null : "Indiquez une date et un montant."}>
          Ajouter
        </Button>
      </form>
      {list.length ? (
        <ul className="mt-3 grid gap-1" data-testid="depenses-list">
          {list.slice(0, 50).map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-[13px] hover:bg-white/[0.03]">
              <span className="w-24 shrink-0 tabular-nums text-fg-subtle">{new Date(d.date).toLocaleDateString("fr-FR")}</span>
              <span className="w-28 shrink-0 text-fg-muted">{d.categorie}</span>
              <span className="min-w-0 flex-1 truncate">{d.libelle || "—"}</span>
              <span className="shrink-0 tabular-nums">{euros(d.montant)}</span>
              <button
                type="button"
                onClick={() => setComptaPrefs({ depenses: depenses.filter((x) => x.id !== d.id) })}
                className="focus-ring grid size-8 shrink-0 place-items-center rounded-md text-fg-subtle hover:bg-white/[0.06] hover:text-fg"
                aria-label={`Supprimer la dépense ${d.libelle || d.categorie}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
          <li className="flex justify-end gap-3 border-t border-white/[0.06] px-2 pt-2 text-[13px]">
            <span className="text-fg-subtle">Total {year}</span>
            <span className="tabular-nums font-medium">{euros(total)}</span>
          </li>
        </ul>
      ) : (
        <p className="mt-3 text-[13px] text-fg-subtle">Aucune dépense en {year}.</p>
      )}
    </Panel>
  );
}
