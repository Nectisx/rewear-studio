// Serveur de l'application (remplace « next start »).
// Il ajoute deux protections que Next.js ne fournit pas seul :
// - l'adresse réelle de l'appareil qui se connecte (ce PC, un téléphone relié, ou refus) ;
//   un en-tête envoyé par le client ne peut pas la falsifier ;
// - un contrôle du nom de site demandé (« Host ») : seuls ce PC et ses adresses réseau sont acceptés,
//   ce qui bloque les attaques dites « DNS rebinding » (un site piégé qui parlerait à localhost sous son nom).
// Par défaut, l'app n'écoute que ce PC (127.0.0.1). L'accès depuis le Wi-Fi (téléphone relié) s'active
// à la demande, depuis l'app, et ce choix est retenu dans data/reseau.json.
import { createServer } from "node:http";
import { hostname as osHostname, networkInterfaces } from "node:os";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import next from "next";

const argv = process.argv.slice(2);
const flag = (names) => {
  const i = argv.findIndex((a) => names.includes(a));
  return i >= 0 ? argv[i + 1] : undefined;
};
const port = Number(flag(["-p", "--port"]) ?? process.env.PORT ?? 3000);
// Adresse imposée (ancien comportement, ex. « -H 0.0.0.0 ») : l'accès réseau n'est alors plus piloté par l'app.
const forcedBind = flag(["-H", "--hostname"]) ?? process.env.HOSTNAME_BIND;

const dataDir = path.resolve(process.env.REWEAR_DATA_DIR?.trim() || path.join(process.cwd(), "data"));
const netFile = path.join(dataDir, "reseau.json");

// --- journal écrit : data/logs/rewear-AAAA-MM-JJ.log, gardé 14 jours, jamais de clé dedans -----------------
// Ce qui s'affiche dans la fenêtre du serveur est aussi gardé dans un fichier, pour comprendre un souci survenu
// la nuit (moteur Vinted, sauvegarde, lot). REWEAR_LOGS=0 le coupe.
const logDir = path.join(dataDir, "logs");
const LOG_DAYS = 14;
// clés Claude, jetons d'extension, en-têtes « Bearer », et toute longue suite de caractères qui ressemble à une clé
const SECRET_RE = /(sk-ant-[\w-]{6,}|rwx_[\w-]{6,}|Bearer\s+[\w.~+/=-]{10,}|[A-Za-z0-9_\-:]{32,})/g;
// date du jour à l'heure du PC (AAAA-MM-JJ), pour nommer le fichier du jour
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function pruneLogs() {
  try {
    const keep = localDay(new Date(Date.now() - LOG_DAYS * 86_400_000));
    for (const f of readdirSync(logDir)) {
      const m = /^rewear-(\d{4}-\d{2}-\d{2})\.log$/.exec(f);
      if (m && m[1] < keep) rmSync(path.join(logDir, f), { force: true });
    }
  } catch {
    // dossier absent : rien à ranger
  }
}
function toText(a) {
  if (a instanceof Error) return a.stack || a.message;
  if (typeof a === "string") return a;
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
}
let logDay = "";
function writeLog(level, args) {
  try {
    const now = new Date();
    const day = localDay(now);
    if (day !== logDay) {
      mkdirSync(logDir, { recursive: true });
      if (logDay) pruneLogs();
      logDay = day;
    }
    const text = args.map(toText).join(" ").replace(SECRET_RE, "[masqué]").slice(0, 8000);
    appendFileSync(path.join(logDir, `rewear-${day}.log`), `${now.toISOString()} ${level} ${text}\n`);
  } catch {
    // disque plein ou protégé : la fenêtre du serveur reste la seule trace
  }
}
if (process.env.REWEAR_LOGS !== "0") {
  for (const [method, level] of [
    ["log", "info"],
    ["info", "info"],
    ["warn", "avertissement"],
    ["error", "erreur"],
  ]) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      original(...args);
      writeLog(level, args);
    };
  }
  pruneLogs();
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => n.address);
}

