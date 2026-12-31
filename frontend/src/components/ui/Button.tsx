"use client";

import React from "react";

export type ButtonVariant = "primary" | "secondary" | "amber" | "danger" | "ghost";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-navy-700 text-white hover:bg-navy focus-visible:ring-navy-700",
  secondary:
    "bg-surface text-ink border border-border hover:bg-bg focus-visible:ring-navy-700",
  amber:
    "bg-surface text-amber-hover border border-amber hover:bg-amber-soft focus-visible:ring-navy-700",
  danger:
    "bg-danger text-white hover:bg-danger-hover focus-visible:ring-navy-700",
  ghost:
    "bg-transparent text-ink hover:bg-bg focus-visible:ring-navy-700",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = "primary", fullWidth = false, className = "", type = "button", ...props },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={[
          "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-control px-5 py-2.5 text-base font-semibold transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
          "disabled:cursor-not-allowed disabled:opacity-60",
          fullWidth ? "w-full" : "",
          VARIANT_CLASSES[variant],
          className,
        ].join(" ")}
        {...props}
      />
    );
  }
);
