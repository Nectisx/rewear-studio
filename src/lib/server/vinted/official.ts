import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Article } from "@/lib/types";
import type { Listing, OfficialStatus, Order, VintedSettings, VpiOntology } from "@/lib/vinted/types";
import { mappingOf, proBrand, proDescription, proProblems, proTitle } from "@/lib/vinted/pro";
import { meta, setMeta } from "../store/db";
import { linkSecret, readSecrets } from "../secrets";
import type { PublishInput, VintedConnector, VintedEvent } from "./connector";
import { getArticle, getSettings, journal, listings, notify, orders, patchStock, vid } from "./db";
import { createItems, deleteItems, getOrder, getShipment, itemStatus, listOrders, VpiError, type VpiEnv, type VpiItemInput } from "./vpi";

/**
 * Connecteur « API officielle » (Vinted Pro Integrations).
 * Le moteur reste synchrone : publier ou retirer une annonce la met en file d'attente, et la synchronisation
 * (appelée à chaque passage du moteur, au plus toutes les 2 minutes) parle à Vinted, puis remonte les ventes.
 * La messagerie et les offres n'existent pas dans cette API : elles restent en mode assisté.
 */

const SYNC_EVERY = 2 * 60_000;
const ORDERS_EVERY = 5 * 60_000;
const STATUS_EVERY = 30 * 60_000;
const PHOTO_LINK_TTL = 7 * 86_400_000;
const BATCH = 10;

// ---------------------------------------------------------------------------
// Jeton, référentiel, état
// ---------------------------------------------------------------------------

export const tokenFor = (env: VpiEnv) => readSecrets().vpi?.[env]?.trim() || null;

export function getOntology(): VpiOntology | null {
  const raw = meta("vpi_ontology");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as VpiOntology;
  } catch {
    return null;
  }
}
export const setOntology = (o: VpiOntology) => setMeta("vpi_ontology", JSON.stringify(o));

export function officialStatus(s: VintedSettings): OfficialStatus {
  const o = getOntology();
  return {
    configured: !!tokenFor(s.account.environment),
    environment: s.account.environment,
    lastSync: Number(meta("vpi_last_sync")) || null,
    lastError: meta("vpi_last_error") || null,
    ontology: { loaded: !!o, source: o?.source ?? null, categories: o?.leaves.length ?? 0, fetchedAt: o?.fetchedAt ?? null },
  };
}

// ---------------------------------------------------------------------------
// Liens publics temporaires vers les photos (Vinted les télécharge)
// ---------------------------------------------------------------------------

export function photoLinkToken(key: string, expiresAt: number) {
  const payload = Buffer.from(JSON.stringify({ k: key, e: expiresAt })).toString("base64url");
  const sig = createHmac("sha256", linkSecret()).update(`rewear-photo:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}

export function readPhotoLinkToken(token: string): string | null {
  const [payload, sig] = token.replace(/\.jpe?g$/i, "").split(".");
  if (!payload || !sig) return null;
  const want = createHmac("sha256", linkSecret()).update(`rewear-photo:${payload}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { k, e } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { k: string; e: number };
    return typeof k === "string" && typeof e === "number" && e > Date.now() ? k : null;
  } catch {
    return null;
  }
}

const photoUrl = (base: string, key: string) => `${base.replace(/\/$/, "")}/api/public/photo/${photoLinkToken(key, Date.now() + PHOTO_LINK_TTL)}.jpg`;

// ---------------------------------------------------------------------------
// Construction de l'annonce
// ---------------------------------------------------------------------------

export function itemReference(a: Article, round: number) {
  const ref = a.stock?.ref ?? a.id.slice(0, 8);
  return round ? `${ref}-R${round}` : ref;
}

