"use client";

import { useState } from "react";
import { Plus, Settings2, TextQuote, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { appendSnippets, setPrefs, SNIPPET_MAX, SNIPPET_TEXT_MAX, usePrefs, type Snippet } from "@/lib/client/prefs";
import { uid } from "@/lib/client/util";
import { Button } from "../ui/button";
import { Dialog, Toggle } from "../ui/primitives";

/**
 * Blocs de description réutilisables : ce que vous écrivez dans toutes vos annonces (lots, entretien, conditions…),
 * ajouté en un clic au lieu d'être retapé. Le texte ajouté passe par les mêmes contrôles que le reste de l'annonce.
 */
export function SnippetBar({ text, disabled, onInsert }: { text: string; disabled?: boolean; onInsert: (next: string) => void }) {
  const snippets = usePrefs((p) => p.snippets);
  const [open, setOpen] = useState(false);
  const usable = snippets.filter((s) => s.text.trim());
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="snippet-bar">
      <span className="inline-flex items-center gap-1.5 text-xs text-fg-subtle">
        <TextQuote className="size-3.5" aria-hidden /> Mes blocs
      </span>
      {usable.map((s) => {
        const present = text.includes(s.text.trim());
        return (
          <button
            key={s.id}
            type="button"
            disabled={disabled || present}
            title={present ? "Déjà dans la description" : s.text}
            onClick={() => {
              onInsert(appendSnippets(text, [s]));
              toast.success(`« ${s.name || "Bloc"} » ajouté à la description.`);
            }}
            className="focus-ring inline-flex h-8 items-center gap-1 rounded-full border border-white/10 px-3 text-[12.5px] text-fg-muted hover:border-primary/60 hover:text-fg disabled:opacity-45"
          >
            <Plus className="size-3" aria-hidden />
            {s.name || "Bloc"}
            {s.auto && <span className="text-[10.5px] text-primary">auto</span>}
          </button>
        );
      })}
      <Button size="sm" variant="ghost" icon={<Settings2 className="size-3.5" />} onClick={() => setOpen(true)}>
        {usable.length ? "Gérer" : "Créer un bloc réutilisable"}
      </Button>
      <SnippetManager open={open} onOpenChange={setOpen} />
    </div>
  );
}

function SnippetManager({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const snippets = usePrefs((p) => p.snippets);
  const save = (next: Snippet[]) => setPrefs({ snippets: next });
  const patch = (id: string, p: Partial<Snippet>) => save(snippets.map((s) => (s.id === id ? { ...s, ...p } : s)));
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Blocs de description"
      description="Écrivez une fois ce que vous répétez dans vos annonces, puis ajoutez-le en un clic. Enregistré dans ce navigateur."
      footer={
        <Button variant="primary" onClick={() => onOpenChange(false)}>
          Terminé
        </Button>
      }
    >
      <ul className="grid gap-4">
        {snippets.map((s, i) => (
          <li key={s.id} className="grid gap-2 rounded-lg border border-white/[0.08] p-3" data-testid="snippet-item">
            <div className="flex items-center gap-2">
              <input
                value={s.name}
                maxLength={40}
                placeholder="Nom du bloc (ex. Lots)"
                aria-label={`Nom du bloc ${i + 1}`}
                onChange={(e) => patch(s.id, { name: e.target.value })}
                className="focus-ring h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 text-sm"
              />
              <Button size="icon-sm" variant="ghost" aria-label={`Supprimer le bloc ${s.name || i + 1}`} onClick={() => save(snippets.filter((x) => x.id !== s.id))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
            <textarea
              value={s.text}
              rows={3}
              maxLength={SNIPPET_TEXT_MAX}
              placeholder="Texte ajouté à la fin de la description"
              aria-label={`Texte du bloc ${i + 1}`}
              onChange={(e) => patch(s.id, { text: e.target.value })}
              className="focus-ring w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm leading-relaxed"
            />
            <Toggle checked={s.auto} onChange={(v) => patch(s.id, { auto: v })} label="L'ajouter à chaque description rédigée" hint="À la fin du texte, dès la prochaine rédaction ou régénération." />
          </li>
        ))}
      </ul>
      {!snippets.length && <p className="text-sm text-fg-subtle">Aucun bloc pour le moment.</p>}
      <div className="mt-4">
        <Button
          size="sm"
          variant="secondary"
          icon={<Plus className="size-3.5" />}
          disabledReason={snippets.length >= SNIPPET_MAX ? `${SNIPPET_MAX} blocs au maximum.` : null}
          onClick={() => save([...snippets, { id: uid(), name: "", text: "", auto: false }])}
        >
          Ajouter un bloc
        </Button>
      </div>
      <p className="mt-4 text-[12px] text-fg-subtle">Les contrôles de l&apos;annonce s&apos;appliquent aussi à ces blocs : pas de promesse d&apos;envoi non renseignée, pas de « comme neuf », pas de hashtag.</p>
    </Dialog>
  );
}
