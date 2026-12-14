import "server-only";
import type { Listing, Message, VintedImport } from "@/lib/vinted/types";
import { clock, conversations, getArticle, getSettings, imports, journal, listings, patchStock, saveSettings } from "./db";

/**
 * Relevés de vinted.fr par l'extension (mode assisté) : votre dressing, la page d'une de vos annonces,
 * une conversation ouverte. Rien n'est demandé à Vinted : l'extension lit seulement ce que vous affichez.
 * Les annonces deviennent des articles REWEAR (créés par l'app ouverte sur le PC, voir vinted-import.tsx),
 * les conversations rejoignent l'onglet Messages.
 */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const ITEM_ID = /^\d{3,15}$/;
/** Seules les images de Vinted sont acceptées (elles sont ensuite téléchargées par le PC). */
export const VINTED_IMAGE = /^https:\/\/images\d*\.vinted\.net\/[^\s"'<>]{10,600}$/;
const STATUSES = ["en_ligne", "vendue", "reservee", "masquee"] as const;

export interface SyncResult {
  nouvelles: number;
  misesAJour: number;
}

function itemUrl(itemId: string, url: unknown) {
  const u = typeof url === "string" ? url.split(/[?#]/)[0] : "";
  return /^https:\/\/www\.vinted\.[a-z.]{2,6}\/items\/\d{3,15}/.test(u) ? u.slice(0, 300) : `https://www.vinted.fr/items/${itemId}`;
}

/** Fusionne un relevé avec ce qui est déjà connu (le dressing ne connaît ni la description ni toutes les photos). */
function mergeImport(raw: Record<string, unknown>, detailed: boolean, now: number): { rec: VintedImport; isNew: boolean } | null {
  const itemId = str(raw.itemId, 20);
  if (!ITEM_ID.test(itemId)) return null;
  const prev = imports.get(itemId);
  const photos = (Array.isArray(raw.photos) ? raw.photos : []).filter((u): u is string => typeof u === "string" && VINTED_IMAGE.test(u)).slice(0, 20);
  const thumb = typeof raw.thumb === "string" && VINTED_IMAGE.test(raw.thumb) ? raw.thumb : null;
  const status = STATUSES.includes(raw.status as (typeof STATUSES)[number]) ? (raw.status as VintedImport["status"]) : (prev?.status ?? "en_ligne");
  const category = (Array.isArray(raw.category) ? raw.category : []).map((c) => str(c, 60)).filter(Boolean).slice(0, 6);
  const or = (v: string, k: "title" | "brand" | "size" | "etat" | "couleur" | "matiere") => v || prev?.[k] || "";
  const rec: VintedImport = {
    itemId,
    url: itemUrl(itemId, raw.url),
    title: or(str(raw.title, 120), "title"),
    description: detailed ? text(raw.description, 4000) : (prev?.description ?? null),
    price: num(raw.price) ?? prev?.price ?? 0,
    brand: or(str(raw.brand, 60), "brand"),
    size: or(str(raw.size, 60), "size"),
    etat: or(str(raw.etat, 40), "etat"),
    couleur: or(str(raw.couleur, 60), "couleur"),
    matiere: or(str(raw.matiere, 80), "matiere"),
    category: category.length ? category : (prev?.category ?? []),
    photos: photos.length && detailed ? photos : (prev?.photos ?? []),
    thumb: thumb ?? prev?.thumb ?? null,
    views: num(raw.views) ?? prev?.views ?? null,
    favorites: num(raw.favorites) ?? prev?.favorites ?? null,
    status,
    seenAt: now,
    detailedAt: detailed ? now : (prev?.detailedAt ?? null),
    articleId: prev?.articleId ?? null,
    importedLevel: prev?.importedLevel ?? null,
  };
  if (!rec.title) return null;
  return { rec, isNew: !prev };
}

/** Annonce en ligne de REWEAR qui correspond à ce relevé : par numéro, par adresse. */
function listingOf(rec: VintedImport) {
  return listings.get(`vl_${rec.itemId}`) ?? listings.active().find((l) => l.url === rec.url) ?? null;
}

/**
 * Nouvelle annonce sur le dressing, inconnue de REWEAR : si un article a été republié (lot confirmé à la main,
 * sans adresse) avec ce même titre, c'est elle. On la relie au lieu de créer un article en double.
 */
function adoptRepublished(rec: VintedImport): VintedImport {
  if (rec.articleId) return rec;
  const l = listings.active().find((x) => !x.url && x.title.trim() === rec.title.trim());
  if (!l) return rec;
  listings.put({ ...l, url: rec.url });
  return { ...rec, articleId: l.articleId, importedLevel: "complet" };
}

/** Annonce déjà reliée à un article : vues, favoris, prix et vente suivent ce que montre Vinted. */
function followListing(rec: VintedImport, now: number) {
  if (!rec.articleId) return;
  const a = getArticle(rec.articleId);
  if (!a) return;
  const l = listingOf(rec);
  if (l) {
    const sold = rec.status === "vendue" && l.status === "en_ligne";
    listings.put({ ...l, price: rec.price, views: rec.views ?? l.views, favorites: rec.favorites ?? l.favorites, status: sold ? "vendue" : l.status, endedAt: sold ? now : l.endedAt });
    if (sold) journal(now, "vous", "Vendu sur Vinted", a.id, `${a.stock?.ref ?? "Article"} : vendu (relevé par l'extension).`);
  }
  const stage = a.stock?.stage;
  patchStock(
    a.id,
    {
      views: rec.views ?? a.stock?.views ?? null,
      favorites: rec.favorites ?? a.stock?.favorites ?? null,
      ...(rec.status === "vendue" && stage === "en_ligne" ? { stage: "vendu" as const, soldAt: now, salePrice: rec.price } : {}),
    },
    now,
  );
}

/** Nom affiché du compte : votre pseudo Vinted, lu sur votre dressing (remplace le nom par défaut ou celui de la démo). */
function adoptUsername(raw: unknown) {
  const name = str(raw, 60);
  if (!/^[\w.-]{2,60}$/.test(name)) return;
  const s = getSettings();
  const cur = s.account.name.trim();
  if (cur && cur !== "Boutique de démonstration" && cur !== "Mon compte Vinted") return;
  saveSettings({ ...s, account: { ...s.account, name } });
}

/**
 * Réparation : une annonce relevée sur le dressing est reliée à un article du stock, mais sa fiche d'annonce
 * pointe encore vers un article supprimé (et souvent « retirée »). Elle revient à l'article actuel, avec
 * l'étape de son stock : sans ça, elle disparaît de Republier.
 */
export function reconcileListings(now = clock()): number {
  let fixed = 0;
  for (const rec of imports.all()) {
    if (!rec.articleId) continue;
    const a = getArticle(rec.articleId);
    if (!a || a.demo) continue;
    const l = listings.get(`vl_${rec.itemId}`);
    if (!l || l.articleId === a.id || getArticle(l.articleId)) continue;
    const stage = a.stock?.stage;
    const sold = rec.status === "vendue" || stage === "vendu" || stage === "expedie";
    const online = !sold && stage === "en_ligne" && !listings.ofArticle(a.id).some((x) => x.status === "en_ligne");
    listings.put({ ...l, articleId: a.id, status: sold ? "vendue" : online ? "en_ligne" : l.status, endedAt: online ? null : l.endedAt, url: l.url ?? rec.url });
    journal(now, "systeme", "Annonce Vinted rattachée", a.id, `« ${rec.title} » était liée à un article supprimé du stock.`);
    fixed++;
  }
  return fixed;
}

export function syncCloset(items: unknown[], username?: unknown): SyncResult {
  const now = clock();
  adoptUsername(username);
  const r: SyncResult = { nouvelles: 0, misesAJour: 0 };
  for (const raw of items.slice(0, 300)) {
    if (!raw || typeof raw !== "object") continue;
    const m = mergeImport(raw as Record<string, unknown>, false, now);
    if (!m) continue;
    if (m.isNew) m.rec = adoptRepublished(m.rec);
    imports.put(m.rec, now);
    followListing(m.rec, now);
    if (m.isNew) r.nouvelles++;
    else r.misesAJour++;
  }
  return r;
}

export function syncItem(item: unknown): SyncResult {
  const now = clock();
  if (!item || typeof item !== "object") return { nouvelles: 0, misesAJour: 0 };
  const m = mergeImport(item as Record<string, unknown>, true, now);
  if (!m) return { nouvelles: 0, misesAJour: 0 };
  if (m.isNew) m.rec = adoptRepublished(m.rec);
  imports.put(m.rec, now);
  followListing(m.rec, now);
  return { nouvelles: m.isNew ? 1 : 0, misesAJour: m.isNew ? 0 : 1 };
}

/** Conversation affichée sur vinted.fr : enregistrée (ou complétée) dans Messages, reliée à l'article si on le connaît. */
export function syncConversation(raw: unknown): { id: string; messages: number; linked: boolean } | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const threadId = str(c.threadId, 64);
  if (!/^[0-9a-zA-Z-]{6,64}$/.test(threadId)) return null;
  const buyer = str(c.buyer, 60) || "Membre Vinted";
  const itemId = ITEM_ID.test(str(c.itemId, 20)) ? str(c.itemId, 20) : null;
  const msgs = (Array.isArray(c.messages) ? c.messages : [])
    .map((m) => (m && typeof m === "object" ? (m as Record<string, unknown>) : null))
    .filter((m): m is Record<string, unknown> => !!m && !!text(m.text, 2000))
    .slice(-200);
  const now = clock();
  const id = `vt_${threadId}`;
  const prev = conversations.get(id);
  const rec = itemId ? imports.get(itemId) : null;
  const articleIds = rec?.articleId ? [rec.articleId] : (prev?.articleIds ?? []);
  // pas d'heure exacte sur la page : l'ordre est gardé, les nouveaux messages prennent l'heure du relevé
  const base = prev?.createdAt ?? now - msgs.length * 1000;
  const known = prev?.messages ?? [];
  msgs.forEach((m, i) => {
    const at = known[i]?.at ?? Math.max(base + i * 1000, now - (msgs.length - i) * 1000);
    const msg: Message = {
      id: `${id}_${i}`,
      conversationId: id,
      at,
      sender: m.mine ? "vous" : "acheteur",
      text: text(m.text, 2000),
      status: m.mine ? "envoye" : "recu",
      origin: m.mine ? "vous" : undefined,
    };
    conversations.putMessage(msg);
  });
  const updatedAt = msgs.length > known.length ? now : (prev?.updatedAt ?? now);
  conversations.put({
    id,
    articleIds,
    buyer,
    createdAt: prev?.createdAt ?? base,
    updatedAt,
    vinted: { threadId, itemId, itemTitle: str(c.itemTitle, 120) || rec?.title || "", url: `https://www.vinted.fr/inbox/${threadId}`, syncedAt: now },
  });
  return { id, messages: msgs.length, linked: articleIds.length > 0 };
}

/** L'app a créé (ou complété) l'article de cette annonce : l'annonce en ligne et ses conversations y sont reliées. */
export function linkImport(itemId: string, articleId: string, level: "miniature" | "complet"): VintedImport | null {
  const rec = imports.get(itemId);
  const a = getArticle(articleId);
  if (!rec || !a) return null;
  const now = clock();
  const first = !rec.articleId;
  const next: VintedImport = { ...rec, articleId, importedLevel: level };
  imports.put(next, now);
  const lid = `vl_${itemId}`;
  if (!listings.get(lid)) {
    const l: Listing = {
      id: lid,
      articleId,
      status: rec.status === "vendue" ? "vendue" : "en_ligne",
      title: rec.title,
      price: rec.price,
      photoOrder: [...a.photoIds],
      publishedAt: now,
      endedAt: rec.status === "vendue" ? now : null,
      views: rec.views ?? 0,
      favorites: rec.favorites ?? 0,
      republishOf: null,
      manual: true,
      url: rec.url,
    };
    listings.put(l);
  } else {
    const l = listings.get(lid)!;
    // annonce restée attachée à un article supprimé du stock : elle revient au nouvel article
    if (l.articleId !== articleId && !getArticle(l.articleId)) {
      listings.put({ ...l, articleId, status: rec.status === "vendue" ? "vendue" : "en_ligne", endedAt: rec.status === "vendue" ? (l.endedAt ?? now) : null, url: rec.url, photoOrder: [...a.photoIds] });
      journal(now, "systeme", "Annonce Vinted rattachée", articleId, `« ${rec.title} » était liée à un article supprimé du stock.`);
    } else listings.put({ ...l, photoOrder: [...a.photoIds] });
  }
  for (const conv of conversations.all()) {
    if (conv.vinted?.itemId === itemId && !conv.articleIds.includes(articleId)) {
      conversations.put({ id: conv.id, articleIds: [articleId], buyer: conv.buyer, createdAt: conv.createdAt, updatedAt: conv.updatedAt, vinted: conv.vinted });
    }
  }
  if (first) journal(now, "vous", "Annonce Vinted importée", articleId, `${a.stock?.ref ?? "Article"} : « ${rec.title} » (${rec.url}).`);
  return next;
}
