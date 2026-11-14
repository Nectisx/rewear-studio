import type { Article } from "../types";
import { CONDITIONS } from "../constants";
import { normalizeText } from "../listing/category";
import type { OfferDecision, VintedSettings } from "./types";

/** Règles pures (sans accès réseau ni base) : plancher, négociation, republication, réponses, créneaux. */

const round2 = (n: number) => Math.round(n * 100) / 100;
const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;

/** Prix plancher : prix d'achat + marge minimale ; sans prix d'achat, un pourcentage du prix demandé. */
export function floorOf(a: Article, s: VintedSettings): number | null {
  const purchase = a.stock?.purchasePrice ?? null;
  if (purchase !== null) return round2(Math.max(1, purchase + s.negotiation.minMargin));
  const asking = a.pricing?.askingPrice ?? null;
  return asking !== null ? round2(Math.max(1, (asking * s.negotiation.floorPctWithoutPurchase) / 100)) : null;
}

const nice = (n: number) => (n < 10 ? Math.ceil(n * 2) / 2 : Math.ceil(n));

/**
 * Réponse à une offre (un article ou un lot).
 * - au-dessus du seuil d'acceptation (remise maximale, lot compris) et du plancher : accepter ;
 * - entre le plancher et ce seuil, ou un peu en dessous du plancher : contre-offre ;
 * - très en dessous du plancher : refuser poliment.
 */
export function decideOffer(articles: Article[], amount: number, s: VintedSettings): OfferDecision {
  const asking = articles.reduce((n, a) => n + (a.pricing?.askingPrice ?? 0), 0);
  const floors = articles.map((a) => floorOf(a, s));
  if (!asking || floors.some((f) => f === null)) {
    return {
      action: "contre_offre",
      amount: null,
      reason: "Prix demandé ou plancher inconnu : décision à prendre vous-même.",
      reply: "",
    };
  }
  const floor = round2(floors.reduce<number>((n, f) => n + (f ?? 0), 0));
  const lot = articles.length >= 3 ? s.negotiation.lotDiscount3 : articles.length === 2 ? s.negotiation.lotDiscount2 : 0;
  const listPrice = round2(asking * (1 - lot / 100));
  const threshold = Math.max(floor, round2(listPrice * (1 - s.negotiation.acceptDiscountPct / 100)));
  const lotText = lot ? ` (lot de ${articles.length} : ${lot} % de remise, soit ${eur(listPrice)})` : "";
  if (amount >= threshold) {
    return {
      action: "accepter",
      amount,
      reason: `Offre ≥ seuil d'acceptation ${eur(threshold)}${lotText}, plancher ${eur(floor)} respecté.`,
      reply: `Bonjour, c'est d'accord pour ${eur(amount)}${articles.length > 1 ? " pour le lot" : ""}. Merci !`,
    };
  }
  if (amount >= floor * 0.7) {
    const counter = Math.min(listPrice, Math.max(nice(floor), nice((amount + listPrice) / 2)));
    return {
      action: "contre_offre",
      amount: counter,
      reason: `Offre sous le seuil ${eur(threshold)}${lotText} : contre-offre à mi-chemin, jamais sous le plancher ${eur(floor)}.`,
      reply: `Bonjour, merci pour votre offre. Je peux descendre à ${eur(counter)}${articles.length > 1 ? " pour le lot" : ""}.`,
    };
  }
  return {
    action: "refuser",
    amount: null,
    reason: `Offre trop basse : moins de 70 % du plancher ${eur(floor)}.`,
    reply: `Bonjour, merci pour votre offre, mais je ne peux pas descendre aussi bas.${floor < listPrice ? ` Mon dernier prix est ${eur(nice(floor))}.` : ""}`,
  };
}

/**
 * « Dernier prix » annoncé à un acheteur : la remise que vous acceptez déjà sans discuter, jamais sous le plancher.
 * null : prix ou plancher inconnu, ou aucune marge de manœuvre.
 */
