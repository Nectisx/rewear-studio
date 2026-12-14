"use client";

import { useEffect, useMemo } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { initComptaPrefs, setComptaPrefs, useComptaPrefs } from "@/lib/client/compta-prefs";
import { deleteArticle } from "@/lib/client/actions";
import { useStudio } from "@/lib/client/store";
import { useVinted, useVintedPolling, vintedAction } from "@/lib/client/vinted";
import { dropTab, reserveTab, sendTab, vintedRunUrl } from "@/lib/client/open-vinted";
import { stockOf } from "@/lib/stock";
import type { Article } from "@/lib/types";
import type { Run } from "@/lib/vinted/types";
import { Button } from "../ui/button";
import { Dialog } from "../ui/primitives";

/** Articles de la liste qui ont une annonce en ligne sur Vinted, retirable par l'extension (mode assisté). */
export function useOnVinted(list: Article[]) {
  const state = useVinted((s) => s.state);
  return useMemo(() => {
    if (!state || state.settings.connector !== "assiste" || !state.settings.account.linked) return [];
    const online = new Set(state.listings.filter((l) => l.status === "en_ligne" && l.url).map((l) => l.articleId));
    return list.filter((a) => online.has(a.id));
  }, [state, list]);
}

/** Lance le retrait sur Vinted par l'extension ; les articles seront supprimés du stock une fois retirés. */
async function retireThenDelete(ids: string[]) {
  initComptaPrefs();
  const tab = reserveTab();
  try {
    const r = (await vintedAction("run_start", { kind: "retirer", articleIds: ids })) as { skipped?: string[]; run?: Run | null } | undefined;
    const queued = r?.run?.items.map((i) => i.articleId) ?? [];
    const cur = useComptaPrefs.getState().deleteAfterRetire;
    setComptaPrefs({ deleteAfterRetire: [...new Set([...cur, ...queued])] });
    const first = r?.run?.items[0];
    const opened = !!(r?.run && first && sendTab(tab, vintedRunUrl(first.oldUrl, r.run.id)));
    if (!opened) dropTab(tab);
    toast.success(`Retrait de ${queued.length} annonce${queued.length > 1 ? "s" : ""} sur Vinted`, {
      description: opened
        ? "Vinted s'est ouvert : l'extension supprime les annonces une à une, puis les articles quittent le stock."
        : "Le navigateur a bloqué l'onglet : ouvrez Vendre sur Vinted › Republier, puis « Ouvrir Vinted ».",
      duration: 9000,
    });
    if (r?.skipped?.length) toast.message("Certains articles n'ont pas pu être retirés de Vinted", { description: r.skipped.join(" ; ") });
  } catch (e) {
    dropTab(tab);
    toast.error("Retrait sur Vinted impossible", { description: e instanceof Error ? e.message : undefined });
  }
}

/**
 * Fenêtre de suppression pour des articles en ligne sur Vinted : retirer l'annonce puis supprimer, ou supprimer
 * seulement du stock (l'annonce reste sur Vinted).
 */
export function DeleteOnVintedDialog({
  open,
  onOpenChange,
  articles,
  onlineOnVinted,
  onDeleteStockOnly,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  articles: Article[];
  onlineOnVinted: Article[];
  onDeleteStockOnly: (ids: string[]) => void;
}) {
  const online = new Set(onlineOnVinted.map((a) => a.id));
  const others = articles.filter((a) => !online.has(a.id)).map((a) => a.id);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Supprimer ${articles.length} article${articles.length > 1 ? "s" : ""} ?`}
      description={`${onlineOnVinted.map((a) => stockOf(a).ref).join(", ")} ${onlineOnVinted.length > 1 ? "sont" : "est"} en ligne sur Vinted. Supprimer du stock ne retire pas l'annonce : choisissez.${others.length ? ` Les ${others.length} autre${others.length > 1 ? "s" : ""} article${others.length > 1 ? "s" : ""} ${others.length > 1 ? "sont supprimés" : "est supprimé"} du stock dans les deux cas.` : ""}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => (onOpenChange(false), onDeleteStockOnly(articles.map((a) => a.id)))} data-testid="delete-stock-only">
            Supprimer seulement du stock
          </Button>
          <Button
            variant="primary"
            icon={<Trash2 className="size-4" />}
            onClick={() => {
              onOpenChange(false);
              if (others.length) onDeleteStockOnly(others);
              void retireThenDelete(onlineOnVinted.map((a) => a.id));
            }}
            data-testid="delete-retire-vinted"
          >
            Retirer de Vinted puis supprimer
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-fg-muted">
        Avec « Retirer de Vinted puis supprimer », l&apos;extension ouvre chaque annonce dans votre onglet Vinted et la supprime ; l&apos;article quitte le stock dès que c&apos;est
        fait. Si une annonce ne peut pas être retirée, son article reste dans le stock.
      </p>
    </Dialog>
  );
}

/** Surveille le lot de retrait : supprime du stock les articles retirés, garde les autres. Monté une fois pour toute l'app. */
export function RetireDeleteWatcher() {
  useEffect(() => initComptaPrefs(), []);
  const ids = useComptaPrefs((s) => s.deleteAfterRetire);
  const run = useVinted((s) => s.state?.run ?? null);
  const ready = useStudio((s) => s.ready && s.storage?.mode === "pc");
  useVintedPolling(ready && ids.length > 0, 3_000);

  useEffect(() => {
    if (!ready || !ids.length || !run || run.kind !== "retirer") return;
    const done = run.items.filter((i) => ids.includes(i.articleId) && i.step === "fait").map((i) => i.articleId);
    const failed = run.items.filter((i) => ids.includes(i.articleId) && (i.step === "erreur" || i.step === "annule"));
    if (!done.length && !failed.length) return;
    setComptaPrefs({ deleteAfterRetire: ids.filter((id) => !done.includes(id) && !failed.some((f) => f.articleId === id)) });
    for (const id of done) void deleteArticle(id);
    if (done.length) toast.success(`${done.length} article${done.length > 1 ? "s" : ""} retiré${done.length > 1 ? "s" : ""} de Vinted et supprimé${done.length > 1 ? "s" : ""} du stock.`);
    if (failed.length)
      toast.message(`${failed.map((f) => f.ref).join(", ")} : annonce non retirée`, { description: "L'article reste dans le stock. Réessayez depuis Republier › Retirer.", duration: 9000 });
  }, [ready, ids, run]);
  return null;
}
