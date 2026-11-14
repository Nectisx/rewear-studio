"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import type { Article, Photo } from "@/lib/types";
import { usePreview } from "./studio/hooks";
import { StoredImage } from "./stored-image";

/**
 * Miniature de la version qui sera exportée (détourée, sur son fond) dès qu'une retouche existe ;
 * sinon, la miniature d'origine. Rendue seulement quand elle arrive à l'écran.
 */
export function FinalThumb({
  photo,
  article,
  alt,
  className,
  imgClassName,
  maxEdge = 360,
}: {
  photo: Photo;
  article: Article;
  alt: string;
  className?: string;
  imgClassName?: string;
  maxEdge?: number;
}) {
  const retouched = photo.choice !== "original" && photo.versions.length > 0;
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!retouched || seen || !box.current) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [retouched, seen]);
  const { url, error } = usePreview(photo, article, article.exportPrefs.frame, maxEdge, "final", retouched && seen);
  return (
    <div ref={box} className={clsx("relative overflow-hidden", className)} data-final={retouched && url ? "1" : undefined} data-state={!retouched ? "original" : !seen ? "attente" : error ? "erreur" : url ? "final" : "rendu"} title={error ?? undefined}>
      {retouched && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={alt} className={clsx("h-full w-full object-cover", imgClassName)} draggable={false} />
      ) : (
        <StoredImage blobKey={photo.thumbKey} alt={alt} className="h-full w-full" imgClassName={imgClassName} />
      )}
    </div>
  );
}