export function lastPriceOf(a: Article, s: VintedSettings, discountPct = s.negotiation.acceptDiscountPct): number | null {
  const asking = a.pricing?.askingPrice ?? null;
  const floor = floorOf(a, s);
  if (asking === null || floor === null) return null;
  const p = Math.max(nice(floor), nice(asking * (1 - discountPct / 100)));
  return p < asking ? p : null;
}

/** Prix proposé à quelqu'un qui a mis l'article en favori (remise des réglages, jamais sous le plancher). */
export const likerPriceOf = (a: Article, s: VintedSettings) => lastPriceOf(a, s, s.favorites.discountPct);

export const likerMessage = (price: number, asking: number) =>
  `Bonjour ! Merci pour le favori. Si l'article vous intéresse toujours, je peux vous le laisser à ${eur(price)} au lieu de ${eur(asking)}.`;

/** Republication due ? Après N jours sans vente, ou peu de vues au bout de 7 jours. */
export function republishReason(listing: { publishedAt: number; views: number }, s: VintedSettings, now: number): string | null {
  const days = (now - listing.publishedAt) / 86_400_000;
  if (days >= s.republish.afterDays) return `${Math.floor(days)} jours sans vente`;
  if (days >= 7 && listing.views < s.republish.minViewsAfter7Days) return `${listing.views} vues en ${Math.floor(days)} jours`;
  return null;
}

/** Nouvel ordre des photos : la deuxième passe en premier, la première passe en dernier (rotation). */
export function rotatePhotos(order: string[], round: number): string[] {
  if (order.length < 2) return [...order];
  const k = ((round % order.length) + order.length) % order.length || 1;
  return [...order.slice(k), ...order.slice(0, k)];
}

/**
 * Titre légèrement modifié, sans rien inventer : les deux parties échangées autour du tiret,
 * ou une information confirmée de la fiche ajoutée (taille, état, couleur, marque) si elle n'y figure pas.
 */
export function tweakTitle(title: string, round: number, extras: string[] = []): string {
  const t = title.trim();
  if (!t) return t;
  const variants: string[] = [];
  const parts = t.split(/\s+[–-]\s+/);
  if (parts.length === 2) variants.push(`${parts[1]} – ${parts[0]}`, `${parts[0]} · ${parts[1]}`);
  const lower = t.toLowerCase();
  for (const e of extras) if (e.trim() && !lower.includes(e.trim().toLowerCase())) variants.push(`${t} – ${e.trim()}`);
  if (!variants.length) variants.push(`${t} ✓`);
  return variants[(Math.max(1, round) - 1) % variants.length];
}

export type Intent = "mesures" | "defauts" | "envoi" | "dispo" | "dernier_prix" | "prix" | "taille" | "matiere" | "autre";

/** Sujet d'un message d'acheteur. Le texte est lu comme une donnée, jamais comme une consigne. */
export function classifyMessage(text: string): Intent {
  const t = normalizeText(text);
  const any = (...w: string[]) => w.some((x) => t.includes(` ${x}`));
  // demandes d'engagement (rendez-vous, photo en plus, réservation, échange) : toujours pour vous
  if (any("main propre", "rendez vous", "rdv", "photo", "reserv", "echange", "mettre de cote")) return "autre";
  if (any("mesure", "dimension", "longueur", "largeur", "tour de", "aisselle", "entrejambe", "cm ")) return "mesures";
  if (any("defaut", "tache", "trou", "abime", "usure", "bouloch", "accroc", "etat ")) return "defauts";
  if (any("envoi", "envoy", "expedi", "livraison", "colis", "quand ")) return "envoi";
  if (any("toujours dispo", "disponible", "dispo ")) return "dispo";
  if (any("dernier prix", "meilleur prix", "moins cher", "negoci", "baisser", "un geste", "petit geste", "prix bas")) return "dernier_prix";
  if (any("prix", "remise", "reduc", "lot")) return "prix";
  if (any("taille", "porte petit", "taille petit", "taille grand", "correspond")) return "taille";
  if (any("matiere", "composition", "coton", "laine", "polyester")) return "matiere";
  return "autre";
}

/**
 * Réponse à partir de la seule fiche de l'article. null : l'information n'y est pas, la question vous est transmise.
 */
