"use client";

import { usePrefs } from "@/lib/client/prefs";
import { VintedSection } from "./vinted-section";
import { SnippetBar } from "./snippets";
import { DictateButton } from "./dictate-button";
import { FAMILY_LABELS, localTypeMismatch, photoSilhouette, TYPE_CHOICES, type Family } from "@/lib/client/typecheck";
import { useId, useMemo, useState } from "react";
import clsx from "clsx";
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Copy,
  FlaskConical,
  Info,
  Plus,
  RefreshCw,
  ScanSearch,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { brandSuggestion, sameBrand } from "@/lib/listing/brands";
import { foldText, stockOf } from "@/lib/stock";
import {
  CONDITIONS,
  FIELD_DEFS,
  LENGTH_LABELS,
  MEASUREMENT_PRESETS,
  ROLE_LABELS,
  VISUAL_FIELDS,
} from "@/lib/constants";
import type { Article, DescriptionLength, FieldKey, Photo } from "@/lib/types";
import { updateArticle, useStudio } from "@/lib/client/store";
import {
  applyAiRoles,
  hasManualEdits,
  isTextBusy,
  pendingRoleSuggestions,
  typeMismatch,
  measureKey,
  runAnalysis,
  runMeasure,
  runWriting,
  writeWithRules,
  type ApplyTarget,
} from "@/lib/client/textgen";
import { buildFacts, factsKey } from "@/lib/listing/facts";
import { checkListing } from "@/lib/listing/rules";
import { copyText, formatDate, uid } from "@/lib/client/util";
import { Button } from "../ui/button";
import {
  ConfirmDialog,
  Notice,
  SectionTitle,
  Segmented,
  Toggle,
} from "../ui/primitives";
import { FieldBadge } from "../ui/badges";
import { missingKey } from "@/lib/keys-help";

const inputCls =
  "focus-ring h-11 w-full min-w-0 rounded-lg border bg-black/30 px-3.5 text-sm text-fg placeholder:text-fg-subtle transition-colors";

