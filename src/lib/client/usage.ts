/**
 * Compteur de consommation des services IA, tenu sur cet appareil (localStorage).
 * Il compte les traitements réussis ; il ne remplace pas la facture du fournisseur, qui fait foi.
 * Les prix unitaires viennent des pages tarifaires officielles relevées le 11 novembre 2026
 * (docs/04-comparatif-ia.md). Quand un prix n'est pas publié, aucun montant n'est estimé.
 */
export type UsageKind = "segment_local" | "segment_photoroom" | "segment_fal" | "dewrinkle" | "dewrinkle_free" | "scene" | "analysis" | "writing";

export interface Usage {
  since: number;
  counts: Partial<Record<UsageKind, number>>;
}

const KEY = "rewear-usage-v1";

export const USAGE_LABELS: Record<UsageKind, { label: string; provider: string; unitUsd: number | null; note?: string }> = {
  segment_local: { label: "Détourages IA locaux", provider: "sur cet ordinateur", unitUsd: 0 },
  segment_photoroom: { label: "Détourages Photoroom", provider: "Photoroom", unitUsd: 0.02, note: "offre Basic" },
  segment_fal: { label: "Détourages fal.ai", provider: "fal.ai", unitUsd: null, note: "prix non publié" },
  dewrinkle_free: { label: "Repassages IA gratuits", provider: "Cloudflare Workers AI", unitUsd: 0, note: "quota gratuit du jour, environ 90 photos" },
  dewrinkle: { label: "Repassages IA", provider: "fal.ai", unitUsd: 0.12, note: "Nano Banana 2 edit en 2K, réglage par défaut" },
  scene: { label: "Scènes générées", provider: "fal.ai", unitUsd: 0.12, note: "Nano Banana 2 en 2K, réglage par défaut" },
  analysis: { label: "Analyses de photos", provider: "Claude (Anthropic)", unitUsd: 0.026, note: "estimation : 4 photos, tokens non mesurés" },
  writing: { label: "Rédactions IA", provider: "Claude (Anthropic)", unitUsd: 0.0007, note: "estimation" },
};

export function readUsage(): Usage {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const u = JSON.parse(raw) as Usage;
      if (u && typeof u.since === "number" && u.counts && typeof u.counts === "object") return u;
    }
  } catch {
    // stockage indisponible (navigation privée, quota) : compteur vide
  }
  return { since: Date.now(), counts: {} };
}

export function recordUsage(kind: UsageKind, n = 1) {
  try {
    const u = readUsage();
    u.counts[kind] = (u.counts[kind] ?? 0) + n;
    localStorage.setItem(KEY, JSON.stringify(u));
    window.dispatchEvent(new Event("rewear-usage"));
  } catch {
    // compteur indicatif : son échec ne doit jamais bloquer un traitement
  }
}

export function resetUsage() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("rewear-usage"));
  } catch {
    // ignoré
  }
}

/** Total estimé en dollars des lignes dont le prix est publié, et liste des lignes sans prix. */
export function usageEstimate(u: Usage) {
  let usd = 0;
  const unpriced: UsageKind[] = [];
  for (const [k, n] of Object.entries(u.counts) as [UsageKind, number][]) {
    const unit = USAGE_LABELS[k]?.unitUsd;
    if (!n) continue;
    if (unit == null) unpriced.push(k);
    else usd += unit * n;
  }
  return { usd, unpriced };
}
