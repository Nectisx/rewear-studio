"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Camera, CheckCircle2, CircleAlert, Images, LoaderCircle, RotateCcw, Unlink } from "lucide-react";
import { Button } from "../ui/button";
import { Notice } from "../ui/primitives";
import { Logo } from "../services";

type ItemState = "attente" | "envoi" | "ok" | "echec";
interface Item {
  id: string;
  file: File;
  state: ItemState;
  progress: number;
  error?: string;
}

const PARALLEL = 2;

function upload(file: File, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/inbox");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    xhr.setRequestHeader("X-File-Modified", String(file.lastModified || Date.now()));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = `Refusée par le PC (${xhr.status}).`;
      try {
        msg = (JSON.parse(xhr.responseText) as { error?: { message?: string } }).error?.message ?? msg;
      } catch {
        // réponse sans détail
      }
      reject(Object.assign(new Error(msg), { status: xhr.status }));
    };
    xhr.onerror = () => reject(new Error("Le PC ne répond pas. Même Wi-Fi ? App lancée sur le PC ?"));
    xhr.send(file);
  });
}

/** Page du téléphone : prendre ou choisir des photos et les envoyer au lot d'import du PC. */
export function SendPhotos() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [device, setDevice] = useState<{ name: string; id: string } | null>(null);
  const [state, setState] = useState<"chargement" | "ok" | "refuse" | "hors-ligne">("chargement");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const running = useRef(0);
  const queue = useRef<Item[]>([]);

  useEffect(() => {
    fetch("/api/store/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((s: { enabled?: boolean; authorized?: boolean; local?: boolean; device?: { name: string; id: string } | null }) => {
        if (s.enabled && s.authorized) {
          setDevice(s.device ?? null);
          setState("ok");
        } else setState("refuse");
      })
      .catch(() => setState("hors-ligne"));
  }, []);

  const patch = (id: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...p } : i)));

  function pump() {
    while (running.current < PARALLEL && queue.current.length) {
      const it = queue.current.shift()!;
      running.current++;
      patch(it.id, { state: "envoi", progress: 0, error: undefined });
      upload(it.file, (p) => patch(it.id, { progress: p }))
        .then(() => patch(it.id, { state: "ok", progress: 1 }))
        .catch((e: Error & { status?: number }) => {
          patch(it.id, { state: "echec", error: e.message });
          if (e.status === 401) setState("refuse");
        })
        .finally(() => {
          running.current--;
          pump();
        });
    }
  }

  function add(files: FileList | null) {
    if (!files?.length) return;
    const next = Array.from(files)
      .filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))
      .map((file) => ({ id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`, file, state: "attente" as const, progress: 0 }));
    setItems((list) => [...next.reverse(), ...list]);
    queue.current.push(...next.slice().reverse());
    pump();
  }

  function retryFailed() {
    const failed = items.filter((i) => i.state === "echec");
    failed.forEach((i) => patch(i.id, { state: "attente", error: undefined }));
    queue.current.push(...failed);
    pump();
  }

  async function unlink() {
    if (!device) return;
    await fetch(`/api/devices?id=${encodeURIComponent(device.id)}`, { method: "DELETE" });
    router.replace("/connexion");
  }

  const sent = items.filter((i) => i.state === "ok").length;
  const pending = items.filter((i) => i.state === "attente" || i.state === "envoi").length;
  const failed = items.filter((i) => i.state === "echec").length;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 px-4 py-4">
        <Logo />
        {device && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] text-emerald-100">
            <span className="size-1.5 rounded-full bg-emerald-300" aria-hidden /> Relié au PC
          </span>
        )}
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
        <h1 className="text-2xl font-semibold tracking-tight">Envoyer des photos au PC</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          Photographiez chaque vêtement (face, dos, étiquette, défauts). Entre deux vêtements, prenez une photo d&apos;une feuille blanche ou de votre
          main : le PC séparera les vêtements tout seul.
        </p>

        {state === "refuse" && (
          <Notice tone="warn" className="mt-5" title="Ce téléphone n'est plus relié au PC">
            Sur le PC, ouvrez Import en masse → « Depuis mon téléphone » et scannez le nouveau QR code.
          </Notice>
        )}
        {state === "hors-ligne" && (
          <Notice tone="warn" className="mt-5" title="Le PC ne répond pas">
            Vérifiez que le téléphone est sur le même Wi-Fi que le PC et que l&apos;app est lancée sur le PC.
          </Notice>
        )}

        <input ref={camera} type="file" accept="image/*" capture="environment" multiple className="hidden" data-testid="phone-camera" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
        <input ref={gallery} type="file" accept="image/*,.heic,.heif" multiple className="hidden" data-testid="phone-gallery" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />

        <div className="mt-6 grid gap-2.5">
          <Button size="lg" variant="primary" icon={<Camera className="size-5" />} onClick={() => camera.current?.click()} disabled={state !== "ok"}>
            Prendre des photos
          </Button>
          <Button size="lg" variant="secondary" icon={<Images className="size-5" />} onClick={() => gallery.current?.click()} disabled={state !== "ok"}>
            Choisir dans la galerie
          </Button>
        </div>

        {items.length > 0 && (
          <section className="mt-8" aria-labelledby="sent-title">
            <div className="flex items-center justify-between gap-3">
              <h2 id="sent-title" className="text-sm font-medium" role="status" aria-live="polite">
                {sent} envoyée{sent > 1 ? "s" : ""}
                {pending > 0 && ` · ${pending} en cours`}
                {failed > 0 && ` · ${failed} échec${failed > 1 ? "s" : ""}`}
              </h2>
              {failed > 0 && (
                <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={retryFailed}>
                  Réessayer
                </Button>
              )}
            </div>
            {pending === 0 && sent > 0 && failed === 0 && (
              <p className="mt-1 text-xs text-fg-subtle">Les photos apparaissent dans l&apos;écran « Import en masse » du PC.</p>
            )}
            <ul className="mt-3 grid gap-1.5">
              {items.slice(0, 40).map((i) => (
                <li key={i.id} className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-sm">
                  {i.state === "ok" ? (
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-300" aria-label="Envoyée" />
                  ) : i.state === "echec" ? (
                    <CircleAlert className="size-4 shrink-0 text-amber-300" aria-label="Échec" />
                  ) : (
                    <LoaderCircle className="size-4 shrink-0 animate-spin text-fg-muted" aria-label="En cours" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{i.file.name}</span>
                    {i.state === "echec" && <span className="block text-xs text-amber-200">{i.error}</span>}
                    {i.state === "envoi" && (
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <span className={clsx("block h-full rounded-full bg-primary transition-[width]")} style={{ width: `${Math.round(i.progress * 100)}%` }} />
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-subtle">{(i.file.size / 1024 / 1024).toFixed(1)} Mo</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-10 grid gap-2 border-t border-white/[0.06] pt-5 text-sm">
          {/* rechargement complet volontaire : le stock se charge au démarrage de l'app */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="focus-ring rounded-lg text-fg-muted underline-offset-4 hover:text-fg hover:underline">
            Ouvrir le stock sur ce téléphone
          </a>
          {device && (
            <button type="button" onClick={() => void unlink()} className="focus-ring inline-flex items-center gap-1.5 justify-self-start rounded-lg text-fg-subtle hover:text-fg">
              <Unlink className="size-3.5" aria-hidden /> Retirer ce téléphone
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
