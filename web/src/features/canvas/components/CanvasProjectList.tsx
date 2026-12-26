import { Pencil, Trash2 } from "lucide-react";
import type { CanvasDocumentRecord } from "../types";
import type { CanvasCatalog } from "../../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export type CanvasProjectListState = "idle" | "loading" | "loaded" | "error";

export interface CanvasProjectListProps {
  activeProjectId: string | null;
  state: CanvasProjectListState;
  items: CanvasDocumentRecord[];
  onRefresh: () => void | Promise<unknown>;
  onOpenProject: (project: CanvasDocumentRecord) => void;
  onRenameProject: (project: CanvasDocumentRecord) => void;
  onDeleteProject: (project: CanvasDocumentRecord) => void;
}

export interface CanvasProjectDeleteDialogProps {
  project: CanvasDocumentRecord;
  onCancel: () => void;
  onConfirm: () => void;
}

function getProjectTitle(project: CanvasDocumentRecord, catalog: CanvasCatalog) {
  return project.title || catalog.workspace.untitled;
}

function formatProjectUpdatedAt(value: string | null, catalog: CanvasCatalog) {
  if (!value) {
    return catalog.projects.noUpdate;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return catalog.projects.noUpdate;
  }
  return date.toLocaleString(catalog.dateLocale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function CanvasProjectList({
  activeProjectId,
  state,
  items,
  onRefresh,
  onOpenProject,
  onRenameProject,
  onDeleteProject
}: CanvasProjectListProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.projects;
  return (
    <aside className="canvas-project-list" aria-label={copy.ariaLabel}>
      <div className="canvas-project-list__header">
        <div>
          <span>{copy.eyebrow}</span>
          <strong>{copy.title}</strong>
        </div>
        <button
          type="button"
          className="canvas-project-list__refresh"
          onClick={() => {
            void onRefresh();
          }}
        >
          {copy.refresh}
        </button>
      </div>
      {state === "loading" ? (
        <p className="canvas-project-list__empty">{copy.loading}</p>
      ) : null}
      {state === "error" ? (
        <p className="canvas-project-list__empty">{copy.error}</p>
      ) : null}
      {state === "loaded" && items.length === 0 ? (
        <p className="canvas-project-list__empty">{copy.empty}</p>
      ) : null}
      {items.length > 0 ? (
        <div className="canvas-project-list__items">
          {items.map((project) => {
            const title = getProjectTitle(project, catalog);
            return (
              <div
                key={project.id}
                className={[
                  "canvas-project-list__item",
                  project.id === activeProjectId ? "canvas-project-list__item--active" : ""
                ].filter(Boolean).join(" ")}
              >
                <button
                  type="button"
                  className="canvas-project-list__item-main"
                  aria-label={copy.open(title)}
                  onClick={() => onOpenProject(project)}
                >
                  <span>{title}</span>
                  <small>{formatProjectUpdatedAt(project.updatedAt, catalog)}</small>
                </button>
                <span className="canvas-project-list__item-actions" aria-label={copy.actions(title)}>
                  <button
                    type="button"
                    className="canvas-project-list__item-action"
                    aria-label={copy.rename(title)}
                    data-canvas-tooltip={copy.renameShort}
                    data-canvas-tooltip-placement="left"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRenameProject(project);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="canvas-project-list__item-action canvas-project-list__item-action--danger"
                    aria-label={copy.delete(title)}
                    data-canvas-tooltip={copy.deleteShort}
                    data-canvas-tooltip-placement="left"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeleteProject(project);
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </aside>
  );
}

export function CanvasProjectDeleteDialog({
  project,
  onCancel,
  onConfirm
}: CanvasProjectDeleteDialogProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.projects;
  const title = getProjectTitle(project, catalog);

  return (
    <div className="canvas-project-delete-dialog nodrag nopan" role="dialog" aria-label={copy.deleteDialogTitle} aria-modal="true">
      <div className="canvas-project-delete-dialog__header">{copy.deleteDialogTitle}</div>
      <p>{copy.deleteDescription(title)}</p>
      <div className="canvas-project-delete-dialog__actions">
        <button type="button" className="canvas-group-name-dialog__button" onClick={onCancel}>
          {copy.cancel}
        </button>
        <button
          type="button"
          className="canvas-group-name-dialog__button canvas-group-name-dialog__button--danger"
          onClick={onConfirm}
        >
          {copy.confirmDelete}
        </button>
      </div>
    </div>
  );
}
