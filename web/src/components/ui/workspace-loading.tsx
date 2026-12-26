import { BookOpenText, Clapperboard, PanelsTopLeft } from "lucide-react";
import "./workspace-loading.css";

export type WorkspaceLoadingKind = "canvas" | "novel" | "comic";

const workspaceLoadingContent = {
  canvas: { icon: PanelsTopLeft, title: "正在打开画布…" },
  novel: { icon: BookOpenText, title: "正在打开小说…" },
  comic: { icon: Clapperboard, title: "正在打开漫剧…" }
} satisfies Record<WorkspaceLoadingKind, { icon: typeof PanelsTopLeft; title: string }>;

export function WorkspaceLoading({ kind = "canvas", label, layout = "page" }: {
  kind?: WorkspaceLoadingKind;
  label?: string;
  layout?: "page" | "panel" | "stage";
}) {
  const { icon: Icon, title } = workspaceLoadingContent[kind];
  const message = label ?? title;

  return (
    <div className={`workspace-loading workspace-loading--${layout}`} role="status" aria-live="polite" aria-label={message}>
      <div className="workspace-loading__cards" aria-hidden="true">
        <span className="workspace-loading__card workspace-loading__card--back" />
        <span className="workspace-loading__card workspace-loading__card--middle" />
        <span className="workspace-loading__card workspace-loading__card--front"><Icon size={24} strokeWidth={1.5} /></span>
      </div>
      <p className="workspace-loading__label">{message}</p>
      <span className="workspace-loading__track" aria-hidden="true"><span /></span>
    </div>
  );
}
