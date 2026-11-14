import "server-only";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ProviderError } from "../http";

/**
 * Détourage local et gratuit : un modèle ONNX exécuté par le serveur de l'application
 * (onnxruntime-node). Aucune photo ne quitte la machine. Le fichier du modèle se télécharge
 * avec `npm run model` (voir scripts/download-model.mjs) ; sans lui, ce fournisseur est absent.
 */

export interface LocalModelSpec {
  id: "u2net" | "birefnet-lite-512" | "isnet";
  file: string;
  label: string;
  size: number;
  mean: [number, number, number];
  std: [number, number, number];
  /** Sortie : probabilités à normaliser (min-max) ou logits (sigmoïde). */
  post: "minmax" | "sigmoid";
  license: string;
}

/**
 * Ordre de préférence. Mesuré le 11/11/2026 sur un Ryzen 5 5600G (photos réelles, 1600 px) :
 * U²-Net 0,6 à 0,8 s par photo ; BiRefNet-lite 512 environ 5 s et 1,7 Go de mémoire, rendu équivalent.
 * BiRefNet-lite 1024 dépasse 6 Go : écarté.
 */
export const LOCAL_MODELS: LocalModelSpec[] = [
  { id: "u2net", file: "u2net.onnx", label: "U²-Net", size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], post: "minmax", license: "Apache-2.0" },
  { id: "birefnet-lite-512", file: "birefnet-lite-512.onnx", label: "BiRefNet-lite 512", size: 512, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], post: "sigmoid", license: "MIT" },
  { id: "isnet", file: "isnet-general-use.onnx", label: "IS-Net", size: 1024, mean: [0.485, 0.456, 0.406], std: [1, 1, 1], post: "minmax", license: "code Apache-2.0, poids sans licence explicite" },
];

export function modelsDir() {
  return process.env.LOCAL_MODELS_DIR?.trim() || path.join(/* turbopackIgnore: true */ process.cwd(), "models");
}

/** Modèle local disponible : celui imposé par LOCAL_SEGMENT_MODEL, sinon le premier fichier présent. */
export function localModel(): LocalModelSpec | null {
  if (process.env.LOCAL_SEGMENTATION === "off") return null;
  const wanted = process.env.LOCAL_SEGMENT_MODEL?.trim();
  const dir = modelsDir();
  const list = wanted ? LOCAL_MODELS.filter((m) => m.id === wanted) : LOCAL_MODELS;
  return list.find((m) => fs.existsSync(path.join(/* turbopackIgnore: true */ dir, m.file))) ?? null;
}

type Ort = typeof import("onnxruntime-node");
interface Loaded {
  id: string;
  ort: Ort;
  session: import("onnxruntime-node").InferenceSession;
}
let loaded: Loaded | null = null;
let loading: Promise<Loaded> | null = null;

async function session(spec: LocalModelSpec): Promise<Loaded> {
  if (loaded?.id === spec.id) return loaded;
  if (!loading) {
    loading = (async (): Promise<Loaded> => {
      const ort = await import("onnxruntime-node");
      const s = await ort.InferenceSession.create(path.join(/* turbopackIgnore: true */ modelsDir(), spec.file), {
        graphOptimizationLevel: "all",
        intraOpNumThreads: Math.max(1, Math.min(8, os.cpus().length - 1)),
        // limite le pic de mémoire (une inférence à la fois, voir withSlot côté route)
        enableCpuMemArena: false,
        enableMemPattern: false,
      });
      loaded = { id: spec.id, ort, session: s };
      return loaded;
    })().finally(() => {
      loading = null;
    });
  }
  return loading;
}

function toHalf(v: number) {
  const f = new Float32Array(1);
  const i = new Uint32Array(f.buffer);
  f[0] = v;
  const x = i[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) return sign;
  if (e >= 31) return sign | 0x7c00;
  return sign | (e << 10) | ((x & 0x7fffff) >>> 13);
}

function fromHalf(h: number) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? s * Infinity : s * (1 + m / 1024) * 2 ** (e - 15);
}

/** Renvoie le masque (PNG en niveaux de gris) à la taille de l'image reçue. */
export async function localMask(spec: LocalModelSpec, image: Blob): Promise<{ png: Uint8Array; ms: number }> {
  const sharp = (await import("sharp")).default;
  const buf = Buffer.from(await image.arrayBuffer());
  const base = sharp(buf).rotate();
  const meta = await base.metadata();
  const W = meta.autoOrient?.width ?? meta.width;
  const H = meta.autoOrient?.height ?? meta.height;
  if (!W || !H) throw new ProviderError("Image illisible.", "bad_image", 415);
  const S = spec.size;
  const { data } = await sharp(buf).rotate().removeAlpha().resize(S, S, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const { ort, session: s } = await session(spec);
  const n = S * S;
  const half = (s.inputMetadata?.[0] as { type?: string } | undefined)?.type === "float16";
  const x = half ? new Uint16Array(3 * n) : new Float32Array(3 * n);
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < 3; k++) {
      const v = (data[j * 3 + k] / 255 - spec.mean[k]) / spec.std[k];
      x[k * n + j] = half ? toHalf(v) : v;
    }
  }
  const t = Date.now();
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor(half ? "float16" : "float32", x, [1, 3, S, S]) });
  const ms = Date.now() - t;
  const tensor = out[s.outputNames[0]];
  const raw = tensor.data as Float32Array | Uint16Array;
  const side = Math.round(Math.sqrt(raw.length));
  const vals = new Float32Array(side * side);
  for (let j = 0; j < vals.length; j++) vals[j] = tensor.type === "float16" ? fromHalf(raw[j]) : raw[j];
  let mn = Infinity;
  let mx = -Infinity;
  if (spec.post === "minmax") {
    for (const v of vals) {
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
  }
  const alpha = Buffer.alloc(vals.length);
  for (let j = 0; j < vals.length; j++) {
    const a = spec.post === "sigmoid" ? 1 / (1 + Math.exp(-vals[j])) : (vals[j] - mn) / (mx - mn || 1);
    alpha[j] = Math.round(Math.min(1, Math.max(0, a)) * 255);
  }
  const png = await sharp(alpha, { raw: { width: side, height: side, channels: 1 } })
    .resize(W, H, { fit: "fill", kernel: "lanczos3" })
    .toColourspace("b-w")
    .png({ compressionLevel: 6 })
    .toBuffer();
  return { png: new Uint8Array(png), ms };
}
