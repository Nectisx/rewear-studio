// Télécharge un modèle de détourage local dans ./models et vérifie son empreinte SHA-256.
// Usage : npm run model            (modèle par défaut)
//         npm run model -- u2net   (ou isnet, birefnet-lite-512)
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MODELS = {
  u2net: {
    file: "u2net.onnx",
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net.onnx",
    sha256: "8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491",
    note: "U²-Net (code Apache-2.0), 176 Mo, rapide et peu gourmand",
  },
  "birefnet-lite-512": {
    file: "birefnet-lite-512.onnx",
    url: "https://huggingface.co/studioludens/birefnet-lite-512/resolve/main/onnx/model_fp16.onnx",
    sha256: "eff9216bb2f9d3f023d9c2b7196845a7485739ab1f231593633e4d2344ffc516",
    note: "BiRefNet-lite 512 (MIT, réexport 512 px de ZhengPeng7/BiRefNet_lite), 94 Mo, plus lent (environ 5 s par photo)",
  },
  isnet: {
    file: "isnet-general-use.onnx",
    url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
    sha256: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
    note: "IS-Net (code Apache-2.0, licence des poids non précisée), 179 Mo",
  },
};

const DEFAULT = "u2net";
const id = process.argv[2] ?? DEFAULT;
const m = MODELS[id];
if (!m) {
  console.error(`Modèle inconnu « ${id} ». Choix : ${Object.keys(MODELS).join(", ")}`);
  process.exit(1);
}
const dir = path.join(process.cwd(), "models");
fs.mkdirSync(dir, { recursive: true });
const dest = path.join(dir, m.file);
if (fs.existsSync(dest)) {
  console.log(`Déjà présent : models/${m.file}`);
  process.exit(0);
}
console.log(`Téléchargement de ${m.note}…`);
const res = await fetch(m.url);
if (!res.ok || !res.body) {
  console.error(`Échec du téléchargement (${res.status}). Vérifiez la connexion, puis relancez.`);
  process.exit(1);
}
const part = `${dest}.part`;
const hash = createHash("sha256");
const body = Readable.fromWeb(res.body);
body.on("data", (chunk) => hash.update(chunk));
await pipeline(body, fs.createWriteStream(part));
const digest = hash.digest("hex");
if (m.sha256 && digest !== m.sha256) {
  fs.rmSync(part);
  console.error(`Empreinte inattendue (${digest}). Fichier supprimé par sécurité.`);
  process.exit(1);
}
fs.renameSync(part, dest);
console.log(`OK : models/${m.file} (${(fs.statSync(dest).size / 1e6).toFixed(0)} Mo, sha256 ${digest.slice(0, 16)}…)`);
console.log("Redémarrez l'application : le détourage local et gratuit sera utilisé automatiquement.");
