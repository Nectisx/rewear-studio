"use client";

import { SCENE_CATALOG } from "../constants";
import type { Scene } from "../types";
import { putBlob, putScene, removeScene } from "./db";
import { decodeBlob, sourceSize } from "./image/canvas";
import { pollJob, readError, StepError } from "./jobs";
import { useStudio, updateArticle } from "./store";
import { uid } from "./util";
import { recordUsage } from "./usage";

function setJob(key: string, step: string | null) {
  useStudio.setState((s) => {
    const sceneJobs = { ...s.sceneJobs };
    if (step) sceneJobs[key] = step;
    else delete sceneJobs[key];
    return { sceneJobs };
  });
}

/** Scène déjà générée pour un élément du catalogue (la plus récente). */
export function sceneForCatalog(catalogId: string): Scene | undefined {
  return Object.values(useStudio.getState().scenes)
    .filter((s) => s.catalogId === catalogId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

/**
 * Génère une scène réaliste (fond seul) avec l'IA, puis la garde sur l'appareil
 * pour la réutiliser sur tous les articles. Une image facturée par génération.
 */
export async function generateScene(opts: { catalogId: string; description?: string; label?: string }): Promise<Scene> {
  const key = opts.catalogId === "perso" ? `perso:${opts.description ?? ""}` : opts.catalogId;
  if (useStudio.getState().sceneJobs[key]) throw new StepError("Cette scène est déjà en cours de génération.", false);
  const item = SCENE_CATALOG.find((s) => s.id === opts.catalogId);
  setJob(key, "Envoi");
  try {
    let res: Response;
    try {
      res = await fetch("/api/scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: uid("r_"), catalogId: opts.catalogId, description: opts.description, ratio: 0.75 }),
      });
    } catch {
      throw new StepError("Connexion au serveur impossible.", true);
    }
    if (res.status !== 202) throw await readError(res, "Génération de la scène impossible");
    const { job, model } = (await res.json()) as { job: string; model: string };
    setJob(key, "Génération en cours");
    const blob = await pollJob(job, (s) => setJob(key, s.running ? "Génération en cours" : "En file d'attente"));
    recordUsage("scene");
    const src = await decodeBlob(blob);
    const { w, h } = sourceSize(src);
    if (typeof ImageBitmap !== "undefined" && src instanceof ImageBitmap) src.close();
    const scene: Scene = {
      id: uid("s_"),
      catalogId: opts.catalogId,
      label: opts.label ?? item?.label ?? "Scène personnalisée",
      prompt: opts.description ?? item?.prompt ?? "",
      blobKey: uid("sb_"),
      width: w,
      height: h,
      createdAt: Date.now(),
      model,
    };
    await putBlob(scene.blobKey, blob);
    await putScene(scene);
    useStudio.setState((s) => ({ scenes: { ...s.scenes, [scene.id]: scene } }));
    return scene;
  } finally {
    setJob(key, null);
  }
}

export async function deleteScene(id: string) {
  const s = useStudio.getState();
  const scene = s.scenes[id];
  if (!scene) return;
  // les articles qui l'utilisaient reviennent au fond blanc
  for (const a of Object.values(s.articles)) {
    if (a.sceneId === id) updateArticle(a.id, (d) => void ((d.sceneId = null), d.style === "scene" && (d.style = "blanc")));
  }
  useStudio.setState((st) => {
    const scenes = { ...st.scenes };
    delete scenes[id];
    return { scenes };
  });
  await removeScene(scene);
}
