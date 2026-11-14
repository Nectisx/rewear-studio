import "server-only";
import { createHmac } from "node:crypto";
import type { VpiOntology } from "@/lib/vinted/types";

/**
 * Client de l'API officielle Vinted Pro Integrations (https://pro-docs.svc.vinted.com).
 * Réservée aux comptes Vinted Pro inscrits sur la liste d'autorisation de Vinted. Chaque requête est signée :
 *   X-Vpi-Access-Key : clé d'accès
 *   X-Vpi-Hmac-Sha256 : t={horodatage},v1={HMAC-SHA256(clé de signature, "t.MÉTHODE.chemin?requête.clé d'accès.corps")}
 * Le jeton du portail Vinted Pro se présente sous la forme « clé d'accès,clé de signature ».
 */

export type VpiEnv = "sandbox" | "production";

export const VPI_BASES: Record<VpiEnv, string> = {
  production: "https://pro.svc.vinted.com",
  sandbox: "https://pro-public-sandbox.svc.vinted.com",
};

function baseFor(env: VpiEnv) {
  // VPI_BASE_URL : serveur de test local (tests automatiques)
  return (process.env.VPI_BASE_URL?.trim() || VPI_BASES[env]).replace(/\/$/, "");
}

export class VpiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details: { field?: string; message?: string }[] = [],
  ) {
    super(message);
  }
}

