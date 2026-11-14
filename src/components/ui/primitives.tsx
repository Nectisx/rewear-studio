"use client";

import { type ReactNode } from "react";
import clsx from "clsx";
import { Dialog as RDialog, AlertDialog as RAlert, Slider as RSlider, Switch as RSwitch, ToggleGroup, Tooltip as RTooltip } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "./button";

// ---------------------------------------------------------------------------
// Dialogue
// ---------------------------------------------------------------------------

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
  footer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-fade-in" />
        <RDialog.Content
          className={clsx(
            "card silver-edge fixed z-50 flex max-h-[92dvh] flex-col overflow-hidden bg-ink-850 focus:outline-none data-[state=open]:animate-fade-up",
            "inset-x-0 bottom-0 rounded-b-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl",
            wide ? "sm:max-w-3xl" : "sm:max-w-lg",
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <RDialog.Title className="text-base font-semibold tracking-tight">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-1 text-sm text-fg-muted">{description}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Fermer" className="-mr-2 -mt-1">
                <X className="size-4" />
              </Button>
            </RDialog.Close>
          </div>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
          {footer ? <div className="safe-bottom flex flex-wrap justify-end gap-2 border-t border-white/[0.06] px-5 pt-3 sm:px-6 sm:pb-4">{footer}</div> : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Annuler",
  danger,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
}) {
  return (
    <RAlert.Root open={open} onOpenChange={onOpenChange}>
      <RAlert.Portal>
        <RAlert.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm data-[state=open]:animate-fade-in" />
        <RAlert.Content className="card silver-edge fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 bg-ink-850 p-6 focus:outline-none data-[state=open]:animate-fade-up">
          <RAlert.Title className="text-base font-semibold tracking-tight">{title}</RAlert.Title>
          <RAlert.Description className="mt-2 text-sm leading-relaxed text-fg-muted">{description}</RAlert.Description>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <RAlert.Cancel asChild>
              <Button variant="secondary">{cancelLabel}</Button>
            </RAlert.Cancel>
            <RAlert.Action asChild>
              <Button variant={danger ? "danger" : "primary"} onClick={onConfirm}>
                {confirmLabel}
              </Button>
            </RAlert.Action>
          </div>
        </RAlert.Content>
      </RAlert.Portal>
    </RAlert.Root>
  );
}

// ---------------------------------------------------------------------------
// Contrôles
// ---------------------------------------------------------------------------

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={label}
      className={clsx("inline-flex rounded-full border border-white/[0.08] bg-black/30 p-1", className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={clsx(
            "focus-ring flex-1 whitespace-nowrap rounded-full px-3 font-medium text-fg-muted transition-colors hover:text-fg data-[state=on]:bg-primary data-[state=on]:text-white",
            size === "sm" ? "h-7 text-xs" : "h-9 text-[13px]",
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  return (
    <div className={clsx("grid gap-2", disabled && "opacity-50")}>
      <div className="flex items-center justify-between text-xs">
        <span className="text-fg-muted">{label}</span>
        <span className="font-mono tabular-nums text-fg-subtle">{format ? format(value) : value}</span>
      </div>
      <RSlider.Root
        className="relative flex h-6 touch-none select-none items-center"
        min={min}
        max={max}
        step={step}
        value={[value]}
        disabled={disabled}
        onValueChange={(v) => onChange(v[0])}
      >
        <RSlider.Track className="relative h-1 grow rounded-full bg-white/10">
          <RSlider.Range className="absolute h-full rounded-full bg-white/50" />
        </RSlider.Track>
        <RSlider.Thumb aria-label={label} className="focus-ring block size-5 rounded-full border border-black/20 bg-white shadow-[0_2px_8px_rgba(0,0,0,0.5)]" />
      </RSlider.Root>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={clsx("flex cursor-pointer items-start justify-between gap-4 py-1", disabled && "cursor-not-allowed opacity-50")}>
      <span className="min-w-0">
        <span className="block text-sm text-fg">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs leading-relaxed text-fg-subtle">{hint}</span> : null}
      </span>
      <RSwitch.Root
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="focus-ring relative mt-0.5 h-6 w-10 shrink-0 rounded-full border border-white/10 bg-white/10 transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary"
      >
        <RSwitch.Thumb className="block size-[18px] translate-x-[2px] rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </RSwitch.Root>
    </label>
  );
}

export function Tip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Root delayDuration={250}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          sideOffset={6}
          className="z-[60] max-w-64 rounded-xl border border-white/10 bg-ink-750 px-3 py-2 text-xs leading-relaxed text-fg shadow-xl data-[state=delayed-open]:animate-fade-in"
        >
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Notice({
  tone = "neutral",
  icon,
  title,
  children,
  action,
  className,
}: {
  tone?: "neutral" | "warn" | "danger" | "ok";
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: "border-white/10 bg-white/[0.035] text-fg-muted",
    warn: "border-amber-200/15 bg-amber-200/[0.06] text-amber-50/90",
    danger: "border-red-300/20 bg-red-400/[0.07] text-red-50/90",
    ok: "border-emerald-200/15 bg-emerald-300/[0.06] text-emerald-50/90",
  } as const;
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={clsx("flex gap-3 rounded-2xl border px-4 py-3 text-sm", tones[tone], className)}>
      {icon ? <span className="mt-0.5 shrink-0 [&_svg]:size-4">{icon}</span> : null}
      <div className="min-w-0 flex-1 leading-relaxed">
        {title ? <p className="font-medium text-fg">{title}</p> : null}
        {children ? <div className={clsx(title && "mt-0.5", "text-[13px]")}>{children}</div> : null}
        {action ? <div className="mt-2.5 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