export function buildItem(a: Article, l: Listing, s: VintedSettings, o: VpiOntology): VpiItemInput {
  const m = mappingOf(a);
  const keys = l.remote?.photoKeys ?? [];
  const item: VpiItemInput = {
    title: l.title.slice(0, 100) || proTitle(a),
    description: proDescription(a),
    price: l.price,
    currency: "EUR",
    brand: proBrand(a, m),
    catalog_id: m.catalogId!,
    package_size_id: m.packageSizeId!,
    photo_urls: keys.slice(0, o.rules.maxPhotos ?? 20).map((k) => photoUrl(s.account.publicUrl, k)),
    item_reference: l.remote?.marketplaceId ?? itemReference(a, 0),
    is_draft: s.account.asDraft,
  };
  if (m.sizeId !== null) item.size_id = m.sizeId;
  if (m.colorIds.length) item.color_ids = m.colorIds.slice(0, 2);
  if (m.conditionId !== null) {
    if (o.conditionMode === "attribute") item.item_attributes = [{ item_attribute_id: "condition", item_attribute_option_ids: [m.conditionId] }];
    else item.status_id = m.conditionId;
  }
  return item;
}

// ---------------------------------------------------------------------------
// Connecteur (synchrone : file d'attente)
// ---------------------------------------------------------------------------

function pendingEvents(): VintedEvent[] {
  try {
    return JSON.parse(meta("vpi_events") ?? "[]") as VintedEvent[];
  } catch {
    return [];
  }
}
const pushEvents = (ev: VintedEvent[]) => setMeta("vpi_events", JSON.stringify([...pendingEvents(), ...ev]));

/** Ce qui empêche d'envoyer cet article à Vinted par l'API officielle (liste vide : prêt). */
export function officialProblems(articleId: string): string[] {
  const a = getArticle(articleId);
  return a ? proProblems(a, getOntology(), getSettings().account) : ["Article introuvable."];
}

export class OfficialVinted implements VintedConnector {
  readonly kind = "officiel" as const;

  publish(input: PublishInput, now: number): Listing {
    const s = getSettings();
    const a = getArticle(input.articleId);
    if (!a) throw new Error("Article introuvable.");
    const problems = proProblems(a, getOntology(), s.account);
    if (problems.length) throw new Error(`${a.stock?.ref ?? "Article"} pas prêt pour Vinted : ${problems.join(" ")}`);
    const m = mappingOf(a);
    const byPhoto = new Map(m.photos.map((x) => [x.photoId, x.key]));
    const photoKeys = input.photoOrder.map((id) => byPhoto.get(id)).filter((k): k is string => !!k);
    const round = listings.ofArticle(a.id).length;
    const l: Listing = {
      id: vid("vpi"),
      articleId: a.id,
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
      remote: { itemId: null, status: "EN_ATTENTE", errors: [], pending: "create", photoKeys, lastCheck: null, marketplaceId: itemReference(a, round) },
    };
    listings.put(l);
    return l;
  }

  unpublish(l: Listing, now: number) {
    const r = l.remote;
    listings.put({ ...l, status: "retiree", endedAt: now, remote: r ? { ...r, pending: r.itemId ? "delete" : null } : r });
    return true;
  }

  /** Pas de messagerie dans l'API officielle : la réponse reste à envoyer à la main. */
  sendMessage() {
    return false;
  }
  /** Pas d'offres dans l'API officielle. */
  answerOffer() {
    return false;
  }
  /** L'expédition se fait en déposant le colis ; l'app note simplement l'étape. */
  markShipped() {
    return true;
  }
  /** L'API officielle ne donne pas accès aux favoris ni aux messages. */
  offerToLiker() {
    return false;
  }
  pull(): VintedEvent[] {
    const ev = pendingEvents();
    if (ev.length) setMeta("vpi_events", "[]");
    return ev;
  }
}

// ---------------------------------------------------------------------------
// Synchronisation avec Vinted (asynchrone, espacée)
// ---------------------------------------------------------------------------

