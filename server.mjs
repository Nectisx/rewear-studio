// Serveur de l'application (remplace « next start »).
// Il ajoute une information que Next.js ne fournit pas de façon sûre : l'adresse réelle de l'appareil
// qui se connecte. L'app s'en sert pour distinguer ce PC (accès complet) des autres appareils du
// réseau (téléphone appairé par QR code, ou refus). Un en-tête envoyé par le client ne peut pas la falsifier.
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import next from "next";

const argv = process.argv.slice(2);
const flag = (names) => {
  const i = argv.findIndex((a) => names.includes(a));
  return i >= 0 ? argv[i + 1] : undefined;
};
const port = Number(flag(["-p", "--port"]) ?? process.env.PORT ?? 3000);
const hostname = flag(["-H", "--hostname"]) ?? process.env.HOSTNAME_BIND ?? "0.0.0.0";

const app = next({ dev: false, hostname: "localhost", port });
const handle = app.getRequestHandler();

await app.prepare();

createServer((req, res) => {
  // en-têtes de confiance : toujours réécrits ici, jamais repris du client
  delete req.headers["x-rewear-peer"];
  delete req.headers["x-forwarded-for"];
  delete req.headers["x-real-ip"];
  req.headers["x-rewear-peer"] = req.socket.remoteAddress ?? "";
  handle(req, res);
}).listen(port, hostname, () => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => `http://${n.address}:${port}`);
  console.log(`\n  REWEAR STUDIO prêt`);
  console.log(`  - sur ce PC :        http://localhost:${port}`);
  for (const u of lan) console.log(`  - sur le réseau :    ${u}  (téléphone appairé par QR code)`);
  console.log("");
});
