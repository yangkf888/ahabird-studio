import { AudioLines, ChevronRight, Clapperboard, FileText, Image, Upload, Video, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { XYPosition } from "@xyflow/react";
import type { CanvasNodeKind } from "../types";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

function useMenuDismiss(onClose?: () => void, focusKey?: boolean, fitPosition?: XYPosition) {
  const root = useRef<HTMLDivElement>(null);
  const fitX = fitPosition?.x, fitY = fitPosition?.y;
  useLayoutEffect(() => {
    if (fitX === undefined || fitY === undefined) return;
    const menu = root.current, parent = menu?.parentElement;
    if (!menu || !parent) return;
    const fit = () => {
      const bounds = parent.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const padding = 8, height = Math.max(0, bounds.height - padding * 2);
      menu.style.maxHeight = `${height}px`;
      menu.style.maxWidth = `${Math.max(0, bounds.width - padding * 2)}px`;
      const measured = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(padding, Math.min(fitX, bounds.width - measured.width - padding))}px`;
      menu.style.top = `${Math.max(padding, Math.min(fitY, bounds.height - Math.min(measured.height, height) - padding))}px`;
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(parent);
    observer?.observe(menu);
    window.addEventListener("resize", fit);
    return () => { observer?.disconnect(); window.removeEventListener("resize", fit); };
  }, [fitX, fitY]);
  useEffect(() => {
    const previous = document.activeElement;
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    root.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [focusKey]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) onClose?.();
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [onClose]);
  return root;
}

function navigateMenu(event: KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
    : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

type CanvasContextNodeMenuItem = {
  action: "node";
  icon: LucideIcon;
  kind: CanvasNodeKind;
};

type CanvasContextUploadMenuItem = {
  action: "upload";
  icon: LucideIcon;
};

type CanvasContextMenuItem = CanvasContextNodeMenuItem | CanvasContextUploadMenuItem;

const contextMenuItems: CanvasContextMenuItem[] = [
  { action: "node", kind: "text", icon: FileText },
  { action: "node", kind: "image", icon: Image },
  { action: "node", kind: "video", icon: Video },
  { action: "node", kind: "audio", icon: AudioLines },
  { action: "node", kind: "director", icon: Clapperboard },
  { action: "upload", icon: Upload }
];

export interface CanvasContextMenuProps {
  position: XYPosition;
  onAddNode: (kind: CanvasNodeKind) => void;
  onUpload: () => void;
  onClose?: () => void;
}

export function CanvasAddNodeMenu({ position, onAddNode, onUpload, onClose }: CanvasContextMenuProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.contextMenu;
  const root = useMenuDismiss(onClose);
  return (
    <div
      ref={root}
      role="menu"
      aria-label="画布添加节点菜单"
      className="canvas-context-menu"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose?.(); } else navigateMenu(event); }}
    >
      <div className="canvas-context-menu__title">{copy.title}</div>
      <div className="canvas-context-menu__list">
        {contextMenuItems.map((item) => {
          const Icon = item.icon;
          const label = item.action === "node" ? catalog.nodeKinds[item.kind].label : copy.upload;

          return (
            <button
              key={item.action === "node" ? item.kind : item.action}
              type="button"
              role="menuitem"
              className="canvas-context-menu__item"
              onClick={() => {
                if (item.action === "node") {
                  onAddNode(item.kind);
                  return;
                }
                onUpload();
              }}
            >
              <span className="canvas-context-menu__icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CanvasContextMenu({ position, onAddNode, onUpload, onClose, canPaste, canUndo, canRedo,
  onPaste, onUndo, onRedo, onArrange }: CanvasContextMenuProps & {
  canPaste: boolean; canUndo: boolean; canRedo: boolean;
  onPaste: () => void; onUndo: () => void; onRedo: () => void; onArrange: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const root = useMenuDismiss(onClose, adding);
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.contextMenu;
  const modifier = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  return <div ref={root} role="menu" aria-label={copy.ariaLabel} className="canvas-context-menu canvas-context-menu--actions"
    style={{ left: position.x, top: position.y }} onContextMenu={event => event.preventDefault()}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => {
      if (event.key === "Escape") { event.stopPropagation(); if (adding) setAdding(false); else onClose?.(); }
      navigateMenu(event);
    }}>
    {adding ? <>
      <button type="button" role="menuitem" className="canvas-context-menu__action" onClick={() => setAdding(false)}>返回</button>
      <div className="canvas-context-menu__list">{contextMenuItems.filter(item => item.action === "node").map(item => {
        if (item.action !== "node") return null;
        const Icon = item.icon;
        return <button type="button" role="menuitem" key={item.kind} className="canvas-context-menu__item" onClick={() => onAddNode(item.kind)}>
          <span className="canvas-context-menu__icon"><Icon size={16} /></span>
          <span>{catalog.nodeKinds[item.kind].label}</span>
        </button>;
      })}</div>
    </> : <>
      <button type="button" role="menuitem" className="canvas-context-menu__action" onClick={onUpload}>上传</button>
      <button type="button" role="menuitem" className="canvas-context-menu__action" aria-haspopup="menu" aria-expanded={adding}
        onClick={() => setAdding(true)}><span>添加节点</span><ChevronRight size={16} aria-hidden="true" /></button>
      <button type="button" role="menuitem" className="canvas-context-menu__action" disabled={!canPaste} onClick={onPaste}>
        <span>粘贴</span><kbd>{modifier}V</kbd></button>
      <button type="button" role="menuitem" className="canvas-context-menu__action" disabled={!canUndo} onClick={onUndo}>
        <span>撤销</span><kbd>{modifier}Z</kbd></button>
      <button type="button" role="menuitem" className="canvas-context-menu__action" disabled={!canRedo} onClick={onRedo}>
        <span>重做</span><kbd>Shift+{modifier}Z</kbd></button>
      <button type="button" role="menuitem" className="canvas-context-menu__action"
        onClick={() => { onArrange(); onClose?.(); }}>{catalog.viewport.arrange}</button>
    </>}
  </div>;
}

export interface CanvasNodeContextMenuProps {
  position: XYPosition;
  title: string;
  selectedCount: number;
  canEdit: boolean;
  canPaste: boolean;
  onCopy: () => void;
  onDuplicate: () => void;
  onPaste: () => void;
  onDelete: () => void;
  onClose: () => void;
  onPreview?: () => void;
  onDownload?: () => void;
  downloading?: boolean;
  onCopyText?: () => void;
  onRename?: () => void;
  onReplace?: () => void;
  onAddSubject?: () => void;
  onCreateGroup?: () => void;
  onBatchDownload?: () => void;
}

type NodeMenuAction = { label: string; command?: () => void; disabled?: boolean; shortcut?: string; danger?: boolean };

export function CanvasNodeContextMenu(props: CanvasNodeContextMenuProps) {
  const { position, title, selectedCount, canEdit, canPaste, onCopy, onDuplicate, onPaste, onDelete,
    onClose, onPreview, onDownload, downloading, onCopyText, onRename, onReplace, onAddSubject,
    onCreateGroup, onBatchDownload } = props;
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.contextMenu.node;
  const root = useMenuDismiss(onClose, undefined, position);
  const modifier = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";
  const run = (command: () => void) => { command(); onClose(); };
  const groups: NodeMenuAction[][] = [
    [
      { label: copy.preview, command: onPreview },
      { label: downloading ? copy.downloading : copy.download, command: onDownload, disabled: downloading },
      { label: copy.replace, command: onReplace },
      { label: copy.addSubject, command: onAddSubject },
      { label: copy.copyText, command: onCopyText }
    ],
    [
      { label: copy.rename, command: onRename, disabled: !canEdit },
      { label: selectedCount > 1 ? copy.copySelection : copy.copy, command: onCopy, disabled: !canEdit, shortcut: `${modifier}C` },
      { label: selectedCount > 1 ? copy.duplicateSelection : copy.duplicate, command: onDuplicate, disabled: !canEdit },
      { label: copy.paste, command: onPaste, disabled: !canPaste, shortcut: `${modifier}V` },
      { label: selectedCount > 1 ? copy.deleteSelection : copy.delete, command: onDelete, disabled: !canEdit, shortcut: "⌫", danger: true }
    ],
    [
      { label: catalog.selection.createGroup, command: onCreateGroup },
      { label: downloading ? catalog.selection.batchDownloading : catalog.selection.batchDownload, command: onBatchDownload, disabled: downloading }
    ]
  ];
  return <div ref={root} role="menu" aria-label={copy.ariaLabel} className="canvas-context-menu canvas-context-menu--actions canvas-context-menu--node"
    style={{ left: position.x, top: position.y }} onContextMenu={event => event.preventDefault()}
    onPointerDown={event => event.stopPropagation()} onKeyDown={event => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && (key === "c" || key === "v")) {
        event.preventDefault();
        if (key === "c" && canEdit) run(onCopy);
        if (key === "v" && canPaste) run(onPaste);
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault(); if (canEdit) run(onDelete); return;
      }
      navigateMenu(event);
    }}>
    <div className="canvas-context-menu__title" title={selectedCount > 1 ? undefined : title}>{selectedCount > 1 ? copy.selectedNodes(selectedCount) : title}</div>
    {groups.map((actions, index) => actions.some(action => action.command) ? <div className="canvas-context-menu__section" key={index}>
      {actions.filter(action => action.command).map(action => <button key={action.label} type="button" role="menuitem"
        className={`canvas-context-menu__action${action.danger ? " canvas-context-menu__action--danger" : ""}`} disabled={action.disabled}
        onClick={() => action.command && run(action.command)}><span>{action.label}</span>{action.shortcut ? <kbd>{action.shortcut}</kbd> : null}</button>)}
    </div> : null)}
  </div>;
}
