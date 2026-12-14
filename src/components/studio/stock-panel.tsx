"use client";

import { useId, useState } from "react";
import clsx from "clsx";
import { Check, Globe, HandCoins, Package, RotateCcw, Truck } from "lucide-react";
import { toast } from "sonner";
import type { Article } from "@/lib/types";
import { ageInfo, euros, lifecycleOf, marginOf, parseEuros, stockOf } from "@/lib/stock";
import { knownLocations, refTaken, setStage, updateStock } from "@/lib/client/stock-actions";
import { formatDate } from "@/lib/client/util";
import { Button } from "../ui/button";
import { Dialog } from "../ui/primitives";
import { LifecycleBadge } from "../ui/badges";
import { CommitField, inputCls } from "../ui/commit-field";

const STEPS = [
  { id: "atelier", label: "Préparation", icon: Package },
  { id: "en_ligne", label: "En ligne", icon: Globe },
  { id: "vendu", label: "Vendu", icon: HandCoins },
  { id: "expedie", label: "Expédié", icon: Truck },
] as const;

const euroCheck = (v: string) => (Number.isNaN(parseEuros(v)) ? "Montant illisible (ex. 12,50)." : null);
const countCheck = (v: string) => (v.trim() && !/^\d{1,7}$/.test(v.trim()) ? "Nombre entier attendu." : null);
const toCount = (v: string) => (v.trim() ? Number(v.trim()) : null);
const toInput = (t: number | null | undefined) => {
  if (!t) return "";
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fromInput = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d, 12).getTime() : null;
};

/** Date facultative pour la comptabilité ; vide = valeur par défaut indiquée. */
function DateField({ label, value, hint, onChange, testId }: { label: string; value: number | null | undefined; hint: string; onChange: (t: number | null) => void; testId?: string }) {
  return (
    <label className="grid gap-1 text-[13px]">
      <span className="text-xs text-fg-muted">{label}</span>
      <input type="date" value={toInput(value)} onChange={(e) => onChange(fromInput(e.target.value))} className={inputCls} data-testid={testId} />
      {!value && <span className="text-[11px] text-fg-subtle">{hint}</span>}
    </label>
  );
}

