"use client";

import { useId, useState } from "react";
import clsx from "clsx";

export const inputCls =
  "focus-ring h-10 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm placeholder:text-fg-subtle aria-[invalid=true]:border-amber-300/50";

/** Champ texte enregistré à la sortie du champ (ou Entrée), avec validation. */
export function CommitField({
  label,
  value,
  onCommit,
  placeholder,
  inputMode,
  suffix,
  list,
  validate,
  testId,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  inputMode?: "decimal" | "numeric" | "text";
  suffix?: string;
  list?: string;
  validate?: (v: string) => string | null;
  testId?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  // la valeur enregistrée a changé ailleurs (autre champ, autre appareil) : on la reprend
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const commit = () => {
    const err = validate?.(text) ?? null;
    setError(err);
    if (!err && text !== value) onCommit(text);
  };
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-fg-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget.blur(), undefined)}
          placeholder={placeholder}
          inputMode={inputMode}
          list={list}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          data-testid={testId}
          className={clsx(inputCls, suffix && "pr-8")}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">{suffix}</span>}
      </div>
      {error && (
        <p id={`${id}-err`} className="text-[11px] text-amber-200">
          {error}
        </p>
      )}
    </div>
  );
}

