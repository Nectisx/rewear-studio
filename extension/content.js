// REWEAR pour Vinted : panneau d'assistance sur vinted.fr.
// Il remplit les champs (titre, description, prix, photos) et prépare une réponse dans la zone de saisie.
// Il ne clique jamais sur « Ajouter », « Sauvegarder » ni « Envoyer » : ces clics restent les vôtres.
(() => {
  if (window.__rewearExt) return;
  window.__rewearExt = true;

  const send = (msg) =>
    new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => {
          if (chrome.runtime.lastError || !r) return reject(new Error("Extension rechargée : actualisez la page."));
          if (r.ok) resolve(r.data);
          else reject(new Error(r.error || "Erreur"));
        });
      } catch {
        reject(new Error("Extension rechargée : actualisez la page."));
      }
    });

  // --- petit outillage d'interface (jamais de innerHTML avec des données) ---------------------------------
  const el = (tag, props = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") n.className = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else if (k === "text") n.textContent = v;
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat(4)) if (c != null && c !== false) n.append(c);
    return n;
  };
  const euros = (n) => `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;

  const host = el("div", { id: "rewear-ext-host", style: "position:fixed;right:16px;bottom:16px;z-index:2147483000" });
  const root = host.attachShadow({ mode: "open" });
  root.append(
    el("style", {
      text: `