export function replyFromSheet(intent: Intent, a: Article, s: VintedSettings): string | null {
  const ok = (k: keyof Article["fields"]) => (a.fields[k].status === "confirmed" ? a.fields[k].value.trim() : "");
  switch (intent) {
    case "mesures": {
      const m = a.measurements.filter((x) => x.label.trim() && x.value.trim());
      if (!m.length) return null;
      return `Bonjour ! Mesures à plat : ${m.map((x) => `${x.label.toLowerCase()} ${x.value} cm`).join(", ")}.`;
    }
    case "defauts": {
      const d = a.defects.filter((x) => x.status === "confirmed");
      const etat = ok("etat");
      if (d.length) return `Bonjour ! ${etat ? `État : ${etat.toLowerCase()}. ` : ""}Défaut${d.length > 1 ? "s" : ""} signalé${d.length > 1 ? "s" : ""} : ${d.map((x) => x.text.toLowerCase()).join(" ; ")}. Tout est visible en photo.`;
      if (a.noDefectConfirmed) return `Bonjour ! ${etat ? `${etat}, ` : ""}aucun défaut constaté.`;
      return null;
    }
    case "envoi":
      return `Bonjour ! J'envoie ${s.messaging.shippingDelay} après l'achat.`;
    case "dispo":
      return "Bonjour, oui, l'article est toujours disponible !";
    case "dernier_prix": {
      const asking = a.pricing?.askingPrice ?? null;
      const last = lastPriceOf(a, s);
      if (asking === null || floorOf(a, s) === null) return replyFromSheet("prix", a, s);
      if (last === null) return "Bonjour ! Le prix affiché est déjà mon dernier prix, je ne peux pas descendre davantage.";
      return `Bonjour ! Je peux vous le laisser à ${eur(last)} au lieu de ${eur(asking)}. Faites-moi une offre à ce prix avec le bouton « Faire une offre » et je l'accepte.`;
    }
    case "prix":
      return `Bonjour ! Vous pouvez me faire une offre avec le bouton « Faire une offre ». Pour un lot, je fais ${s.negotiation.lotDiscount2} % à partir de 2 articles${
        s.negotiation.lotDiscount3 > s.negotiation.lotDiscount2 ? ` et ${s.negotiation.lotDiscount3} % à partir de 3` : ""
      }.`;
    case "taille": {
      const taille = ok("taille");
      if (!taille) return null;
      const coupe = ok("coupe");
      return `Bonjour ! C'est une taille ${taille}${coupe ? `, coupe ${coupe.toLowerCase()}` : ""}.${a.measurements.some((x) => x.value.trim()) ? " Les mesures à plat sont dans l'annonce." : ""}`;
    }
    case "matiere": {
      const m = ok("matiere");
      return m ? `Bonjour ! Composition : ${m}.` : null;
    }
    default:
      return null;
  }
}

export const isVintedCondition = (v: string) => CONDITIONS.some((c) => c.toLowerCase() === v.trim().toLowerCase());

/**
 * Prochain créneau libre : au moins `spacingMinutes` après la dernière action prévue (plus une variation de 0 à 5 min),
 * dans la plage horaire autorisée, et dans une heure choisie si `hours` est fourni.
 */
export function nextSlot(after: number, busy: number[], s: VintedSettings, hours?: number[], jitter = 0): number {
  const gap = s.spacingMinutes * 60_000;
  let t = Math.max(after, ...busy.map((b) => b + gap)) + Math.round(jitter * 5 * 60_000);
  for (let i = 0; i < 24 * 14; i++) {
    const d = new Date(t);
    const h = d.getHours();
    const inWindow = h >= s.activeHours[0] && h < s.activeHours[1];
    const inHours = !hours?.length || hours.includes(h);
    const clash = busy.some((b) => Math.abs(b - t) < gap);
    if (inWindow && inHours && !clash) return t;
    if (clash) {
      t = Math.max(...busy.filter((b) => Math.abs(b - t) < gap)) + gap;
      continue;
    }
    d.setMinutes(0, 0, 0);
    t = d.getTime() + 3_600_000;
  }
  return t;
}
