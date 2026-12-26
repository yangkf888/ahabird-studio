import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

const buttonVariants = cva(
  "ui-button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border text-sm transition-[background-color,border-color,box-shadow,color,transform] disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: { primary: "", ghost: "", success: "", danger: "" },
      size: { sm: "h-9 px-3.5", md: "h-10 px-4", lg: "h-11 px-5", icon: "h-10 w-10 p-0" }
    },
    defaultVariants: { variant: "ghost", size: "md" }
  }
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: Props) {
  const resolvedVariant = variant ?? "ghost";
  const resolvedSize = size ?? "md";
  return (
    <button
      data-variant={resolvedVariant}
      data-size={resolvedSize}
      className={cn(buttonVariants({ variant: resolvedVariant, size: resolvedSize }), className)}
      {...props}
    />
  );
}