export function splitToken(token: string) {
  const parts = token.split(",").map((x) => x.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new VpiError("Jeton illisible : collez-le tel que le portail Vinted Pro le donne (« clé d'accès,clé de signature »).", 400, "bad_token");
  return { accessKey: parts[0], signingKey: parts[1] };
}

export function signRequest(signingKey: string, ts: number, method: string, pathWithQuery: string, accessKey: string, body: string) {
  return createHmac("sha256", signingKey).update([String(ts), method.toUpperCase(), pathWithQuery, accessKey, body].join(".")).digest("hex");
}

const MESSAGES: Record<number, string> = {
  401: "Vinted refuse le jeton (invalide, expiré, ou d'un autre environnement).",
  403: "Accès refusé : ce compte n'est pas (encore) autorisé à utiliser Vinted Pro Integrations.",
  404: "Introuvable chez Vinted.",
  409: "Plus d'emplacement libre pour de nouvelles annonces (500 par défaut).",
  429: "Trop de requêtes : Vinted demande de ralentir.",
};

export async function vpiRequest<T>(env: VpiEnv, token: string, method: "GET" | "POST" | "PUT" | "DELETE", pathWithQuery: string, body?: unknown, accept = "application/json"): Promise<T> {
  const { accessKey, signingKey } = splitToken(token);
  const raw = body === undefined ? "" : JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000);
  let res: Response;
  try {
    res = await fetch(baseFor(env) + pathWithQuery, {
      method,
      headers: {
        "X-Vpi-Access-Key": accessKey,
        "X-Vpi-Hmac-Sha256": `t=${ts},v1=${signRequest(signingKey, ts, method, pathWithQuery, accessKey, raw)}`,
        Accept: accept,
        ...(raw ? { "Content-Type": "application/json" } : {}),
      },
      body: raw || undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new VpiError("Vinted injoignable depuis ce PC (connexion Internet ?).", 0, "network");
  }
  if (res.ok) {
    if (accept !== "application/json") return (await res.arrayBuffer()) as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  }
  let details: { field?: string; message?: string }[] = [];
  let code = `http_${res.status}`;
  try {
    const j = (await res.json()) as unknown;
    if (Array.isArray(j)) details = j as typeof details;
    else if (j && typeof j === "object") {
      const o = j as Record<string, unknown>;
      if (Array.isArray(o.errors)) details = o.errors as typeof details;
      else if (typeof o.message === "string") details = [{ message: o.message }];
      if (typeof o.code === "string") code = o.code;
    }
  } catch {
    // corps vide ou non JSON
  }
  const detail = details.map((d) => [d.field, d.message].filter(Boolean).join(" : ")).filter(Boolean).join(" ; ");
  throw new VpiError([MESSAGES[res.status] ?? `Vinted répond ${res.status}.`, detail].filter(Boolean).join(" "), res.status, code, details);
}

// ---------------------------------------------------------------------------
// Référentiel (ontologies) : v1 par défaut, v2 quand Vinted l'a activée pour le compte
// ---------------------------------------------------------------------------

type Any = Record<string, unknown>;
const arr = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : v && typeof v === "object" ? (Object.entries(v as Any).map(([id, x]) => ({ id, ...(x as Any) })) as Any[]) : []);
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const ids = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

export function normalizeOntology(raw: unknown, source: "v1" | "v2", now: number): VpiOntology {
  const r = (raw ?? {}) as Any;
  const e = (source === "v1" ? (r.enumerations as Any) : r) ?? {};
  const version = (r.version as Any) ?? {};
  const rules = (r.validation_rules as Any) ?? {};
  const leaves: VpiOntology["leaves"] = [];
  const walk = (nodes: Any[], path: string[]) => {
    for (const n of nodes) {
      const id = num(n.id);
      const children = arr(source === "v1" ? n.catalogs : n.categories);
      const p = [...path, str(n.title)];
      if (children.length) walk(children, p);
      else if (id !== null) leaves.push({ id, path: p, sizeGroupIds: ids(n.size_group_ids), packageSizeGroupIds: ids(n.package_size_group_ids) });
    }
  };
  walk(arr(source === "v1" ? e.catalogs : e.categories), []);

  const sizeGroups: VpiOntology["sizeGroups"] = {};
  for (const g of arr(e.size_groups))
    sizeGroups[str(g.id)] = { title: str(g.title), sizes: arr(g.sizes).flatMap((x) => (num(x.id) !== null ? [{ id: num(x.id)!, title: str(x.title) }] : [])) };

  const packageSizes: VpiOntology["packageSizes"] = {};
  const pkg = (x: Any) => (num(x.id) !== null ? [{ id: num(x.id)!, title: str(x.title), detail: str(x.weight_description) }] : []);
  if (source === "v1") packageSizes.tous = arr(e.package_sizes).flatMap(pkg);
  else for (const g of arr(e.package_size_groups)) packageSizes[str(g.id)] = arr(g.package_sizes).flatMap(pkg);

  let conditions: VpiOntology["conditions"] = [];
  let conditionMode: VpiOntology["conditionMode"] = "status_id";
  const condAttr = arr(e.item_attributes).find((a) => str(a.id) === "condition" || /condition|état|etat/i.test(str(a.title)));
  if (source === "v2" && condAttr) {
    conditionMode = "attribute";
    conditions = arr(condAttr.options).flatMap((o) => (num(o.id) !== null ? [{ id: num(o.id)!, title: str(o.title) }] : []));
  } else {
    conditions = arr(e.statuses).flatMap((o) => (num(o.id) !== null ? [{ id: num(o.id)!, title: str(o.title) }] : []));
    if (!conditions.length && condAttr) {
      conditionMode = "attribute";
      conditions = arr(condAttr.options).flatMap((o) => (num(o.id) !== null ? [{ id: num(o.id)!, title: str(o.title) }] : []));
    }
  }
  return {
    source,
    fetchedAt: now,
    country: str(version.country) || null,
    currency: str(version.currency) || null,
    hash: str(version.hash) || null,
    leaves,
    sizeGroups,
    packageSizes,
    conditions,
    conditionMode,
    colors: arr(e.colors).flatMap((c) => (num(c.id) !== null ? [{ id: num(c.id)!, title: str(c.title) }] : [])),
    rules: { maxPhotos: num(rules.max_photos), minPrice: num(rules.min_price), maxPrice: num(rules.max_price) },
  };
}

export async function fetchOntology(env: VpiEnv, token: string, now: number): Promise<VpiOntology> {
  // v1 reste la référence tant que Vinted n'a pas basculé le compte en v2
  try {
    const v1 = await vpiRequest<unknown>(env, token, "GET", "/api/v1/ontologies");
    const o = normalizeOntology(v1, "v1", now);
    if (o.leaves.length) return o;
  } catch (e) {
    if (!(e instanceof VpiError) || (e.status !== 404 && e.status !== 410)) throw e;
  }
  return normalizeOntology(await vpiRequest<unknown>(env, token, "GET", "/api/v2/ontologies"), "v2", now);
}

// ---------------------------------------------------------------------------
// Annonces et commandes
// ---------------------------------------------------------------------------

export interface VpiItemInput {
  title: string;
  description: string;
  price: number;
  currency: "EUR";
  brand: string;
  catalog_id: number;
  size_id?: number;
  color_ids?: number[];
  package_size_id: number;
  status_id?: number;
  item_attributes?: { item_attribute_id: string; item_attribute_option_ids: number[] }[];
  photo_urls: string[];
  item_reference: string;
  is_draft: boolean;
}

export const createItems = (env: VpiEnv, token: string, items: VpiItemInput[]) =>
  vpiRequest<{ items?: { item_id: string; item_reference: string }[] }>(env, token, "POST", "/api/v1/items", { items });

export const deleteItems = (env: VpiEnv, token: string, itemIds: string[]) => vpiRequest<unknown>(env, token, "DELETE", "/api/v1/items", { item_ids: itemIds });

export const itemStatus = (env: VpiEnv, token: string, itemId: string) =>
  vpiRequest<{ status?: string; marketplace_item_id?: string | number | null; errors?: { field?: string; message?: string }[] }>(env, token, "GET", `/api/v1/items/${encodeURIComponent(itemId)}/status`);

export const listOrders = (env: VpiEnv, token: string, afterId: string | null) =>
  vpiRequest<{ orders?: { id: string | number; status?: string; created_at?: string }[] }>(env, token, "GET", `/api/v1/orders${afterId ? `?after-id=${encodeURIComponent(afterId)}` : ""}`);

export const getOrder = (env: VpiEnv, token: string, id: string) =>
  vpiRequest<{
    id: string | number;
    amount?: number | string;
    currency?: string;
    status?: string;
    created_at?: string;
    items?: { id?: string; item_reference?: string; price?: number | string; title?: string }[];
  }>(env, token, "GET", `/api/v1/orders/${encodeURIComponent(id)}`);

export const getShipment = (env: VpiEnv, token: string, id: string) =>
  vpiRequest<{ carrier?: { name?: string }; tracking_code?: string | null }>(env, token, "GET", `/api/v1/orders/${encodeURIComponent(id)}/shipment`);

export const getShipmentLabel = (env: VpiEnv, token: string, id: string) =>
  vpiRequest<ArrayBuffer>(env, token, "GET", `/api/v1/orders/${encodeURIComponent(id)}/shipment-label`, undefined, "application/pdf");
