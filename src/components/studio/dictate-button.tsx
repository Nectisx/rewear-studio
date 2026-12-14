"use client";

import { useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { toast } from "sonner";
import { parseDictation } from "@/lib/listing/voice";
import { updateArticle } from "@/lib/client/store";
import { uid } from "@/lib/client/util";
import type { Article } from "@/lib/types";
import { Button } from "../ui/button";

interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecognitionCtor = new () => Recognition;

const ctor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/**
 * Dicter les informations de l'article : « Levi's, taille 32, très bon état, petite tache au genou ».
 * Reconnaissance vocale du navigateur (dans Chrome, le son passe par les serveurs de Google).
 */
export function DictateButton({ article }: { article: Article }) {
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const Ctor = ctor();

  const apply = (text: string) => {
    const d = parseDictation(text);
    const filled: string[] = [];
    updateArticle(article.id, (a) => {
      const set = (k: "type" | "marque" | "taille" | "etat", v: string | undefined, label: string) => {
        if (!v) return;
        a.fields[k] = { value: v, status: "confirmed", source: "utilisateur" };
        filled.push(label);
      };
      set("type", d.type, "type");
      set("marque", d.marque, "marque");
      set("taille", d.taille, "taille");
      set("etat", d.etat, "état");
      for (const t of d.defects) a.defects.push({ id: uid("d_"), text: t, status: "confirmed", source: "utilisateur", photo: null });
      if (d.defects.length) {
        a.noDefectConfirmed = false;
        filled.push(`${d.defects.length} défaut${d.defects.length > 1 ? "s" : ""}`);
      }
      if (d.details.length) {
        const prev = a.fields.details.value.trim();
        a.fields.details = { value: [prev, ...d.details].filter(Boolean).join(", "), status: "confirmed", source: "utilisateur" };
        filled.push("détails");
      }
    });
    toast.success(filled.length ? `Rempli : ${filled.join(", ")}.` : "Rien de reconnu.", { description: `« ${text} »` });
  };

  const start = () => {
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "fr-FR";
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) apply(text);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed") toast.error("Micro refusé", { description: "Autorisez le micro pour cette page dans le navigateur." });
      else if (e.error !== "no-speech" && e.error !== "aborted") toast.error("Dictée interrompue", { description: e.error === "network" ? "La reconnaissance vocale du navigateur a besoin d'internet." : undefined });
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  return (
    <Button
      size="sm"
      variant={listening ? "primary" : "ghost"}
      icon={listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
      onClick={() => (listening ? rec.current?.stop() : start())}
      disabledReason={Ctor ? null : "Dictée non disponible dans ce navigateur (essayez Chrome ou Edge)."}
      title="Exemple : « Levi's, taille 32, très bon état, petite tache au genou ». Dans Chrome, le son passe par les serveurs de Google."
      data-testid="dictate"
    >
      {listening ? "J'écoute… (cliquer pour finir)" : "Dicter"}
    </Button>
  );
}
