import type { XYPosition } from "@xyflow/react";
import type { CanvasPromptComposerConfig } from "./components/CanvasPromptComposerAnchor";
import type { CanvasNodeKind, CanvasSnapshot } from "./types";
import type { CanvasCatalog } from "../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import { isCanvasInteractionOnlyChange } from "./canvasInteractionState";

export function getCanvasNodeBaseTitle(kind: CanvasNodeKind, catalog: CanvasCatalog = defaultCanvasCatalog) {
  return catalog.nodeKinds[kind].baseTitle;
}

export function getCanvasPromptComposerConfigs(
  catalog: CanvasCatalog = defaultCanvasCatalog
): Partial<Record<CanvasNodeKind, CanvasPromptComposerConfig>> {
  return {
    text: {
    ...catalog.promptConfigs.text,
    templates: []
  },
  image: {
    ...catalog.promptConfigs.image,
    variant: "image",
    templates: []
  },
  video: {
    ...catalog.promptConfigs.video,
    templates: []
  },
  audio: {
    ...catalog.promptConfigs.audio,
    templates: []
  },
  generation: {
    ...catalog.promptConfigs.generation,
    templates: []
  }
  };
}

export function getDefaultNodePosition(snapshot: CanvasSnapshot): XYPosition {
  const offset = snapshot.nodes.length * 36;
  return { x: 180 + offset, y: 160 + offset };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getNextCanvasNodeTitle(
  snapshot: CanvasSnapshot,
  kind: CanvasNodeKind,
  catalog: CanvasCatalog = defaultCanvasCatalog
) {
  const baseTitle = getCanvasNodeBaseTitle(kind, catalog);
  const numberedTitlePattern = new RegExp(`^${escapeRegExp(baseTitle)}\\s*(\\d+)$`);
  let highestIndex = 0;

  for (const node of snapshot.nodes) {
    if (node.data.kind !== kind) {
      continue;
    }

    const title = String(node.data.title || "").trim();
    if (title === baseTitle) {
      highestIndex = Math.max(highestIndex, 1);
      continue;
    }

    const match = title.match(numberedTitlePattern);
    if (match) {
      highestIndex = Math.max(highestIndex, Number(match[1]) || 0);
    }
  }

  return `${baseTitle}${highestIndex + 1}`;
}

export function isCanvasShortcutTextTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

export function shouldRecordCanvasHistory(previous: CanvasSnapshot, next: CanvasSnapshot) {
  if (isCanvasInteractionOnlyChange(previous, next)) return false;
  const stripHistoryTransientFields = (key: string, value: unknown) =>
    key === "updatedAt" || key === "selected" || key === "dragging" ? undefined : value;
  const sameValue = (left: unknown, right: unknown) => left === right ||
    JSON.stringify(left, stripHistoryTransientFields) === JSON.stringify(right, stripHistoryTransientFields);
  const sameRecords = (left: unknown[] | undefined, right: unknown[] | undefined) => left === right ||
    Boolean(left && right && left.length === right.length && left.every((record, index) => sameValue(record, right[index])));
  // Immutable document updates share unchanged records. Only inspect records that
  // changed, so typing in one card never serializes every other card's manuscript.
  return !sameRecords(previous.nodes, next.nodes) || !sameRecords(previous.edges, next.edges) ||
    !sameRecords(previous.groups, next.groups) ||
    !sameValue({ ...previous, nodes: undefined, edges: undefined, groups: undefined },
      { ...next, nodes: undefined, edges: undefined, groups: undefined });
}
