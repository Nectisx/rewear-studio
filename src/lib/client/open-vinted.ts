/**
 * Ouvrir Vinted depuis REWEAR en un clic : l'onglet est réservé au moment du clic (sinon le navigateur
 * bloque la fenêtre), puis envoyé sur Vinted quand l'action est prête. L'extension lit la fin de l'adresse
 * (#rewear=…) et enchaîne seule : remplissage du formulaire ou lot de republication.
 */
export function reserveTab(): Window | null {
  const w = window.open("", "_blank");
  if (!w) return null;
  try {
    w.document.title = "REWEAR · ouverture de Vinted";
    w.document.body.style.cssText = "margin:0;height:100vh;display:grid;place-items:center;background:#0f1520;color:#cbd5e1;font:15px system-ui,sans-serif";
    w.document.body.textContent = "REWEAR prépare votre annonce, Vinted s'ouvre dans un instant…";
  } catch {
    // onglet déjà ailleurs : rien à afficher
  }
  return w;
}

/** Envoie l'onglet réservé sur Vinted ; sans onglet (fenêtre bloquée), en ouvre un. Renvoie false si rien n'a pu s'ouvrir. */
export function sendTab(w: Window | null, url: string): boolean {
  if (w && !w.closed) {
    w.opener = null;
    w.location.href = url;
    return true;
  }
  return !!window.open(url, "_blank", "noopener");
}

export function dropTab(w: Window | null) {
  if (w && !w.closed) w.close();
}

/** Formulaire « Vendre » de Vinted, rempli par l'extension avec cet article. */
export const vintedFillUrl = (articleId: string) => `https://www.vinted.fr/items/new#rewear=fill:${encodeURIComponent(articleId)}`;

/** Lot de republication / retrait : démarre dans l'onglet ouvert. */
export const vintedRunUrl = (url: string, runId: string) => `${url.split("#")[0]}#rewear=run:${runId}`;
