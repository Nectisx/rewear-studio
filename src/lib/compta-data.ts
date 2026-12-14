import type { Achat, Recette } from "./compta";
import { stockOf } from "./stock";
import type { Article } from "./types";
import type { Order } from "./vinted/types";

/** Libellé d'un article pour les registres : titre de l'annonce, sinon type et marque. */
function articleLabel(a: Article): string {
  const title = (a.listing?.title ?? "").trim();
  if (title) return title;
  const parts = [a.fields.type?.value ?? "", a.fields.marque?.value ?? ""].map((s) => s.trim()).filter(Boolean);
  return parts.join(" ") || "Article";
}

/**
 * Ventes du stock (étape Vendu ou Expédié, avec prix de vente), datées du jour où Vinted a crédité le porte-monnaie
 * (« Payé le »), sinon de la vente : le crédit arrive quelques jours plus tard, à la fin de la commande.
 */
export function recettesFromStock(articles: Article[], orders: Order[] = []): Recette[] {
  const buyerOf = new Map<string, string>();
  for (const o of orders) for (const id of o.articleIds) buyerOf.set(id, o.buyer);
  const out: Recette[] = [];
  for (const a of articles) {
    if (a.demo) continue;
    const s = stockOf(a);
    if ((s.stage !== "vendu" && s.stage !== "expedie") || !s.soldAt || s.salePrice === null) continue;
    out.push({ date: s.paidAt ?? s.soldAt, ref: s.ref, client: buyerOf.get(a.id), libelle: articleLabel(a), montant: s.salePrice, reglement: "Vinted (porte-monnaie)" });
  }
  return out;
}

/** Achats de marchandise : prix d'achat renseigné, datés du jour d'achat (« Acheté le »), sinon de l'entrée en stock. */
export function achatsFromStock(articles: Article[]): Achat[] {
  const out: Achat[] = [];
  for (const a of articles) {
    if (a.demo) continue;
    const s = stockOf(a);
    if (s.purchasePrice === null || s.purchasePrice <= 0) continue;
    out.push({ date: s.purchasedAt ?? a.createdAt, ref: s.ref, libelle: articleLabel(a), montant: s.purchasePrice });
  }
  return out;
}
