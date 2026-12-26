import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type Props = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: Props) {
  return (
    <input
      className={cn(
        "ui-input h-10 w-full px-3 text-sm outline-none transition-[border-color,background-color,box-shadow,color] placeholder:text-[color:var(--text-placeholder)]",
        className
      )}
      {...props}
    />
  );
}
