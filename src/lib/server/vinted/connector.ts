import "server-only";
import type { ConnectorKind, Conversation, Listing, Offer, Order } from "@/lib/vinted/types";
import { listings, sim, vid } from "./db";
import { OfficialVinted } from "./official";

/**
 * Une seule interface pour parler à « Vinted ». Le moteur (règles, messagerie, planning) ne sait pas
 * laquelle il utilise.
 * - MockVinted : simulateur local (faux acheteurs, messages, offres, ventes). Tout y est automatique.
 * - OfficialVinted : l'API officielle Vinted Pro Integrations (comptes Pro autorisés), voir official.ts.
 * - AssistedVinted : le vrai Vinted, sans automatisation. Chaque action devient une tâche que vous faites
 *   vous-même sur vinted.fr (les conditions d'utilisation de Vinted interdisent les outils externes et les bots).
 *   Les messages et offres reçus y sont saisis (collés) par vous.
 */

export interface PublishInput {
  articleId: string;
  title: string;
  price: number;
  photoOrder: string[];
  republishOf: string | null;
}

export type VintedEvent =
  | { type: "stats"; listingId: string; articleId: string; views: number; favorites: number }
  | { type: "favorite"; listingId: string; articleId: string; buyer: string }
  | { type: "message"; articleIds: string[]; buyer: string; text: string }
  | { type: "offer"; articleIds: string[]; buyer: string; amount: number; text?: string }
  | { type: "offer_response"; offerId: string; accepted: boolean }
  | { type: "sale"; articleIds: string[]; buyer: string; price: number; offerId: string | null; labelCode: string | null; remoteId?: string };

export interface VintedConnector {
  readonly kind: ConnectorKind;
  /** Publie (simulateur) ou renvoie null : la publication est à faire à la main (assisté). */
  publish(input: PublishInput, now: number): Listing | null;
  /** true : fait ; false : à faire à la main. */
  unpublish(listing: Listing, now: number): boolean;
  sendMessage(conv: Conversation, text: string, now: number): boolean;
  answerOffer(offer: Offer, action: "accepter" | "contre_offre" | "refuser", amount: number | null, now: number): boolean;
  markShipped(order: Order, now: number): boolean;
  /** Offre envoyée à quelqu'un qui a mis l'article en favori. false : à envoyer à la main. */
  offerToLiker(offer: Offer, now: number): boolean;
  /** Nouveaux événements depuis le dernier appel. */
  pull(now: number): VintedEvent[];
}

// ---------------------------------------------------------------------------
// Simulateur
// ---------------------------------------------------------------------------

const HOUR = 3_600_000;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function poisson(r: () => number, lambda: number) {
  const L = Math.exp(-lambda);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 50);
  return k - 1;
}

const BUYERS = ["marie_lpt", "thomas.b", "chloe_vintage", "lucas92", "ines.d", "nathan_r", "sarah_m", "hugo.fripes", "lea.p", "yanis_75", "camille.v", "alex_dressing"];
const QUESTIONS = [
  "Bonjour, quelles sont les mesures à plat ?",
  "Bonjour, il y a des défauts ?",
  "Vous envoyez quand ?",
  "Toujours disponible ?",
  "C'est quoi votre dernier prix ?",
  "Il taille comment ?",
  "C'est quelle matière ?",
  "Il a été beaucoup porté ?",
  "Remise en main propre possible à Lyon ?",
  "Vous pouvez faire une photo portée ?",
];
const nice = (n: number) => (n < 10 ? Math.round(n * 2) / 2 : Math.round(n));

export class MockVinted implements VintedConnector {
  readonly kind = "simulateur" as const;

  publish(input: PublishInput, now: number): Listing {
    const l: Listing = {
      id: vid("sim"),
      articleId: input.articleId,
      status: "en_ligne",
      title: input.title,
      price: input.price,
      photoOrder: input.photoOrder,
      publishedAt: now,
      endedAt: null,
      views: 0,
      favorites: 0,
      republishOf: input.republishOf,
      manual: false,
    };
    listings.put(l);
    listings.setSimHour(l.id, Math.floor(now / HOUR));
    return l;
  }

  unpublish(l: Listing, now: number) {
    listings.put({ ...l, status: "retiree", endedAt: now });
    return true;
  }

  sendMessage() {
    return true;
  }

  answerOffer(offer: Offer, action: "accepter" | "contre_offre" | "refuser", amount: number | null, now: number) {
    const h = Math.floor(now / HOUR);
    if (action === "accepter") sim.add(h + 1, { kind: "accepted", offerId: offer.id, articleIds: offer.articleIds, buyer: offer.buyer, amount: offer.amount });
    if (action === "contre_offre" && amount !== null) sim.add(h + 2, { kind: "counter", offerId: offer.id, articleIds: offer.articleIds, buyer: offer.buyer, amount });
    return true;
  }

  markShipped() {
    return true;
  }

  offerToLiker(offer: Offer, now: number) {
    sim.add(Math.floor(now / HOUR) + 3, { kind: "liker", offerId: offer.id, articleIds: offer.articleIds, buyer: offer.buyer, amount: offer.amount });
    return true;
  }