// ---------------------------------------------------------------------------
// Noms de site acceptés
// ---------------------------------------------------------------------------
let hostCache = { at: 0, set: new Set() };
function allowedHosts() {
  const now = Date.now();
  if (now - hostCache.at < 10_000) return hostCache.set;
  const names = ["localhost", "127.0.0.1", "[::1]", ...lanAddresses()];
  const pc = osHostname().toLowerCase();
  if (pc) names.push(pc, `${pc}.local`);
  const set = new Set();
  for (const n of names) {
    set.add(`${n}:${port}`);
    if (port === 80) set.add(n);
  }
  hostCache = { at: now, set };
  return set;
}

function handlerFor(handle) {
  return (req, res) => {
    const host = String(req.headers.host ?? "").trim().toLowerCase();
    if (!allowedHosts().has(host)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end(`Adresse refusée : ouvrez REWEAR STUDIO avec http://localhost:${port}`);
      return;
    }
    // en-têtes de confiance : toujours réécrits ici, jamais repris du client
    delete req.headers["x-rewear-peer"];
    delete req.headers["x-forwarded-for"];
    delete req.headers["x-forwarded-host"];
    delete req.headers["x-real-ip"];
    req.headers["x-rewear-peer"] = req.socket.remoteAddress ?? "";
    handle(req, res);
  };
}

// ---------------------------------------------------------------------------
// Accès depuis le Wi-Fi, à la demande
// ---------------------------------------------------------------------------
const envLan = process.env.REWEAR_LAN?.trim();
const lanForced = forcedBind ? "adresse" : envLan === "1" ? "on" : envLan === "0" ? "off" : null;

function readLanWanted() {
  if (lanForced === "on") return true;
  if (lanForced) return false;
  try {
    return JSON.parse(readFileSync(netFile, "utf8")).lan === true;
  } catch {
    return false;
  }
}

const app = next({ dev: false, hostname: "localhost", port });
const handle = app.getRequestHandler();
await app.prepare();
const onRequest = handlerFor(handle);

const lanServers = new Map();
let lanWanted = readLanWanted();

function startLan() {
  for (const address of lanAddresses()) {
    if (lanServers.has(address)) continue;
    const s = createServer(onRequest);
    s.on("error", (e) => {
      console.warn(`[rewear] écoute réseau impossible sur ${address}:${port} (${e.code ?? e.message})`);
      lanServers.delete(address);
    });
    s.listen(port, address);
    lanServers.set(address, s);
  }
}
function stopLan() {
  for (const s of lanServers.values()) {
    s.close();
    s.closeAllConnections?.();
  }
  lanServers.clear();
}

function netStatus() {
  return {
    managed: !forcedBind,
    lan: forcedBind ? true : lanServers.size > 0,
    wanted: lanWanted,
    forced: lanForced,
    addresses: (forcedBind ? lanAddresses() : [...lanServers.keys()]).map((a) => `http://${a}:${port}`),
  };
}

/** Utilisé par les routes de l'app (même processus) : état et bascule de l'accès réseau. */
globalThis.__rewearNet = {
  status: netStatus,
  setLan(on) {
    if (lanForced) return netStatus();
    lanWanted = !!on;
    try {
      mkdirSync(dataDir, { recursive: true });
      writeFileSync(netFile, JSON.stringify({ lan: lanWanted }));
    } catch (e) {
      console.warn("[rewear] réglage réseau non enregistré", e);
    }
    if (lanWanted) startLan();
    else stopLan();
    return netStatus();
  },
};

function ready() {
  console.log(`\n  REWEAR STUDIO prêt`);
  console.log(`  - sur ce PC :        http://localhost:${port}`);
  const st = netStatus();
  if (st.lan) for (const u of st.addresses) console.log(`  - sur le réseau :    ${u}  (téléphone relié par QR code)`);
  else console.log("  - réseau Wi-Fi :     fermé (s'ouvre quand vous reliez un téléphone)");
  console.log("");
}

if (forcedBind) {
  createServer(onRequest).listen(port, forcedBind, ready);
} else {
  const main = createServer(onRequest);
  main.listen(port, "127.0.0.1", () => {
    if (lanWanted) startLan();
    ready();
  });
  // « localhost » peut aussi désigner ::1 (IPv6) : on l'écoute si la machine le permet
  const v6 = createServer(onRequest);
  v6.on("error", () => {});
  v6.listen(port, "::1");
}
