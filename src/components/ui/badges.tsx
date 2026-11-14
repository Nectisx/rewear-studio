"use client";

import clsx from "clsx";
import { CheckCircle2, CircleDashed, LoaderCircle, Sparkles, PenLine, FlaskConical, ListTodo } from "lucide-react";
import type { Lifecycle } from "@/lib/stock";
import { STATUSES } from "@/lib/status";
import type { ArticleStatus, FieldValue } from "@/lib/types";

const STATUS: Record<ArticleStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  brouillon: { label: "Brouillon", cls: "border-white/10 bg-white/[0.04] text-fg-muted", icon: <PenLine className="size-3" /> },
  traitement: { label: "Traitement en cours", cls: "border-white/20 bg-white/[0.08] text-fg", icon: <LoaderCircle className="size-3 animate-spin" /> },
  a_verifier: { label: STATUSES.a_verifier.label, cls: STATUSES.a_verifier.badge, icon: <ListTodo className="size-3" /> },
  pret: { label: "Prêt", cls: "border-emerald-200/20 bg-emerald-300/[0.09] text-emerald-100", icon: <CheckCircle2 className="size-3" /> },
};

export function StatusBadge({ status, className }: { status: ArticleStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={clsx("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium", s.cls, className)}>
      {s.icon}
      {s.label}
    </span>
  );
}

export const STATUS_LABELS: Record<ArticleStatus, string> = {
  brouillon: "Brouillon",
  traitement: "Traitement en cours",
  a_verifier: STATUSES.a_verifier.label,
  pret: "Prêt",
};

export function FieldBadge({ field }: { field: FieldValue }) {
  if (field.status === "confirmed")
    return (
      <span className="inline-flex h-5 items-center gap-1 rounded-full bg-white/[0.08] px-2 text-[10.5px] font-medium text-fg">
        <CheckCircle2 className="size-3" aria-hidden /> Confirmé
      </span>
    );
  if (field.status === "suggested")
    return (
      <span
        className={clsx(
          "inline-flex h-5 items-center gap-1 rounded-full border border-dashed px-2 text-[10.5px] font-medium",
          field.source === "exemple" ? "border-sky-200/30 text-sky-100" : "border-silver/40 text-silver",
        )}
      >
        {field.source === "exemple" ? <FlaskConical className="size-3" aria-hidden /> : <Sparkles className="size-3" aria-hidden />}
        {field.source === "exemple" ? "Exemple · à confirmer" : "Proposé par l'IA"}
      </span>
    );
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-full px-1 text-[10.5px] text-fg-subtle">
      <CircleDashed className="size-3" aria-hidden /> À confirmer
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">{children}</kbd>;
}


/** Statut de l'article (Brouillon → À compléter → Prêt → En ligne → Vendu → Expédié), d'après status.ts. */
export function LifecycleBadge({ value, busy, className }: { value: Lifecycle; busy?: boolean; className?: string }) {
  if (busy)
    return (
      <span className={clsx("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium", STATUS.traitement.cls, className)}>
        {STATUS.traitement.icon}
        {STATUS.traitement.label}
      </span>
    );
  const s = STATUSES[value];
  return (
    <span className={clsx("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium", s.badge, className)} data-status={s.slug}>
      <s.icon className="size-3" aria-hidden />
      {s.label}
    </span>
  );
}
