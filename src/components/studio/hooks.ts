"use client";

import { useEffect, useMemo, useState } from "react";
import { useStudio } from "@/lib/client/store";
import { cachedPreview, previewKey, renderPreview } from "@/lib/client/preview";
import type { RenderMode, Stage } from "@/lib/client/image/compose";
import type { Article, ExportFrame, Photo } from "@/lib/types";

export function useArticle(id: string): Article | undefined {
  return useStudio((s) => s.articles[id]);
}

export function useArticlePhotos(a: Article | undefined): Photo[] {
  const photosMap = useStudio((s) => s.photos);
  const ids = a?.photoIds;
  return useMemo(() => (ids ? (ids.map((id) => photosMap[id]).filter(Boolean) as Photo[]) : []), [ids, photosMap]);
}

export function useMediaQuery(q: string) {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return match;
}

/** Aperçu rendu d'une photo, avec léger anti-rebond (curseurs) et conservation de l'image précédente. */
export function stageOf(a: Article): Stage {
  return { style: a.style, sceneId: a.sceneId, margin: a.margin };
}

export function usePreview(
  photo: Photo | undefined,
  article: Article,
  frame: ExportFrame,
  maxEdge: number,
  mode: RenderMode = "final",
  enabled = true,
  useOriginal = false,
) {
  const stage = stageOf(article);
  const key = photo && enabled ? previewKey(photo, stage, frame, maxEdge, mode, useOriginal) : null;
  const [state, setState] = useState<{ key: string | null; url: string | null; error: string | null }>({ key: null, url: null, error: null });

  const cached = key ? cachedPreview(key) : undefined;

  useEffect(() => {
    if (!photo || !key || cachedPreview(key)) return;
    let alive = true;
    const t = setTimeout(() => {
      renderPreview(photo, stage, frame, maxEdge, mode, useOriginal)
        .then((url) => alive && setState({ key, url, error: null }))
        .catch((e) => alive && setState((s) => ({ key, url: s.url, error: e instanceof Error ? e.message : "Rendu impossible" })));
    }, 90);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // la clé résume toutes les dépendances de rendu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (cached) return { url: cached, loading: false, error: null };
  const fresh = state.key === key;
  return { url: state.url, loading: !!key && !fresh, error: fresh ? state.error : null };
}