:host{all:initial}
*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.launch{min-width:48px;height:48px;padding:0 14px;border-radius:12px;border:0;background:#0b6b58;color:#fff;font-weight:800;font-size:20px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.35)}
.panel{width:360px;max-width:calc(100vw - 24px);height:min(78vh,640px);display:flex;flex-direction:column;background:#0f1623;color:#e6ebf2;border:1px solid #2b384d;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden;font-size:13px;line-height:1.45}
.head{cursor:move;user-select:none;touch-action:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:#141d2b;border-bottom:1px solid #2b384d}
.head strong{font-size:14px}
.x{background:transparent;border:0;color:#b3bccb;font-size:18px;cursor:pointer;line-height:1}
.body{padding:12px;overflow-y:auto;overflow-x:hidden;flex:1;min-height:0}
.muted{color:#8a93a3}.sub{color:#b3bccb}
a{color:#1abb9c}
.err{color:#ffb4a8}.ok{color:#1abb9c}
.card{border:1px solid #2b384d;border-radius:8px;padding:10px;margin-top:8px;background:#1a2332}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.row>div{min-width:0;flex:1 1 180px}
.t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.b{min-height:32px;padding:6px 12px;border-radius:6px;border:0;background:#0b6b58;color:#fff;font-weight:600;font-size:13px;line-height:1.3;cursor:pointer}
button.b:disabled{opacity:.5;cursor:default}
button.g{background:transparent;border:1px solid #354359;color:#b3bccb}
input.q,textarea.r{width:100%;border-radius:6px;border:1px solid #354359;background:#121a28;color:#e6ebf2;padding:8px 10px;font-size:13px}
textarea.r{min-height:92px;resize:vertical;line-height:1.45}
ul{margin:6px 0 0;padding-left:18px}li{margin:2px 0}
.tag{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;background:rgba(26,187,156,.15);color:#1abb9c;margin-left:6px}
.tag.w{background:rgba(255,193,7,.14);color:#ffe08a}
.warn{background:rgba(255,193,7,.12);border:1px solid rgba(255,193,7,.35);color:#ffe08a;border-radius:8px;padding:8px 10px;margin-top:8px}
`,
    }),
  );
  const mount = el("div");
  root.append(mount);

  const place = (x, y) => {
    const w = host.offsetWidth || 60;
    const h = host.offsetHeight || 60;
    const nx = Math.max(4, Math.min(window.innerWidth - w - 4, x));
    const ny = Math.max(4, Math.min(window.innerHeight - h - 4, y));
    host.style.left = `${nx}px`;
    host.style.top = `${ny}px`;
    host.style.right = "auto";
    host.style.bottom = "auto";
    return { x: nx, y: ny };
  };
  let pos = null; // null : coin bas droit
  try {
    chrome.storage.local.get({ pos: null }, (c) => {
      if (c && c.pos && Number.isFinite(c.pos.x) && Number.isFinite(c.pos.y)) pos = place(c.pos.x, c.pos.y);
    });
  } catch {
    // extension rechargée : position par défaut
  }
  const draggable = (head) => {
    head.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const r = host.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => (pos = place(ev.clientX - dx, ev.clientY - dy));
      const up = () => {
        head.removeEventListener("pointermove", move);
        head.removeEventListener("pointerup", up);
        try {
          chrome.storage.local.set({ pos });
        } catch {
          // position gardée pour cette page seulement
        }
      };
      head.addEventListener("pointermove", move);
      head.addEventListener("pointerup", up);
    });
  };
  window.addEventListener("resize", () => pos && (pos = place(pos.x, pos.y)));

  let open = false;
  let last = null; // dernier formulaire rempli : { id, ref, at }
  try {
    last = JSON.parse(sessionStorage.getItem("rewear-last") || "null");
  } catch {
    last = null;
  }
  const remember = (v) => {
    last = v;
    try {
      if (v) sessionStorage.setItem("rewear-last", JSON.stringify(v));
      else sessionStorage.removeItem("rewear-last");
    } catch {
      // stockage de session indisponible : mémoire seulement
    }
  };

  const view = () => {
    const p = location.pathname;
    if (/^\/items\/(new|\d+\/edit)/.test(p)) return "vendre";
    if (/^\/inbox(\/|$)/.test(p)) return "messages";
    return "autre";
  };

  // --- remplissage des champs de Vinted ----------------------------------------------------------------
  function setValue(node, value) {
    const proto = node.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    node.focus();
    Object.getOwnPropertyDescriptor(proto, "value").set.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
    node.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  const field = {
    title: () => document.querySelector('input#title, input[data-testid="title--input"]'),
    description: () => document.querySelector('textarea#description, textarea[data-testid="description--input"]'),
    price: () => document.querySelector('input#price, input[data-testid="price-input--input"]'),
    photos: () => document.querySelector('input[type="file"][data-testid="add-photos-input"], input[type="file"][name="photos"]'),
    composer: () => document.querySelector('textarea#composerInput, textarea[data-testid="composer--input"]'),
  };

  // Photos déjà déposées dans ce formulaire (par l'extension, ou visibles dans la zone photos de Vinted)
  let dropped = null; // { id, count } pour la page en cours
  function formPhotos(input) {
    let box = input.parentElement;
    for (let i = 0; box && i < 6; i++, box = box.parentElement) {
      const imgs = [...box.querySelectorAll("img")].filter((im) => /^(blob:|https?:)/.test(im.currentSrc || im.src || "") && im.getBoundingClientRect().width >= 48);
      if (imgs.length) return imgs.length;
      if (box.tagName === "FORM") break;
    }
    return 0;
  }

  async function dropPhotos(article, report) {
    const input = field.photos();
    if (!input) throw new Error("Zone photos introuvable sur cette page.");
    const dt = new DataTransfer();
    const keys = article.photos.slice(0, 20);
    for (let i = 0; i < keys.length; i++) {
      report(`Photo ${i + 1}/${keys.length}…`);
      const ph = await send({ type: "photo", key: keys[i] });
      const bin = atob(ph.base64);
      const bytes = new Uint8Array(bin.length);
      for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
      const ext = ph.type.includes("png") ? "png" : ph.type.includes("webp") ? "webp" : "jpg";
      dt.items.add(new File([bytes], `${(article.ref || "article").toLowerCase()}-${String(i + 1).padStart(2, "0")}.${ext}`, { type: ph.type }));
    }
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    dropped = { id: article.id, count: keys.length };
    return keys.length;
  }

  async function fill(article, report) {
    const done = [];
    const missing = [];
    const t = field.title();
    if (t) (setValue(t, article.title), done.push("titre"));
    else missing.push("titre");
    const d = field.description();
    if (d) (setValue(d, article.description), done.push("description"));
    else missing.push("description");
    const p = field.price();
    if (p) (setValue(p, String(article.price).replace(".", ",")), done.push("prix"));
    else missing.push("prix");
    const input = field.photos();
    let photos = 0;
    let photosKept = false;
    if (!article.photos.length) missing.push(article.photosStale ? "photos (modifiées depuis leur préparation : à préparer de nouveau dans REWEAR)" : "photos (à préparer dans REWEAR)");
    else if (!input) missing.push("photos");
    else if (dropped || formPhotos(input) > 0) photosKept = true; // un second dépôt les ajouterait en double
    else photos = await dropPhotos(article, report);
    remember({ id: article.id, ref: article.ref, at: Date.now() });
    return { done, missing, photos, photosKept };
  }

  // --- vue « Vendre » ------------------------------------------------------------------------------------
  const state = { articles: null, mode: null, waiting: [], online: 0, base: "", error: null, filter: "", filled: null, busy: "", reply: null, note: "" };

  async function loadArticles() {
    state.error = null;
    try {
      const r = await send({ type: "articles" });
      state.articles = r.articles;
      state.mode = r.mode;
      state.waiting = Array.isArray(r.waiting) ? r.waiting : [];
      state.online = Number(r.online) || 0;
      state.base = typeof r.base === "string" ? r.base : "";
    } catch (e) {
      state.error = e.message;
    }
    render();
  }

  function sellView() {
    if (state.error) return [el("p", { class: "err", text: state.error }), el("button", { class: "b g", text: "Réessayer", on: { click: loadArticles } })];
    if (!state.articles) return [el("p", { class: "muted", text: "Chargement de vos articles…" })];
    const out = [];
    if (state.filled) {
      const f = state.filled;
      const h = f.article.hints;
      const hints = [
        ["Catégorie", h.categorie],
        ["Marque", h.marque],
        ["Taille", h.taille],
        ["État", h.etat],
        ["Couleur", h.couleur],
        ["Matière", h.matiere],
      ].filter(([, v]) => v);
      out.push(
        el(
          "div",
          { class: "card", "data-rw": "filled" },
          f.done.length ? el("div", { class: "ok", text: `${f.article.ref} : ${f.done.join(", ")} rempli${f.done.length > 1 ? "s" : ""}.` }) : null,
          f.photos ? el("div", { class: "ok", text: `${f.photos} photo${f.photos > 1 ? "s déposées" : " déposée"}.` }) : null,
          f.photosKept
            ? el(
                "div",
                { class: "muted", "data-rw": "photos-kept" },
                "Photos déjà dans le formulaire : non redéposées, pour éviter les doublons. ",
                el("button", {
                  class: "b g",
                  style: "margin-top:6px",
                  text: "Déposer quand même",
                  title: "À utiliser seulement si la zone photos de Vinted est vide",
                  on: {
                    click: async (e) => {
                      e.target.disabled = true;
                      try {
                        const n = await dropPhotos(f.article, () => {});
                        state.filled = { ...f, photos: n, photosKept: false };
                      } catch (err) {
                        state.error = err.message;
                      }
                      render();
                    },
                  },
                }),
              )
            : null,
          f.missing.length ? el("div", { class: "err", text: `Non rempli : ${f.missing.join(", ")}.` }) : null,
          f.article.issues && f.article.issues.length ? el("div", { class: "warn", "data-rw": "issues", text: `À vérifier avant d'ajouter : ${f.article.issues.join(" ; ")}.` }) : null,
          el("div", { class: "sub", style: "margin-top:6px", text: "À choisir vous-même dans les listes de Vinted :" }),
          el("ul", {}, hints.length ? hints.map(([k, v]) => el("li", { text: `${k} : ${v}` })) : el("li", { text: "catégorie, marque, taille, état" })),
          el("div", { class: "warn", text: "Vérifiez l'annonce, puis cliquez vous-même sur « Ajouter »." }),
        ),
      );
    }
    out.push(
      el("input", {
        class: "q",
        placeholder: "Chercher (référence ou titre)",
        value: state.filter,
        "aria-label": "Chercher un article",
        style: "margin-top:8px",
        on: {
          input: (e) => {
            state.filter = e.target.value;
            renderList();
          },
        },
      }),
    );
    const list = el("div", { "data-rw": "list" });
    out.push(list);
    queueMicrotask(renderList);
    return out;
  }

  // « r0001 », « R-0001 » et « reebok » doivent tous trouver : ni casse, ni accents, ni ponctuation
  const fold = (t) =>
    String(t)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  function renderList() {
    const list = root.querySelector('[data-rw="list"]');
    if (!list || !state.articles) return;
    const q = fold(state.filter);
    const items = state.articles.filter((a) => !q || fold(`${a.ref} ${a.title} ${String(a.price).replace(".", ",")} ${a.price}`).includes(q));
    list.replaceChildren(
      ...(items.length
        ? items.map((a) =>
            el(
              "div",
              { class: "card", "data-rw": "article" },
              el(
                "div",
                { class: "row" },
                el(
                  "div",
                  {},
                  el("div", { class: "t", title: a.title }, `${a.ref} · ${a.title}`),
                  el(
                    "div",
                    { class: "muted" },
                    `${euros(a.price)} · `,
                    a.photos.length
                      ? `${a.photos.length} photo${a.photos.length > 1 ? "s" : ""} prête${a.photos.length > 1 ? "s" : ""}`
                      : [a.photosStale ? "photos modifiées : à préparer de nouveau" : "photos à préparer", state.base ? [" · ", el("a", { href: `${state.base}/vinted/poster`, target: "_blank", rel: "noopener", text: "Préparer" })] : " dans REWEAR"],
                    a.ready ? el("span", { class: "tag", text: "Prêt" }) : el("span", { class: "tag w", title: (a.issues || []).join(" ; "), text: "À compléter" }),
                  ),
                ),
                el("button", {
                  class: dropped && dropped.id === a.id ? "b g" : "b",
                  text: state.busy === a.id ? "…" : dropped && dropped.id === a.id ? "Remplir à nouveau" : "Remplir",
                  disabled: !!state.busy,
                  on: {
                    click: async () => {
                      state.busy = a.id;
                      render();
                      try {
                        const r = await fill(a, (t) => {
                          const b = root.querySelector('[data-rw="progress"]');
                          if (b) b.textContent = t;
                        });
                        state.filled = { article: a, ...r };
                        // tout est rempli : le panneau se replie pour dégager le formulaire et le bouton « Ajouter »
                        if (!r.missing.length && !r.photosKept) open = false;
                      } catch (e) {
                        state.error = e.message;
                      }
                      state.busy = "";
                      render();
                    },
                  },
                }),
              ),
            ),
          )
        : [el("p", { class: "muted", style: "margin-top:8px", "data-rw": "empty", text: state.articles.length ? (waitingCards(q).length ? "Aucun article à poster ne correspond." : "Aucun article ne correspond.") : "Aucun article prêt à poster pour l'instant." })]),
      ...waitingCards(q),
    );
  }

  // Articles de l'atelier qui ne sont pas encore proposés, avec ce qui leur manque et un lien vers leur fiche.
  function waitingCards(q) {
    const out = [];
    const waiting = state.waiting.filter((w) => !q || fold(`${w.ref} ${w.title}`).includes(q));
    if (waiting.length) {
      out.push(
        el(
          "div",
          { class: "card", "data-rw": "waiting" },
          el("div", { class: "sub", text: "À compléter dans REWEAR avant de poster :" }),
          el(
            "ul",
            {},
            waiting.map((w) =>
              el(
                "li",
                { "data-rw": "waiting-item" },
                `${w.ref}${w.title ? ` · ${w.title}` : ""} : ${w.missing.join(" et ")} manquant${w.missing.length > 1 ? "s" : ""}`,
                state.base ? [" · ", el("a", { href: `${state.base}/studio/${encodeURIComponent(w.id)}`, target: "_blank", rel: "noopener", text: "Ouvrir" })] : null,
              ),
            ),
          ),
          el("div", { class: "muted", style: "margin-top:6px", text: "Le prix se saisit dans REWEAR › Vinted › Poster, ou dans la fiche de l'article. Rechargez ensuite cette page." }),
        ),
      );
    }
    if (!q && !state.articles.length && state.online > 0)
      out.push(
        el("p", {
          class: "muted",
          style: "margin-top:8px",
          "data-rw": "online-note",
          text: `${state.online} article${state.online > 1 ? "s" : ""} déjà à l'étape « En ligne » dans REWEAR : ${state.online > 1 ? "ils ne sont" : "il n'est"} plus proposé${state.online > 1 ? "s" : ""} ici. Remettez-le à l'étape « Atelier » dans sa fiche s'il n'est pas encore sur Vinted.`,
        }),
      );
    return out;
  }

  // --- « C'est publié » ---------------------------------------------------------------------------------
  function publishedCard() {
    if (!last || Date.now() - last.at > 45 * 60_000) return null;
    const msg = el("div", { class: "muted", "data-rw": "pub-msg" });
    return el(
      "div",
      { class: "card", "data-rw": "published" },
      el("div", { text: `Dernier formulaire rempli : ${last.ref}.` }),
      el(
        "div",
        { class: "row", style: "margin-top:8px" },
        el("button", {
          class: "b",
          text: "C'est publié : noter « En ligne » dans REWEAR",
          on: {
            click: async (e) => {
              e.target.disabled = true;
              try {
                const url = /^\/items\/\d+/.test(location.pathname) && !/\/edit/.test(location.pathname) ? location.href.split("?")[0] : undefined;
                await send({ type: "published", articleId: last.id, url });
                // gardé à l'écran même quand la liste se recharge
                state.note = `${last.ref} est « En ligne » dans REWEAR.`;
                remember(null);
                state.filled = null;
                render();
                if (state.articles) void loadArticles();
              } catch (err) {
                msg.className = "err";
                msg.textContent = err.message;
                e.target.disabled = false;
              }
            },
          },
        }),
        el("button", { class: "b g", text: "Oublier", on: { click: () => (remember(null), render()) } }),
      ),
      msg,
    );
  }

  // --- vue « Messages » ---------------------------------------------------------------------------------
  function readConversation() {
    const title = (document.querySelector('[data-testid="hero-message--title"]')?.innerText || "").trim();
    const msgs = [...document.querySelectorAll('[data-testid="conversation-message"]')].map((m) => ({
      text: (m.innerText || "").trim(),
      mine: !!m.closest('[class*="__current-author"]'),
    }));
    // les derniers messages de l'acheteur, depuis votre dernière réponse
    const tail = [];
    for (let i = msgs.length - 1; i >= 0 && !msgs[i].mine; i--) if (msgs[i].text) tail.unshift(msgs[i].text);
    const lastBuyer = tail.length ? tail.join("\n") : ([...msgs].reverse().find((m) => !m.mine && m.text)?.text ?? "");
    return { title, text: lastBuyer, answered: msgs.length > 0 && msgs[msgs.length - 1].mine };
  }

  function messagesView() {
    const out = [];
    const r = state.reply;
    out.push(
      el("p", { class: "sub", text: "Réponse tirée de la fiche de l'article dans REWEAR. Rien n'est envoyé : vous relisez et cliquez sur « Envoyer »." }),
      el("button", {
        class: "b",
        text: state.busy === "reply" ? "…" : "Proposer une réponse",
        disabled: !!state.busy,
        "data-rw": "suggest",
        on: {
          click: async () => {
            const conv = readConversation();
            if (!conv.text) {
              state.reply = { error: "Aucun message d'acheteur dans cette conversation." };
              return render();
            }
            state.busy = "reply";
            render();
            try {
              const d = await send({ type: "reply", title: conv.title, text: conv.text });
              state.reply = { ...d, asked: conv.text, answered: conv.answered };
            } catch (e) {
              state.reply = { error: e.message };
            }
            state.busy = "";
            render();
          },
        },
      }),
    );
    if (!r) return out;
    if (r.error) out.push(el("p", { class: "err", text: r.error }));
    else if (!r.found) out.push(el("div", { class: "warn", text: "Article introuvable dans REWEAR (titre différent) : répondez vous-même." }));
    else if (!r.reply) out.push(el("div", { class: "warn", text: `${r.ref} : la réponse n'est pas dans la fiche (ou la question demande un engagement). À vous de répondre.` }));
    else {
      const ta = el("textarea", { class: "r", "aria-label": "Réponse proposée", "data-rw": "reply" });
      ta.value = r.reply;
      const note = el("div", { class: "muted" });
      out.push(
        el(
          "div",
          { class: "card" },
          el("div", { class: "muted", text: `${r.ref} · question : « ${r.asked.slice(0, 120)} »` }),
          r.answered ? el("div", { class: "warn", text: "Vous avez déjà répondu en dernier dans cette conversation." }) : null,
          el("div", { style: "margin-top:8px" }, ta),
          el(
            "div",
            { class: "row", style: "margin-top:8px" },
            el("button", {
              class: "b",
              text: "Insérer dans le message",
              on: {
                click: () => {
                  const c = field.composer();
                  if (!c) {
                    note.className = "err";
                    note.textContent = "Zone de saisie introuvable sur cette page.";
                    return;
                  }
                  setValue(c, ta.value);
                  c.focus();
                  note.className = "ok";
                  note.textContent = "Inséré. Relisez, puis cliquez vous-même sur « Envoyer ».";
                },
              },
            }),
            el("button", { class: "b g", text: "Copier", on: { click: () => navigator.clipboard?.writeText(ta.value).then(() => ((note.className = "ok"), (note.textContent = "Copié."))) } }),
          ),
          note,
        ),
      );
    }
    return out;
  }

  // --- rendu ----------------------------------------------------------------------------------------------
  function render() {
    if (!open) {
      const f = view() === "vendre" ? state.filled : null;
      mount.replaceChildren(
        el("button", {
          class: "launch",
          "data-rw": "launch",
          text: f ? `✓ ${f.article.ref} rempli · rappels` : "R",
          title: f ? "Rouvrir REWEAR : ce qu'il reste à choisir dans Vinted" : "REWEAR pour Vinted",
          "aria-label": "Ouvrir le panneau REWEAR",
          on: { click: () => ((open = true), start()) },
        }),
      );
      if (pos) pos = place(pos.x, pos.y);
      return;
    }
    const v = view();
    const body = el("div", { class: "body" });
    if (state.busy && state.busy !== "reply") body.append(el("div", { class: "muted", "data-rw": "progress", text: "Remplissage…" }));
    if (state.note) body.append(el("div", { class: "card ok", "data-rw": "note", text: state.note }));
    const pub = publishedCard();
    if (v === "vendre") body.append(...sellView());
    else if (v === "messages") body.append(...messagesView());
    else body.append(el("p", { class: "sub", text: "Ouvrez « Vendre » pour remplir une annonce depuis REWEAR, ou une conversation pour préparer une réponse." }));
    if (pub) body.append(pub);
    const head = el(
      "div",
      { class: "head", title: "Glissez pour déplacer le panneau" },
      el("strong", { text: v === "vendre" ? "REWEAR · remplir l'annonce" : v === "messages" ? "REWEAR · réponse" : "REWEAR" }),
      el("button", { class: "x", text: "×", "aria-label": "Fermer le panneau (Échap)", on: { click: () => ((open = false), render()) } }),
    );
    draggable(head);
    mount.replaceChildren(el("div", { class: "panel", role: "dialog", "aria-label": "REWEAR pour Vinted" }, head, body));
    if (pos) pos = place(pos.x, pos.y);
  }

  // Échap replie le panneau (sans rien bloquer pour Vinted)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !open || state.busy) return;
    open = false;
    render();
  });

  function start() {
    render();
    if (view() === "vendre" && !state.articles) void loadArticles();
  }

  // Vinted est une application à page unique : on suit les changements d'adresse
  let path = location.pathname;
  setInterval(() => {
    if (location.pathname === path) return;
    path = location.pathname;
    dropped = null;
    state.reply = null;
    state.note = "";
    if (view() !== "vendre") state.filled = null;
    if (open) start();
  }, 800);

  const attach = () => {
    if (!document.body) return setTimeout(attach, 200);
    document.body.append(host);
    // sur « Vendre », le panneau s'ouvre tout seul
    open = view() === "vendre";
    start();
  };
  attach();
})();
