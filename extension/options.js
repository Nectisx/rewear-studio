const $ = (id) => document.getElementById(id);
const status = (text, ok) => {
  $("status").textContent = text;
  $("status").className = ok ? "ok" : "ko";
};

chrome.storage.local.get({ url: "http://localhost:3000", token: "" }).then((c) => {
  $("url").value = c.url;
  $("token").value = c.token;
});

$("save").addEventListener("click", async () => {
  const url = $("url").value.trim().replace(/\/+$/, "") || "http://localhost:3000";
  const token = $("token").value.trim();
  await chrome.storage.local.set({ url, token });
  status("Test en cours…", true);
  const r = await chrome.runtime.sendMessage({ type: "articles" });
  if (r && r.ok) status(`Connecté à REWEAR : ${r.data.articles.length} article(s) à poster.`, true);
  else status((r && r.error) || "REWEAR ne répond pas.", false);
});

$("open").addEventListener("click", () => chrome.tabs.create({ url: ($("url").value.trim() || "http://localhost:3000") + "/vinted/poster" }));
