"use client";

/**
 * Dernier recours : erreur dans la mise en page elle-même. Cette page n'a pas accès aux styles de l'app,
 * d'où un style minimal écrit ici (mêmes couleurs que le thème sombre).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  const btn = { height: 40, padding: "0 16px", borderRadius: 8, border: "1px solid #354359", background: "transparent", color: "#e6ebf2", font: "inherit", cursor: "pointer" } as const;
  return (
    <html lang="fr">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0f1623", color: "#e6ebf2", font: "15px/1.5 system-ui, sans-serif" }}>
        <title>Erreur · REWEAR STUDIO</title>
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20 }}>REWEAR STUDIO n&apos;a pas pu s&apos;afficher</h1>
          <p style={{ color: "#b3bccb" }}>Vos articles et vos photos ne sont pas perdus. Réessayez, ou rechargez la page.</p>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" style={{ ...btn, background: "#1abb9c", borderColor: "#1abb9c", color: "#fff" }} onClick={() => retry()}>
              Réessayer
            </button>
            <button type="button" style={btn} onClick={() => window.location.reload()}>
              Recharger la page
            </button>
          </div>
          {digest ? <p style={{ marginTop: 16, fontSize: 12, color: "#9ca5b4" }}>Code de l&apos;erreur : {digest}</p> : null}
        </main>
      </body>
    </html>
  );
}
