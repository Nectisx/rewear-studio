"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, KeyRound, Puzzle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/lib/client/util";
import { Button } from "../ui/button";
import { Notice } from "../ui/primitives";
import { Panel } from "../shell/app-shell";

interface ExtInfo {
  configured: boolean;
  masked: string | null;
  folder: string | null;
  token?: string;
}

async function call(method: "GET" | "POST" | "DELETE"): Promise<ExtInfo> {
  const res = await fetch("/api/settings/extension", { method, cache: "no-store" });
  const j = (await res.json().catch(() => null)) as (ExtInfo & { error?: { message?: string } }) | null;
  if (!res.ok || !j) throw new Error(j?.error?.message ?? `Erreur ${res.status}`);
  return j;
}

/**
 * Extension Chrome d'assistance : elle remplit le formulaire de vente de vinted.fr et prépare les réponses
 * à partir de REWEAR. Elle ne clique jamais sur « Ajouter » ni « Envoyer » à votre place.
 */
export function ExtensionPanel({ local }: { local: boolean }) {
  const [info, setInfo] = useState<ExtInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (local) call("GET").then(setInfo, () => setInfo(null));
  }, [local]);

  const run = async (method: "POST" | "DELETE") => {
    setBusy(true);
    try {
      const r = await call(method);
      setInfo(r);
      setToken(r.token ?? null);
      toast.success(method === "POST" ? "Jeton créé : collez-le dans l'extension." : "Jeton révoqué : l'extension n'a plus accès.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Extension Chrome" subtitle="Remplir le formulaire de Vinted depuis REWEAR" testId="extension-panel">
      <p className="flex items-start gap-2 text-[13px] text-fg-muted">
        <Puzzle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>
          Sur vinted.fr, un panneau REWEAR remplit le titre, la description, le prix et les photos de l&apos;article choisi, choisit dans les listes de Vinted ce que la fiche confirme (catégorie,
          marque, taille, état, couleur, matière) et propose une réponse aux messages d&apos;après la fiche. Vous vérifiez et vous cliquez vous-même sur « Ajouter » et « Envoyer ».
        </span>
      </p>
      {!local ? (
        <p className="mt-3 text-[12px] text-fg-subtle">Réglage disponible depuis le PC où tourne l&apos;app.</p>
      ) : (
        <>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[13px] text-fg-muted">
            <li>
              Dans Chrome, ouvrez <code className="rounded bg-white/[0.06] px-1">chrome://extensions</code>, activez le « Mode développeur », puis « Charger l&apos;extension non empaquetée » et choisissez ce dossier :
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px]" data-testid="ext-folder">
                  {info?.folder ?? "dossier « extension » du projet"}
                </code>
                {info?.folder && (
                  <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => void copyText(info.folder!).then(() => toast.success("Chemin copié."))}>
                    Copier
                  </Button>
                )}
              </span>
            </li>
            <li>Créez le jeton ci-dessous et collez-le dans les réglages de l&apos;extension (icône REWEAR de Chrome).</li>
            <li>
              Dans{" "}
              <Link href="/vinted/compte" className="text-primary hover:underline">
                Vinted › Compte
              </Link>
              , reliez votre compte en « mode assisté », puis préparez les photos dans{" "}
              <Link href="/vinted/poster" className="text-primary hover:underline">
                Poster
              </Link>
              .
            </li>
          </ol>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant={info?.configured ? "secondary" : "primary"} icon={<KeyRound className="size-4" />} loading={busy} onClick={() => void run("POST")}>
              {info?.configured ? "Créer un nouveau jeton" : "Créer le jeton"}
            </Button>
            {info?.configured && (
              <>
                <span className="text-[12px] text-fg-subtle" data-testid="ext-masked">
                  Jeton actif : {info.masked}
                </span>
                <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void run("DELETE")}>
                  Révoquer
                </Button>
              </>
            )}
          </div>
          {token && (
            <Notice tone="warn" className="mt-3" title="Copiez ce jeton maintenant : il ne sera plus affiché">
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-black/30 px-1.5 py-0.5 text-[12px]" data-testid="ext-token">
                  {token}
                </code>
                <Button size="sm" variant="secondary" icon={<Copy className="size-3.5" />} onClick={() => void copyText(token).then(() => toast.success("Jeton copié."))}>
                  Copier
                </Button>
              </span>
            </Notice>
          )}
          <p className="mt-3 text-[12px] text-fg-subtle">Le jeton reste sur ce PC. Un nouveau jeton remplace l&apos;ancien. L&apos;extension ne lit que les articles à poster et leurs photos préparées.</p>
        </>
      )}
    </Panel>
  );
}
