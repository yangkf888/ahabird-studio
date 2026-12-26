import { FilePlus2, FolderOpen, Pencil, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CanvasDocumentSaveState } from "../hooks/useCanvasDocument";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export interface CanvasTopBarProps {
  title: string;
  saveState?: CanvasDocumentSaveState;
  saveReceipt?: number;
  localSaveState?: "pending" | "saved" | "error";
  errorCode?: string;
  cloudSyncEnabled?: boolean;
  canSave?: boolean;
  projectListOpen?: boolean;
  onTitleCommit?: (title: string) => void;
  onToggleProjectList?: () => void;
  onNewProject?: () => void;
}

export function CanvasTopBar({
  title,
  canSave = true,
  projectListOpen = false,
  onTitleCommit,
  onToggleProjectList,
  onNewProject
}: CanvasTopBarProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.topBar;
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingTitle) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingTitle]);

  const commitTitle = () => {
    const nextTitle = draftTitle.trim() || catalog.workspace.untitled;
    setEditingTitle(false);
    if (nextTitle !== title) {
      onTitleCommit?.(nextTitle);
    }
  };

  const cancelTitleEdit = () => {
    setDraftTitle(title);
    setEditingTitle(false);
  };

  return (
    <header className="canvas-topbar">
      <div className="canvas-topbar__controls">
        <div className="canvas-topbar__brand">
          <span className="canvas-topbar__mark" aria-hidden="true">
            <Sparkles size={14} />
          </span>
          <strong>AhaBird Canvas</strong>
          <span className="canvas-topbar__divider" aria-hidden="true" />
          {editingTitle ? (
            <input
              ref={inputRef}
              className="canvas-topbar__title-input"
              aria-label={copy.projectName}
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  commitTitle();
                }
                if (event.key === "Escape") {
                  cancelTitleEdit();
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="canvas-topbar__title-button"
              disabled={!canSave}
              aria-label={copy.renameProject}
              data-canvas-tooltip={copy.renameProject}
              data-canvas-tooltip-placement="bottom"
              onClick={() => {
                setDraftTitle(title);
                setEditingTitle(true);
              }}
            >
              <span>{title}</span>
              <Pencil size={13} />
            </button>
          )}
        </div>
        <div className="canvas-topbar__actions">
          <button
            type="button"
            className="canvas-icon-button"
            aria-label={copy.openProject}
            data-canvas-tooltip={copy.openProject}
            data-canvas-tooltip-placement="bottom"
            aria-pressed={projectListOpen}
            onClick={onToggleProjectList}
          >
            <FolderOpen size={16} />
          </button>
          <button
            type="button"
            className="canvas-icon-button canvas-icon-button--wide canvas-topbar__new"
            aria-label={copy.newProject}
            data-canvas-tooltip={copy.newProject}
            data-canvas-tooltip-placement="bottom"
            onClick={onNewProject}
          >
            <FilePlus2 size={16} />
            <span>{copy.newProject}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
