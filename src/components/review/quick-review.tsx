"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Check, CornerDownLeft, PenLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { CONDITIONS } from "@/lib/constants";
import { lifecycleOf, stockOf } from "@/lib/stock";
import { articlePhotos, missingReasons, useStudio } from "@/lib/client/store";
import { applyReview, buildReview, reviewPhoto, type ReviewItem } from "@/lib/client/review";
import { runWriting } from "@/lib/client/textgen";
import { Button } from "../ui/button";
import { Kbd } from "../ui/badges";
import { StoredImage } from "../stored-image";
import { PageHeader } from "../shell/app-shell";

type Outcome = "valide" | "corrige" | "efface" | "passe";

/** Revue rapide au clavier : Entrée valide, ↓ passe, ↑ revient, Échap quitte. */
export function QuickReview() {
  const router = useRouter();
  const ready = useStudio((s) => s.ready);
  const articles = useStudio((s) => s.articles);
  const photos = useStudio((s) => s.photos);
  const caps = useStudio((s) => s.caps);
  // liste figée au début : un élément validé ne disparaît pas sous le curseur
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [updating, setUpdating] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (ready && items === null) {
    const list = buildReview();
    setItems(list);
    setValue(list[0]?.suggestion ?? "");
  }

  const item = items?.[index] ?? null;
  const article = item ? articles[item.articleId] : null;
  const photo = item && article ? reviewPhoto(item, article, photos) : null;
  const done = !!items && index >= items.length;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [index, items]);

  const go = (i: number) => {
    if (!items) return;
    const j = Math.max(0, Math.min(items.length, i));
    setIndex(j);
    setValue(items[j]?.suggestion ?? "");
    setError(null);
  };

  const validate = (v = value) => {
    if (!item) return;
    if (item.missing && !v.trim()) {
      setError("Saisissez une valeur, ou passez avec ↓.");
      return;
    }
    if (applyReview(item, v) === "invalid") {
      setError(item.kind === "field" && item.key === "etat" ? `Choisissez un état Vinted (1 à ${CONDITIONS.length}).` : "Valeur illisible.");
      return;
    }
    const o: Outcome = !v.trim() ? "efface" : v.trim() === item.suggestion.trim() ? "valide" : "corrige";
    setOutcomes((m) => ({ ...m, [item.id]: o }));
    go(index + 1);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      validate();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (item && !outcomes[item.id]) setOutcomes((m) => ({ ...m, [item.id]: "passe" }));
      go(index + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      go(index - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      router.push("/");
    } else if (item?.kind === "field" && item.key === "etat" && /^[1-5]$/.test(e.key) && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const c = CONDITIONS[Number(e.key) - 1];
      setValue(c);
      validate(c);
    }
  };

  const changed = useMemo(() => [...new Set(Object.entries(outcomes).filter(([, o]) => o !== "passe").map(([id]) => id.split(":")[0]))], [outcomes]);

  async function rewrite() {
    setUpdating(true);
    let ok = 0;
    for (const id of changed) if (await runWriting(id, "all")) ok++;
    setUpdating(false);
    toast.success(`${ok} annonce${ok > 1 ? "s" : ""} mise${ok > 1 ? "s" : ""} à jour.`, ok < changed.length ? { description: "Les autres manquent d'informations : ouvrez-les pour compléter." } : undefined);
  }

  const counts = Object.values(outcomes).reduce<Record<Outcome, number>>((m, o) => ((m[o] = (m[o] ?? 0) + 1), m), { valide: 0, corrige: 0, efface: 0, passe: 0 });

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-16 pt-5 sm:px-6 lg:pt-6">
        <PageHeader
          title="Revue rapide"
          actions={
            items && items.length > 0 && !done ? (
              <span className="rounded-md border border-white/10 px-2.5 py-1 text-sm tabular-nums text-fg-muted" aria-live="polite" data-testid="review-counter">
                {index + 1} / {items.length}
              </span>
            ) : undefined
          }
        >
          <span className="block max-w-2xl">
            Ce qui se règle au clavier défile : propositions de l&apos;IA, état manquant, catégorie et prix. Rien n&apos;entre dans une annonce sans votre
            validation.
          </span>
        </PageHeader>
        <p className="mt-3 hidden flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-subtle sm:flex">
          <span>
            <Kbd>Entrée</Kbd> valider
          </span>
          <span>
            <Kbd>↓</Kbd> passer
          </span>
          <span>
            <Kbd>↑</Kbd> revenir
          </span>
          <span>
            <Kbd>1</Kbd>–<Kbd>5</Kbd> état
          </span>
          <span>
            <Kbd>Échap</Kbd> quitter
          </span>
        </p>

        {!ready || items === null ? (
          <div className="card mt-6 h-72 animate-pulse-soft" />
        ) : items.length === 0 ? (
          <>
            <div className="card mt-6 grid place-items-center px-6 py-10 text-center">
              <Check className="size-6 text-emerald-300" aria-hidden />
              <p className="mt-3 font-medium">Rien à confirmer au clavier</p>
              <p className="mt-1 max-w-md text-sm text-fg-muted">Propositions, états, catégories et prix sont à jour.</p>
            </div>
            <ToFinish />
          </>
        ) : done ? (
          <div className="card mt-6 px-6 py-8" role="status">
            <p className="text-lg font-semibold">Revue terminée</p>
            <p className="mt-1 text-sm text-fg-muted">
              {counts.valide} validé{counts.valide > 1 ? "s" : ""} · {counts.corrige} corrigé{counts.corrige > 1 ? "s" : ""} · {counts.efface} effacé{counts.efface > 1 ? "s" : ""} ·{" "}
              {counts.passe} passé{counts.passe > 1 ? "s" : ""}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {changed.length > 0 && (
                <Button variant="primary" icon={<Sparkles className="size-4" />} loading={updating} onClick={() => void rewrite()}>
                  Mettre à jour {changed.length > 1 ? `les ${changed.length} annonces` : "l'annonce"}
                </Button>
              )}
              <Button variant="secondary" onClick={() => go(0)}>
                Revoir depuis le début
              </Button>
              <Button variant="ghost" onClick={() => router.push("/")}>
                Accueil
              </Button>
            </div>
            {changed.length > 0 && (
              <p className="mt-3 text-xs text-fg-subtle">
                {caps?.writing.available ? "Rédaction par Claude (payante, environ 0,001 $ par annonce)." : "Rédaction par règles, gratuite."} Les annonces ne sont
                réécrites qu&apos;à votre demande.
              </p>
            )}
            <ToFinish />
          </div>
        ) : item && article ? (
          <div className="card mt-6 grid gap-5 p-4 sm:grid-cols-[minmax(0,280px)_minmax(0,1fr)] sm:p-6" data-testid="review-item">
            <div className="overflow-hidden rounded-2xl">
              {photo ? <StoredImage blobKey={photo.thumbKey} alt={`Photo de ${stockOf(article).ref}`} className="aspect-[3/4] w-full" imgClassName="object-contain bg-black/40" /> : <div className="aspect-[3/4] bg-ink-800" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-fg-subtle">
                <Link href={`/studio/${article.id}`} className="focus-ring rounded font-medium text-fg-muted underline-offset-2 hover:underline">
                  {stockOf(article).ref}
                </Link>{" "}
                · {article.listing.title || article.fields.type.value || "Article sans titre"}
              </p>
              <label htmlFor="review-value" className="mt-3 block text-lg font-semibold tracking-tight">
                {item.label}
              </label>
              <input
                id="review-value"
                ref={input}
                value={value}
                onChange={(e) => (setValue(e.target.value), setError(null))}
                onKeyDown={onKey}
                list={item.kind === "field" && item.key === "etat" ? "review-conditions" : undefined}
                inputMode={item.kind === "price" ? "decimal" : undefined}
                aria-invalid={!!error}
                aria-describedby="review-help"
                data-testid="review-value"
                className="focus-ring mt-2 h-12 w-full rounded-2xl border border-white/15 bg-white/[0.04] px-4 text-base aria-[invalid=true]:border-amber-300/60"
              />
              <datalist id="review-conditions">
                {CONDITIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              {error && <p className="mt-1.5 text-sm text-amber-200">{error}</p>}
              <div id="review-help" className="mt-2 grid gap-1 text-[12.5px] text-fg-muted">
                {item.kind === "field" && item.missing && <p>Manquant : obligatoire sur Vinted. Tapez 1 à {CONDITIONS.length} ou cliquez sur un état.</p>}
                {item.kind === "field" && !item.missing && (
                  <p>
                    Proposé par l&apos;IA{item.confidence ? ` (confiance ${item.confidence})` : ""}
                    {item.evidence ? ` : ${item.evidence}` : "."}
                  </p>
                )}
                {item.kind === "category" && <p>Proposée d&apos;après le type et le rayon. Corrigez si besoin (suggestions à la saisie).</p>}
                {item.kind === "price" && <p>{item.detail}</p>}
                {item.kind === "field" && item.key === "etat" && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {CONDITIONS.map((c, i) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => (setValue(c), validate(c))}
                        className={clsx("focus-ring rounded-full border px-2.5 py-1 text-xs", value === c ? "border-primary bg-primary text-primary-fg" : "border-white/10 hover:bg-white/[0.06]")}
                      >
                        <span className="mr-1 font-mono opacity-60">{i + 1}</span>
                        {c}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button variant="primary" icon={<CornerDownLeft className="size-4" />} onClick={() => validate()}>
                  {item.missing || value.trim() === item.suggestion.trim() ? "Valider" : value.trim() ? "Corriger et valider" : "Effacer la proposition"}
                </Button>
                <Button variant="secondary" icon={<ArrowDown className="size-4" />} onClick={() => (setOutcomes((m) => ({ ...m, [item.id]: m[item.id] ?? "passe" })), go(index + 1))}>
                  Passer
                </Button>
                <Button variant="ghost" icon={<ArrowUp className="size-4" />} onClick={() => go(index - 1)} disabled={index === 0}>
                  Précédent
                </Button>
                <Link href={`/studio/${article.id}`} className="focus-ring inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm text-fg-muted hover:text-fg">
                  <PenLine className="size-4" aria-hidden /> Ouvrir l&apos;article
                </Link>
              </div>
              {outcomes[item.id] && <p className="mt-3 text-xs text-fg-subtle">Déjà traité : {outcomes[item.id]}.</p>}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

/** Articles « À compléter » pour une raison qui se règle dans la fiche (photos, texte…), avec la raison et un lien. */
function ToFinish() {
  const articles = useStudio((s) => s.articles);
  const photos = useStudio((s) => s.photos);
  const list = Object.values(articles)
    .filter((a) => !a.demo && lifecycleOf(a) === "a_verifier")
    .map((a) => ({ a, reasons: missingReasons(a, articlePhotos(a, photos)) }))
    .filter((x) => x.reasons.length)
    .sort((x, y) => stockOf(x.a).ref.localeCompare(stockOf(y.a).ref, "fr", { numeric: true }));
  if (!list.length) return null;
  return (
    <section className="card mt-5 p-5" aria-labelledby="to-finish" data-testid="to-finish">
      <h2 id="to-finish" className="text-[15px] font-semibold text-white">
        {list.length} article{list.length > 1 ? "s" : ""} à compléter dans leur fiche
      </h2>
      <p className="mt-1 text-[13px] text-fg-muted">Ce qui manque ne se règle pas au clavier : ouvrez l&apos;article.</p>
      <ul className="mt-3 grid grid-cols-1 gap-1">
        {list.slice(0, 12).map(({ a, reasons }) => (
          <li key={a.id}>
            <Link href={`/studio/${a.id}`} className="focus-ring group flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/[0.04]">
              <span className="w-16 shrink-0 text-[13px] font-medium">{stockOf(a).ref}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px]">{a.listing.title || a.fields.type.value || "Article sans titre"}</span>
                <span className="block truncate text-[12.5px] text-amber-100/90">{reasons.join(" · ")}</span>
              </span>
              <span className="text-[13px] text-primary">Ouvrir</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
