const $ = (id) => document.getElementById(id);
const status = (text, ok) => {
  $("status").textContent = text;
  $("status").className = ok ? "ok" : "ko";
};

chrome.storage.local.get({ url: "http://localhost:3000", token: "", prefs: null }).then((c) => {
  $("url").value = c.url;
  $("token").value = c.token;
  const p = { autoOpen: false, fillMode: "remplir", sync: true, ...(c.prefs || {}) };
  $("autoOpen").checked = !!p.autoOpen;
  $("sync").checked = p.sync !== false;
  for (const r of document.querySelectorAll('input[name="fillMode"]')) r.checked = r.value === p.fillMode;
});

// les réglages du panneau s'appliquent tout de suite, sans « Enregistrer »
const savePrefs = async () => {
  const fillMode = document.querySelector('input[name="fillMode"]:checked')?.value === "copier" ? "copier" : "remplir";
  await chrome.storage.local.set({ prefs: { autoOpen: $("autoOpen").checked, fillMode, sync: $("sync").checked } });
  $("prefStatus").textContent = "Réglage enregistré.";
};
$("autoOpen").addEventListener("change", savePrefs);
$("sync").addEventListener("change", savePrefs);
for (const r of document.querySelectorAll('input[name="fillMode"]')) r.addEventListener("change", savePrefs);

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
