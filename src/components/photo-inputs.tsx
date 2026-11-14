"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";

export interface PhotoInputsHandle {
  openGallery: () => void;
  openCamera: () => void;
  openFolder: () => void;
}

/** Fichiers d'un dépôt, dossiers et sous-dossiers compris. */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<{ files: File[]; folder: boolean }> {
  const entries = Array.from(dt.items ?? [])
    .map((it) => (it.kind === "file" && "webkitGetAsEntry" in it ? it.webkitGetAsEntry() : null))
    .filter((e): e is FileSystemEntry => !!e);
  if (!entries.some((e) => e.isDirectory)) return { files: Array.from(dt.files), folder: false };
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry, depth: number): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
    } else if (entry.isDirectory && depth < 6) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries renvoie les fichiers par paquets : on lit jusqu'à épuisement
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const e of batch) await walk(e, depth + 1);
      }
    }
  };
  for (const e of entries) await walk(e, 0);
  return { files: out, folder: true };
}

/**
 * Entrées de fichiers. On n'annonce pas HEIC dans « accept » : sur iPhone, la galerie
 * convertit alors automatiquement les photos HEIC en JPEG.
 */
export const PhotoInputs = forwardRef<PhotoInputsHandle, { onFiles: (files: File[], opts?: { folder?: boolean }) => void; acceptHeic?: boolean }>(function PhotoInputs(
  { onFiles, acceptHeic },
  ref,
) {
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({
    openGallery: () => gallery.current?.click(),
    openCamera: () => camera.current?.click(),
    openFolder: () => folder.current?.click(),
  }));
  const handle = (e: React.ChangeEvent<HTMLInputElement>, isFolder = false) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) onFiles(files, { folder: isFolder });
  };
  // sur ordinateur, les photos HEIC sont acceptées (converties à l'import) ; sur iPhone, la galerie les convertit déjà
  const accept = acceptHeic ? "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" : "image/jpeg,image/png,image/webp";
  return (
    <>
      <input ref={gallery} type="file" accept={accept} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => handle(e)} data-testid="input-gallery" />
      <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => handle(e)} />
      <input
        ref={folder}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => handle(e, true)}
        data-testid="input-folder"
        {...{ webkitdirectory: "", directory: "" }}
      />
    </>
  );
});

export function DropZone({
  onFiles,
  children,
  className,
  activeClassName,
  label,
}: {
  onFiles: (files: File[], opts?: { folder?: boolean }) => void;
  children: ReactNode;
  className?: string;
  activeClassName?: string;
  label: string;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  return (
    <div
      role="region"
      aria-label={label}
      className={clsx(className, over && activeClassName)}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        void filesFromDataTransfer(e.dataTransfer).then(({ files, folder }) => {
          if (files.length) onFiles(files, { folder });
        });
      }}
    >
      {children}
    </div>
  );
}