  pull(now: number): VintedEvent[] {
    const out: VintedEvent[] = [];
    const H = Math.floor(now / HOUR);
    const sold = new Set<string>();
    const sale = (articleIds: string[], buyer: string, price: number, offerId: string | null) => {
      if (articleIds.some((id) => sold.has(id))) return false;
      const active = listings.active().filter((l) => articleIds.includes(l.articleId));
      if (active.length !== articleIds.length) return false;
      for (const l of active) listings.put({ ...l, status: "vendue", endedAt: now });
      articleIds.forEach((id) => sold.add(id));
      out.push({ type: "sale", articleIds, buyer, price, offerId, labelCode: `SIM-${(hash(articleIds.join() + H) % 900000) + 100000}` });
      return true;
    };

    // réactions programmées des acheteurs (offre acceptée, contre-offre)
    for (const p of sim.due(H)) {
      sim.done(p.id);
      const r = rng(hash(`${p.id}`));
      const ids = p.articleIds;
      if (p.kind === "accepted") {
        sale(ids, p.buyer, p.amount, p.offerId);
      } else if (p.kind === "counter") {
        const yes = r() < 0.55;
        out.push({ type: "offer_response", offerId: p.offerId, accepted: yes });
        if (yes) sale(ids, p.buyer, p.amount, p.offerId);
      } else if (p.kind === "liker") {
        // un favori relancé : il achète au prix proposé une fois sur quatre
        const yes = r() < 0.25 && sale(ids, p.buyer, p.amount, p.offerId);
        out.push({ type: "offer_response", offerId: p.offerId, accepted: yes });
      }
    }

    // REWEAR_SIM_QUIET=1 : pas d'acheteur spontané (tests reproductibles) ; vues, favoris et réactions aux offres restent
    const quiet = process.env.REWEAR_SIM_QUIET === "1";
    for (const l of listings.active()) {
      if (sold.has(l.articleId)) continue;
      const from = listings.simHour(l.id) + 1;
      const to = Math.min(H, from + 24 * 120);
      let { views, favorites } = l;
      for (let h = from; h <= to; h++) {
        const r = rng(hash(`${l.id}:${h}`));
        const ageH = h - Math.floor(l.publishedAt / HOUR);
        const fresh = ageH < 48 ? 2 : ageH < 168 ? 1 : 0.45;
        const night = new Date(h * HOUR).getHours() < 8 ? 0.2 : 1;
        const v = poisson(r, 1.1 * fresh * night);
        views += v;
        for (let i = 0; i < v; i++)
          if (r() < 0.07) {
            favorites++;
            // l'acheteur du favori est tiré à part, pour ne pas décaler le reste de la simulation
            out.push({ type: "favorite", listingId: l.id, articleId: l.articleId, buyer: BUYERS[hash(`${l.id}:${h}:fav${i}`) % BUYERS.length] });
          }
        const buyer = BUYERS[Math.floor(r() * BUYERS.length)];
        if (quiet) continue;
        if (r() < 0.022 * fresh * night) out.push({ type: "message", articleIds: [l.articleId], buyer, text: QUESTIONS[Math.floor(r() * QUESTIONS.length)] });
        if (l.price && r() < 0.018 * fresh * night) out.push({ type: "offer", articleIds: [l.articleId], buyer, amount: nice(l.price * (0.55 + r() * 0.37)) });
        if (r() < 0.004 * fresh * night) {
          const others = listings.active().filter((o) => o.id !== l.id && !sold.has(o.articleId));
          if (others.length) {
            const o = others[Math.floor(r() * others.length)];
            out.push({
              type: "offer",
              articleIds: [l.articleId, o.articleId],
              buyer,
              amount: nice((l.price + o.price) * (0.7 + r() * 0.15)),
              text: "Bonjour, je suis intéressé(e) par ces deux articles, vous me faites un prix pour le lot ?",
            });
          }
        }
        if (r() < 0.0045 * fresh * night && sale([l.articleId], buyer, l.price, null)) break;
      }
      listings.setSimHour(l.id, to);
      if (views !== l.views || favorites !== l.favorites) {
        const cur = listings.get(l.id)!;
        listings.put({ ...cur, views, favorites });
        out.push({ type: "stats", listingId: l.id, articleId: l.articleId, views, favorites });
      }
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Vinted réel, en mode assisté (aucune action automatique sur vinted.fr)
// ---------------------------------------------------------------------------

export class AssistedVinted implements VintedConnector {
  readonly kind = "assiste" as const;
  publish() {
    return null;
  }
  unpublish() {
    return false;
  }
  sendMessage() {
    return false;
  }
  answerOffer() {
    return false;
  }
  markShipped() {
    return false;
  }
  offerToLiker() {
    return false;
  }
  pull() {
    return [];
  }
}

export function connectorFor(kind: ConnectorKind): VintedConnector {
  if (kind === "simulateur") return new MockVinted();
  if (kind === "officiel") return new OfficialVinted();
  return new AssistedVinted();
}
