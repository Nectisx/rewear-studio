import { describe, expect, it } from "vitest";
import { groupPhotos, type GroupInput } from "@/lib/grouping";
import type { ImportFeatures } from "@/lib/grouping";
import { computeKpis } from "@/lib/kpi";
import { crumbsFor, pageTitle } from "@/lib/nav";
import { statusFromSlug } from "@/lib/status";
import { eur } from "@/lib/format";
import { RECORD_SCHEMAS } from "@/lib/schemas";
import { article } from "./fixtures";

const feat = (lab: [number, number, number], hash: string, separator: ImportFeatures["separator"] = null): ImportFeatures => ({
  lab,
  hist: [],
  hash,
  fgArea: 0.4,
  lum: 0.5,
  sat: 0.3,
  texture: 0.2,
  skin: 0,
  separator,
});
const photo = (id: string, minute: number, lab: [number, number, number], hash: string, extra: Partial<GroupInput> = {}): GroupInput => ({
  id,
  time: Date.UTC(2026, 10, 14, 10, minute),
  overview: true,
  features: feat(lab, hash),
  ...extra,
});

describe("regroupement des photos par vêtement (sans IA)", () => {
  it("photos prises à la suite, même couleur : un seul article", () => {
    const r = groupPhotos([photo("a", 0, [30, 5, -30], "0000000000000000"), photo("b", 0.5, [31, 5, -29], "00000000000000ff")]);
    expect(r.groups).toEqual([["a", "b"]]);
  });
  it("une feuille blanche entre deux vêtements coupe le lot et est écartée", () => {
    const sep: GroupInput = { ...photo("s", 1, [95, 0, 0], "ffffffffffffffff"), features: feat([95, 0, 0], "ffffffffffffffff", "feuille") };
    const r = groupPhotos([photo("a", 0, [30, 5, -30], "0000000000000000"), sep, photo("b", 2, [30, 5, -30], "0000000000000000")]);
    expect(r.groups).toEqual([["a"], ["b"]]);
    expect(r.separators).toEqual(["s"]);
    expect(r.reasons.b).toBe("photo séparateur");
  });
  it("plus de 15 minutes d'écart : nouvel article, avec la raison", () => {
    const r = groupPhotos([photo("a", 0, [30, 5, -30], "0000000000000000"), photo("b", 20, [30, 5, -30], "0f0f0f0f0f0f0f0f")]);
    expect(r.groups).toEqual([["a"], ["b"]]);
    expect(r.reasons.b).toMatch(/min d'écart/);
  });
});

describe("chiffres clés", () => {
  it("chiffre d'affaires, marge et taux de vente sur la période", () => {
    const now = Date.UTC(2026, 10, 14);
    const day = 86_400_000;
    const sold = article({ id: "v", purchase: 4, asking: 20, stock: { stage: "vendu", listedAt: now - 5 * day, soldAt: now - day, salePrice: 17 } });
    const online = article({ id: "o", asking: 15, stock: { stage: "en_ligne", listedAt: now - 3 * day } });
    const k = computeKpis([sold, online], "30j", now);
    expect(k.revenue).toBe(17);
    expect(k.margin).toBe(13);
  });
});

describe("navigation et statuts", () => {
  it("fil d'Ariane et titre d'onglet viennent d'une seule définition", () => {
    expect(crumbsFor("stock").map((c) => c.label)).toEqual(["Préparer", "Stock"]);
    expect(pageTitle("stock")).toBe("Stock · REWEAR STUDIO");
  });
  it("adresse d'un filtre de statut, ancienne adresse comprise", () => {
    expect(statusFromSlug("a-completer")).toBe("a_verifier");
    expect(statusFromSlug("a-verifier")).toBe("a_verifier");
    expect(statusFromSlug("n-importe-quoi")).toBeNull();
  });
  it("montants en euros pour les messages", () => {
    expect(eur(17)).toBe("17 €");
    expect(eur(12.5)).toMatch(/^12,50\s€$/);
  });
});

describe("forme des enregistrements acceptés par le PC", () => {
  it("un article complet passe, un article sans liste de photos est refusé", () => {
    const ok = { id: "a_1", photoIds: [], fields: { type: { value: "", status: "empty" } }, listing: {} };
    expect(RECORD_SCHEMAS.articles.safeParse(ok).success).toBe(true);
    expect(RECORD_SCHEMAS.articles.safeParse({ id: "a_1", fields: {}, listing: {} }).success).toBe(false);
    expect(RECORD_SCHEMAS.photos.safeParse({ id: "p 1", articleId: "a", role: "face" }).success).toBe(false);
  });
});
