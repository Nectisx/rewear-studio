"use client";

import { useId, useMemo, useState } from "react";
import clsx from "clsx";
import { Check, Info, Tag } from "lucide-react";
import type { Article } from "@/lib/types";
import { knownCategoryPaths, RAYONS } from "@/lib/listing/category";
import { parseComparables, withBuyerProtection } from "@/lib/listing/price";
import { euros, parseEuros, stockOf } from "@/lib/stock";
import { useStudio } from "@/lib/client/store";
import { setPrefs, usePrefs } from "@/lib/client/prefs";
import { saveVintedSettings, useVinted } from "@/lib/client/vinted";
import { categoryInfo, priceAdviceFor, rayonOf, setAskingPrice, setCategory, setComparablesText, setRayon } from "@/lib/client/vinted-info";
import { Button } from "../ui/button";
import { SectionTitle } from "../ui/primitives";
import { CommitField } from "../ui/commit-field";

/** Rayon, catégorie Vinted proposée, et prix conseillé à partir de comparables (jamais sous le plancher). */
export function VintedSection({ article }: { article: Article }) {
  const articles = useStudio((s) => s.articles);
  const prefs = usePrefs();
  const rayon = rayonOf(article);
  const cat = categoryInfo(article);
  const listId = useId();
  const textId = useId();
  const [text, setText] = useState(article.pricing?.comparablesText ?? "");
  const [seenText, setSeenText] = useState(article.pricing?.comparablesText ?? "");
  if ((article.pricing?.comparablesText ?? "") !== seenText) {
    setSeenText(article.pricing?.comparablesText ?? "");
    setText(article.pricing?.comparablesText ?? "");
  }
  const parsed = useMemo(() => parseComparables(text), [text]);
  // le conseil suit le texte en cours de saisie, avant même l'enregistrement
  const advice = useMemo(
    () => priceAdviceFor({ ...article, pricing: { comparablesText: text, askingPrice: article.pricing?.askingPrice ?? null } }, articles),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [article, articles, text, prefs.minMargin, prefs.defaultRayon],
  );
  const asking = article.pricing?.askingPrice ?? null;
  const purchase = stockOf(article).purchasePrice;

  return (
    <section aria-labelledby="vinted-title" className="grid gap-4">
      <SectionTitle id="vinted-title">Catégorie et prix</SectionTitle>

      <div className="grid gap-1.5">
        <span className="text-xs text-fg-muted" id={`${listId}-rayon`}>
          Rayon
        </span>
        <div role="radiogroup" aria-labelledby={`${listId}-rayon`} className="flex flex-wrap gap-1.5">
          {RAYONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={rayon === r}
              onClick={() => setRayon(article.id, r)}
              className={clsx(
                "focus-ring h-9 rounded-full border px-3.5 text-[13px] transition-colors",
                rayon === r ? "border-primary bg-primary text-primary-fg" : "border-white/10 text-fg-muted hover:bg-white/[0.06] hover:text-fg",
              )}
            >
              {r}
            </button>
          ))}
        </div>
        {!article.vinted?.rayon && (
          <p className="text-[11px] text-fg-subtle">{prefs.defaultRayon ? `Rayon par défaut : ${prefs.defaultRayon}.` : "Choisissez un rayon."}</p>
        )}
        {article.vinted?.rayon && article.vinted.rayon !== prefs.defaultRayon && (
          <button type="button" onClick={() => setPrefs({ defaultRayon: article.vinted!.rayon })} className="focus-ring justify-self-start rounded text-[11px] text-fg-subtle underline-offset-2 hover:text-fg hover:underline">
            Utiliser « {article.vinted.rayon} » par défaut pour les prochains articles
          </button>
        )}
      </div>

      <div className="grid gap-1.5">
        {rayon === "Enfants" && !article.vinted?.category ? (
          <p className="text-[12px] text-fg-muted">Rayon Enfants : choisissez la catégorie (âge, fille ou garçon) directement dans Vinted, ou saisissez-la ici.</p>
        ) : !cat.value ? (
          <p className="text-[12px] text-fg-muted">
            {!article.fields.type.value.trim()
              ? "Indiquez le type d'article pour une proposition."
              : !rayon
                ? "Choisissez un rayon pour une proposition."
                : "Pas de proposition pour ce type : saisissez la catégorie."}
          </p>
        ) : null}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <CommitField
              label="Catégorie Vinted"
              value={cat.value ?? ""}
              placeholder="Hommes › Vêtements › Shorts"
              list={listId}
              testId="vinted-category"
              onCommit={(v) => setCategory(article.id, v)}
            />
          </div>
          {cat.value && !cat.confirmed && (
            <Button size="sm" variant="secondary" icon={<Check className="size-3.5" />} onClick={() => setCategory(article.id, cat.value)} className="mb-0.5">
              Confirmer
            </Button>
          )}
        </div>
        {cat.value && (
          <p className={clsx("inline-flex items-center gap-1 text-[11px]", cat.confirmed ? "text-emerald-200" : "text-fg-subtle")} data-testid="category-status">
            {cat.confirmed ? (
              <>
                <Check className="size-3" aria-hidden /> Confirmée
              </>
            ) : (
              "Proposée d'après le type et le rayon : confirmez-la ou corrigez-la."
            )}
          </p>
        )}
        <datalist id={listId}>
          {knownCategoryPaths().map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={textId} className="text-xs text-fg-muted">
          Prix d&apos;annonces comparables
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => text !== (article.pricing?.comparablesText ?? "") && setComparablesText(article.id, text)}
          rows={3}
          placeholder="Collez le texte d'une recherche Vinted (articles vendus ou en vente), ou un prix par ligne."
          data-testid="comparables"
          className="focus-ring scrollbar-thin w-full resize-y rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[13px] leading-relaxed placeholder:text-fg-subtle"
        />
        <p className="text-[11px] text-fg-subtle" data-testid="comparables-read">
          {parsed.length
            ? `${parsed.length} prix lu${parsed.length > 1 ? "s" : ""} : ${parsed
                .slice(0, 8)
                .map((n) => euros(n))
                .join(", ")}${parsed.length > 8 ? "…" : ""}. Les prix avec protection acheteurs sont ignorés.`
            : "Seuls les montants sont lus ; rien n'est envoyé à Vinted."}
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5" data-testid="price-advice">
        {advice.suggested !== null ? (
          <>
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <Tag className="size-3.5 self-center text-fg-muted" aria-hidden />
              Prix conseillé <strong className="text-lg font-semibold tabular-nums">{euros(advice.suggested)}</strong>
              {advice.low !== null && advice.high !== null && advice.low !== advice.high && (
                <span className="text-xs text-fg-subtle">
                  fourchette {euros(advice.low)} – {euros(advice.high)}
                </span>
              )}
            </p>
            <p className="mt-1 text-[11.5px] text-fg-subtle">D&apos;après {advice.basis}.</p>
            {advice.raisedToFloor && (
              <p className="mt-1.5 text-[12px] text-amber-100">
                Les comparables sont sous votre plancher : le conseil est remonté au plancher. Vérifiez si l&apos;article vaut ce prix.
              </p>
            )}
          </>
        ) : (
          <p className="flex gap-2 text-[12.5px] text-fg-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Collez quelques prix d&apos;articles similaires (même type, marque et état). Vos ventes passées de la même catégorie comptent aussi.
          </p>
        )}
        <p className="mt-2 text-[11.5px] text-fg-subtle" data-testid="price-floor">
          {advice.floor !== null
            ? `Plancher ${euros(advice.floor)} : achat ${euros(purchase)} + marge minimale ${euros(prefs.minMargin)}.`
            : "Pas de plancher : prix d'achat non renseigné (panneau Stock et vente)."}
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="w-32">
            <CommitField
              label="Prix demandé"
              value={asking === null ? "" : String(asking).replace(".", ",")}
              placeholder="—"
              inputMode="decimal"
              suffix="€"
              testId="asking-price"
              validate={(v) => (Number.isNaN(parseEuros(v)) ? "Montant illisible." : null)}
              onCommit={(v) => setAskingPrice(article.id, parseEuros(v))}
            />
          </div>
          {advice.suggested !== null && asking !== advice.suggested && (
            <Button size="sm" variant="secondary" className="mb-0.5" onClick={() => setAskingPrice(article.id, advice.suggested)}>
              Utiliser {euros(advice.suggested)}
            </Button>
          )}
          <div className="w-28">
            <CommitField
              label="Marge minimale"
              value={String(prefs.minMargin).replace(".", ",")}
              inputMode="decimal"
              suffix="€"
              testId="min-margin"
              validate={(v) => (v.trim() === "" || Number.isNaN(parseEuros(v)) ? "Montant illisible." : null)}
              onCommit={(v) => {
                const m = parseEuros(v) ?? 0;
                setPrefs({ minMargin: m });
                const st = useVinted.getState().state;
                if (st) void saveVintedSettings({ ...st.settings, negotiation: { ...st.settings.negotiation, minMargin: m } }).catch(() => undefined);
              }}
            />
          </div>
        </div>
        {asking !== null && (
          <p className="mt-2 text-[11.5px] text-fg-subtle">
            L&apos;acheteur paiera {euros(withBuyerProtection(asking))} avec la protection acheteurs (0,70 € + 5 %), hors envoi.
            {advice.floor !== null && asking < advice.floor && <span className="text-amber-100"> Sous votre plancher de {euros(advice.floor)}.</span>}
          </p>
        )}
      </div>
    </section>
  );
}