function fail(l: Listing, now: number, why: string) {
  listings.put({ ...l, status: "retiree", endedAt: now, remote: { ...l.remote!, pending: null, status: "REFUSEE", errors: [why] } });
  const a = getArticle(l.articleId);
  if (a?.stock?.stage === "en_ligne" && !listings.ofArticle(l.articleId).some((x) => x.id !== l.id && x.status === "en_ligne"))
    patchStock(l.articleId, { stage: "atelier" }, now);
  notify(now, "info", `Vinted a refusé ${a?.stock?.ref ?? "l'annonce"}`, why, l.articleId);
  journal(now, "systeme", "Publication refusée par Vinted", l.articleId, why);
}

/** Identifiants de commande : entiers (int64) chez Vinted ; comparaison texte en secours. */
function later(a: string, b: string) {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) return BigInt(a) > BigInt(b);
  return a > b;
}

let syncing: Promise<void> | null = null;

/** Un passage de synchronisation, si le compte officiel est relié et que le délai est écoulé. */
export function syncOfficial(now: number, force = false): Promise<void> {
  const s = getSettings();
  if (s.connector !== "officiel" || !s.account.linked) return Promise.resolve();
  if (!force && Date.now() < Number(meta("vpi_next_sync") ?? 0)) return Promise.resolve();
  if (!syncing)
    syncing = runSync(s, now, force).finally(() => {
      syncing = null;
    });
  return syncing;
}