function TypeChoices({ family, onPick }: { family: Family; onPick: (value: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Types proposés d'après la silhouette">
      {TYPE_CHOICES[family].map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onPick(t)}
          className="focus-ring rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[12px] text-fg hover:bg-white/[0.1]"
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export function ListingPanel({
  article,
  photos,
}: {
  article: Article;
  photos: Photo[];
}) {
  const caps = useStudio((s) => s.caps);
  const [pending, setPending] = useState<ApplyTarget | null>(null);
  const uid_ = useId();

  const analysisBusy =
    article.analysis.status === "running" || isTextBusy(article.id, "analysis");
  const writingBusy =
    article.writing.status === "running" || isTextBusy(article.id, "writing");
  const facts = useMemo(() => buildFacts(article, photos), [article, photos]);
  const snippets = usePrefs((s) => s.snippets);
  const snippetTexts = useMemo(() => snippets.map((x) => x.text), [snippets]);
  const text = article.listing[article.listing.length];
  const violations = useMemo(
    () =>
      article.listing.title || text
        ? checkListing(
            {
              title: article.listing.title,
              courte: "",
              standard: text,
              detaillee: "",
            },
            facts,
            { allowed: snippetTexts },
          )
        : [],
    [article.listing.title, text, facts, snippetTexts],
  );
  const pendingRoles = pendingRoleSuggestions(article, photos);
  const seenType = typeMismatch(article);
  // sans IA : silhouette des vues d'ensemble (haut ou bas) contre le type saisi
  const localSeen = seenType ? null : localTypeMismatch(article, photos);
  const silhouette = photoSilhouette(photos);
  const suggestedVisual = VISUAL_FIELDS.filter(
    (k) =>
      article.fields[k].status === "suggested" &&
      article.fields[k].value.trim(),
  );

  const write = (target: ApplyTarget) => {
    if (hasManualEdits(article, target)) {
      setPending(target);
      return;
    }
    void runWriting(article.id, target);
  };

  const analysisReason = !photos.length
    ? "Importez d'abord des photos."
    : analysisBusy
      ? "Analyse en cours."
      : !article.demo && !caps?.analysis.available
        ? `${missingKey("claude", "Analyse IA")} En attendant, remplissez les champs à la main.`
        : null;

  const setField = (key: FieldKey, value: string) =>
    updateArticle(article.id, (a) => {
      a.fields[key] = value.trim()
        ? { value, status: "confirmed", source: "utilisateur" }
        : { value: "", status: "empty" };
    });
  const confirmField = (key: FieldKey) =>
    updateArticle(article.id, (a) => void (a.fields[key].status = "confirmed"));
  const rejectField = (key: FieldKey) =>
    updateArticle(
      article.id,
      (a) => void (a.fields[key] = { value: "", status: "empty" }),
    );

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-7">
      {/* Analyse */}
      <section aria-labelledby="analysis-title">
        <SectionTitle
          id="analysis-title"
          action={
            <Button
              size="sm"
              variant="secondary"
              icon={<ScanSearch className="size-3.5" />}
              loading={analysisBusy}
              disabledReason={analysisReason}
              onClick={() => void runAnalysis(article.id)}
            >
              {article.analysis.status === "done"
                ? "Réanalyser"
                : "Analyser les photos"}
            </Button>
          }
        >
          Analyse
        </SectionTitle>
        {article.analysis.status === "error" ? (
          <Notice
            tone={article.analysis.retryable === false ? "neutral" : "danger"}
            icon={<AlertTriangle />}
            title={
              article.analysis.retryable === false
                ? "Analyse indisponible"
                : "Analyse en échec"
            }
            action={
              article.analysis.retryable !== false ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<RefreshCw className="size-3.5" />}
                  onClick={() => void runAnalysis(article.id)}
                >
                  Relancer l&apos;analyse
                </Button>
              ) : null
            }
          >
            {article.analysis.error}
          </Notice>
        ) : article.analysis.status === "done" ? (
          <div className="grid gap-2">
            <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
              {article.analysis.mode === "exemple" ? (
                <FlaskConical className="size-3.5" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              {article.analysis.mode === "exemple"
                ? "Résultat d'exemple (pas une vraie analyse IA)"
                : "Analysé par l'IA"}
              {article.analysis.at
                ? ` · ${formatDate(article.analysis.at)}`
                : ""}
            </p>
            {!!article.analysis.rolesApplied?.length && (
              <Notice tone="ok" icon={<CheckCheck />} title="Rôles des photos corrigés d'après l'analyse">
                {article.analysis.rolesApplied.join(" ; ")}. Vous pouvez toujours les changer à la main.
              </Notice>
            )}
            {(pendingRoles.roles.length > 0 || pendingRoles.mainPending) && (
              <Notice
                tone="warn"
                icon={<Info />}
                title="Rôles proposés par l'IA, différents des vôtres"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Check className="size-3.5" />}
                    onClick={() => {
                      const changes = applyAiRoles(article.id, { force: true });
                      toast.success(changes.length ? `Appliqué : ${changes.join(" ; ")}.` : "Rien à changer.");
                    }}
                  >
                    Appliquer les propositions
                  </Button>
                }
              >
                {[
                  ...pendingRoles.roles.map((r) => `photo ${r.index} : ${ROLE_LABELS[r.role]} (actuellement ${ROLE_LABELS[r.photo.role].toLowerCase()})`),
                  ...(pendingRoles.mainPending ? [`photo ${pendingRoles.mainIndex} en photo principale`] : []),
                ].join(" ; ")}
              </Notice>
            )}
            {article.analysis.suggestions?.map((s, i) => (
              <Notice key={i} tone="neutral" icon={<Info />}>
                {s}
              </Notice>
            ))}
          </div>
        ) : (
          <p className="text-[13px] leading-relaxed text-fg-muted">
            {analysisBusy
              ? "Lecture des photos et des étiquettes…"
              : article.demo || caps?.analysis.available
                ? "L'IA propose les informations visibles. Rien n'entre dans l'annonce comme un fait sans votre confirmation."
                : "Analyse IA non configurée : renseignez les informations ci-dessous. La rédaction par règles les utilisera telles quelles."}
          </p>
        )}
      </section>

      {/* Informations */}
      <section aria-labelledby="fields-title">
        <SectionTitle
          id="fields-title"
          action={
            <div className="flex items-center gap-1">
            <DictateButton article={article} />
            {suggestedVisual.length ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<CheckCheck className="size-3.5" />}
                onClick={() =>
                  updateArticle(article.id, (a) =>
                    suggestedVisual.forEach(
                      (k) => (a.fields[k].status = "confirmed"),
                    ),
                  )
                }
                title="Type, couleur, coupe et détails visibles"
              >
                Confirmer le visible ({suggestedVisual.length})
              </Button>
            ) : null}
            </div>
          }
        >
          Informations de l&apos;article
        </SectionTitle>
        <DuplicateNotice article={article} />
        <div className="grid gap-4">
          {FIELD_DEFS.map((def) => {
            const f = article.fields[def.key];
            const id = `${uid_}f-${def.key}`;
            const suggested = f.status === "suggested";
            const border = suggested
              ? "border-dashed border-silver/40"
              : f.status === "confirmed"
                ? "border-white/15"
                : "border-white/[0.08]";
            return (
              <div key={def.key}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor={id} className="text-[13px] font-medium">
                    {def.label}
                    {def.sensitive && (
                      <span className="sr-only"> (à confirmer par vous)</span>
                    )}
                  </label>
                  <FieldBadge field={f} />
                </div>
                <div className="flex gap-2">
                  {def.key === "etat" ? (
                    <select
                      id={id}
                      value={f.value}
                      onChange={(e) => setField("etat", e.target.value)}
                      className={clsx(
                        inputCls,
                        border,
                        "cursor-pointer appearance-none",
                      )}
                    >
                      <option value="">À confirmer</option>
                      {CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : def.key === "details" || def.key === "infos" ? (
                    <textarea
                      id={id}
                      value={f.value}
                      rows={2}
                      onChange={(e) => setField(def.key, e.target.value)}
                      placeholder={def.placeholder}
                      className={clsx(
                        inputCls,
                        border,
                        "h-auto min-h-11 resize-y py-2.5 leading-relaxed",
                      )}
                    />
                  ) : (
                    <input
                      id={id}
                      value={f.value}
                      onChange={(e) => setField(def.key, e.target.value)}
                      placeholder={def.placeholder}
                      className={clsx(inputCls, border)}
                      autoComplete="off"
                    />
                  )}
                  {suggested && (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        size="icon"
                        variant="primary"
                        aria-label={`Confirmer ${def.label.toLowerCase()} : ${f.value}`}
                        onClick={() => confirmField(def.key)}
                      >
                        <Check className="size-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Écarter la proposition pour ${def.label.toLowerCase()}`}
                        onClick={() => rejectField(def.key)}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  )}
                </div>
                {suggested && f.evidence && (
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-fg-subtle">
                    {f.evidence}
                  </p>
                )}
                {suggested && def.sensitive && (
                  <p className="mt-1 text-[11.5px] leading-relaxed text-amber-100/80">
                    Vérifiez sur l&apos;article ou l&apos;étiquette avant de
                    confirmer : non confirmée, elle n&apos;apparaîtra pas dans
                    l&apos;annonce.
                  </p>
                )}
                {def.key === "type" && seenType && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-red-300/25 bg-red-400/[0.08] px-3 py-2 text-[12.5px] text-red-50/90" role="alert">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">
                      Les photos montrent plutôt : <strong className="font-semibold">{seenType}</strong>. Le titre et la description seraient faux.
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => setField("type", seenType)}>
                      Utiliser « {seenType} »
                    </Button>
                  </div>
                )}
                {def.key === "type" && localSeen && (
                  <div className="mt-2 rounded-lg border border-red-300/25 bg-red-400/[0.08] px-3 py-2 text-[12.5px] text-red-50/90" role="alert">
                    <p className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>
                        « {f.value} » ne colle pas aux photos : leur silhouette ressemble à {FAMILY_LABELS[localSeen]}. Le titre et la description seraient faux.
                      </span>
                    </p>
                    <TypeChoices family={localSeen} onPick={(v) => setField("type", v)} />
                  </div>
                )}
                {def.key === "type" && !f.value.trim() && silhouette && !article.analysis.observed?.type && (
                  <div className="mt-2 text-[12px] text-fg-muted">
                    <p>D&apos;après la silhouette des photos : {FAMILY_LABELS[silhouette]}.</p>
                    <TypeChoices family={silhouette} onPick={(v) => setField("type", v)} />
                  </div>
                )}
                {def.key === "marque" && brandSuggestion(f.value) && (
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-amber-100" data-testid="brand-suggestion">
                    Faute de frappe ? Marque connue proche : « {brandSuggestion(f.value)} ».
                    <Button size="sm" variant="secondary" onClick={() => setField("marque", brandSuggestion(f.value)!)}>
                      Corriger
                    </Button>
                  </p>
                )}
                {def.key === "marque" && f.value && (
                  <p className="mt-1 text-[11.5px] text-fg-subtle">
                    Un logo ne prouve pas l&apos;authenticité : l&apos;annonce
                    n&apos;en parlera pas.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <DefectsSection article={article} photos={photos} />
      <MeasuresSection article={article} />

      {/* Annonce */}
      <section aria-labelledby="listing-title">
        <SectionTitle
          id="listing-title"
          action={
            article.listing.generatedAt ? (
              <span className="text-[11px] text-fg-subtle">
                {article.listing.generator === "ia"
                  ? "Rédigé par l'IA, vérifié"
                  : "Rédigé par règles (sans IA)"}
              </span>
            ) : null
          }
        >
          Titre et description
        </SectionTitle>

        {article.writing.status === "error" && (
          <Notice
            tone={article.writing.retryable === false ? "warn" : "danger"}
            icon={<AlertTriangle />}
            className="mb-3"
            title={
              article.writing.retryable === false
                ? "Rédaction impossible"
                : "Rédaction en échec"
            }
            action={
              article.writing.retryable === false ? null : (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RefreshCw className="size-3.5" />}
                    onClick={() => write("all")}
                  >
                    Réessayer
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Wand2 className="size-3.5" />}
                    onClick={() => writeWithRules(article.id, "all")}
                  >
                    Rédiger par règles
                  </Button>
                </>
              )
            }
          >
            {article.writing.error}
          </Notice>
        )}
        {article.listing.warnings.map((w, i) => (
          <Notice key={i} tone="warn" icon={<Info />} className="mb-3">
            {w}
          </Notice>
        ))}

        {!article.listing.generatedAt && !writingBusy ? (
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
            <p className="text-[13px] leading-relaxed text-fg-muted">
              Le titre et les trois descriptions utilisent uniquement les
              informations confirmées et les éléments visibles proposés.
            </p>
            <Button
              className="mt-3"
              variant="primary"
              size="sm"
              icon={<Sparkles className="size-3.5" />}
              onClick={() => write("all")}
              disabledReason={
                !photos.length &&
                !Object.values(article.fields).some((f) => f.value)
                  ? "Importez des photos ou renseignez au moins le type d'article."
                  : null
              }
            >
              {caps?.writing.available && !article.demo
                ? "Rédiger l'annonce"
                : "Rédiger par règles"}
            </Button>
          </div>
        ) : (
          <div className="grid gap-4">
            {article.listing.factsKey &&
              article.listing.factsKey !== factsKey(facts) &&
              !writingBusy && (
                <Notice
                  tone="neutral"
                  icon={<RefreshCw />}
                  title="Informations modifiées depuis la rédaction"
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<RefreshCw className="size-3.5" />}
                      onClick={() => write("all")}
                    >
                      Mettre à jour le titre et la description
                    </Button>
                  }
                >
                  Le texte ne reflète pas encore vos dernières confirmations ou
                  corrections.
                </Notice>
              )}
            {article.listing.usedUnconfirmed.length > 0 && (
              <Notice tone="warn" icon={<Sparkles />}>
                Le texte utilise des propositions encore non confirmées (
                {article.listing.usedUnconfirmed
                  .map((k) =>
                    FIELD_DEFS.find((d) => d.key === k)?.label.toLowerCase(),
                  )
                  .join(", ")}
                ). Confirmez-les ou corrigez-les.
              </Notice>
            )}
            {violations.length > 0 && (
              <Notice
                tone="warn"
                icon={<AlertTriangle />}
                title="À corriger avant publication"
              >
                <ul className="list-disc pl-4">
                  {[...new Set(violations.map((v) => v.message))].map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </Notice>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor={`${uid_}title`} className="text-[13px] font-medium">
                  Titre{" "}
                  {article.listing.titleEdited && (
                    <span className="font-normal text-fg-subtle">
                      · modifié
                    </span>
                  )}
                </label>
                <span
                  className={clsx(
                    "font-mono text-[11px] tabular-nums",
                    article.listing.title.length > 60
                      ? "text-amber-100"
                      : "text-fg-subtle",
                  )}
                >
                  {article.listing.title.length}/60
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id={`${uid_}title`}
                  value={article.listing.title}
                  onChange={(e) =>
                    updateArticle(
                      article.id,
                      (a) =>
                        void ((a.listing.title = e.target.value),
                        (a.listing.titleEdited = true)),
                    )
                  }
                  className={clsx(inputCls, "border-white/15 font-medium")}
                  disabled={writingBusy}
                />
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Copier le titre"
                  onClick={() =>
                    void copyText(article.listing.title).then((ok) =>
                      ok
                        ? toast.success("Titre copié.")
                        : toast.error("Copie impossible."),
                    )
                  }
                >
                  <Copy className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Régénérer le titre"
                  loading={writingBusy}
                  onClick={() => write("title")}
                >
                  {!writingBusy && <RefreshCw className="size-4" />}
                </Button>
              </div>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium" id={`${uid_}desc-label`}>
                  Description{" "}
                  {article.listing.editedLengths.includes(
                    article.listing.length,
                  ) && (
                    <span className="font-normal text-fg-subtle">
                      · modifiée
                    </span>
                  )}
                </span>
                <Segmented
                  size="sm"
                  label="Longueur de la description"
                  value={article.listing.length}
                  onChange={(v: DescriptionLength) =>
                    updateArticle(
                      article.id,
                      (a) => void (a.listing.length = v),
                    )
                  }
                  options={(
                    Object.keys(LENGTH_LABELS) as DescriptionLength[]
                  ).map((l) => ({ value: l, label: LENGTH_LABELS[l] }))}
                />
              </div>
              <textarea
                aria-labelledby={`${uid_}desc-label`}
                value={text}
                disabled={writingBusy}
                rows={
                  article.listing.length === "detaillee"
                    ? 11
                    : article.listing.length === "standard"
                      ? 6
                      : 3
                }
                onChange={(e) =>
                  updateArticle(article.id, (a) => {
                    a.listing[a.listing.length] = e.target.value;
                    if (!a.listing.editedLengths.includes(a.listing.length))
                      a.listing.editedLengths.push(a.listing.length);
                  })
                }
                className={clsx(
                  inputCls,
                  "h-auto resize-y border-white/15 py-3 leading-relaxed",
                )}
              />
              <SnippetBar
                text={text}
                disabled={writingBusy}
                onInsert={(next) =>
                  updateArticle(article.id, (a) => {
                    a.listing[a.listing.length] = next;
                    if (!a.listing.editedLengths.includes(a.listing.length))
                      a.listing.editedLengths.push(a.listing.length);
                  })
                }
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Copy className="size-3.5" />}
                  disabledReason={
                    text.trim() ? null : "La description est vide."
                  }
                  onClick={() =>
                    void copyText(text).then((ok) =>
                      ok
                        ? toast.success("Description copiée.")
                        : toast.error("Copie impossible."),
                    )
                  }
                >
                  Copier la description
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<RefreshCw className="size-3.5" />}
                  loading={writingBusy}
                  onClick={() => write("description")}
                >
                  Régénérer la description
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(v) => !v && setPending(null)}
        title="Remplacer vos modifications ?"
        description="Vous avez modifié le texte à la main. La régénération le remplacera. Les informations confirmées sont conservées."
        confirmLabel="Remplacer"
        cancelLabel="Garder mon texte"
        onConfirm={() => {
          const t = pending;
          setPending(null);
          if (t) void runWriting(article.id, t);
        }}
      />
      <VintedSection article={article} />
    </div>
  );
}

function DefectsSection({
  article,
  photos,
}: {
  article: Article;
  photos: Photo[];
}) {
  const update = (fn: (a: Article) => void) =>
    updateArticle(article.id, (a) => void fn(a));
  return (
    <section aria-labelledby="defects-title">
      <SectionTitle
        id="defects-title"
        action={
          <Button
            size="sm"
            variant="ghost"
            icon={<Plus className="size-3.5" />}
            onClick={() =>
              update(
                (a) =>
                  void (a.defects.push({
                    id: uid("d_"),
                    text: "",
                    status: "confirmed",
                    source: "utilisateur",
                    photo: null,
                  }),
                  (a.noDefectConfirmed = false)),
              )
            }
          >
            Ajouter
          </Button>
        }
      >
        Défauts
      </SectionTitle>
      <div className="grid gap-2.5">
        {article.defects.map((d) => (
          <div
            key={d.id}
            className={clsx(
              "rounded-2xl border p-3",
              d.status === "suggested"
                ? "border-dashed border-amber-200/30 bg-amber-200/[0.04]"
                : "border-white/[0.08] bg-white/[0.02]",
            )}
          >
            {d.status === "suggested" && (
              <p className="mb-2 flex items-center gap-1.5 text-[11.5px] text-amber-100">
                {d.source === "exemple" ? (
                  <FlaskConical className="size-3.5" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}{" "}
                Repéré {d.source === "exemple" ? "(exemple)" : "par l'IA"} · à
                confirmer
              </p>
            )}
            <div className="flex gap-2">
              <label className="sr-only" htmlFor={`def-${d.id}`}>
                Description du défaut
              </label>
              <input
                id={`def-${d.id}`}
                value={d.text}
                placeholder="Ex. petite tache sur la manche gauche"
                onChange={(e) =>
                  update(
                    (a) =>
                      void (a.defects.find((x) => x.id === d.id)!.text =
                        e.target.value),
                  )
                }
                className={clsx(inputCls, "h-10 border-white/10")}
              />
              <label className="sr-only" htmlFor={`defp-${d.id}`}>
                Photo où le défaut est visible
              </label>
              <select
                id={`defp-${d.id}`}
                value={d.photo ?? ""}
                onChange={(e) =>
                  update(
                    (a) =>
                      void (a.defects.find((x) => x.id === d.id)!.photo = e
                        .target.value
                        ? Number(e.target.value)
                        : null),
                  )
                }
                className="focus-ring h-10 w-24 shrink-0 rounded-lg border border-white/10 bg-black/30 px-2 text-[13px]"
              >
                <option value="">Photo ?</option>
                {photos.map((_, i) => (
                  <option key={i} value={i + 1}>
                    Photo {i + 1}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {d.status === "suggested" && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Check className="size-3.5" />}
                  onClick={() =>
                    update(
                      (a) =>
                        void (a.defects.find((x) => x.id === d.id)!.status =
                          "confirmed"),
                    )
                  }
                >
                  Confirmer
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 className="size-3.5" />}
                onClick={() =>
                  update(
                    (a) =>
                      void (a.defects = a.defects.filter((x) => x.id !== d.id)),
                  )
                }
              >
                {d.status === "suggested" ? "Écarter" : "Supprimer"}
              </Button>
            </div>
          </div>
        ))}
        {!article.defects.some((d) => d.status === "confirmed") && (
          <Toggle
            checked={article.noDefectConfirmed}
            onChange={(v) => update((a) => void (a.noDefectConfirmed = v))}
            disabled={article.defects.some((d) => d.status === "suggested")}
            label="Je confirme n'avoir constaté aucun défaut"
            hint={
              article.defects.some((d) => d.status === "suggested")
                ? "Traitez d'abord les défauts repérés ci-dessus."
                : "Sans cette confirmation, l'annonce ne dira jamais « pas de défaut »."
            }
          />
        )}
      </div>
    </section>
  );
}

function MeasuresSection({ article }: { article: Article }) {
  const update = (fn: (a: Article) => void) =>
    updateArticle(article.id, (a) => void fn(a));
  const unused = MEASUREMENT_PRESETS.filter(
    (p) => !article.measurements.some((m) => m.label === p),
  );
  return (
    <section aria-labelledby="measures-title">
      <SectionTitle id="measures-title">
        Mesures à plat (facultatif)
      </SectionTitle>
      <div className="grid gap-2">
        {article.measurements.map((m) => (
          <div key={m.id} className="flex gap-2">
            <label className="sr-only" htmlFor={`ml-${m.id}`}>
              Nom de la mesure
            </label>
            <input
              id={`ml-${m.id}`}
              value={m.label}
              onChange={(e) =>
                update(
                  (a) =>
                    void (a.measurements.find((x) => x.id === m.id)!.label =
                      e.target.value),
                )
              }
              className={clsx(inputCls, "h-10 border-white/10")}
            />
            <label className="sr-only" htmlFor={`mv-${m.id}`}>
              Valeur en centimètres
            </label>
            <div className="relative w-28 shrink-0">
              <input
                id={`mv-${m.id}`}
                inputMode="decimal"
                value={m.value}
                placeholder="0"
                onChange={(e) =>
                  update(
                    (a) =>
                      void (a.measurements.find((x) => x.id === m.id)!.value =
                        e.target.value.replace(/[^\d.,]/g, "")),
                  )
                }
                className={clsx(inputCls, "h-10 border-white/10 pr-9")}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">
                cm
              </span>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Supprimer la mesure ${m.label}`}
              onClick={() =>
                update(
                  (a) =>
                    void (a.measurements = a.measurements.filter(
                      (x) => x.id !== m.id,
                    )),
                )
              }
            >
              <X className="size-4" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-1.5">
          {unused.slice(0, 4).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() =>
                update(
                  (a) =>
                    void a.measurements.push({
                      id: uid("m_"),
                      label: p,
                      value: "",
                    }),
                )
              }
              className="focus-ring inline-flex h-8 items-center gap-1 rounded-full border border-white/10 px-3 text-xs text-fg-muted hover:bg-white/[0.05] hover:text-fg"
            >
              <Plus className="size-3" aria-hidden /> {p}
            </button>
          ))}
        </div>
      </div>
      <OnlineMeasures article={article} />
    </section>
  );
}

/** Même type, même marque (à une faute de frappe près) et même taille qu'un autre article du stock : peut-être un doublon. */
function DuplicateNotice({ article }: { article: Article }) {
  const articles = useStudio((s) => s.articles);
  const type = foldText(article.fields.type.value);
  const size = foldText(article.fields.taille.value);
  if (!type || !article.fields.marque.value.trim()) return null;
  const twins = Object.values(articles).filter(
    (o) =>
      o.id !== article.id &&
      !o.demo &&
      foldText(o.fields.type.value) === type &&
      sameBrand(o.fields.marque.value, article.fields.marque.value) &&
      (!size || !foldText(o.fields.taille.value) || foldText(o.fields.taille.value) === size),
  );
  if (!twins.length) return null;
  return (
    <p className="mb-3 rounded-lg border border-amber-200/20 bg-amber-300/[0.06] px-3 py-2 text-[12px] text-amber-50" data-testid="duplicate-notice">
      Peut-être déjà dans le stock (même type, marque et taille) :{" "}
      {twins.slice(0, 3).map((o, i) => (
        <span key={o.id}>
          {i > 0 && ", "}
          <Link href={`/studio/${o.id}`} className="focus-ring rounded underline underline-offset-2">
            {stockOf(o).ref}
          </Link>
        </span>
      ))}
      . Si c&apos;est un autre exemplaire, ignorez ce message.
    </p>
  );
}

/** Mesures trouvées sur internet (fiche du modèle ou guide des tailles de la marque), citées dans l'annonce. */
function OnlineMeasures({ article }: { article: Article }) {
  const [busy, setBusy] = useState(false);
  const caps = useStudio((s) => s.caps);
  const g = article.sizeGuide ?? null;
  const key = measureKey(article);
  const canSearch = !!caps?.analysis.available && !article.demo;
  const stale = !!g && !!key && g.key !== key;
  async function search() {
    setBusy(true);
    const found = await runMeasure(article.id, { force: true });
    setBusy(false);
    if (found) toast.success("Mesures trouvées en ligne", { description: "Relancez la rédaction pour les ajouter à la description." });
    else toast.message("Aucune mesure fiable trouvée", { description: "Mesurez à plat et ajoutez vos mesures ci-dessus." });
  }
  return (
    <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3" data-testid="online-measures">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-white">Mesures trouvées en ligne</p>
        <Button
          size="sm"
          variant="ghost"
          loading={busy}
          disabledReason={!canSearch ? "Analyse IA non configurée (clé Gemini gratuite ou Claude)." : !key ? "Confirmez d'abord la marque, le type et la taille." : null}
          onClick={() => void search()}
        >
          {g && g.kind !== "aucune" ? "Chercher à nouveau" : "Chercher en ligne"}
        </Button>
      </div>
      {!g ? (
        <p className="mt-1 text-[12px] text-fg-subtle">Fiche du modèle sur le site de la marque, sinon son guide des tailles. Faite seule avant la rédaction{caps?.analysis.provider?.startsWith("Gemini") ? ", gratuite avec Gemini" : " (≈ 0,01 à 0,03 $ avec Claude)"}.</p>
      ) : g.kind === "aucune" ? (
        <p className="mt-1 text-[12px] text-fg-subtle">{g.sourceName ?? "Rien de fiable trouvé pour cette marque et cette taille."}</p>
      ) : (
        <div className="mt-1.5 text-[12.5px]">
          <p className="text-fg-muted">
            {g.kind === "produit" ? "Mesures du modèle" : "Guide des tailles"}
            {g.sourceName ? ` · ${g.sourceName}` : ""}
            {g.size ? ` · taille ${g.size}` : ""}
            {g.sourceUrl && (
              <>
                {" · "}
                <a href={g.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                  voir la source
                </a>
              </>
            )}
            {stale ? " · marque, type ou taille modifiés depuis" : ""}
          </p>
          <ul className="mt-1 grid gap-0.5 text-fg">
            {g.rows.map((r) => (
              <li key={r.label}>
                {r.label} : <span className="tabular-nums">{r.value}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="mt-1 text-[12px] text-fg-subtle underline-offset-2 hover:underline" onClick={() => updateArticle(article.id, (a) => void (a.sizeGuide = { ...g, kind: "aucune", rows: [], sourceUrl: null, sourceName: "Mesures en ligne écartées pour cet article." }))}>
            Ne pas utiliser ces mesures
          </button>
        </div>
      )}
    </div>
  );
}

