"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { ImageOff } from "lucide-react";
import { getBlob } from "@/lib/client/db";
import { storedBlobUrl } from "@/lib/client/preview";

/** Affiche une image stockée localement (IndexedDB). */
export function StoredImage({ blobKey, alt, className, imgClassName }: { blobKey: string; alt: string; className?: string; imgClassName?: string }) {
  const [state, setState] = useState<{ key: string; url: string | null; failed: boolean }>({ key: "", url: null, failed: false });

  useEffect(() => {
    let alive = true;
    storedBlobUrl(blobKey, () => getBlob(blobKey))
      .then((u) => alive && setState({ key: blobKey, url: u, failed: false }))
      .catch(() => alive && setState({ key: blobKey, url: null, failed: true }));
    return () => {
      alive = false;
    };
  }, [blobKey]);

  const current = state.key === blobKey ? state : { url: null, failed: false };
  return (
    <div className={clsx("relative overflow-hidden bg-ink-750", className)}>
      {current.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={current.url} alt={alt} className={clsx("h-full w-full object-cover", imgClassName)} draggable={false} />
      ) : current.failed ? (
        <div className="grid h-full w-full place-items-center text-fg-subtle" role="img" aria-label={`${alt} (introuvable)`}>
          <ImageOff className="size-5" />
        </div>
      ) : (
        <div className="h-full w-full animate-pulse-soft bg-white/[0.04]" aria-hidden />
      )}
    </div>
  );
}
