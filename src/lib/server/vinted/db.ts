import "server-only";
import { getRecord, meta, putRecord, randomToken, setMeta, store } from "../store/db";
import { sendAlert } from "../alerts";
import type { Article } from "@/lib/types";
import {
  DEFAULT_SETTINGS,
  type Conversation,
  type JournalEntry,
  type Listing,
  type Message,
  type Notification,
  type Offer,
  type Order,
  type PlanItem,
  type Run,
  type Task,
  type VintedImport,
  type VintedSettings,
} from "@/lib/vinted/types";

/** Tables du moteur Vinted, dans la même base SQLite que le stock. */

export function vdb() {
  const db = store();
  // tables recréées si la base a été effacée (« Supprimer toutes mes données »)
  if ((globalThis as { __rewearVdb?: unknown }).__rewearVdb !== db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS v_listings (id TEXT PRIMARY KEY, article_id TEXT NOT NULL, json TEXT NOT NULL, sim_hour INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS v_listings_article ON v_listings(article_id);
      CREATE TABLE IF NOT EXISTS v_conversations (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS v_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS v_messages_conv ON v_messages(conversation_id);
      CREATE TABLE IF NOT EXISTS v_offers (id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_orders (id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_tasks (id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_planning (id TEXT PRIMARY KEY, due_at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_journal (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, article_id TEXT, detail TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_notifications (id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_sim (id TEXT PRIMARY KEY, due_hour INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS v_imports (item_id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS v_runs (id TEXT PRIMARY KEY, at INTEGER NOT NULL, json TEXT NOT NULL);
    `);
    // index d'article resté à l'ancienne valeur quand une annonce a changé d'article (versions précédentes)
    db.exec("UPDATE v_listings SET article_id = json_extract(json, '$.articleId') WHERE article_id <> json_extract(json, '$.articleId')");
    (globalThis as { __rewearVdb?: unknown }).__rewearVdb = db;
  }
  return db;
}

export const vid = (p: string) => `${p}_${randomToken(9)}`;

// --- réglages et horloge ----------------------------------------------------

export function getSettings(): VintedSettings {
  const raw = meta("vinted_settings");
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const s = JSON.parse(raw) as Partial<VintedSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      account: { ...DEFAULT_SETTINGS.account, ...s.account },
      republish: { ...DEFAULT_SETTINGS.republish, ...s.republish },
      messaging: { ...DEFAULT_SETTINGS.messaging, ...s.messaging },
      negotiation: { ...DEFAULT_SETTINGS.negotiation, ...s.negotiation },
      favorites: { ...DEFAULT_SETTINGS.favorites, ...s.favorites },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
export function saveSettings(s: VintedSettings) {
  setMeta("vinted_settings", JSON.stringify(s));
}

/** Horloge du moteur : l'heure réelle, plus l'avance donnée au simulateur (« Avancer de 24 h »). */
export function clock() {
  return Date.now() + Number(meta("vinted_clock_offset") ?? "0");
}
export function advanceClock(ms: number) {
  setMeta("vinted_clock_offset", String(Number(meta("vinted_clock_offset") ?? "0") + ms));
}

// --- articles (stock) -------------------------------------------------------

export function getArticle(id: string): Article | null {
  return getRecord<Article>("articles", id);
}
export function allArticles(): Article[] {
  return (vdb().prepare("SELECT json FROM records WHERE kind = 'articles'").all() as { json: string }[]).map((r) => JSON.parse(r.json) as Article);
}
/** Seul le moteur appelle ceci : il ne touche qu'au bloc « stock » et augmente sa révision. */
export function patchStock(id: string, patch: Partial<NonNullable<Article["stock"]>>, now: number) {
  const a = getArticle(id);
  if (!a?.stock) return null;
  a.stock = { ...a.stock, ...patch, rev: (a.stock.rev ?? 0) + 1 };
  a.updatedAt = now;
  putRecord("articles", a);
  return a;
}

// --- lecture / écriture génériques -----------------------------------------

function rows<T>(sql: string, ...args: (string | number)[]): T[] {
  return (vdb().prepare(sql).all(...args) as { json: string }[]).map((r) => JSON.parse(r.json) as T);
}

export const listings = {
  all: () => rows<Listing>("SELECT json FROM v_listings"),
  get: (id: string) => rows<Listing>("SELECT json FROM v_listings WHERE id = ?", id)[0] ?? null,
  active: () => rows<Listing>("SELECT json FROM v_listings").filter((l) => l.status === "en_ligne"),
  ofArticle: (articleId: string) => rows<Listing>("SELECT json FROM v_listings WHERE article_id = ?", articleId),
  put: (l: Listing) =>
    vdb()
      .prepare("INSERT INTO v_listings (id, article_id, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, article_id = excluded.article_id")
      .run(l.id, l.articleId, JSON.stringify(l)),
  simHour: (id: string) => Number((vdb().prepare("SELECT sim_hour FROM v_listings WHERE id = ?").get(id) as { sim_hour: number } | undefined)?.sim_hour ?? 0),
  setSimHour: (id: string, h: number) => vdb().prepare("UPDATE v_listings SET sim_hour = ? WHERE id = ?").run(h, id),
};

/** Annonces relevées sur vinted.fr (dressing, page d'annonce), en attente d'import ou déjà reliées à un article. */
export const imports = {
  all: () => rows<VintedImport>("SELECT json FROM v_imports ORDER BY updated_at DESC"),
  get: (itemId: string) => rows<VintedImport>("SELECT json FROM v_imports WHERE item_id = ?", itemId)[0] ?? null,
  put: (r: VintedImport, now: number) =>
    vdb()
      .prepare("INSERT INTO v_imports (item_id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at")
      .run(r.itemId, JSON.stringify(r), now),
};

export const conversations = {
  all: (): Conversation[] => {
    const convs = rows<Omit<Conversation, "messages">>("SELECT json FROM v_conversations ORDER BY updated_at DESC");
    const msgs = rows<Message>("SELECT json FROM v_messages ORDER BY at");
    return convs.map((c) => ({ ...c, messages: msgs.filter((m) => m.conversationId === c.id) }));
  },
  get: (id: string): Conversation | null => {
    const c = rows<Omit<Conversation, "messages">>("SELECT json FROM v_conversations WHERE id = ?", id)[0];
    return c ? { ...c, messages: rows<Message>("SELECT json FROM v_messages WHERE conversation_id = ? ORDER BY at", id) } : null;
  },
  put: (c: Omit<Conversation, "messages">) =>
    vdb()
      .prepare("INSERT INTO v_conversations (id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at")
      .run(c.id, JSON.stringify({ ...c, messages: undefined }), c.updatedAt),
  putMessage: (m: Message) =>
    vdb()
      .prepare("INSERT INTO v_messages (id, conversation_id, at, json) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json")
      .run(m.id, m.conversationId, m.at, JSON.stringify(m)),
  message: (id: string) => rows<Message>("SELECT json FROM v_messages WHERE id = ?", id)[0] ?? null,
  /** Efface les conversations sans nouveau message depuis `before` (noms et messages d'acheteurs). Renvoie leur nombre. */
  purgeBefore: (before: number): number => {
    const ids = (vdb().prepare("SELECT id FROM v_conversations WHERE updated_at < ?").all(before) as { id: string }[]).map((r) => r.id);
    const delMsgs = vdb().prepare("DELETE FROM v_messages WHERE conversation_id = ?");
    const delConv = vdb().prepare("DELETE FROM v_conversations WHERE id = ?");
    for (const id of ids) {
      delMsgs.run(id);
      delConv.run(id);
    }
    return ids.length;
  },
};

/** Durée de conservation des conversations d'acheteurs (données personnelles d'autres personnes). */
const CONVERSATION_RETENTION_DAYS = 180;

/** Une fois par jour : efface les conversations sans message depuis plus de 6 mois ; le journal garde les chiffres. */
export function purgeOldConversations(now = Date.now()) {
  const last = Number(meta("conv_purge_at") ?? "0");
  if (now - last < 86_400_000) return 0;
  setMeta("conv_purge_at", String(now));
  const n = conversations.purgeBefore(clock() - CONVERSATION_RETENTION_DAYS * 86_400_000);
  if (n) journal(clock(), "systeme", "Conversations effacées", null, `${n} conversation${n > 1 ? "s" : ""} sans message depuis plus de ${CONVERSATION_RETENTION_DAYS} jours : noms et messages des acheteurs effacés.`);
  return n;
}

function table<T extends { id: string; at?: number; dueAt?: number }>(name: string, timeCol: "at" | "due_at", order = "DESC") {
  return {
    all: () => rows<T>(`SELECT json FROM ${name} ORDER BY ${timeCol} ${order}`),
    get: (id: string) => rows<T>(`SELECT json FROM ${name} WHERE id = ?`, id)[0] ?? null,
    put: (x: T) =>
      vdb()
        .prepare(`INSERT INTO ${name} (id, ${timeCol}, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, ${timeCol} = excluded.${timeCol}`)
        .run(x.id, (timeCol === "at" ? x.at : x.dueAt) ?? 0, JSON.stringify(x)),
  };
}

export const offers = table<Offer>("v_offers", "at");
export const orders = table<Order>("v_orders", "at");
export const tasks = table<Task>("v_tasks", "at");
export const planning = table<PlanItem>("v_planning", "due_at", "ASC");
export const notifications = table<Notification>("v_notifications", "at");
export const runs = table<Run>("v_runs", "at");

export function journal(at: number, actor: JournalEntry["actor"], action: string, articleId: string | null, detail: string) {
  vdb().prepare("INSERT INTO v_journal (at, actor, action, article_id, detail) VALUES (?, ?, ?, ?, ?)").run(at, actor, action, articleId, detail);
}
export function journalEntries(limit = 300): JournalEntry[] {
  return (
    vdb().prepare("SELECT id, at, actor, action, article_id, detail FROM v_journal ORDER BY id DESC LIMIT ?").all(limit) as {
      id: number;
      at: number;
      actor: JournalEntry["actor"];
      action: string;
      article_id: string | null;
      detail: string;
    }[]
  ).map((r) => ({ id: Number(r.id), at: Number(r.at), actor: r.actor, action: r.action, articleId: r.article_id, detail: r.detail }));
}

export function notify(at: number, kind: Notification["kind"], title: string, detail: string, articleId: string | null) {
  notifications.put({ id: vid("n"), at, kind, title, detail, articleId, read: false });
  // alerte Discord (téléphone), jamais pour les faux acheteurs du simulateur
  if (getSettings().connector !== "simulateur") sendAlert(kind, title, detail);
}

/** Simulateur : réactions d'acheteurs programmées (heure simulée). */
export const sim = {
  due: (hour: number) =>
    (vdb().prepare("SELECT id, json FROM v_sim WHERE due_hour <= ?").all(hour) as { id: string; json: string }[]).map(
      (r) => ({ id: r.id, ...(JSON.parse(r.json) as Record<string, unknown>) }) as { id: string; kind: string; offerId: string; articleIds: string[]; buyer: string; amount: number },
    ),
  add: (dueHour: number, payload: Record<string, unknown>) => vdb().prepare("INSERT INTO v_sim (id, due_hour, json) VALUES (?, ?, ?)").run(vid("s"), dueHour, JSON.stringify(payload)),
  done: (id: string) => vdb().prepare("DELETE FROM v_sim WHERE id = ?").run(id),
};
