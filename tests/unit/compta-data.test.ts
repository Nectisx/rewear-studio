import { describe, expect, it } from "vitest";
import { achatsFromStock, recettesFromStock } from "@/lib/compta-data";
import type { Order } from "@/lib/vinted/types";
import { article } from "./fixtures";

const sold = (id: string, price: number, at: number, purchase: number | null = null) =>
  article({ id, purchase, confirmed: { type: "T-shirt", marque: "Reebok" }, stock: { ref: `R-${id}`, stage: "vendu", soldAt: at, salePrice: price } });

describe("registres tirés du stock", () => {
  it("recettes : seulement les articles vendus avec un prix, acheteur repris de la commande", () => {
    const list = [sold("1", 20, 1000), article({ id: "2", stock: { stage: "en_ligne" } }), article({ id: "3", stock: { stage: "vendu", soldAt: 5, salePrice: null } })];
    const orders = [{ id: "o1", articleIds: ["1"], buyer: "camille.vtg" } as Order];
    const r = recettesFromStock(list, orders);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ ref: "R-1", montant: 20, client: "camille.vtg", date: 1000 });
    expect(r[0].libelle).toBe("T-shirt Reebok");
  });

  it("achats : prix d'achat renseigné, articles de démonstration exclus", () => {
    const demo = { ...sold("4", 10, 1, 3), demo: true };
    const a = achatsFromStock([sold("1", 20, 1000, 6), article({ id: "2" }), demo]);
    expect(a.map((x) => x.montant)).toEqual([6]);
  });
});
