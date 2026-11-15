import type { Article, FieldKey, FieldValue, ListingFacts } from "@/lib/types";
import { DEFAULT_SETTINGS, type VintedSettings } from "@/lib/vinted/types";

const KEYS: FieldKey[] = ["type", "marque", "taille", "couleur", "matiere", "coupe", "etat", "details"];

/** Article minimal pour les tests : seuls les champs lus par les règles sont remplis. */
export function article(over: {
  id?: string;
  confirmed?: Partial<Record<FieldKey, string>>;
  asking?: number | null;
  purchase?: number | null;
  measurements?: { label: string; value: string }[];
  defects?: string[];
  noDefect?: boolean;
  stock?: Partial<NonNullable<Article["stock"]>>;
}): Article {
  const fields = Object.fromEntries(
    KEYS.map((k): [FieldKey, FieldValue] => [k, over.confirmed?.[k] ? { value: over.confirmed[k]!, status: "confirmed" } : { value: "", status: "empty" }]),
  ) as Record<FieldKey, FieldValue>;
  return {
    id: over.id ?? "a1",
    photoIds: [],
    fields,
    defects: (over.defects ?? []).map((text, i) => ({ id: `d${i}`, text, photo: null, status: "confirmed" as const })),
    noDefectConfirmed: over.noDefect ?? false,
    measurements: (over.measurements ?? []).map((m, i) => ({ id: `m${i}`, ...m })),
    pricing: { comparablesText: "", askingPrice: over.asking ?? null },
    stock: {
      ref: "R-0001",
      location: "",
      purchasePrice: over.purchase ?? null,
      stage: "atelier",
      listedAt: null,
      soldAt: null,
      shippedAt: null,
      salePrice: null,
      views: null,
      favorites: null,
      ...over.stock,
    },
  } as unknown as Article;
}

export function settings(over: Partial<VintedSettings> = {}): VintedSettings {
  return structuredClone({ ...DEFAULT_SETTINGS, ...over });
}

export function facts(over: Partial<ListingFacts> = {}): ListingFacts {
  return {
    confirmed: {},
    visibleUnconfirmed: {},
    unconfirmedSensitive: {},
    defects: [],
    unconfirmedDefects: 0,
    noDefectConfirmed: false,
    measurements: [],
    photoCount: 3,
    photos: [
      { index: 1, role: "face" },
      { index: 2, role: "dos" },
      { index: 3, role: "etiquette" },
    ],
    ...over,
  };
}
