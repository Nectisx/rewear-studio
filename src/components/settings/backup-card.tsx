"use client";

import { useEffect, useState } from "react";
import { Archive, FolderOpen, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { flushNow } from "@/lib/client/store";
import { Button } from "../ui/button";
import { ConfirmDialog, Notice } from "../ui/primitives";
import { Panel } from "../shell/app-shell";

interface BackupInfo {
  id: string;
  at: number;
  bytes: number;
}
interface BackupState {
  dir: string;
  source: "app" | "env" | "defaut";
  sameDisk: boolean | null;
  last: number | null;
  lastError: string | null;
  list: BackupInfo[];
}

const when = (t: number) => new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const mo = (b: number) => `${(b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0)} Mo`;

async function call(body?: unknown): Promise<BackupState & { restored?: { safety: string; files: number }; done?: { files: number } }> {
  const res = await fetch("/api/backup", { method: body ? "POST" : "GET", cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j) throw new Error(j?.error?.message ?? `Erreur ${res.status}`);
  return j;
}

/** Réglages › Sauvegardes : copie quotidienne automatique de la base et des photos, dossier au choix, restauration. */
export function BackupCard({ local }: { local: boolean }) {
  const [st, setSt] = useState<BackupState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dir, setDir] = useState("");
  const [restore, setRestore] = useState<BackupInfo | null>(null);

  useEffect(() => {
    if (!local) return;
    call().then(
      (s) => {
        setSt(s);
        setDir(s.source === "app" ? s.dir : "");
      },
      () => setSt(null),
    );
  }, [local]);

  if (!local) {
    return (
      <Panel title="Sauvegardes" subtitle="Copie quotidienne du stock">
        <p className="text-[13px] text-fg-muted">Les sauvegardes se règlent depuis le PC où tourne l&apos;app.</p>
      </Panel>
    );
  }

  async function run(label: string, body: unknown, ok: (s: Awaited<ReturnType<typeof call>>) => string) {
    setBusy(label);
    try {
      const s = await call(body);
      setSt(s);
      toast.success(ok(s));
      return s;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Opération impossible.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  const last = st?.list[0] ?? null;
  return (
    <Panel title="Sauvegardes" subtitle="Base et photos, copiées chaque jour" testId="backup-card">
      {st?.lastError ? <Notice tone="warn" title={st.lastError} /> : null}
      <p className="text-[13px] text-fg-muted" data-testid="backup-last">
        {last ? (
          <>
            Dernière sauvegarde : <strong className="text-fg">{when(last.at)}</strong> ({st?.list.length} gardée{(st?.list.length ?? 0) > 1 ? "s" : ""}, les 7 dernières).
          </>
        ) : (
          "Aucune sauvegarde pour l'instant : la première se fait dans la minute qui suit le lancement, puis chaque jour."
        )}
      </p>
      <p className="mt-1 break-all text-xs text-fg-subtle">Dossier : {st?.dir ?? "…"}</p>
      {st?.sameDisk ? (
        <Notice tone="warn" title="Même disque que vos données">
          Une sauvegarde sur le même disque protège d&apos;une erreur, pas d&apos;une panne du disque. Choisissez un autre disque ou une clé USB.
        </Notice>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" icon={<Archive className="size-3.5" />} loading={busy === "run"} onClick={() => void run("run", { action: "run" }, (s) => `Sauvegarde faite (${s.done?.files ?? 0} nouvelle${(s.done?.files ?? 0) > 1 ? "s" : ""} photo${(s.done?.files ?? 0) > 1 ? "s" : ""} copiée${(s.done?.files ?? 0) > 1 ? "s" : ""}).`)} data-testid="backup-run">
          Sauvegarder maintenant
        </Button>
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run("dir", { action: "dir", dir }, () => (dir.trim() ? "Dossier de sauvegarde enregistré." : "Dossier par défaut rétabli."));
        }}
      >
        <label className="grid min-w-0 flex-1 gap-1 text-xs text-fg-muted">
          Autre dossier (chemin complet, ex. E:\Sauvegardes REWEAR)
          <input className="h-9 rounded-lg border border-white/10 bg-ink-900 px-3 text-sm text-fg" value={dir} onChange={(e) => setDir(e.target.value)} placeholder="Vide : data\sauvegardes" spellCheck={false} />
        </label>
        <Button size="sm" variant="secondary" type="submit" icon={<FolderOpen className="size-3.5" />} loading={busy === "dir"}>
          Enregistrer
        </Button>
      </form>
      {st && st.list.length > 0 && (
        <details className="mt-3 text-xs text-fg-muted">
          <summary className="cursor-pointer select-none">Restaurer une sauvegarde</summary>
          <ul className="mt-2 grid gap-1.5" data-testid="backup-list">
            {st.list.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-1.5">
                <span>
                  {when(b.at)} · base {mo(b.bytes)}
                </span>
                <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setRestore(b)}>
                  Restaurer
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <ConfirmDialog
        open={!!restore}
        onOpenChange={(v) => !v && setRestore(null)}
        title="Restaurer cette sauvegarde ?"
        description={
          restore
            ? `Le stock revient à son état du ${when(restore.at)} : ce qui a été fait depuis disparaît de l'app. L'état actuel est d'abord sauvegardé, pour pouvoir y revenir. La page se rechargera.`
            : ""
        }
        confirmLabel="Restaurer"
        danger
        onConfirm={() => {
          const b = restore;
          setRestore(null);
          if (!b) return;
          void (async () => {
            await flushNow();
            const s = await run("restore", { action: "restore", id: b.id }, (r) => `Sauvegarde du ${when(b.at)} restaurée (état précédent gardé : ${r.restored?.safety}).`);
            if (s) setTimeout(() => window.location.reload(), 900);
          })();
        }}
      />
    </Panel>
  );
}
