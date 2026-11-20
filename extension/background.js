// REWEAR pour Vinted : relais entre l'onglet vinted.fr et REWEAR STUDIO, qui tourne sur ce PC.
// Le jeton reste ici (jamais donné à la page Vinted). Aucune requête n'est faite vers Vinted par l'extension :
// le relevé (« sync ») transmet seulement ce que vos pages vinted.fr affichaient déjà.
const DEFAULT_URL = "http://localhost:3000";

async function config() {
  const c = await chrome.storage.local.get({ url: DEFAULT_URL, token: "" });
  const url = String(c.url || DEFAULT_URL).trim().replace(/\/+$/, "");
  // uniquement REWEAR sur ce PC
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/.test(url)) throw new Error("Adresse de REWEAR invalide : elle doit être du type http://localhost:3000.");
  return { url, token: String(c.token || "").trim() };
}

async function call(path, init = {}) {
  const { url, token } = await config();
  if (!token) throw new Error("Jeton manquant : ouvrez les réglages de l'extension et collez le jeton créé dans REWEAR.");
  let res;
  try {
    res = await fetch(url + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch {
    throw new Error("REWEAR ne répond pas : lancez l'app sur ce PC (http://localhost:3000).");
  }
  return res;
}

async function json(path, body) {
  const res = await call(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `Erreur ${res.status}`);
  return data;
}

async function photo(key) {
  if (!/^vinted-[A-Za-z0-9_-]{1,80}$/.test(key)) throw new Error("Photo inconnue.");
  const res = await call(`/api/ext/photo/${key}`);
  if (!res.ok) throw new Error("Photo introuvable : préparez de nouveau les photos dans REWEAR.");
  const type = res.headers.get("content-type") || "image/jpeg";
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { type, base64: btoa(bin) };
}

const ROUTES = {
  // « base » : l'adresse de REWEAR, pour les liens « Ouvrir » du panneau
  articles: async () => ({ ...(await json("/api/ext/articles")), base: (await config()).url }),
  photo: (m) => photo(String(m.key || "")),
  published: (m) => json("/api/ext/published", { articleId: m.articleId, url: m.url, taskId: m.taskId }),
  reply: (m) => json("/api/ext/reply", { title: m.title, text: m.text, itemId: m.itemId }),
  sync: (m) => json("/api/ext/sync", m.body && typeof m.body === "object" ? m.body : {}),
  run: () => json("/api/ext/run"),
  runStep: (m) => json("/api/ext/run", m.body && typeof m.body === "object" ? m.body : {}),
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const fn = msg && ROUTES[msg.type];
  // seules les pages vinted.fr où l'extension est injectée, et sa propre page de réglages, peuvent demander
  const fromVinted = sender.tab && /^https:\/\/www\.vinted\.fr\//.test(sender.url || "");
  const fromSelf = sender.id === chrome.runtime.id && (sender.url || "").startsWith(chrome.runtime.getURL(""));
  if (!fn || !(fromVinted || fromSelf)) return false;
  fn(msg).then(
    (data) => sendResponse({ ok: true, data }),
    (e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : "Erreur" }),
  );
  return true;
});
