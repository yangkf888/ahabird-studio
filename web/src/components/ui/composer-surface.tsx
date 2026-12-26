import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
import { ArrowUp, LoaderCircle } from "lucide-react";
import { cn } from "../../lib/cn";
import "./composer-surface.css";

export type ComposerDensity = "comfortable" | "compact";

type ComposerSurfaceProps = HTMLAttributes<HTMLElement> & {
  as?: "form" | "section";
  density?: ComposerDensity;
};

/** Shared visual shell for Agent messages and generation prompts. */
export function ComposerSurface({
  as: Element = "section",
  density = "comfortable",
  className,
  children,
  ...props
}: ComposerSurfaceProps) {
  return <Element {...props} data-density={density} className={cn("ui-composer-surface", className)}>{children}</Element>;
}

type ComposerSendButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  loading?: boolean;
  sharedVisual?: boolean;
  iconSize?: number;
  spinnerClassName?: string;
};

/** Shared send control for Agent messages and generation prompts. */
export function ComposerSendButton({
  loading = false,
  sharedVisual = true,
  iconSize = 20,
  spinnerClassName,
  className,
  disabled,
  type = "button",
  ...props
}: ComposerSendButtonProps) {
  return <button {...props} type={type} disabled={disabled || loading}
    className={cn(sharedVisual && "ui-composer-send", className)}>
    {loading ? <LoaderCircle size={iconSize} className={spinnerClassName} aria-hidden="true" />
      : <ArrowUp size={iconSize} aria-hidden="true" />}
  </button>;
}
