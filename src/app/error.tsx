"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Écran d'erreur des pages : une erreur d'affichage n'efface rien (le stock est enregistré au fil de l'eau).
 * On propose de réessayer, de recharger ou de revenir à l'accueil, avec le code pour retrouver l'erreur
 * dans la fenêtre du serveur.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  const message = error instanceof Error ? error.message : String(error);

  useEffect(() => {
    console.error("[rewear] erreur d'affichage", error);
  }, [error]);

  return (
    <main className="mx-auto grid min-h-[70vh] max-w-lg content-center gap-4 px-4 py-16 text-center" data-testid="page-error">
      <p className="text-4xl font-semibold text-fg-subtle" aria-hidden>
        Oups
      </p>
      <h1 className="text-xl font-semibold">Cette page n&apos;a pas pu s&apos;afficher</h1>
      <p className="text-sm leading-relaxed text-fg-muted">
        Vos articles et vos photos ne sont pas perdus : ils sont enregistrés au fur et à mesure. Réessayez ; si l&apos;erreur revient, rechargez la page ou revenez à
        l&apos;accueil.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => retry()} className="focus-ring inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg">
          Réessayer
        </button>
        <button type="button" onClick={() => window.location.reload()} className="focus-ring inline-flex h-10 items-center rounded-lg border border-white/10 px-4 text-sm text-fg-muted hover:text-fg">
          Recharger la page
        </button>
        <Link href="/" className="focus-ring inline-flex h-10 items-center rounded-lg border border-white/10 px-4 text-sm text-fg-muted hover:text-fg">
          Revenir à l&apos;accueil
        </Link>
      </div>
      <details className="text-left text-xs text-fg-subtle">
        <summary className="cursor-pointer select-none text-center">Détails techniques</summary>
        <p className="mt-2 break-words font-mono">
          {message || "Erreur inconnue"}
          {digest ? ` (code ${digest})` : ""}
        </p>
      </details>
    </main>
  );
}
