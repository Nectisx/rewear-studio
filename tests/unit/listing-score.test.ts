import { describe, expect, it } from "vitest";
import { scoreListing } from "@/lib/listing/listing-score";
import type { Article, Photo } from "@/lib/types";
import { article } from "./fixtures";

const photo = (role: Photo["role"]) => ({ role, includeInExport: true }) as Photo;

describe("score d'annonce", () => {
  it("annonce vide : conseils triés par points", () => {
    const a = { ...article({}), listing: { title: "", courte: "", standard: "", detaillee: "" } } as unknown as Article;
    const s = scoreListing(a, []);
    expect(s.score).toBe(0);
    expect(s.tips[0].points).toBe(15);
  });

  it("annonce complète : 100", () => {
    const base = article({
      confirmed: { type: "Jean", marque: "Levi's", taille: "32", etat: "Très bon état", couleur: "Bleu", matiere: "Coton" },
      measurements: [
        { label: "Taille", value: "40" },
        { label: "Longueur", value: "102" },
      ],
      asking: 25,
    });
    const a = { ...base, listing: { title: "Jean Levi's 501 taille 32 bleu", courte: "", standard: "Jean Levi's en très bon état.", detaillee: "" } } as unknown as Article;
    const s = scoreListing(a, [photo("face"), photo("dos"), photo("etiquette"), photo("detail"), photo("logo")]);
    expect(s.tips).toEqual([]);
    expect(s.score).toBe(100);
  });
});
