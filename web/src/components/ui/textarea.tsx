import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, Props>(function Textarea(
  { className, ...props },
  ref
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "ui-textarea min-h-28 w-full p-3 text-sm outline-none transition-[border-color,background-color,box-shadow,color] placeholder:text-[color:var(--text-placeholder)]",
        className
      )}
      {...props}
    />
  );
});
