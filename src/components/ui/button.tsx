"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg" | "icon" | "icon-sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** Si renseigné, le bouton reste focalisable et explique pourquoi l'action est indisponible. */
  disabledReason?: string | null;
  icon?: ReactNode;
}

const base =
  "focus-ring relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-[background-color,border-color,color,transform,opacity,box-shadow,filter] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-[linear-gradient(180deg,#5ef2d4,#2fd6b3)] text-primary-fg font-semibold glow hover:brightness-110",
  secondary: "border border-white/10 bg-white/[0.05] text-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] hover:bg-white/[0.09] hover:border-white/20",
  outline: "border border-primary/60 text-primary hover:bg-primary/10",
  ghost: "text-fg-muted hover:bg-white/[0.06] hover:text-fg",
  danger: "border border-red-300/20 bg-red-400/10 text-red-100 hover:bg-red-400/20",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-[14.5px]",
  icon: "h-10 w-10",
  "icon-sm": "h-9 w-9",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, disabledReason, icon, className, children, onClick, type = "button", ...rest },
  ref,
) {
  const unavailable = !!disabledReason;
  return (
    <button
      ref={ref}
      type={type}
      className={clsx(base, variants[variant], sizes[size], unavailable && "cursor-not-allowed opacity-55 active:scale-100", className)}
      aria-disabled={unavailable || loading || undefined}
      aria-busy={loading || undefined}
      title={disabledReason ?? rest.title}
      onClick={(e) => {
        if (unavailable) {
          e.preventDefault();
          toast.message("Action indisponible", { description: disabledReason });
          return;
        }
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});