export function StockPanel({ article }: { article: Article }) {
  const s = stockOf(article);
  const life = lifecycleOf(article);
  const age = ageInfo(article);
  const margin = marginOf(s);
  const [sellOpen, setSellOpen] = useState(false);
  const [salePrice, setSalePrice] = useState("");
  const listId = useId();
  const locations = knownLocations();
  const current = STEPS.findIndex((x) => x.id === s.stage);
  const dates = [null, s.listedAt, s.soldAt, s.shippedAt];

  const sell = () => {
    const p = parseEuros(salePrice);
    if (Number.isNaN(p)) return;
    setStage(article.id, "vendu", { salePrice: p });
    setSellOpen(false);
    toast.success("Article marqué vendu.", { description: p !== null ? `Vendu ${euros(p)}.` : undefined });
  };

  return (
    <section aria-labelledby="stock-title" className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="stock-title" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
          Stock et vente
        </h2>
        <LifecycleBadge value={life} className="h-5 px-2 text-[10.5px]" />
      </div>

      <ol className="grid grid-cols-4 gap-1" aria-label="Étapes de vente">
        {STEPS.map((st, i) => {
          const done = i < current;
          const here = i === current;
          return (
            <li key={st.id} aria-current={here ? "step" : undefined} className="grid justify-items-center gap-1 text-center">
              <span
                className={clsx(
                  "grid size-7 place-items-center rounded-full border",
                  here ? "border-primary bg-primary text-primary-fg" : done ? "border-emerald-300/40 bg-emerald-300/15 text-emerald-100" : "border-white/10 text-fg-subtle",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <st.icon className="size-3.5" aria-hidden />}
              </span>
              <span className={clsx("text-[11px] leading-tight", here ? "text-fg" : "text-fg-subtle")}>{st.label}</span>
              {dates[i] ? <span className="text-[10px] leading-tight text-fg-subtle">{formatDate(dates[i]!)}</span> : null}
            </li>
          );
        })}
      </ol>

      <p className="text-xs text-fg-muted" data-testid="stock-age">
        {s.ref} · {age.label}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <CommitField
          label="Référence"
          value={s.ref}
          testId="stock-ref"
          validate={(v) => (!v.trim() ? "Référence obligatoire." : refTaken(article.id, v) ? "Déjà utilisée par un autre article." : null)}
          onCommit={(v) => updateStock(article.id, { ref: v.trim() })}
        />
        <CommitField
          label="Prix d'achat"
          value={s.purchasePrice === null ? "" : String(s.purchasePrice).replace(".", ",")}
          placeholder="—"
          inputMode="decimal"
          suffix="€"
          testId="stock-purchase"
          validate={euroCheck}
          onCommit={(v) => updateStock(article.id, { purchasePrice: parseEuros(v) })}
        />
        {s.purchasePrice !== null && (
          <div className="col-span-2">
            <DateField label="Acheté le" value={s.purchasedAt} hint="Vide : date d'entrée en stock." onChange={(t) => updateStock(article.id, { purchasedAt: t })} testId="stock-purchased-at" />
          </div>
        )}
        <div className="col-span-2">
          <CommitField
            label="Emplacement"
            value={s.location}
            placeholder="Bac A, carton 3, portant…"
            list={listId}
            testId="stock-location"
            onCommit={(v) => updateStock(article.id, { location: v.trim() })}
          />
          <datalist id={listId}>
            {locations.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
      </div>

      {s.stage === "en_ligne" && (
        <div className="grid grid-cols-2 gap-3">
          <CommitField label="Vues" value={s.views === null ? "" : String(s.views)} placeholder="—" inputMode="numeric" testId="stock-views" validate={countCheck} onCommit={(v) => updateStock(article.id, { views: toCount(v) })} />
          <CommitField label="Favoris" value={s.favorites === null ? "" : String(s.favorites)} placeholder="—" inputMode="numeric" testId="stock-favorites" validate={countCheck} onCommit={(v) => updateStock(article.id, { favorites: toCount(v) })} />
        </div>
      )}

      {(s.stage === "vendu" || s.stage === "expedie") && (
        <dl className="grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-sm">
          <div>
            <dt className="text-[11px] text-fg-subtle">Prix de vente</dt>
            <dd className="mt-0.5 tabular-nums">{euros(s.salePrice)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-fg-subtle">Marge brute</dt>
            <dd className={clsx("mt-0.5 tabular-nums", margin !== null && margin < 0 && "text-amber-200")} data-testid="stock-margin">
              {margin === null ? (s.purchasePrice === null ? "prix d'achat ?" : "—") : euros(margin)}
            </dd>
          </div>
          <div className="col-span-2">
            <DateField label="Payé le (porte-monnaie Vinted)" value={s.paidAt} hint="Vide : date de vente. Sert de date d'encaissement en compta." onChange={(t) => updateStock(article.id, { paidAt: t })} testId="stock-paid-at" />
          </div>
        </dl>
      )}

      <div className="flex flex-wrap gap-2">
        {s.stage === "atelier" && (
          <Button
            variant={life === "pret" ? "primary" : "secondary"}
            icon={<Globe className="size-4" />}
            onClick={() => {
              setStage(article.id, "en_ligne");
              toast.success("Article marqué en ligne.", { description: "Pensez à noter vues et favoris de temps en temps." });
            }}
          >
            Marquer en ligne
          </Button>
        )}
        {s.stage === "en_ligne" && (
          <>
            <Button variant="primary" icon={<HandCoins className="size-4" />} onClick={() => (setSalePrice(""), setSellOpen(true))}>
              Marquer vendu
            </Button>
            <Button variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setStage(article.id, "atelier")}>
              Retirer de la vente
            </Button>
          </>
        )}
        {s.stage === "vendu" && (
          <>
            <Button variant="primary" icon={<Truck className="size-4" />} onClick={() => setStage(article.id, "expedie")}>
              Marquer expédié
            </Button>
            <Button variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setStage(article.id, "en_ligne")}>
              Annuler la vente
            </Button>
          </>
        )}
        {s.stage === "expedie" && (
          <Button variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setStage(article.id, "vendu")}>
            Annuler l&apos;expédition
          </Button>
        )}
      </div>
      {s.stage === "atelier" && life !== "pret" && (
        <p className="-mt-2 text-[11px] text-fg-subtle">L&apos;annonce n&apos;est pas encore marquée prête : vérifiez photos et texte avant de publier.</p>
      )}

      <Dialog
        open={sellOpen}
        onOpenChange={setSellOpen}
        title="Marquer cet article vendu"
        description="Le prix de vente sert au calcul de votre marge et des statistiques."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSellOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={sell} disabled={Number.isNaN(parseEuros(salePrice))}>
              Marquer vendu
            </Button>
          </>
        }
      >
        <label className="grid gap-1.5 text-sm">
          <span className="text-xs text-fg-muted">Prix de vente (facultatif)</span>
          <span className="relative">
            <input
              autoFocus
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sell()}
              inputMode="decimal"
              placeholder="ex. 18"
              data-testid="sale-price"
              className={clsx(inputCls, "pr-8")}
              aria-invalid={Number.isNaN(parseEuros(salePrice))}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">€</span>
          </span>
        </label>
      </Dialog>
    </section>
  );
}

