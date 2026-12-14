import { describe, expect, it } from "vitest";
import { parseDictation } from "@/lib/listing/voice";

describe("saisie vocale", () => {
  it("type puis marque : « jean Levi's »", () => {
    const d = parseDictation("jean Levi's, taille 32");
    expect(d.type).toBe("Jean");
    expect(d.marque).toBe("Levi's");
  });

  it("marque, taille, état et défaut dans une phrase", () => {
    const d = parseDictation("Levi's, taille 32, très bon état, petite tache au genou");
    expect(d).toEqual({ marque: "Levi's", taille: "32", etat: "Très bon état", defects: ["Petite tache au genou"], details: [] });
  });

  it("« bon état » n'est pas pris pour « très bon état », taille en lettres", () => {
    const d = parseDictation("marque Zara. Taille m. bon état. coupe droite");
    expect(d.marque).toBe("Zara");
    expect(d.taille).toBe("M");
    expect(d.etat).toBe("Bon état");
    expect(d.details).toEqual(["coupe droite"]);
  });

  it("neuf avec étiquette, taille enfant", () => {
    const d = parseDictation("pull taille 8 ans neuf avec étiquette, laine mérinos");
    expect(d.type).toBe("Pull");
    expect(d.marque).toBeUndefined();
    expect(d.etat).toBe("Neuf avec étiquette");
    expect(d.taille).toBe("8 ans");
    expect(d.details).toEqual(["laine mérinos"]);
  });
});
