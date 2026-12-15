// REWEAR pour Vinted : panneau d'assistance sur vinted.fr.
// Il remplit les champs (titre, description, prix, photos), choisit dans les listes de Vinted ce que la fiche confirme
// (catégorie, marque, taille, état, couleur, matière) et prépare une réponse dans la zone de saisie.
// Il ne clique jamais sur « Ajouter », « Sauvegarder » ni « Envoyer » : ces clics restent les vôtres.
(() => {
  if (window.__rewearExt) return;
  window.__rewearExt = true;

  // version de l'échange avec REWEAR (voir EXT_API_VERSION dans src/lib/server/ext.ts)
  const EXT_API = 2;
  // date à laquelle les repères des champs de Vinted (plus bas, « field ») ont été vérifiés sur vinted.fr
  const SELECTORS_CHECKED = "20 novembre 2026";
  const VERSION = (() => {
    try {
      return chrome.runtime.getManifest().version;
    } catch {
      return "?";
    }
  })();
  const DAY = 24 * 3600_000;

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
  // copie dans le presse-papiers ; Chrome peut refuser (page en arrière-plan, droit retiré) : on le dit
  const copy = (text, note) =>
    navigator.clipboard
      ? navigator.clipboard.writeText(text).then(
          () => {
            note.className = "ok";
            note.textContent = "Copié ✓";
          },
          () => {
            note.className = "err";
            note.textContent = "Copie impossible : sélectionnez le texte et faites Ctrl+C.";
          },
        )
      : Promise.resolve().then(() => {
          note.className = "err";
          note.textContent = "Copie impossible : sélectionnez le texte et faites Ctrl+C.";
        });
  const euros = (n) => `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;

  const host = el("div", { id: "rewear-ext-host", style: "position:fixed;right:16px;bottom:16px;z-index:2147483000" });
  // Shadow DOM fermé : la page Vinted ne peut pas lire ce que le panneau affiche (références, titres, prix)
  const root = host.attachShadow({ mode: "closed" });
  root.append(
    el("style", {
      text: `
:host{all:initial}
*{box-sizing:border-box;font-family:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif}
.launch{position:relative;z-index:2;min-width:48px;height:48px;padding:0 14px;border-radius:14px;border:1px solid rgba(160,175,255,.22);background:linear-gradient(115deg,#7af3ff,#45e6ff 40%,#a08bff);color:#001a24;font-weight:800;font-size:20px;cursor:pointer;box-shadow:0 0 0 1px rgba(69,230,255,.25),0 10px 30px -8px rgba(69,230,255,.55),0 12px 36px -12px rgba(160,139,255,.6)}
.launch.run{display:flex;align-items:center;gap:10px;height:52px;padding:0 16px 0 10px;background:rgba(10,13,28,.92);color:#eef1fb;font-size:13px;backdrop-filter:blur(14px);border:1px solid transparent;background-clip:padding-box;box-shadow:0 0 0 1px rgba(69,230,255,.35),0 0 24px -6px rgba(69,230,255,.45),0 14px 36px -10px rgba(0,0,0,.7)}
.launch.run.done{box-shadow:0 0 0 1px rgba(127,240,180,.45),0 0 26px -6px rgba(69,230,255,.55),0 14px 36px -10px rgba(0,0,0,.7)}
.launch .lt{display:flex;flex-direction:column;align-items:flex-start;line-height:1.2;text-align:left;max-width:230px}
.launch .lt b{font-size:13px;font-weight:700;letter-spacing:-.01em}
.launch .lt small{font-size:11.5px;font-weight:500;color:#aab2d0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:230px}
.ring .arc{transition:stroke-dasharray .6s cubic-bezier(.2,.7,.2,1)}
.screen{position:fixed;inset:0;z-index:1;display:grid;place-items:center;background:radial-gradient(ellipse 60% 50% at 50% 0%,rgba(69,230,255,.14),transparent 70%),radial-gradient(ellipse 50% 40% at 0% 100%,rgba(160,139,255,.14),transparent 70%),#04050c;animation:fi .25s ease-out both}
.screen .sc{display:flex;flex-direction:column;align-items:center;gap:10px;max-width:420px;padding:28px;text-align:center;color:#eef1fb}
.screen strong{font-size:22px;letter-spacing:-.02em;margin-top:6px}
.screen p{margin:0;font-size:14px;color:#b8bfd8;line-height:1.5}
.screen p.muted{font-size:12.5px;color:#8f97b8}
@keyframes fi{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.screen{animation:none}.ring .arc{transition:none}}
.panel{width:360px;max-width:calc(100vw - 24px);height:min(78vh,640px);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(69,230,255,.05),transparent 30%),#0a0d1c;color:#eef1fb;border:1px solid rgba(160,175,255,.16);border-radius:16px;box-shadow:0 0 0 1px rgba(69,230,255,.12),0 0 40px -14px rgba(69,230,255,.35),0 18px 48px rgba(0,0,0,.6);overflow:hidden;font-size:13px;line-height:1.45}
.head{cursor:move;user-select:none;touch-action:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;background:rgba(255,255,255,.02);border-bottom:1px solid rgba(160,175,255,.12)}
.head strong{font-size:14px;letter-spacing:-.01em;background:linear-gradient(100deg,#fff,#b9ecff 60%,#c3b5ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.x{background:transparent;border:0;color:#aab2d0;font-size:18px;cursor:pointer;line-height:1}
.body{padding:12px;overflow-y:auto;overflow-x:hidden;flex:1;min-height:0;scrollbar-width:thin;scrollbar-color:rgba(160,175,255,.25) transparent}
.muted{color:#8f97b8}.sub{color:#b8bfd8}
a{color:#45e6ff}
.err{color:#ff9fb1}.ok{color:#7ff0b4}
.card{border:1px solid rgba(160,175,255,.13);border-radius:12px;padding:11px;margin-top:8px;background:rgba(19,23,44,.75)}
.card.ok{border-color:rgba(127,240,180,.3);background:rgba(127,240,180,.07)}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.row>div{min-width:0;flex:1 1 180px}
.t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.b{min-height:32px;padding:6px 12px;border-radius:9px;border:0;background:linear-gradient(115deg,#7af3ff,#45e6ff 40%,#a08bff);color:#001a24;font-weight:700;font-size:13px;line-height:1.3;cursor:pointer;box-shadow:0 6px 18px -8px rgba(69,230,255,.7)}
button.b:hover{filter:brightness(1.08)}
button.b:disabled{opacity:.5;cursor:default}
button.g{background:transparent;border:1px solid rgba(160,175,255,.25);color:#b8bfd8;box-shadow:none}
input.q,textarea.r{width:100%;border-radius:9px;border:1px solid rgba(160,175,255,.2);background:#0d1124;color:#eef1fb;padding:8px 10px;font-size:13px}
input.q:focus,textarea.r:focus{outline:2px solid #45e6ff;outline-offset:1px}
textarea.r{min-height:92px;resize:vertical;line-height:1.45}
ul{margin:6px 0 0;padding-left:18px}li{margin:2px 0}ul.k{list-style:none;padding-left:0}
.tag{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;background:rgba(69,230,255,.13);color:#45e6ff;margin-left:6px}
.tag.w{background:rgba(255,211,110,.14);color:#ffd36e}
.warn{background:rgba(255,211,110,.1);border:1px solid rgba(255,211,110,.32);color:#ffe3a0;border-radius:10px;padding:8px 10px;margin-top:8px}
button.l{background:transparent;border:0;color:#45e6ff;padding:0;font-size:12px;cursor:pointer;text-decoration:underline}
li.h{display:flex;align-items:center;justify-content:space-between;gap:8px}
.foot{display:flex;justify-content:space-between;gap:8px;padding:8px 14px;border-top:1px solid rgba(160,175,255,.12);background:rgba(255,255,255,.02)}
table.d{width:100%;border-collapse:collapse;margin-top:6px;font-size:12px}table.d td{padding:3px 0;border-bottom:1px solid rgba(160,175,255,.12);vertical-align:top}table.d td+td{text-align:right}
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
  // réglages de l'extension (page « Réglages » de l'extension)
  // sync : relever votre dressing, vos annonces et vos conversations quand vous les ouvrez (lecture seule)
  // autoAdd : dans un lot de republication, « Ajouter » est cliqué pour vous quand tout est rempli.
  // Désactivé par défaut : vous cliquez vous-même (choix du 13 novembre ; un clic automatique augmente le risque de suspension).
  const prefs = { autoOpen: false, fillMode: "remplir", sync: true, autoAdd: true, colis: "petit" };
  // dernier formulaire rempli : { id, ref, at, taskId?, oldUrl? }, gardé 24 h et partagé entre les onglets
  let last = null;
  const pendingLast = () => !!last && Date.now() - last.at < DAY;
  const remember = (v) => {
    last = v;
    try {
      if (v) chrome.storage.local.set({ last: v });
      else chrome.storage.local.remove("last");
    } catch {
      // extension rechargée : mémoire seulement
    }
  };

  const view = () => {
    const p = location.pathname;
    if (/^\/items\/(new|\d+\/edit)/.test(p)) return "vendre";
    if (/^\/inbox(\/|$)/.test(p)) return "messages";
    // un dressing (le vôtre se reconnaît ensuite à ses boutons de vendeur, voir ownCloset)
    if (/^\/member\/\d+/.test(p)) return "dressing";
    // la page de l'annonce, ouverte par Vinted juste après « Ajouter »
    if (/^\/items\/\d+/.test(p)) return "annonce";
    return "autre";
  };
  // le panneau n'est ajouté qu'aux pages où il sert : Vendre, Messages, et l'annonce à confirmer
  const wanted = () => {
    const v = view();
    // sur l'annonce, le panneau reste le temps d'afficher la confirmation
    return (
      !!runState.run ||
      !!runDoneInfo() ||
      v === "vendre" ||
      v === "messages" ||
      (v === "dressing" && prefs.sync && ownCloset()) ||
      (v === "annonce" && (pendingLast() || !!state.note || (prefs.sync && ownItem())))
    );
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
    const keys = article.photos.slice(0, 20);
    const files = new Array(keys.length);
    let got = 0;
    // 3 photos à la fois, dans l'ordre de l'annonce
    for (let i = 0; i < keys.length; i += 3) {
      await Promise.all(
        keys.slice(i, i + 3).map(async (key, j) => {
          const ph = await send({ type: "photo", key });
          const bin = atob(ph.base64);
          const bytes = new Uint8Array(bin.length);
          for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
          const ext = ph.type.includes("png") ? "png" : ph.type.includes("webp") ? "webp" : "jpg";
          files[i + j] = new File([bytes], `${(article.ref || "article").toLowerCase()}-${String(i + j + 1).padStart(2, "0")}.${ext}`, { type: ph.type });
          got++;
          report(`Photo ${got}/${keys.length}…`);
        }),
      );
    }
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    dropped = { id: article.id, count: keys.length };
    return keys.length;
  }

  const priceText = (n) => String(n).replace(".", ",");

  // --- listes de Vinted (catégorie, marque, taille, état, couleur, matière) ------------------------------
  // Chaque liste est un champ input#<nom> ; un clic ouvre [data-testid="<repère>-content"] avec une ligne <li> par choix.
  // Repères vérifiés sur vinted.fr à la date SELECTORS_CHECKED. Rien n'est choisi au hasard : seulement un libellé identique.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 2500) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) {
      const v = fn();
      if (v) return v;
    }
    return null;
  };
  const words = (t) =>
    String(t)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const listInput = (id) => document.querySelector(`main input#${id}`) || document.getElementById(id);
  const listBox = (input) => document.querySelector(`[data-testid="${(input.getAttribute("data-testid") || "").replace(/-input$/, "")}-content"]`);
  // saisie dans la recherche d'une liste, sans « blur » (qui refermerait la liste)
  function typeSearch(node, value) {
    node.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(node, value);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const optionName = (li) => (li.innerText || "").split("\n")[0].trim();
  const choose = (li) => (li.querySelector("label, input, button, [role=button]") || li.firstElementChild || li).click();
  async function openList(input) {
    if (!listBox(input)) input.click();
    return waitFor(() => listBox(input));
  }
  // Vinted referme d'ordinaire la liste après un choix ; sinon on la ferme (sans pause fixe)
  async function closeList(input) {
    if (await waitFor(() => !listBox(input), 250)) return;
    if (listBox(input)) input.click();
    await waitFor(() => !listBox(input), 600);
  }

  /** Choisit « value » dans la liste « id » ; libellé identique, ou contenu entier dans la valeur (« Bleu marine » → « Marine » si seul). */
  async function pickOption(id, value, withSearch) {
    const input = listInput(id);
    if (!input) return false;
    const box = await openList(input);
    if (!box) return false;
    const want = words(value);
    if (withSearch) {
      const s = box.querySelector('input:not([type="radio"]):not([type="checkbox"])');
      if (s) {
        typeSearch(s, value);
        // on choisit dès que le résultat exact s'affiche (au plus 3 s)
        await waitFor(() => [...(listBox(input) || box).querySelectorAll("li")].some((l) => words(optionName(l)) === want), 3000);
      }
    }
    const lis = [...(listBox(input) || box).querySelectorAll("li")];
    let li = lis.find((l) => words(optionName(l)) === want);
    if (!li && !withSearch) {
      // « 100 % coton » → « Coton » ; plusieurs candidats : le plus long, et seulement s'il n'y a pas d'égalité
      const inside = lis.filter((l) => {
        const n = words(optionName(l));
        return n.length >= 3 && ` ${want} `.includes(` ${n} `);
      });
      inside.sort((x, y) => words(optionName(y)).length - words(optionName(x)).length);
      if (inside.length === 1 || (inside.length > 1 && words(optionName(inside[0])).length > words(optionName(inside[1])).length)) li = inside[0];
    }
    if (!li && id === "size") {
      // « W30 | FR 40 », « M / 38 / 10 » : une seule ligne de la liste égale à l'un des morceaux
      const parts = String(value).split(/\s*[|/]\s*/).map(words).filter(Boolean);
      const hits = lis.filter((l) => words(optionName(l)) === want || parts.includes(words(optionName(l))) || words(optionName(l)).split(" ").join(" ") === parts.join(" "));
      if (hits.length === 1) li = hits[0];
    }
    if (li) choose(li);
    await closeList(input);
    return !!li;
  }

  /** Format du colis (Petit / Moyen / Grand) : coché d'après vos réglages, seulement dans la rubrique du colis. */
  async function pickPackage(size) {
    if (!size) return null;
    const want = new RegExp(`^\\s*${size}\\b`, "i");
    const inColis = (n) => {
      for (let k = 0, a = n; k < 9 && a && a !== document.body; k++, a = a.parentElement) if (/colis|format|package|envoi/i.test((a.innerText || "").slice(0, 600))) return true;
      return false;
    };
    const find = () => {
      const cands = [...document.querySelectorAll('main input[type="radio"], main [role="radio"], main [data-testid*="package"]')];
      for (const c of cands) {
        const box = c.matches("input") ? c.closest("label, li, [data-testid]") || c.parentElement : c;
        if (!box || !want.test(box.innerText || "") || !inColis(box)) continue;
        return { c, box };
      }
      return null;
    };
    const hit = await waitFor(find, 4000);
    if (!hit) return false;
    const checked = hit.c.checked || hit.c.getAttribute("aria-checked") === "true" || !!hit.box.querySelector('input[type="radio"]:checked');
    if (!checked) {
      (hit.c.matches("input") ? hit.box : hit.c).click();
      await sleep(250);
      if (hit.c.matches("input") && !hit.c.checked) hit.c.click();
    }
    return true;
  }

  /**
   * Catégorie : recherche de Vinted (« Trouver une catégorie ») avec le type de l'article, puis choix de la ligne
   * dont le chemin correspond à celui de la fiche. S'il reste plusieurs possibilités, la liste reste ouverte, filtrée.
   */
  async function pickCategory(h) {
    const input = listInput("category");
    if (!input) return "absent";
    const parts = String(h.categorie || "")
      .split("›")
      .map((x) => x.trim())
      .filter(Boolean);
    if (!parts.length) return "absent";
    const box = await openList(input);
    if (!box) return "absent";
    const search = box.querySelector('input#catalog-search-input, input:not([type="radio"]):not([type="checkbox"])');
    const leaf = parts[parts.length - 1];
    const full = words(parts.join(" "));
    // seulement les lignes de la liste (pas la ligne « Catégorie » du formulaire qui les contient)
    const lines = () =>
      [...(listBox(input) || box).querySelectorAll("li")].filter((li) => !li.querySelector("li")).map((li) => {
        const [name = "", path = ""] = (li.innerText || "").split("\n").map((x) => x.trim());
        return { li, name, path: words(path.replace(/>/g, " ")), leaf: !!li.querySelector('input[type="radio"]') };
      });
    for (const term of [...new Set([h.type, leaf].filter(Boolean))]) {
      if (!search) break;
      typeSearch(search, term);
      // Vinted met parfois plus d'une seconde à afficher les résultats : on attend celui cherché
      await waitFor(() => lines().some((x) => x.leaf && words(x.name) === words(term)), 5000);
      await sleep(300);
      const all = lines();
      // la catégorie exacte de la fiche (dernier niveau compris)
      const exact = all.find((x) => x.leaf && words(`${x.path} ${x.name}`) === full);
      // sinon, les choix finaux rangés sous le chemin de la fiche
      const under = all.filter((x) => x.leaf && (x.path === full || x.path.startsWith(`${full} `)));
      const hit = exact || (under.length === 1 ? under[0] : null);
      if (hit) {
        choose(hit.li);
        return (await waitFor(() => listInput("category") && listInput("category").value, 1500)) ? "ok" : "open";
      }
      if (under.length > 1 && prefs.autoAdd) {
        // publication automatique : la sous-catégorie la plus proche du type (sinon « Autres… », sinon la première)
        const t = words(h.type || leaf);
        const best =
          under.find((x) => words(x.name) === t) ||
          under.find((x) => t && (words(x.name).includes(t) || t.includes(words(x.name)))) ||
          under.find((x) => /^autres?\b/i.test(x.name)) ||
          under[0];
        choose(best.li);
        return (await waitFor(() => listInput("category") && listInput("category").value, 1500)) ? "ok" : "open";
      }
      if (under.length > 1) {
        // plusieurs sous-catégories possibles : seules celles de la fiche restent visibles, encadrées ; vous choisissez
        for (const x of all) if (!under.includes(x)) x.li.style.display = "none";
        for (const x of under) x.li.style.outline = "2px solid #0b6b58";
        under[0].li.scrollIntoView({ block: "nearest" });
        return "open";
      }
    }
    // publication automatique : chemin de la fiche introuvable tel quel, on prend le résultat de recherche du même rayon
    if (prefs.autoAdd && search && h.type) {
      typeSearch(search, h.type);
      await waitFor(() => lines().some((x) => x.leaf), 5000);
      await sleep(300);
      const rayon = words(parts[0] || "");
      const t = words(h.type);
      const leaves = lines().filter((x) => x.leaf && (!rayon || x.path.startsWith(rayon)));
      const best = leaves.find((x) => words(x.name) === t) || leaves.find((x) => words(x.name).includes(t) || t.includes(words(x.name))) || null;
      if (best) {
        choose(best.li);
        return (await waitFor(() => listInput("category") && listInput("category").value, 1500)) ? "ok" : "open";
      }
    }
    return "open";
  }

  /** Remplit les listes de Vinted d'après la fiche ; ne change jamais un choix déjà fait sur la page. */
  async function fillLists(h, report) {
    const res = { chosen: [], left: [], categoryOpen: false, categoryDone: false };
    const cat = listInput("category");
    if (!cat) {
      res.left.push("catégorie");
      return res;
    }
    if (!cat.value) {
      if (!h.categorie) {
        res.left.push("catégorie");
        return res;
      }
      report("Catégorie…");
      const r = await pickCategory(h);
      if (r !== "ok") {
        res.left.push("catégorie");
        res.categoryOpen = r === "open";
        return res;
      }
      res.chosen.push("catégorie");
    }
    res.categoryDone = true;
    // les autres listes n'apparaissent qu'une fois la catégorie choisie
    await waitFor(() => listInput("condition") || listInput("brand"), 3000);
    const wanted = [
      ["brand", "marque", h.marque, true],
      ["size", "taille", h.taille, false],
      ["condition", "état", h.etat, false],
      ["color", "couleur", h.couleur, false],
      ["material", "matière", h.matiere, false],
    ];
    for (const [id, label, value, search] of wanted) {
      if (!value) continue;
      const input = listInput(id);
      if (!input) {
        // cette catégorie de Vinted ne demande pas ce champ (ex. pas de matière)
        continue;
      }
      if (input.value) continue;
      report(`${label.charAt(0).toUpperCase()}${label.slice(1)}…`);
      // couleurs et matières : jusqu'à 2 valeurs (« Noir et blanc », « coton, élasthanne »)
      const values = id === "color" || id === "material" ? String(value).split(/\s*(?:,|\/|\+|\bet\b)\s*/i).filter(Boolean).slice(0, 2) : [value];
      let ok = false;
      for (const v of values) ok = (await pickOption(id, v, search)) || ok;
      (ok ? res.chosen : res.left).push(label);
    }
    // format du colis : toujours celui choisi dans les réglages (Petit par défaut)
    if (prefs.colis) {
      report("Format du colis…");
      const p = await pickPackage(prefs.colis);
      if (p) res.chosen.push(`colis ${prefs.colis}`);
      else if (p === false) res.packageMissing = true;
    }
    return res;
  }

  async function fill(article, report, opts = {}) {
    // un lot REWEAR écrit toujours les champs (semi-automatique choisi) ; sinon le mode du panneau décide
    const writes = !!opts.fromRun || prefs.fillMode !== "copier";
    const done = [];
    const missing = [];
    const put = (node, value, label) => {
      if (!node) return missing.push(label);
      setValue(node, value);
      done.push(label);
    };
    // mode copier-coller : rien n'est écrit dans les champs, vous collez chaque texte vous-même
    if (writes) {
      put(field.title(), article.title, "titre");
      put(field.description(), article.description, "description");
      put(field.price(), priceText(article.price), "prix");
    }
    const input = field.photos();
    let photos = 0;
    let photosKept = false;
    const already = input ? formPhotos(input) : 0;
    if (!article.photos.length) missing.push(article.photosStale ? "photos (modifiées depuis leur préparation : à préparer de nouveau dans REWEAR)" : "photos (à préparer dans REWEAR)");
    else if (!input) missing.push("photos");
    else if (dropped || already > 0) photosKept = true; // un second dépôt les ajouterait en double
    // photos téléchargées depuis REWEAR pendant que les listes se remplissent
    const photoJob = writes && article.photos.length && input && !photosKept ? dropPhotos(article, report).catch(() => -1) : null;
    // listes de Vinted : seulement en mode remplissage (en copier-coller, chaque choix reste le vôtre)
    let lists = null;
    if (writes) {
      try {
        lists = await fillLists(article.hints || {}, report);
      } catch {
        lists = { chosen: [], left: ["catégorie"], categoryOpen: false, categoryDone: false };
      }
    }
    if (photoJob) {
      photos = await photoJob;
      if (photos < 0) {
        photos = 0;
        missing.push("photos (téléchargement depuis REWEAR impossible)");
      }
    }
    // Vinted réécrit parfois le formulaire après le choix de la catégorie ou le dépôt des photos (champ vidé,
    // description qui n'apparaît qu'ensuite) : titre, description et prix sont vérifiés et réécrits à la fin
    if (writes) {
      await sleep(600);
      for (const [get, value, label] of [
        [field.title, article.title, "titre"],
        [field.description, article.description, "description"],
        [field.price, priceText(article.price), "prix"],
      ]) {
        const node = get();
        if (!node || !value) continue;
        if (node.value.trim() !== String(value).trim()) setValue(node, value);
        if (!done.includes(label)) done.push(label);
        const i = missing.indexOf(label);
        if (i >= 0) missing.splice(i, 1);
      }
    }
    // lot REWEAR : la fin est notée par le lot lui-même, pas par « C'est publié »
    if (!opts.fromRun) remember({ id: article.id, ref: article.ref, title: article.title || "", at: Date.now(), taskId: article.taskId || null, oldUrl: article.oldUrl || null });
    return { done, missing, photos, photosKept, already, lists, copyMode: !writes };
  }

  // --- vue « Vendre » ------------------------------------------------------------------------------------
  const state = { articles: null, mode: null, waiting: [], online: 0, republish: [], base: "", error: null, version: "", filter: "", filled: null, busy: "", reply: null, note: "", diag: null, sync: null };

  async function loadArticles() {
    state.error = null;
    try {
      const r = await send({ type: "articles" });
      state.articles = r.articles;
      state.mode = r.mode;
      state.waiting = Array.isArray(r.waiting) ? r.waiting : [];
      state.online = Number(r.online) || 0;
      state.base = typeof r.base === "string" ? r.base : "";
      state.republish = Array.isArray(r.republish) ? r.republish : [];
      // une version d'échange différente : l'une des deux est à mettre à jour, on le dit au lieu de mal lire
      const v = Number(r.apiVersion) || 1;
      state.version =
        v > EXT_API
          ? "REWEAR a été mis à jour : rechargez l'extension (chrome://extensions › REWEAR pour Vinted › ↻)."
          : v < EXT_API
            ? "Cette extension est plus récente que REWEAR : mettez REWEAR à jour sur le PC."
            : "";
    } catch (e) {
      state.error = e.message;
    }
    render();
  }

  // une ligne « libellé : valeur » avec un bouton Copier ; pour la catégorie, on copie le dernier niveau (à taper dans la recherche de Vinted)
  function copyRow(label, value, toCopy = value, rw, button = "Copier") {
    const note = el("span", { class: "muted" });
    return el(
      "li",
      { class: "h", "data-rw": rw || "hint" },
      el("span", {}, `${label} : ${value} `, note),
      el("button", { class: "l", text: button, title: `Copier : ${toCopy.slice(0, 80)}`, on: { click: () => copy(toCopy, note) } }),
    );
  }

  function filledCard(f) {
    const h = f.article.hints || {};
    const cat = String(h.categorie || "");
    const leaf = cat.split("›").pop().trim();
    const chosen = new Set(f.lists ? f.lists.chosen : []);
    const hints = [
      ["Marque", h.marque],
      ["Taille", h.taille],
      ["État", h.etat],
      ["Couleur", h.couleur],
      ["Matière", h.matiere],
    ].filter(([k, v]) => v && !chosen.has(k.toLowerCase()));
    const catLeft = !chosen.has("catégorie") && !(f.lists && f.lists.categoryDone);
    // après le choix de la catégorie à la main : les autres listes se remplissent d'un clic
    const restButton = el("button", {
      class: "b",
      style: "margin-top:8px",
      "data-rw": "fill-lists",
      text: "Remplir marque, taille, état…",
      title: "Après avoir choisi la catégorie dans Vinted",
      on: {
        click: async (e) => {
          e.target.disabled = true;
          e.target.textContent = "…";
          try {
            const r = await fillLists(h, (t) => (e.target.textContent = t));
            const before = f.lists || { chosen: [], left: [] };
            const all = [...new Set([...before.chosen, ...r.chosen, ...(listInput("category") && listInput("category").value ? ["catégorie"] : [])])];
            state.filled = { ...f, lists: { chosen: all, left: r.left.filter((x) => !all.includes(x)), categoryOpen: r.categoryOpen, categoryDone: r.categoryDone } };
          } catch (err) {
            state.error = err.message;
          }
          render();
        },
      },
    });
    const texts = f.copyMode
      ? el(
          "div",
          { "data-rw": "copy-fields" },
          el("div", { class: "sub", style: "margin-top:6px", text: "À coller vous-même dans Vinted :" }),
          el(
            "ul",
            { class: "k" },
            copyRow("Titre", f.article.title.length > 40 ? `${f.article.title.slice(0, 40)}…` : f.article.title, f.article.title, "copy-title"),
            copyRow("Description", `${f.article.description.length} caractères`, f.article.description, "copy-description"),
            copyRow("Prix", priceText(f.article.price), priceText(f.article.price), "copy-price"),
          ),
        )
      : null;
    const photoButton = (label) =>
      el("button", {
        class: "b g",
        style: "margin-top:6px",
        text: label,
        title: "À utiliser seulement si la zone photos de Vinted est vide",
        on: {
          click: async (e) => {
            e.target.disabled = true;
            try {
              const n = await dropPhotos(f.article, () => {});
              state.filled = { ...f, photos: n, photosKept: false, already: 0 };
            } catch (err) {
              state.error = err.message;
            }
            render();
          },
        },
      });
    return el(
      "div",
      { class: "card", "data-rw": "filled" },
      f.done.length ? el("div", { class: "ok", text: `${f.article.ref} : ${f.done.join(", ")} rempli${f.done.length > 1 ? "s" : ""}.` }) : f.copyMode ? el("div", { class: "ok", text: `${f.article.ref} prêt à copier.` }) : null,
      f.photos ? el("div", { class: "ok", text: `${f.photos} photo${f.photos > 1 ? "s déposées" : " déposée"}.` }) : null,
      f.photosKept
        ? el("div", { class: "muted", "data-rw": "photos-kept" }, `Photos déjà dans le formulaire${f.already ? ` (${f.already} trouvée${f.already > 1 ? "s" : ""})` : ""} : non redéposées, pour éviter les doublons. `, photoButton("Déposer quand même"))
        : f.copyMode && !f.photos && f.article.photos.length
          ? el("div", { class: "muted", "data-rw": "photos-copy" }, `${f.article.photos.length} photos prêtes. `, photoButton("Déposer les photos"))
          : null,
      f.missing.length ? el("div", { class: "err", text: `Non rempli : ${f.missing.join(", ")}. Le bouton « Diagnostic » dit quel repère de Vinted n'est plus trouvé.` }) : null,
      f.article.issues && f.article.issues.length ? el("div", { class: "warn", "data-rw": "issues", text: `À vérifier avant d'ajouter : ${f.article.issues.join(" ; ")}.` }) : null,
      texts,
      f.lists && f.lists.chosen.length ? el("div", { class: "ok", style: "margin-top:6px", "data-rw": "lists-chosen", text: `Choisi dans les listes de Vinted : ${f.lists.chosen.join(", ")}.` }) : null,
      f.lists && f.lists.categoryOpen
        ? el("div", { class: "warn", "data-rw": "category-open", text: "Plusieurs sous-catégories possibles : la liste de Vinted est ouverte, réduite à celles de la fiche. Choisissez la bonne, puis cliquez ci-dessous." })
        : null,
      catLeft || hints.length ? el("div", { class: "sub", style: "margin-top:6px", text: f.lists ? "À vérifier ou choisir vous-même :" : "À choisir vous-même dans les listes de Vinted :" }) : null,
      el(
        "ul",
        { class: "k" },
        !catLeft ? null : cat ? copyRow(`Catégorie${h.categorieConfirmee ? "" : " (proposée)"}`, cat, leaf || cat, "hint-category", leaf && leaf !== cat ? `Copier « ${leaf} »` : "Copier") : el("li", { class: "h", text: "Catégorie : à choisir dans Vinted" }),
        hints.map(([k, v]) => copyRow(k, v)),
      ),
      f.lists && (catLeft || f.lists.left.length) ? restButton : null,
      f.article.taskId
        ? el("div", { class: "warn", "data-rw": "republish-reminder" }, "Republication : l'ancienne annonce doit être supprimée sur Vinted. ", f.article.oldUrl ? el("a", { href: f.article.oldUrl, target: "_blank", rel: "noopener", text: "Ouvrir l'ancienne annonce" }) : "Retrouvez-la dans « Mon dressing ».")
        : null,
      state.addIn > 0
        ? el(
            "div",
            { class: "card ok", "data-rw": "publish-countdown" },
            el("strong", { text: `Publication automatique dans ${state.addIn} s` }),
            el("p", { class: "muted", style: "margin:4px 0 6px", text: "REWEAR clique « Ajouter » pour vous." }),
            el("button", { class: "b g", "data-rw": "publish-cancel", text: "Attendre, je vérifie d'abord", on: { click: () => ((state.addCancel = true), render()) } }),
          )
        : el("div", { class: "warn", text: state.autoPending ? "Publication en cours sur Vinted…" : "Vérifiez l'annonce, puis cliquez vous-même sur « Ajouter »." }),
    );
  }

  /**
   * Publication depuis REWEAR (bouton « Publier » de l'app) : une fois le formulaire complet, « Ajouter » est cliqué
   * après 5 s (annulable). Si une liste obligatoire manque, rien n'est cliqué : vous finissez et publiez vous-même.
   */
  async function autoPublish() {
    state.addCancel = false;
    const want = (state.filled && state.filled.photos) || 1;
    await waitFor(() => field.photos() && formPhotos(field.photos()) >= want, 20000);
    open = true;
    for (state.addIn = 5; state.addIn > 0; state.addIn--) {
      render();
      await sleep(1000);
      if (state.addCancel) {
        state.addIn = 0;
        render();
        return;
      }
    }
    state.addIn = 0;
    const btn = document.querySelector('[data-testid="upload-form-save-button"]');
    if (!btn || btn.disabled) {
      state.error = "Bouton « Ajouter » introuvable : cliquez-le vous-même.";
      render();
      return;
    }
    state.autoPending = true;
    btn.click();
    render();
    // Vinted ouvre la nouvelle annonce : REWEAR la note comme publiée (autoConfirm)
    if (!(await waitFor(() => !/^\/items\/new/.test(location.pathname), 15000))) {
      state.autoPending = false;
      state.error = "Vinted n'a pas accepté l'annonce : regardez le message en rouge dans le formulaire, corrigez, puis cliquez « Ajouter ».";
      render();
    }
  }

  function sellView() {
    if (state.error) return [el("p", { class: "err", text: state.error }), el("button", { class: "b g", text: "Réessayer", on: { click: loadArticles } })];
    if (!state.articles) return [el("p", { class: "muted", text: "Chargement de vos articles…" })];
    const out = [];
    if (state.version) out.push(el("div", { class: "warn", "data-rw": "version-warn", text: state.version }));
    if (state.filled) out.push(filledCard(state.filled));
    out.push(
      el(
        "div",
        { class: "muted", style: "margin-top:6px", "data-rw": "mode" },
        prefs.fillMode === "copier" ? "Mode copier-coller : vous collez chaque champ (Ctrl+V). " : "Mode remplissage : l'extension écrit les champs. ",
        el("button", {
          class: "l",
          "data-rw": "mode-toggle",
          text: prefs.fillMode === "copier" ? "Passer en remplissage" : "Passer en copier-coller",
          title: "Le copier-coller est plus lent mais chaque saisie vient de vous ; le remplissage écrit les champs par script, ce que Vinted peut techniquement voir.",
          on: { click: () => savePrefs({ fillMode: prefs.fillMode === "copier" ? "remplir" : "copier" }) },
        }),
      ),
    );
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
                fillButton(a),
              ),
            ),
          )
        : [el("p", { class: "muted", style: "margin-top:8px", "data-rw": "empty", text: state.articles.length ? (waitingCards(q).length ? "Aucun article à poster ne correspond." : "Aucun article ne correspond.") : "Aucun article prêt à poster pour l'instant." })]),
      ...waitingCards(q),
      ...republishCards(q),
    );
  }

  async function doFill(a) {
    state.busy = a.taskId || a.id;
    render();
    try {
      const r = await fill(a, (t) => {
        const b = root.querySelector('[data-rw="progress"]');
        if (b) b.textContent = t;
      });
      state.filled = { article: a, ...r };
      // tout est rempli : le panneau se replie pour dégager le formulaire et le bouton « Ajouter »
      if (!r.copyMode && !r.missing.length && !r.photosKept && !a.taskId && r.lists && !r.lists.left.length) open = false;
    } catch (e) {
      state.error = e.message;
    }
    state.busy = "";
    render();
  }

  function fillButton(a) {
    const again = dropped && dropped.id === a.id;
    const copyMode = prefs.fillMode === "copier";
    return el("button", {
      class: again ? "b g" : "b",
      text: state.busy === (a.taskId || a.id) ? "…" : copyMode ? "Copier-coller" : again ? "Remplir à nouveau" : "Remplir",
      disabled: !!state.busy,
      on: { click: () => void doFill(a) },
    });
  }

  // Republication assistée : articles dont REWEAR propose de refaire l'annonce (titre retouché, photos dans un autre ordre)
  function republishCards(q) {
    const items = state.republish.filter((r) => !q || fold(`${r.ref} ${r.title}`).includes(q));
    if (!items.length) return [];
    return [
      el(
        "div",
        { class: "card", "data-rw": "republish" },
        el("div", { class: "sub", text: `À republier (${items.length}) : supprimez d'abord l'ancienne annonce sur Vinted, puis remplissez la nouvelle.` }),
        items.map((r) =>
          el(
            "div",
            { class: "row", style: "margin-top:8px", "data-rw": "republish-item" },
            el(
              "div",
              {},
              el("div", { class: "t", title: r.title }, `${r.ref} · ${r.title}`),
              el(
                "div",
                { class: "muted" },
                `${euros(r.price)} · `,
                r.photos.length ? `${r.photos.length} photos dans un nouvel ordre` : r.photosStale ? "photos modifiées : à préparer de nouveau" : "photos à préparer",
                r.oldUrl ? [" · ", el("a", { href: r.oldUrl, target: "_blank", rel: "noopener", text: "ancienne annonce" })] : null,
              ),
            ),
            fillButton({ ...r, ready: true, issues: [] }),
          ),
        ),
      ),
    ];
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

  // --- « C'est publié » (proposé 24 h, dans tous les onglets) -------------------------------------------
  function publishedCard() {
    if (!pendingLast()) return null;
    const msg = el("div", { class: "muted", "data-rw": "pub-msg" });
    const onItem = view() === "annonce";
    const re = !!last.taskId;
    return el(
      "div",
      { class: "card", "data-rw": "published" },
      el("div", { text: `Dernier formulaire rempli : ${last.ref}${re ? " (republication)" : ""}.` }),
      onItem ? el("div", { class: "muted", text: "Vous êtes sur une annonce : si c'est celle-ci, son adresse sera notée dans REWEAR." }) : null,
      el(
        "div",
        { class: "row", style: "margin-top:8px" },
        el("button", {
          class: "b",
          text: re ? "C'est republié : noter dans REWEAR" : "C'est publié : noter « En ligne » dans REWEAR",
          on: {
            click: async (e) => {
              e.target.disabled = true;
              try {
                const url = onItem ? location.href.split(/[?#]/)[0] : undefined;
                const was = last;
                await send({ type: "published", articleId: was.id, url, taskId: was.taskId || undefined });
                // gardé à l'écran même quand la liste se recharge
                state.note = was.taskId ? `${was.ref} republié dans REWEAR. Vérifiez que l'ancienne annonce est bien supprimée sur Vinted.` : `${was.ref} est « En ligne » dans REWEAR.`;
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
        el("button", { class: "b g", text: "Oublier", on: {
            click: () => {
              remember(null);
              render();
            },
          },
        }),
      ),
      msg,
    );
  }

  // --- vue « Messages » ---------------------------------------------------------------------------------
  // repères de la messagerie de Vinted (vérifiés à la date SELECTORS_CHECKED)
  const conv = {
    hero: '[data-testid="hero-message--title"]',
    message: '[data-testid="conversation-message"]',
    // vos propres messages : pas d'attribut stable connu, seulement un nom de classe généré
    mine: '[class*="__current-author"]',
    container: '[data-testid="inbox-page-container"]',
  };

  // Numéro de l'annonce dont parle la conversation : le lien « /items/<numéro> » de la page, s'il n'y en a qu'un
  function conversationItemId() {
    const scope = document.querySelector(conv.container) || document;
    const ids = new Set();
    for (const a of scope.querySelectorAll('a[href*="/items/"]')) {
      const m = /\/items\/(\d{3,15})(?:[-/?#]|$)/.exec(new URL(a.getAttribute("href"), location.href).pathname);
      if (m) ids.add(m[1]);
    }
    return ids.size === 1 ? [...ids][0] : null;
  }

  function readConversation() {
    const title = (document.querySelector(conv.hero)?.innerText || "").trim();
    const msgs = [...document.querySelectorAll(conv.message)].map((m) => ({
      text: (m.innerText || "").trim(),
      mine: !!m.closest(conv.mine),
    }));
    // les derniers messages de l'acheteur, depuis votre dernière réponse
    const tail = [];
    for (let i = msgs.length - 1; i >= 0 && !msgs[i].mine; i--) if (msgs[i].text) tail.unshift(msgs[i].text);
    const lastBuyer = tail.length ? tail.join("\n") : ([...msgs].reverse().find((m) => !m.mine && m.text)?.text ?? "");
    const mineCount = msgs.filter((m) => m.mine).length;
    return {
      title,
      text: lastBuyer,
      answered: msgs.length > 0 && msgs[msgs.length - 1].mine,
      itemId: conversationItemId(),
      count: msgs.length,
      mineCount,
      // plusieurs messages et aucun reconnu comme le vôtre : le repère a peut-être changé, on le dit au lieu de deviner
      authorUnknown: msgs.length > 1 && mineCount === 0,
    };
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
            const c = readConversation();
            if (!c.text) {
              state.reply = { error: "Aucun message d'acheteur dans cette conversation." };
              return render();
            }
            state.busy = "reply";
            render();
            try {
              const d = await send({ type: "reply", title: c.title, text: c.text, itemId: c.itemId || undefined });
              state.reply = { ...d, asked: c.text, answered: c.answered, authorUnknown: c.authorUnknown };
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
    else if (!r.found)
      out.push(
        el("div", {
          class: "warn",
          "data-rw": r.ambiguous ? "reply-ambiguous" : "reply-unknown",
          text: r.ambiguous
            ? "Plusieurs articles de REWEAR ont ce titre : impossible de savoir lequel sans le numéro d'annonce. Répondez vous-même (le numéro est noté quand vous cliquez « C'est publié » sur la page de l'annonce)."
            : "Article introuvable dans REWEAR (titre différent) : répondez vous-même.",
        }),
      );
    else if (!r.reply) out.push(el("div", { class: "warn", text: `${r.ref} : la réponse n'est pas dans la fiche (ou la question demande un engagement). À vous de répondre.` }));
    else {
      const ta = el("textarea", { class: "r", "aria-label": "Réponse proposée", "data-rw": "reply" });
      ta.value = r.reply;
      const note = el("div", { class: "muted" });
      out.push(
        el(
          "div",
          { class: "card" },
          el("div", { class: "muted", "data-rw": "reply-article", text: `${r.ref}${r.title ? ` · ${r.title}` : ""} · retrouvé ${r.matched === "numero" ? "par le numéro de l'annonce" : "par le titre (vérifiez que c'est le bon article)"}` }),
          el("div", { class: "muted", text: `Question : « ${r.asked.slice(0, 120)} »` }),
          r.authorUnknown ? el("div", { class: "warn", "data-rw": "author-warn", text: "Vos propres messages ne sont pas reconnus sur cette page : vérifiez que la question citée vient bien de l'acheteur." }) : null,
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
            el("button", { class: "b g", text: "Copier", on: { click: () => copy(ta.value, note) } }),
          ),
          note,
        ),
      );
    }
    return out;
  }

  // --- relevé de vos pages vinted.fr pour REWEAR (dressing, vos annonces, conversations) ----------------
  // Lecture seule de ce que la page affiche déjà : aucune requête vers Vinted, aucun clic, rien n'est envoyé ailleurs
  // que REWEAR sur ce PC. Repères vérifiés à la date SELECTORS_CHECKED.
  const euro = (t) => {
    const v = parseFloat(String(t || "").replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
    return Number.isFinite(v) ? v : null;
  };
  const count = (t) => {
    const m = /(\d[\d\s ]*)/.exec(String(t || ""));
    return m ? Number(m[1].replace(/\D/g, "")) : null;
  };
  // votre propre dressing : boutons « Actifs / Vendus » réservés au vendeur, ou lien « Modifier mon profil »
  const ownCloset = () => /^\/member\/\d+/.test(location.pathname) && !!(document.querySelector('[data-testid="closet-seller-filters"], [data-testid="closet-seller-filters-sold"]') || document.querySelector('main a[href="/settings/profile"]'));
  // votre propre annonce : boutons « Modifier l'annonce » ou « Indiquer comme vendu »
  const ownItem = () => /^\/items\/\d+/.test(location.pathname) && !!document.querySelector('[data-testid="item-edit-button"], [data-testid="mark-as-sold-button"]');

  /** « Jean Noir, marque: Galeries Lafayette, état: Très bon état, taille: W30 | FR 40, 6,00 € » */
  function parseCardAlt(alt) {
    const out = { title: "", brand: "", etat: "", size: "" };
    let rest = String(alt || "").replace(/,\s*[\d\s .,]+\s*€\s*$/, "");
    const parts = rest.split(/,\s*(marque|état|taille)\s*:\s*/i);
    out.title = (parts[0] || "").trim();
    for (let i = 1; i + 1 < parts.length; i += 2) {
      const k = parts[i].toLowerCase();
      const v = parts[i + 1].trim();
      if (k === "marque") out.brand = v;
      else if (k === "état") out.etat = v;
      else if (k === "taille") out.size = v;
    }
    return out;
  }

  function readCloset() {
    const items = [];
    for (const img of document.querySelectorAll('[data-testid^="product-item-id-"][data-testid$="--image"]')) {
      const m = /product-item-id-(\d{3,15})--image$/.exec(img.getAttribute("data-testid") || "");
      if (!m) continue;
      const id = m[1];
      const q = (s) => document.querySelector(`[data-testid="product-item-id-${id}${s}"]`);
      const pic = q("--image--img");
      const alt = parseCardAlt(pic ? pic.getAttribute("alt") : "");
      if (!alt.title) continue;
      const st = ((q("--status-text") || {}).innerText || "").toLowerCase();
      const src = pic ? pic.currentSrc || pic.getAttribute("src") || "" : "";
      items.push({
        itemId: id,
        url: `https://www.vinted.fr/items/${id}`,
        title: alt.title,
        brand: alt.brand,
        etat: alt.etat,
        size: alt.size,
        price: euro((q("--price-text") || {}).innerText),
        // sur votre dressing, la carte affiche vues et favoris à la place de la marque
        views: count((q("--description-title") || {}).innerText),
        favorites: count((q("--description-subtitle") || {}).innerText),
        thumb: /^https:\/\/images\d*\.vinted\.net\//.test(src) ? src : null,
        status: /vendu/.test(st) ? "vendue" : /réserv/.test(st) ? "reservee" : /masqu/.test(st) ? "masquee" : "en_ligne",
      });
    }
    return items;
  }

  function readItem() {
    const m = /^\/items\/(\d{3,15})/.exec(location.pathname);
    if (!m) return null;
    let ld = null;
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(s.textContent || "");
        if (j && j["@type"] === "Product") ld = j;
      } catch {
        // bloc illisible : ignoré
      }
    }
    const attr = (k) => {
      const e = document.querySelector(`[data-testid="item-attributes-${k}"]`);
      const lines = e ? (e.innerText || "").split("\n").map((x) => x.trim()).filter(Boolean) : [];
      return lines.length > 1 ? lines[1] : "";
    };
    const brand = (ld && ld.brand && ld.brand.name) || "";
    // fil d'Ariane : Enfants › Vêtements pour garçons › … › Jeans (la dernière marche « Marque + catégorie » est retirée)
    // chaque marche est un lien data-testid="breadcrumb" (relevé du 20 novembre 2026)
    let crumbs = [...new Set([...document.querySelectorAll('[data-testid="breadcrumb"]')].map((a) => (a.innerText || "").trim()).filter(Boolean))];
    if (brand && crumbs.length > 1 && crumbs[crumbs.length - 1].toLowerCase().startsWith(brand.toLowerCase())) crumbs.pop();
    const photos = [...document.querySelectorAll('[data-testid^="item-photo-"][data-testid$="--img"]')]
      .map((i) => i.currentSrc || i.getAttribute("src") || "")
      .filter((u) => /^https:\/\/images\d*\.vinted\.net\//.test(u));
    const title = (ld && ld.name) || ((document.querySelector("h1") || {}).innerText || "").trim();
    if (!title) return null;
    const offer = (ld && ld.offers) || {};
    return {
      itemId: m[1],
      url: location.href.split(/[?#]/)[0],
      title,
      description: (ld && ld.description) || "",
      price: typeof offer.price === "number" ? offer.price : euro((document.querySelector('[data-testid="item-price"]') || {}).innerText),
      brand,
      size: attr("size"),
      etat: attr("status"),
      couleur: attr("color") || (ld && ld.color) || "",
      matiere: attr("material"),
      category: crumbs,
      photos: [...new Set(photos)],
      status: /soldout|outofstock/i.test(String(offer.availability || "")) ? "vendue" : undefined,
    };
  }

  function readThread() {
    const m = /^\/inbox\/([0-9a-zA-Z-]{6,64})/.exec(location.pathname);
    if (!m) return null;
    const c = readConversation();
    const header = (document.querySelector('[data-testid="conversation-header"]') || {}).innerText || "";
    const messages = [...document.querySelectorAll(conv.message)].map((n) => ({ text: (n.innerText || "").trim(), mine: !!n.closest(conv.mine) })).filter((x) => x.text);
    return { threadId: m[1], buyer: header.split("\n")[0].trim(), itemId: c.itemId, itemTitle: c.title, messages };
  }

  const synced = { closet: new Map(), item: "", thread: "" };
  let syncTimer = null;
  let syncBusy = false;
  let syncBlocked = "";
  const sig = (o) => JSON.stringify(o);
  function setSync(text, isError) {
    state.sync = { text, error: !!isError, at: Date.now() };
    render();
  }

  async function runSync() {
    if (!prefs.sync || syncBusy || syncBlocked) return;
    const v = view();
    if (!host.isConnected && wanted()) sync(true);
    syncBusy = true;
    try {
      if (v === "dressing" && ownCloset()) {
        const fresh = readCloset().filter((i) => synced.closet.get(i.itemId) !== sig(i));
        if (fresh.length) {
          const username = ((document.querySelector('[data-testid="profile-username"]') || {}).innerText || "").trim();
          const r = await send({ type: "sync", body: { kind: "closet", items: fresh, username } });
          for (const i of fresh) synced.closet.set(i.itemId, sig(i));
          setSync(`Dressing : ${synced.closet.size} annonce${synced.closet.size > 1 ? "s" : ""} relevée${synced.closet.size > 1 ? "s" : ""} pour REWEAR${r.nouvelles ? ` (${r.nouvelles} nouvelle${r.nouvelles > 1 ? "s" : ""})` : ""}. Faites défiler pour la suite ; ouvrez une annonce pour sa description et toutes ses photos.`);
        }
      } else if (v === "annonce" && ownItem()) {
        const it = readItem();
        if (it && synced.item !== sig(it)) {
          await send({ type: "sync", body: { kind: "item", item: it } });
          synced.item = sig(it);
          setSync(`Annonce relevée pour REWEAR : description et ${it.photos.length} photo${it.photos.length > 1 ? "s" : ""}.`);
        }
      } else if (v === "messages") {
        const t = readThread();
        if (t && t.messages.length && synced.thread !== sig(t)) {
          const r = await send({ type: "sync", body: { kind: "conversation", conversation: t } });
          synced.thread = sig(t);
          setSync(`Conversation avec ${t.buyer || "ce membre"} relevée (${t.messages.length} message${t.messages.length > 1 ? "s" : ""})${r.linked ? "" : " ; son annonce n'est pas encore dans REWEAR : ouvrez votre dressing"}.`);
        }
      }
    } catch (e) {
      // REWEAR arrêté, jeton manquant, compte pas en mode assisté : on le dit une fois, sans réessayer en boucle
      syncBlocked = e.message;
      setSync(`Relevé pour REWEAR en pause : ${e.message}`, true);
    } finally {
      syncBusy = false;
    }
  }
  const scheduleSync = () => {
    if (!prefs.sync) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void runSync(), 1200);
  };
  // la page se remplit au fil du défilement (dressing) et des nouveaux messages : relevé regroupé, 1,2 s après le calme
  new MutationObserver(() => {
    const v = view();
    if (v === "dressing" || v === "annonce" || v === "messages") scheduleSync();
  }).observe(document.documentElement, { childList: true, subtree: true });

  function syncCard() {
    const v = view();
    const relevant = v === "dressing" || v === "messages" || (v === "annonce" && ownItem());
    if (!relevant) return null;
    const s = state.sync;
    return el(
      "div",
      { class: "card", "data-rw": "sync" },
      s ? el("div", { class: s.error ? "err" : "ok", text: s.text }) : el("div", { class: "muted", text: prefs.sync ? "Relevé pour REWEAR : en attente de la page…" : "Relevé pour REWEAR désactivé." }),
      el(
        "div",
        { class: "muted", style: "margin-top:6px" },
        "Lecture seule de ce que vous affichez, rien n'est envoyé à Vinted. ",
        el("button", {
          class: "l",
          "data-rw": "sync-toggle",
          text: prefs.sync ? "Désactiver le relevé" : "Activer le relevé",
          on: {
            click: () => {
              syncBlocked = "";
              savePrefs({ sync: !prefs.sync });
              scheduleSync();
            },
          },
        }),
        syncBlocked
          ? [
              " · ",
              el("button", {
                class: "l",
                text: "Réessayer",
                on: {
                  click: () => {
                    syncBlocked = "";
                    state.sync = null;
                    void runSync();
                  },
                },
              }),
            ]
          : null,
      ),
    );
  }

  // --- lot REWEAR (republier / retirer) : exécuté dans l'onglet où vous l'avez démarré -------------------
  // Semi-automatique : l'extension supprime l'ancienne annonce et remplit la nouvelle ; « Ajouter » reste votre clic.
  const RUN_KEY = "rewear-run-driver";
  const FINAL_STEPS = ["fait", "erreur", "annule"];
  const RUN_PAUSE = 10; // secondes entre deux articles
  const DONE_KEY = "rewear-run-done";
  const NS = "http://www.w3.org/2000/svg";

  /** Page d'erreur de Vinted (annonce supprimée, lien mort) : « Page not found », « Page introuvable »… */
  const pageNotFound = () => {
    const h = document.querySelector("main h1, h1");
    const t = `${(h && h.innerText) || ""} ${document.title || ""}`;
    return /page not found|page introuvable|cette page n'existe|n'existe plus|n'est plus disponible|\b404\b/i.test(t);
  };
  /** L'annonce n'existe plus sur Vinted (supprimée) : vérifié sans ouvrir sa page. */
  async function itemGone(id) {
    if (!id) return false;
    try {
      const r = await fetch(`${location.origin}/items/${id}`, { credentials: "include", cache: "no-store" });
      return r.status === 404 || r.status === 410;
    } catch {
      return false;
    }
  }
  /** Lot terminé dans cet onglet : gardé le temps d'afficher l'anneau à 100 %, même après un changement de page. */
  const runDoneInfo = () => {
    try {
      const d = JSON.parse(sessionStorage.getItem(DONE_KEY) || "null");
      return d && Date.now() - d.at < 90000 ? d : null;
    } catch {
      return null;
    }
  };
  const setRunDone = (d) => {
    try {
      if (d) sessionStorage.setItem(DONE_KEY, JSON.stringify({ ...d, at: Date.now() }));
      else sessionStorage.removeItem(DONE_KEY);
    } catch {
      // stockage de l'onglet indisponible
    }
  };
  // avancement d'un article en cours, pour l'anneau (0 à 1)
  const STEP_SHARE = { attente: 0.1, suppression: 0.4, supprimee: 0.6, remplissage: 0.6, a_ajouter: 0.85 };
  const runPct = () => {
    const run = runState.run;
    if (!run) return runDoneInfo() ? 100 : 0;
    const cur = runCurrent();
    const part = cur ? STEP_SHARE[cur.step] || 0 : 0;
    return Math.min(100, Math.round(((runDone() + part) / Math.max(1, run.items.length)) * 100));
  };
  /** Anneau de progression de 0 à 100 % (coche quand c'est fini). */
  function ring(pct, size = 30, stroke = 3.2) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("class", "ring");
    svg.setAttribute("aria-hidden", "true");
    const mk = (tag, attrs) => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.append(n);
      return n;
    };
    const defs = mk("defs", {});
    const g = document.createElementNS(NS, "linearGradient");
    g.setAttribute("id", `rwg${size}`);
    g.setAttribute("x1", "0");
    g.setAttribute("y1", "0");
    g.setAttribute("x2", "1");
    g.setAttribute("y2", "1");
    for (const [o, col] of [["0", "#45e6ff"], ["1", "#a08bff"]]) {
      const st = document.createElementNS(NS, "stop");
      st.setAttribute("offset", o);
      st.setAttribute("stop-color", col);
      g.append(st);
    }
    defs.append(g);
    mk("circle", { cx: size / 2, cy: size / 2, r, fill: "none", stroke: "rgba(160,175,255,.18)", "stroke-width": stroke });
    mk("circle", {
      cx: size / 2,
      cy: size / 2,
      r,
      fill: "none",
      stroke: `url(#rwg${size})`,
      "stroke-width": stroke,
      "stroke-linecap": "round",
      "stroke-dasharray": `${(c * pct) / 100} ${c}`,
      transform: `rotate(-90 ${size / 2} ${size / 2})`,
      class: "arc",
    });
    if (pct >= 100) mk("path", { d: `M${size * 0.32} ${size * 0.52} l${size * 0.13} ${size * 0.13} l${size * 0.24} -${size * 0.27}`, fill: "none", stroke: "#45e6ff", "stroke-width": stroke * 0.85, "stroke-linecap": "round", "stroke-linejoin": "round" });
    else {
      const t = mk("text", { x: size / 2, y: size / 2 + size * 0.11, "text-anchor": "middle", "font-size": size * 0.3, "font-weight": 700, fill: "#eef1fb" });
      t.textContent = `${pct}`;
    }
    return svg;
  }
  const runState = { run: null, busy: false, countdown: 0, error: "", addIn: 0, addCancel: false };
  const driving = () => {
    try {
      return !!runState.run && sessionStorage.getItem(RUN_KEY) === runState.run.id;
    } catch {
      return false;
    }
  };
  const setDriving = (on) => {
    try {
      if (on && runState.run) sessionStorage.setItem(RUN_KEY, runState.run.id);
      else sessionStorage.removeItem(RUN_KEY);
    } catch {
      // stockage de l'onglet indisponible : le lot ne survivra pas à un rechargement
    }
  };
  const itemIdOf = (url) => (/\/items\/(\d{3,15})/.exec(String(url || "")) || [])[1] || null;
  const runCurrent = () => (runState.run ? runState.run.items.find((i) => !FINAL_STEPS.includes(i.step)) || null : null);
  const runDone = () => (runState.run ? runState.run.items.filter((i) => FINAL_STEPS.includes(i.step)).length : 0);
  const RUN_LABEL = {
    attente: "ouverture de l'ancienne annonce",
    suppression: "suppression de l'ancienne annonce",
    remplissage: "remplissage du formulaire",
    a_ajouter: "vérifiez puis cliquez « Ajouter »",
  };

  async function loadRun() {
    try {
      const r = await send({ type: "run" });
      runState.run = r && r.run && r.run.status === "en_cours" ? r.run : null;
      if (!runState.run) setDriving(false);
    } catch {
      runState.run = null;
    }
  }
  const report = (articleId, step, extra = {}) => send({ type: "runStep", body: { articleId, step, ...extra } });

  const deleteButton = () =>
    document.querySelector('[data-testid="item-delete-button"]') ||
    [...document.querySelectorAll("main button, aside button")].find((b) => /^\s*supprimer(\s+l'article|\s+l'annonce)?\s*$/i.test(b.innerText || "")) ||
    null;

  async function deleteListing(oldId) {
    const btn = await waitFor(() => deleteButton() || (pageNotFound() ? "gone" : null), 10000);
    if (btn === "gone") return;
    if (!btn) {
      if (await itemGone(oldId)) return;
      throw new Error("Bouton « Supprimer » introuvable sur l'annonce (annonce masquée ou réservée ?). Supprimez-la vous-même sur Vinted.");
    }
    const before = new Set(document.querySelectorAll('[role="dialog"], [data-testid*="modal"]'));
    btn.click();
    // fenêtre de confirmation de Vinted : le bouton qui confirme (jamais « Annuler »)
    const confirm = await waitFor(() => {
      for (const d of document.querySelectorAll('[role="dialog"], [data-testid*="modal"]')) {
        if (before.has(d)) continue;
        const b = [...d.querySelectorAll("button")].find((x) => /supprimer|confirmer|oui|delete/i.test(x.innerText || "") && !/annuler|non\b|cancel/i.test(x.innerText || ""));
        if (b) return b;
      }
      return null;
    }, 6000);
    if (confirm) confirm.click();
    // supprimée : Vinted quitte la page, enlève le bouton, ou affiche sa page d'erreur ; sinon on demande à Vinted
    let gone = false;
    for (let n = 0; n < 12 && !gone; n++) {
      await sleep(1500);
      gone = !location.pathname.startsWith(`/items/${oldId}`) || !deleteButton() || pageNotFound() || (n % 3 === 2 && (await itemGone(oldId)));
    }
    if (!gone && !(await itemGone(oldId))) throw new Error("Suppression non confirmée par Vinted. Supprimez l'annonce vous-même, puis relancez le lot.");
  }

  async function goNextAfterPause() {
    for (runState.countdown = RUN_PAUSE; runState.countdown > 0; runState.countdown--) {
      render();
      await sleep(1000);
      if (!driving()) {
        runState.countdown = 0;
        render();
        return;
      }
    }
    render();
    const prev = runState.run;
    await loadRun();
    const next = runCurrent();
    if (next && driving()) return void location.assign(next.oldUrl);
    if (!next && prev) {
      const items = prev.items.length;
      finishRun(prev.kind, items);
      return;
    }
    render();
  }

  /** Lot terminé : anneau à 100 %, puis retour au dressing (plus de page d'erreur de Vinted). */
  function finishRun(kind, total) {
    setDriving(false);
    setRunDone({ kind, total });
    open = false;
    render();
    try {
      chrome.storage.local.get({ closet: "" }, (c) => {
        const dest = (c && c.closet) || "/";
        if (pageNotFound() || view() === "annonce" || location.pathname === "/") setTimeout(() => location.assign(dest), 1800);
      });
    } catch {
      // extension rechargée : on reste sur la page
    }
  }

  // formulaire entièrement rempli : textes, photos déposées, aucune liste à choisir
  // catégorie et état sont obligatoires ; une liste facultative restée vide (matière…) ne bloque pas.
  // Si Vinted refuse quand même, son message en rouge est signalé et rien n'est forcé.
  const complete = (r) => !!r && !r.copyMode && !r.missing.length && (r.photos > 0 || r.photosKept) && !!r.lists && r.lists.categoryDone && !r.lists.left.some((x) => x === "catégorie" || x === "état");

  /** Lot : clique « Ajouter » après 5 s (annulable), une fois les photos affichées par Vinted. */
  async function autoAdd() {
    runState.addCancel = false;
    const want = (state.filled && state.filled.photos) || 1;
    await waitFor(() => field.photos() && formPhotos(field.photos()) >= want, 20000);
    open = true;
    for (runState.addIn = 5; runState.addIn > 0; runState.addIn--) {
      render();
      await sleep(1000);
      if (runState.addCancel || !driving()) {
        runState.addIn = 0;
        render();
        return;
      }
    }
    runState.addIn = 0;
    const btn = document.querySelector('[data-testid="upload-form-save-button"]');
    if (!btn || btn.disabled) {
      runState.error = "Bouton « Ajouter » introuvable : cliquez-le vous-même.";
      render();
      return;
    }
    btn.click();
    render();
    // Vinted ouvre la nouvelle annonce : elle est reconnue au chargement, puis le lot passe à la suivante
    if (await waitFor(() => !/^\/items\/new/.test(location.pathname), 15000)) setTimeout(() => void driveRun(), 1500);
    else {
      runState.error = "Vinted n'a pas accepté l'annonce : regardez le message en rouge dans le formulaire, corrigez, puis cliquez « Ajouter ».";
      render();
    }
  }

  /** Une étape du lot, selon la page affichée. Appelé au chargement, à chaque changement de page et régulièrement. */
  async function driveRun() {
    if (runState.busy || !driving()) return;
    runState.busy = true;
    try {
      await loadRun();
      const item = runCurrent();
      if (!item || !driving()) {
        setDriving(false);
        return;
      }
      const oldId = itemIdOf(item.oldUrl);
      const path = location.pathname;
      const onOld = !!oldId && path.startsWith(`/items/${oldId}`);
      if (item.step === "attente" || item.step === "suppression") {
        // annonce déjà supprimée sur Vinted (par vous, ou à un essai précédent) : rien à ouvrir
        if (runState.run.kind === "retirer" && (await itemGone(oldId))) {
          await report(item.articleId, "supprimee");
          return void goNextAfterPause();
        }
        if (!onOld) {
          location.assign(item.oldUrl);
          return;
        }
        await waitFor(() => document.querySelector('[data-testid="item-delete-button"], h1'), 10000);
        // republication d'une annonce dont REWEAR n'a que la miniature : les photos en grand sont relevées ici,
        // importées et préparées par REWEAR, AVANT toute suppression
        if (runState.run.kind === "republier" && item.step === "attente" && (!item.article || !item.article.photos.length)) {
          await waitFor(() => ownItem() && readItem() && readItem().photos.length, 10000);
          const it = ownItem() ? readItem() : null;
          if (it) {
            await send({ type: "sync", body: { kind: "item", item: it } });
            synced.item = sig(it);
          }
          let ready = false;
          for (let n = 0; n < 60 && !ready; n++) {
            const b = root.querySelector('[data-rw="run-step"]');
            if (b) b.textContent = `${item.ref} · récupération des photos en grand par REWEAR… (${n * 2} s)`;
            await sleep(2000);
            await loadRun();
            const cur = runCurrent();
            if (!cur || cur.articleId !== item.articleId || !driving()) return;
            ready = !!(cur.article && cur.article.photos.length);
          }
          if (!ready) {
            setDriving(false);
            runState.error = `${item.ref} : photos en grand pas encore prêtes (REWEAR doit rester ouvert sur le PC). Rien n'a été supprimé ; cliquez « Démarrer le lot ici » pour réessayer.`;
            render();
            return;
          }
        }
        // annonce déjà supprimée (rechargement en pleine suppression) : la page n'a plus de bouton
        if (pageNotFound() || (item.step === "suppression" && !deleteButton())) {
          await report(item.articleId, "supprimee");
        } else {
          await report(item.articleId, "suppression");
          await deleteListing(oldId);
          await report(item.articleId, "supprimee");
        }
        if (runState.run.kind === "republier") location.assign("https://www.vinted.fr/items/new");
        else void goNextAfterPause();
        return;
      }
      if (item.step === "remplissage") {
        if (view() !== "vendre" || !/^\/items\/new/.test(path)) {
          location.assign("https://www.vinted.fr/items/new");
          return;
        }
        await waitFor(() => field.title() && field.photos(), 15000);
        if (!item.article) throw new Error("Données de l'article absentes.");
        if (!item.article.photos.length) throw new Error(item.article.photosStale ? "photos modifiées depuis leur préparation : relancez le lot depuis REWEAR" : "photos non préparées : relancez le lot depuis REWEAR");
        const r = await fill(item.article, (t) => {
          runState.error = "";
          const b = root.querySelector('[data-rw="run-step"]');
          if (b) b.textContent = t;
        }, { fromRun: true });
        state.filled = { article: item.article, ...r };
        await report(item.articleId, "a_ajouter");
        await loadRun();
        if (complete(r) && prefs.autoAdd) return void (await autoAdd());
        // rien ne reste à choisir : le panneau se replie pour dégager « Ajouter »
        open = !!(r.lists && r.lists.left.length) || r.missing.length > 0;
        render();
        return;
      }
      if (item.step === "a_ajouter" && /^\/items\/new/.test(path) && !state.filled && item.article) {
        // formulaire rouvert vide (onglet fermé, page rechargée) : on le remplit de nouveau
        const t = await waitFor(() => field.title() && field.photos() && field.title(), 15000);
        if (t && !t.value) {
          const r = await fill(item.article, () => {}, { fromRun: true });
          state.filled = { article: item.article, ...r };
          if (complete(r) && prefs.autoAdd) return void (await autoAdd());
          open = !!(r.lists && r.lists.left.length) || r.missing.length > 0;
          render();
          return;
        }
      }
      if (item.step === "a_ajouter") {
        let newId = itemIdOf(path);
        let url = /^\/items\/\d+/.test(path) && newId && newId !== oldId && ownItem() ? location.href.split(/[?#]/)[0] : null;
        // Vinted a ouvert votre dressing après « Ajouter » : la nouvelle annonce y porte le même titre
        if (!url && view() === "dressing" && ownCloset()) {
          const hit = readCloset().find((c) => c.itemId !== oldId && c.title.trim() === String(item.title || "").trim() && c.status === "en_ligne");
          if (hit) {
            newId = hit.itemId;
            url = hit.url;
          }
        }
        if (url) {
          await report(item.articleId, "fait", { url });
          state.filled = null;
          await loadRun();
          if (runCurrent()) void goNextAfterPause();
          else {
            setDriving(false);
            state.note = "Lot terminé : toutes les annonces sont republiées.";
          }
        }
        render();
      }
    } catch (e) {
      runState.error = e.message;
      const item = runCurrent();
      if (item) {
        try {
          await report(item.articleId, "erreur", { error: e.message });
        } catch {
          // REWEAR injoignable : l'erreur reste affichée dans le panneau
        }
        await loadRun();
        if (runCurrent()) void goNextAfterPause();
      }
      render();
    } finally {
      runState.busy = false;
    }
  }

  function runCard() {
    const run = runState.run;
    if (!run) return null;
    const total = run.items.length;
    const done = runDone();
    const item = runCurrent();
    const here = driving();
    const verb = run.kind === "republier" ? "republier" : "retirer";
    const start = async () => {
      setDriving(true);
      try {
        await report("", "start");
      } catch {
        // départ noté à la prochaine étape
      }
      render();
      void driveRun();
    };
    // onglet ouvert pour autre chose (publier un article, un message) : le lot tient sur une ligne
    if (!here && !runState.error && (view() === "vendre" || view() === "messages"))
      return el(
        "div",
        { class: "row", "data-rw": "run", style: "margin-bottom:8px;gap:6px" },
        el("span", { class: "muted", text: `Lot en cours : ${done}/${total} ${run.kind === "republier" ? "republiée" : "retirée"}${done > 1 ? "s" : ""}` }),
        el("button", { class: "l", "data-rw": "run-start", text: "Reprendre ici", title: "Faire avancer le lot dans cet onglet", on: { click: () => void start() } }),
      );
    return el(
      "div",
      { class: "card", "data-rw": "run" },
      el("div", { class: "row", style: "justify-content:flex-start;gap:10px" }, ring(runPct(), 34, 3.4), el("strong", { text: `Lot REWEAR · ${done}/${total} ${run.kind === "republier" ? "republiée" : "retirée"}${done > 1 ? "s" : ""}` })),
      el("div", { style: "margin-top:8px;height:8px;border-radius:999px;background:rgba(160,175,255,.14);overflow:hidden", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(done) }, el("div", { style: `height:100%;width:${runPct()}%;background:linear-gradient(90deg,#45e6ff,#a08bff);box-shadow:0 0 10px rgba(69,230,255,.5);transition:width .4s` })),
      !here
        ? [
            el("div", { class: "sub", style: "margin-top:8px", text: `${total - done} annonce${total - done > 1 ? "s" : ""} à ${verb}. L'extension supprime l'ancienne annonce${run.kind === "republier" ? ", remplit la nouvelle, puis attend votre clic sur « Ajouter »" : ""}.` }),
            el("button", {
              class: "b",
              style: "margin-top:8px",
              "data-rw": "run-start",
              text: "Démarrer le lot ici",
              on: { click: () => void start() },
            }),
          ]
        : [
            item
              ? el("div", {
                  class: item.step === "a_ajouter" ? "warn" : "sub",
                  style: "margin-top:8px",
                  "data-rw": "run-step",
                  text: `${item.ref} · ${runState.addIn ? `« Ajouter » cliqué automatiquement dans ${runState.addIn} s` : runState.countdown ? `article suivant dans ${runState.countdown} s` : item.step === "a_ajouter" && prefs.autoAdd && !runState.error ? "ajout sur Vinted…" : RUN_LABEL[item.step] || item.step}`,
                })
              : null,
            runState.addIn
              ? el("button", { class: "b g", style: "margin-top:6px", "data-rw": "run-add-cancel", text: "Attendre, je vérifie d'abord", on: { click: () => ((runState.addCancel = true), render()) } })
              : null,
            el(
              "label",
              { class: "muted", style: "display:flex;gap:6px;align-items:center;margin-top:8px;cursor:pointer" },
              el("input", { type: "checkbox", "data-rw": "auto-add", checked: prefs.autoAdd, on: { change: (e) => savePrefs({ autoAdd: e.target.checked }) } }),
              "Cliquer « Ajouter » pour moi quand tout est rempli",
            ),
            el(
              "label",
              { class: "muted", style: "display:flex;gap:8px;align-items:center;margin-top:6px" },
              "Format du colis",
              el(
                "select",
                { class: "q", style: "width:auto;padding:4px 8px", "data-rw": "colis", on: { change: (e) => savePrefs({ colis: e.target.value }) } },
                ...[["petit", "Petit"], ["moyen", "Moyen"], ["grand", "Grand"], ["", "Laisser Vinted choisir"]].map(([v, t]) => el("option", { value: v, selected: prefs.colis === v, text: t })),
              ),
            ),
            runState.error ? el("div", { class: "err", style: "margin-top:6px", text: runState.error }) : null,
            item && item.step === "a_ajouter" && !/^\/items\/new/.test(location.pathname)
              ? el("div", { class: "muted", style: "margin-top:6px", text: "Nouvelle annonce non reconnue sur cette page. Si vous avez cliqué « Ajouter », confirmez ; sinon retournez au formulaire." })
              : null,
            el(
              "div",
              { class: "row", style: "margin-top:8px;flex-wrap:wrap;gap:6px" },
              item && item.step === "a_ajouter"
                ? el("button", {
                    class: "b",
                    "data-rw": "run-done",
                    text: "C'est publié",
                    title: "J'ai cliqué « Ajouter » : passer à l'article suivant",
                    on: {
                      click: async () => {
                        try {
                          await report(item.articleId, "fait", { manual: true, url: itemIdOf(location.pathname) && itemIdOf(location.pathname) !== itemIdOf(item.oldUrl) ? location.href.split(/[?#]/)[0] : undefined });
                          state.filled = null;
                          await loadRun();
                          if (runCurrent()) void goNextAfterPause();
                          else setDriving(false);
                        } catch (e) {
                          runState.error = e.message;
                        }
                        render();
                      },
                    },
                  })
                : null,
              item
                ? el("button", {
                    class: "b g",
                    text: "Passer",
                    title: "Laisser cet article de côté",
                    on: {
                      click: async () => {
                        try {
                          await report(item.articleId, "erreur", { error: "passé par vous" });
                          await loadRun();
                          if (runCurrent()) void goNextAfterPause();
                          else setDriving(false);
                        } catch (e) {
                          runState.error = e.message;
                        }
                        render();
                      },
                    },
                  })
                : null,
              el("button", { class: "b g", text: "Mettre en pause", title: "Le lot reste en cours : « Démarrer le lot ici » le reprend", on: { click: () => (setDriving(false), render()) } }),
            ),
          ],
    );
  }

  // --- diagnostic : quels repères de Vinted sont trouvés sur cette page ---------------------------------
  async function runDiagnostic() {
    const v = view();
    const yes = (b) => (b ? "trouvé" : "NON TROUVÉ");
    const rows = [];
    if (v === "vendre") {
      const input = field.photos();
      rows.push(["Champ titre", yes(field.title())], ["Champ description", yes(field.description())], ["Champ prix", yes(field.price())], ["Zone photos", yes(input)]);
      rows.push(["Photos déjà dans le formulaire", input ? String(formPhotos(input)) : "—"]);
      rows.push(["Liste des catégories", yes(listInput("category"))]);
      // les autres listes n'existent qu'après le choix de la catégorie
      if (listInput("category") && listInput("category").value)
        for (const [id, label] of [["brand", "Liste des marques"], ["size", "Liste des tailles"], ["condition", "Liste des états"], ["color", "Liste des couleurs"], ["material", "Liste des matières"]]) rows.push([label, listInput(id) ? "trouvée" : "absente pour cette catégorie"]);
    } else if (v === "messages") {
      const c = readConversation();
      rows.push(["Titre de la conversation", yes(document.querySelector(conv.hero))], ["Messages lus", String(c.count)], ["Vos messages reconnus", c.count ? `${c.mineCount} sur ${c.count}` : "—"]);
      rows.push(["Numéro de l'annonce", c.itemId || "non trouvé (le titre sert de secours)"], ["Zone de saisie", yes(field.composer())]);
    } else if (v === "dressing") {
      rows.push(["Votre dressing", ownCloset() ? "oui" : "non (dressing d'un autre membre : rien n'est relevé)"], ["Annonces lues", String(readCloset().length)]);
    } else if (v === "annonce") {
      const it = ownItem() ? readItem() : null;
      rows.push(["Votre annonce", ownItem() ? "oui" : "non (rien n'est relevé)"], ["Description", it && it.description ? "trouvée" : "—"], ["Photos", it ? String(it.photos.length) : "—"], ["Catégorie", it && it.category.length ? it.category.join(" › ") : "—"]);
    } else rows.push(["Page", "ni « Vendre », ni une conversation, ni votre dressing"]);
    let link = "…";
    try {
      const r = await send({ type: "articles" });
      const api = Number(r.apiVersion) || 1;
      link = `connecté (échange v${api}${api === EXT_API ? "" : `, extension v${EXT_API} : à mettre à jour`})`;
    } catch (e) {
      link = e.message;
    }
    rows.push(["REWEAR", link]);
    state.diag = rows;
    render();
  }

  function diagCard() {
    if (!state.diag) return null;
    return el(
      "div",
      { class: "card", "data-rw": "diag" },
      el("div", { class: "row" }, el("strong", { text: "Diagnostic de cette page" }), el("button", { class: "l", text: "Fermer", on: { click: () => ((state.diag = null), render()) } })),
      el("table", { class: "d" }, state.diag.map(([k, val]) => el("tr", {}, el("td", { text: k }), el("td", { class: /NON TROUVÉ/.test(val) ? "err" : "", text: val })))),
      el("div", { class: "muted", style: "margin-top:6px", text: `Repères vérifiés sur vinted.fr le ${SELECTORS_CHECKED} · extension ${VERSION}. Un champ « NON TROUVÉ » veut dire que Vinted a changé sa page : signalez-le avec une capture.` }),
    );
  }

  /** Écran REWEAR posé sur la page d'erreur de Vinted pendant un lot (annonce supprimée = page introuvable). */
  function runScreen(pct, label, sub, done) {
    return el(
      "div",
      { class: "screen", "data-rw": "run-screen" },
      el(
        "div",
        { class: "sc" },
        ring(pct, 96, 6),
        el("strong", { text: done ? "C'est fait" : label }),
        el("p", { text: done ? `${label} : ${sub}. Retour à votre dressing…` : `Annonce supprimée sur Vinted.${sub ? ` ${sub.charAt(0).toUpperCase()}${sub.slice(1)}.` : ""}` }),
        el("p", { class: "muted", text: "La page « introuvable » de Vinted est normale : l'annonce n'existe plus." }),
      ),
    );
  }

  // --- rendu ----------------------------------------------------------------------------------------------
  function render() {
    if (!open) {
      const f = view() === "vendre" ? state.filled : null;
      const confirm = view() === "annonce" && pendingLast();
      const done = !runState.run ? runDoneInfo() : null;
      if (runState.run || done) {
        const pct = runPct();
        const cur = runCurrent();
        const label = done
          ? `${done.kind === "republier" ? "Republication" : "Retrait"} terminé`
          : `${runState.run.kind === "republier" ? "Republication" : "Retrait"} · ${runDone()}/${runState.run.items.length}`;
        const sub = done
          ? `${done.total} annonce${done.total > 1 ? "s" : ""}`
          : runState.countdown
            ? `suivant dans ${runState.countdown} s`
            : cur && cur.step === "a_ajouter" && driving() && !prefs.autoAdd
              ? "cliquez « Ajouter »"
              : cur
                ? `${cur.ref} · ${RUN_LABEL[cur.step] || cur.step}`
                : "";
        mount.replaceChildren(
          ...(driving() || done) && pageNotFound() ? [runScreen(pct, label, sub, done)] : [],
          el(
            "button",
            {
              class: `launch run${done ? " done" : ""}`,
              "data-rw": "launch",
              title: "Ouvrir le panneau REWEAR",
              "aria-label": `${label}, ${pct} %. Ouvrir le panneau REWEAR`,
              on: {
                click: () => {
                  open = true;
                  start();
                },
              },
            },
            ring(pct, 32, 3.4),
            el("span", { class: "lt" }, el("b", { text: label }), sub ? el("small", { text: sub }) : null),
          ),
        );
        if (pos) pos = place(pos.x, pos.y);
        return;
      }
      mount.replaceChildren(
        el("button", {
          class: "launch",
          "data-rw": "launch",
          text: runState.run
            ? `R · lot ${runDone()}/${runState.run.items.length}${runCurrent() && runCurrent().step === "a_ajouter" && driving() && !prefs.autoAdd ? " · cliquez « Ajouter »" : ""}`
            : f
              ? `✓ ${f.article.ref} rempli · rappels`
              : confirm
                ? `R · ${last.ref} publié ?`
                : state.sync && !state.sync.error
                  ? "R ✓"
                  : "R",
          title: f ? "Rouvrir REWEAR : ce qu'il reste à choisir dans Vinted" : confirm ? "Noter cette annonce comme publiée dans REWEAR" : state.sync ? state.sync.text : "REWEAR pour Vinted",
          "aria-label": "Ouvrir le panneau REWEAR",
          on: {
            click: () => {
              open = true;
              start();
            },
          },
        }),
      );
      if (pos) pos = place(pos.x, pos.y);
      return;
    }
    const v = view();
    const body = el("div", { class: "body" });
    if (state.busy && state.busy !== "reply") body.append(el("div", { class: "muted", "data-rw": "progress", text: "Remplissage…" }));
    if (state.note) body.append(el("div", { class: "card ok", "data-rw": "note", text: state.note }));
    const diag = diagCard();
    if (diag) body.append(diag);
    const rc = runCard();
    if (rc) body.append(rc);
    const pub = runState.run ? null : publishedCard();
    const sc = syncCard();
    if (sc) body.append(sc);
    if (v === "vendre") body.append(...sellView());
    else if (v === "messages") body.append(...messagesView());
    else if (!pub && !sc && !rc) body.append(el("p", { class: "sub", text: "Ouvrez « Vendre » pour remplir une annonce depuis REWEAR, ou une conversation pour préparer une réponse." }));
    if (pub) body.append(pub);
    const head = el(
      "div",
      { class: "head", title: "Glissez pour déplacer le panneau" },
      el("strong", { text: v === "vendre" ? "REWEAR · remplir l'annonce" : v === "messages" ? "REWEAR · réponse" : v === "dressing" ? "REWEAR · votre dressing" : "REWEAR" }),
      el("button", {
        class: "x",
        text: "×",
        "aria-label": "Fermer le panneau (Échap)",
        on: {
          click: () => {
            open = false;
            render();
          },
        },
      }),
    );
    draggable(head);
    const foot = el(
      "div",
      { class: "foot" },
      el("button", { class: "l", "data-rw": "diag-button", text: "Diagnostic", title: "Quels champs de Vinted sont trouvés sur cette page", on: { click: () => void runDiagnostic() } }),
      el("span", { class: "muted", text: `v${VERSION}` }),
    );
    mount.replaceChildren(el("div", { class: "panel", role: "dialog", "aria-label": "REWEAR pour Vinted" }, head, body, foot));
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

  // ajoute ou retire le panneau selon la page ; « Vendre » ouvre le panneau seulement si vous l'avez choisi
  function sync(fresh) {
    if (!document.body) return;
    if (!wanted()) {
      if (host.isConnected) host.remove();
      open = false;
      return;
    }
    if (!host.isConnected) {
      document.body.append(host);
      fresh = true;
    }
    if (fresh) open = prefs.autoOpen && view() === "vendre";
    start();
  }

  function savePrefs(change) {
    Object.assign(prefs, change);
    try {
      chrome.storage.local.set({ prefs: { ...prefs, autoAddV2: prefs.autoAdd } });
    } catch {
      // extension rechargée : réglage gardé pour cette page
    }
    render();
  }

  // Vinted est une application à page unique : on suit les changements d'adresse
  let path = location.pathname;
  const onNav = () => {
    if (location.pathname === path) return;
    path = location.pathname;
    dropped = null;
    state.reply = null;
    state.note = "";
    state.diag = null;
    state.sync = null;
    synced.item = "";
    synced.thread = "";
    syncBlocked = "";
    if (view() !== "vendre") state.filled = null;
    sync(true);
    scheduleSync();
    // lot en cours dans cet onglet : étape suivante une fois la page affichée
    if (driving()) setTimeout(() => void driveRun(), 1500);
  };
  // l'API Navigation prévient tout de suite ; la vérification régulière reste en secours
  try {
    if (window.navigation) window.navigation.addEventListener("navigatesuccess", () => setTimeout(onNav, 0));
  } catch {
    // navigateur sans API Navigation
  }
  setInterval(onNav, 1000);
  // lot : suivi régulier (la fin d'une étape peut venir de REWEAR, ex. « Arrêter »)
  setInterval(async () => {
    if (ownCloset()) {
      try {
        chrome.storage.local.set({ closet: location.pathname });
      } catch {
        // extension rechargée
      }
    }
    const had = !!runState.run;
    if (driving()) return void driveRun();
    await loadRun();
    if (had !== !!runState.run) sync(false);
    else if (runState.run && open) render();
  }, 5000);

  // --- ouverture depuis REWEAR : un seul clic dans l'app ------------------------------------------------
  // #rewear=run:<lot>  : le lot démarre dans cet onglet (le numéro du lot évite qu'un lien extérieur le lance)
  // #rewear=fill:<id>  : le formulaire « Vendre » est rempli avec cet article
  async function fromRewear() {
    const m = /^#rewear=(run|fill):([\w-]{4,80})$/.exec(location.hash || "");
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    const [, kind, id] = m;
    if (kind === "run") {
      // le lot peut être en cours de création côté REWEAR (photos à préparer) : on l'attend un peu
      for (let n = 0; n < 40; n++) {
        await loadRun();
        if (runState.run && runState.run.id === id) break;
        await sleep(1500);
      }
      if (!runState.run || runState.run.id !== id) return;
      setDriving(true);
      try {
        await report("", "start");
      } catch {
        // départ noté à la prochaine étape
      }
      sync(false);
      open = true;
      render();
      void driveRun();
      return;
    }
    if (view() !== "vendre") return;
    sync(false);
    open = true;
    render();
    await loadArticles();
    const a = (state.articles || []).find((x) => x.id === id);
    if (!a) {
      state.error = "Article introuvable dans REWEAR (déjà en ligne, ou pas encore « Prêt »).";
      render();
      return;
    }
    await waitFor(() => field.title() && field.photos(), 15000);
    await doFill(a);
    // ouvert par « Publier » dans REWEAR : publication automatique si tout est rempli
    if (prefs.autoAdd && state.filled && complete(state.filled)) await autoPublish();
  }
  window.addEventListener("hashchange", () => void fromRewear());

  // Vinted ouvre la nouvelle annonce juste après « Ajouter » : si c'est l'article rempli, REWEAR le note tout seul
  let confirming = false;
  async function autoConfirm() {
    if (confirming || runState.run || view() !== "annonce" || !pendingLast() || !last.title || Date.now() - last.at > 3 * 3600_000) return;
    confirming = true;
    try {
      await waitFor(() => ownItem() && document.querySelector("h1"), 8000);
      const it = ownItem() ? readItem() : null;
      if (!it || fold(it.title) !== fold(last.title)) return;
      const was = last;
      await send({ type: "published", articleId: was.id, url: location.href.split(/[?#]/)[0], taskId: was.taskId || undefined });
      state.note = was.oldUrl ? `${was.ref} republié : noté dans REWEAR.` : `${was.ref} est en ligne : noté dans REWEAR.`;
      remember(null);
      state.filled = null;
      open = true;
      render();
    } catch {
      // REWEAR injoignable : la carte « C'est publié » reste proposée
    } finally {
      confirming = false;
    }
  }
  setInterval(() => void autoConfirm(), 2500);

  const boot = () => {
    if (!document.body) return setTimeout(boot, 200);
    try {
      chrome.storage.local.get({ prefs: null, last: null }, (c) => {
        if (c && c.prefs) Object.assign(prefs, { autoOpen: !!c.prefs.autoOpen, fillMode: c.prefs.fillMode === "copier" ? "copier" : "remplir", sync: c.prefs.sync !== false, autoAdd: c.prefs.autoAddV2 !== false, colis: ["petit", "moyen", "grand", ""].includes(c.prefs.colis) ? c.prefs.colis : "petit" });
        if (c && c.last && Number.isFinite(c.last.at) && Date.now() - c.last.at < DAY) last = c.last;
        sync(true);
        scheduleSync();
        void loadRun().then(() => {
          sync(false);
          if (driving()) setTimeout(() => void driveRun(), 1500);
          void fromRewear();
        });
      });
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area !== "local") return;
        if (ch.prefs && ch.prefs.newValue) Object.assign(prefs, ch.prefs.newValue);
        if (ch.last) last = ch.last.newValue || null;
        if (ch.prefs || ch.last) sync(false);
      });
    } catch {
      sync(true);
    }
  };
  boot();
})();