async function runSync(s: VintedSettings, now: number, force: boolean) {
  setMeta("vpi_next_sync", String(Date.now() + SYNC_EVERY));
  const env = s.account.environment;
  const token = tokenFor(env);
  if (!token) {
    setMeta("vpi_last_error", "Aucun jeton Vinted Pro enregistré pour cet environnement.");
    return;
  }
  const o = getOntology();
  try {
    // 1. nouvelles annonces (par petits paquets)
    const toCreate = listings.all().filter((l) => l.remote?.pending === "create" && l.status === "en_ligne").slice(0, BATCH);
    if (toCreate.length && o) {
      const ready: { l: Listing; item: VpiItemInput }[] = [];
      for (const l of toCreate) {
        const a = getArticle(l.articleId);
        if (!a) {
          fail(l, now, "Article supprimé du stock.");
          continue;
        }
        ready.push({ l, item: buildItem(a, l, s, o) });
      }
      if (ready.length) {
        try {
          const res = await createItems(env, token, ready.map((x) => x.item));
          const byRef = new Map((res.items ?? []).map((x) => [x.item_reference, x.item_id]));
          for (const { l, item } of ready) {
            const id = byRef.get(item.item_reference) ?? null;
            if (!id) {
              fail(l, now, "Vinted n'a pas renvoyé d'identifiant pour cette annonce.");
              continue;
            }
            listings.put({ ...l, remote: { ...l.remote!, itemId: id, pending: null, status: "IN_PROGRESS", lastCheck: null } });
            journal(now, "systeme", "Envoyé à Vinted", l.articleId, `${item.item_reference} : en cours de validation par Vinted${item.is_draft ? " (brouillon)" : ""}.`);
          }
        } catch (e) {
          if (e instanceof VpiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403 && e.status !== 429) {
            for (const { l } of ready) fail(l, now, e.message);
          } else throw e;
        }
      }
    }

    // 2. annonces à retirer
    const toDelete = listings.all().filter((l) => l.remote?.pending === "delete" && l.remote.itemId);
    if (toDelete.length) {
      await deleteItems(env, token, toDelete.map((l) => l.remote!.itemId!));
      for (const l of toDelete) {
        listings.put({ ...l, remote: { ...l.remote!, pending: null, status: "DELETED" } });
        journal(now, "systeme", "Retirée de Vinted", l.articleId, `${l.remote!.marketplaceId ?? ""} supprimée sur Vinted.`);
      }
    }

    // 3. statut des annonces (en cours de validation : à chaque passage ; en ligne : toutes les 30 min)
    for (const l of listings.all()) {
      const r = l.remote;
      if (!r?.itemId || l.status !== "en_ligne" || r.pending) continue;
      if (!force && r.status === "ACTIVE" && r.lastCheck && Date.now() - r.lastCheck < STATUS_EVERY) continue;
      const st = await itemStatus(env, token, r.itemId);
      const status = (st.status ?? r.status).toUpperCase();
      const errors = (st.errors ?? []).map((x) => [x.field, x.message].filter(Boolean).join(" : "));
      const next: Listing = { ...l, remote: { ...r, status, errors, lastCheck: Date.now() } };
      listings.put(next);
      if (status === "ACTIVE" && r.status !== "ACTIVE") {
        notify(now, "info", `${getArticle(l.articleId)?.stock?.ref ?? "Annonce"} est en ligne sur Vinted`, s.account.asDraft ? "Brouillon créé : publiez-le depuis Vinted." : "Validée par Vinted.", l.articleId);
        journal(now, "systeme", "En ligne sur Vinted", l.articleId, "Annonce validée par Vinted.");
      } else if (/ERROR/.test(status)) fail(next, now, errors.join(" ; ") || `Vinted : ${status}.`);
      else if (status === "DELETED") listings.put({ ...next, status: "retiree", endedAt: now });
    }

    // 4. commandes (toutes les 5 min)
    if (force || Date.now() >= Number(meta("vpi_next_orders") ?? 0)) {
      setMeta("vpi_next_orders", String(Date.now() + ORDERS_EVERY));
      const after = meta("vpi_orders_after");
      const known = new Set(orders.all().map((x) => x.remoteId).filter(Boolean));
      const list = (await listOrders(env, token, after)).orders ?? [];
      const events: VintedEvent[] = [];
      let maxId = after;
      for (const ord of list) {
        const id = String(ord.id);
        if (!maxId || later(id, maxId)) maxId = id;
        if (known.has(id)) continue;
        const full = await getOrder(env, token, id);
        const refs = (full.items ?? []).map((i) => i.item_reference).filter((x): x is string => !!x);
        const articleIds = [
          ...new Set(
            refs.flatMap((ref) => listings.all().filter((l) => l.remote?.marketplaceId === ref).map((l) => l.articleId)),
          ),
        ];
        if (!articleIds.length) continue; // commande d'articles gérés hors de l'app
        events.push({ type: "sale", articleIds, buyer: "acheteur Vinted", price: Number(full.amount ?? 0) || 0, offerId: null, labelCode: null, remoteId: id });
      }
      if (maxId && maxId !== after) setMeta("vpi_orders_after", maxId);
      if (events.length) pushEvents(events);
    }

    // 5. transporteur et suivi des commandes à expédier
    for (const ord of orders.all()) {
      if (!ord.remoteId || ord.tracking || ord.status !== "a_expedier") continue;
      try {
        const sh = await getShipment(env, token, ord.remoteId);
        if (sh.tracking_code) orders.put({ ...ord, carrier: sh.carrier?.name ?? null, tracking: sh.tracking_code, labelCode: `VPI-${ord.remoteId}` });
      } catch (e) {
        if (!(e instanceof VpiError) || e.status !== 404) throw e;
      }
    }
    setMeta("vpi_last_sync", String(Date.now()));
    setMeta("vpi_last_error", "");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Synchronisation impossible.";
    if (meta("vpi_last_error") !== msg) journal(now, "systeme", "Synchronisation Vinted impossible", null, msg);
    setMeta("vpi_last_error", msg);
  }
}

export const isOfficialLabel = (o: Order) => !!o.remoteId && !!o.labelCode?.startsWith("VPI-");

/** Article : clé du stock à partir de la référence envoyée à Vinted. */
export function articleOfReference(ref: string) {
  return listings.all().find((l) => l.remote?.marketplaceId === ref)?.articleId ?? null;
}
