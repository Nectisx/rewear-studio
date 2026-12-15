import { describe, expect, it } from "vitest";
import { mergeRepublishHints } from "@/lib/vinted/republish-hints";
import type { Article } from "@/lib/types";
import type { VintedImport } from "@/lib/vinted/types";

const f = (value: string, status = "proposed") => ({ value, status, source: "ia" });
const art = (over: Record<string, ReturnType<typeof f>> = {}, category: string | null = null) =>
  ({
    fields: { marque: f(""), taille: f(""), etat: f(""), couleur: f(""), matiere: f(""), ...over },
    vinted: category ? { category } : null,
  }) as unknown as Pick<Article, "fields" | "vinted">;
const hints = { categorie: "Hommes › Vêtements", type: "Chino", marque: "", taille: "", etat: "", couleur: "", matiere: "" };
const imp = { brand: "Galeries Lafayette", size: "W30 | FR 40", etat: "Très bon état", couleur: "Noir", matiere: "Coton", category: ["Accueil", "Hommes", "Vêtements", "Pantalons", "Chinos"] } as unknown as VintedImport;

describe("mergeRepublishHints", () => {
  it("reprend les libellés de l'annonce d'origine quand la fiche n'est pas confirmée", () => {
    const h = mergeRepublishHints(hints, art(), imp);
    expect(h).toMatchObject({ taille: "W30 | FR 40", etat: "Très bon état", couleur: "Noir", matiere: "Coton", marque: "Galeries Lafayette" });
    expect(h.categorie).toBe("Hommes › Vêtements › Pantalons › Chinos");
  });
  it("garde une valeur confirmée dans REWEAR", () => {
    const h = mergeRepublishHints({ ...hints, marque: "Armand Thiery" }, art({ marque: f("Armand Thiery", "confirmed") }, "Hommes › Vêtements › Pantalons › Chinos"), imp);
    expect(h.marque).toBe("Armand Thiery");
    expect(h.categorie).toBe("Hommes › Vêtements › Pantalons › Chinos");
  });
  it("sans relevé Vinted, utilise la fiche même non confirmée", () => {
    const h = mergeRepublishHints(hints, art({ taille: f("M"), etat: f("Bon état") }), null);
    expect(h).toMatchObject({ taille: "M", etat: "Bon état", categorie: "Hommes › Vêtements" });
  });
});
