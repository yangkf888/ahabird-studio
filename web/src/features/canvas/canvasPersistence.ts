import { createEmptyCanvasSnapshot } from "./canvasState";
import { CANVAS_TEXT_BACKGROUNDS, type CanvasGroup, type CanvasSnapshot, type CanvasTextBackground } from "./types";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";
import type { CanvasDocumentOperations } from "./canvasDocumentOperations";
import type { V2CanvasSafeSnapshot } from "./v2-canvas-document-client";

const CANVAS_LOCAL_PREFIX = "ahabird.canvas.";
const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 };

export type CanvasRecoveryDraft = {
  title: string;
  snapshot: CanvasSnapshot;
  baseTitle: string;
  baseSnapshot: CanvasSnapshot;
  baseStateVersion?: number;
  // A departed request may still commit this snapshot. Keep its possible
  // baseline with the latest edit until a save or remote read confirms it.
  pendingSave?: { title: string; snapshot: CanvasSnapshot; confirmedStateVersion?: number };
  submissions?: CanvasRecoverySubmission[];
};
export type CanvasRecoverySubmission = {
  id: string;
  title: string;
  snapshot: CanvasSnapshot;
  expectedStateVersion?: number;
  confirmedStateVersion?: number;
  // Frozen wire intent for retrying this exact mutation after an unknown result.
  request?: CanvasRecoveryRequest;
};
export type CanvasRecoveryRequest = {
  title: string;
  operations?: CanvasDocumentOperations;
  snapshot?: V2CanvasSafeSnapshot;
};
export type CanvasRecoveryEntry = CanvasRecoveryDraft & { editorId: string; active: boolean; editedAt: number; requiresReview?: boolean };
export type CanvasRecoverySource = { editorId: string; raw: string; entry: CanvasRecoveryEntry };

const recoveryKey = (scope: string, documentId: string) => `${CANVAS_LOCAL_PREFIX}recovery.${JSON.stringify([scope, documentId])}`;
const editorKey = (scope: string, documentId: string, editorId: string) => `${CANVAS_LOCAL_PREFIX}recovery.v2.${JSON.stringify([scope, documentId, editorId])}`;
const resumeKey = (scope: string, documentId: string) => `${CANVAS_LOCAL_PREFIX}editor.${JSON.stringify([scope, documentId])}`;
const departureKey = (scope: string, documentId: string, editorId: string) => `${CANVAS_LOCAL_PREFIX}recovery.departed.${JSON.stringify([scope, documentId, editorId])}`;
const receiptKey = (scope: string, documentId: string, submissionId: string) => `${CANVAS_LOCAL_PREFIX}recovery.receipt.${JSON.stringify([scope, documentId, submissionId])}`;
const activeEditors = new Set<string>();
const validSnapshot = (value: unknown) => isRecord(value) && value.version === 1 && Array.isArray(value.nodes) && Array.isArray(value.edges);
const validVersion = (value: unknown) => value === undefined || Number.isSafeInteger(value) && Number(value) >= 0;
const validRequest = (value: unknown) => value === undefined || isRecord(value) && typeof value.title === "string" &&
  Object.keys(value).every(key => ["title", "operations", "snapshot"].includes(key)) &&
  !(value.operations !== undefined && value.snapshot !== undefined) &&
  (value.snapshot === undefined || validSnapshot(value.snapshot)) &&
  (value.operations === undefined || isRecord(value.operations) && value.operations.version === 1 && Array.isArray(value.operations.commands));

function readDraft(value: unknown): CanvasRecoveryDraft | null {
    if (!isRecord(value) || ![1, 2].includes(Number(value.version)) || typeof value.title !== "string" || typeof value.baseTitle !== "string" ||
      !validSnapshot(value.snapshot) || !validSnapshot(value.baseSnapshot) || !validVersion(value.baseStateVersion)) return null;
    if (value.pendingSave !== undefined && (!isRecord(value.pendingSave) || typeof value.pendingSave.title !== "string" ||
      !validSnapshot(value.pendingSave.snapshot) || !validVersion(value.pendingSave.confirmedStateVersion))) return null;
    if (value.submissions !== undefined && (!Array.isArray(value.submissions) || value.submissions.some(item => !isRecord(item) ||
      typeof item.id !== "string" || !item.id || typeof item.title !== "string" || !validSnapshot(item.snapshot) ||
      !validVersion(item.expectedStateVersion) || !validVersion(item.confirmedStateVersion) || !validRequest(item.request)))) return null;
    return { title: value.title, baseTitle: value.baseTitle, snapshot: normalizeCanvasSnapshot(value.snapshot), baseSnapshot: normalizeCanvasSnapshot(value.baseSnapshot),
      ...(value.baseStateVersion === undefined ? {} : { baseStateVersion: Number(value.baseStateVersion) }),
      ...(isRecord(value.pendingSave) ? { pendingSave: { title: value.pendingSave.title as string, snapshot: normalizeCanvasSnapshot(value.pendingSave.snapshot),
        ...(value.pendingSave.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: Number(value.pendingSave.confirmedStateVersion) }) } } : {}),
      ...(Array.isArray(value.submissions) ? { submissions: value.submissions.map(item => ({ id: item.id, title: item.title,
        snapshot: normalizeCanvasSnapshot(item.snapshot), ...(item.expectedStateVersion === undefined ? {} : { expectedStateVersion: item.expectedStateVersion }),
        ...(item.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: item.confirmedStateVersion }),
        ...(item.request === undefined ? {} : { request: item.request as CanvasRecoveryRequest }) })) } : {}) };
}

export function readCanvasRecoveryDrafts(scope: string, documentId: string): CanvasRecoveryEntry[] {
  return readCanvasRecoverySources(scope, documentId).map(source => source.entry);
}

/** Keep the exact storage bytes: normalizing a snapshot can add runtime metadata. */
export function readCanvasRecoverySources(scope: string, documentId: string): CanvasRecoverySource[] {
  if (typeof window === "undefined") return [];
  try {
    const entries: CanvasRecoverySource[] = [];
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith(`${CANVAS_LOCAL_PREFIX}recovery.v2.`)) continue;
      try {
      const identity: unknown = JSON.parse(key.slice(`${CANVAS_LOCAL_PREFIX}recovery.v2.`.length));
      if (!Array.isArray(identity) || identity[0] !== scope || identity[1] !== documentId || typeof identity[2] !== "string") continue;
      const entry = readRecoverySource(scope, documentId, identity[2]);
      if (entry) entries.push(entry);
      } catch { /* A damaged entry cannot hide another editor's valid copy. */ }
    }
    const legacy = readRecoverySource(scope, documentId, "legacy");
    if (legacy) entries.unshift(legacy);
    return entries.reverse().sort((left, right) => right.entry.editedAt - left.entry.editedAt);
  } catch { return []; }
}

function readRecoveryEntry(scope: string, documentId: string, editorId: string): CanvasRecoveryEntry | null {
  return readRecoverySource(scope, documentId, editorId)?.entry ?? null;
}

function readRecoverySource(scope: string, documentId: string, editorId: string): CanvasRecoverySource | null {
  if (typeof window === "undefined") return null;
  try {
    const legacy = editorId === "legacy";
    const key = legacy ? recoveryKey(scope, documentId) : editorKey(scope, documentId, editorId);
    const raw = window.localStorage.getItem(key);
    const value: unknown = JSON.parse(raw || "null");
    const draft = readDraft(value);
    if (!raw || !draft || !isRecord(value) || !legacy && value.version !== 2) return null;
    if (legacy) return { editorId, raw, entry: { ...draft, editorId, active: false, editedAt: 0 } };
    return { editorId, raw, entry: applyCanvasRecoveryReceipts(scope, documentId, { ...draft,
      editorId, active: value.active === true, editedAt: typeof value.editedAt === "number" ? value.editedAt : 0 }) };
  } catch { return null; }
}

/** Join only this draft's legacy receipts, including ACKs from an older tab. */
export function applyCanvasRecoveryReceipts<Draft extends CanvasRecoveryDraft>(scope: string, documentId: string, draft: Draft): Draft {
  if (typeof window === "undefined" || !draft.submissions) return draft;
  const submissions = draft.submissions.map(item => {
    try {
      const receipt: unknown = JSON.parse(window.localStorage.getItem(receiptKey(scope, documentId, item.id)) || "null");
      return isRecord(receipt) && receipt.expectedStateVersion === item.expectedStateVersion &&
        Number.isSafeInteger(receipt.confirmedStateVersion) && Number(receipt.confirmedStateVersion) >= 0
        ? { ...item, confirmedStateVersion: Math.max(item.confirmedStateVersion ?? 0, Number(receipt.confirmedStateVersion)) } : item;
    } catch { return item; }
  });
  return { ...draft, submissions, pendingSave: submissions[submissions.length - 1] };
}

export function readCanvasRecoveryDraft(scope: string, documentId: string, editorId?: string): CanvasRecoveryDraft | null {
  return editorId ? readRecoveryEntry(scope, documentId, editorId) : readCanvasRecoveryDrafts(scope, documentId)[0] ?? null;
}

export function writeCanvasRecoveryDraft(scope: string, documentId: string, draft: CanvasRecoveryDraft,
  editorId?: string, active = true, editedAt = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(editorId ? editorKey(scope, documentId, editorId) : recoveryKey(scope, documentId), JSON.stringify({
      version: editorId ? 2 : 1, ...(editorId ? { active, editedAt } : {}),
      title: draft.title, snapshot: getCanvasDocumentProjection(draft.snapshot).safeSnapshot,
      baseTitle: draft.baseTitle, baseSnapshot: getCanvasDocumentProjection(draft.baseSnapshot).safeSnapshot,
      ...(draft.baseStateVersion === undefined ? {} : { baseStateVersion: draft.baseStateVersion }),
      ...(draft.pendingSave ? { pendingSave: { title: draft.pendingSave.title, snapshot: getCanvasDocumentProjection(draft.pendingSave.snapshot).safeSnapshot,
        ...(draft.pendingSave.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: draft.pendingSave.confirmedStateVersion }) } } : {}),
      ...(draft.submissions ? { submissions: draft.submissions.map(item => ({ id: item.id, title: item.title,
        snapshot: getCanvasDocumentProjection(item.snapshot).safeSnapshot, ...(item.expectedStateVersion === undefined ? {} : { expectedStateVersion: item.expectedStateVersion }),
        ...(item.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: item.confirmedStateVersion }),
        ...(item.request === undefined ? {} : { request: item.request }) })) } : {}) }));
    return true;
  } catch { return false; }
}

export function removeCanvasRecoveryDraft(scope: string, documentId: string, editorId?: string): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.removeItem(editorId && editorId !== "legacy" ? editorKey(scope, documentId, editorId) : recoveryKey(scope, documentId)); }
  catch { /* Keep the recoverable copy if storage is unavailable. */ }
}

/** A synchronous exit receipt survives a refresh that interrupts the IDB close. */
export function hasCanvasRecoveryEditorDeparted(scope: string, documentId: string, editorId: string): boolean {
  if (typeof window === "undefined" || activeEditors.has(editorId)) return false;
  try { return window.localStorage.getItem(departureKey(scope, documentId, editorId)) === "1"; }
  catch { return false; }
}

export function removeCanvasRecoveryEditorDeparture(scope: string, documentId: string, editorId: string): void {
  try { window.localStorage.removeItem(departureKey(scope, documentId, editorId)); }
  catch { /* A stale exit receipt cannot recreate a removed recovery branch. */ }
}

export function reopenCanvasRecoveryEditor(scope: string, documentId: string, editorId: string): void {
  if (activeEditors.has(editorId)) return;
  activeEditors.add(editorId);
  removeCanvasRecoveryEditorDeparture(scope, documentId, editorId);
  const entry = readRecoveryEntry(scope, documentId, editorId);
  if (entry && !entry.active) writeCanvasRecoveryDraft(scope, documentId, entry, editorId, true, entry.editedAt);
}

export function openCanvasRecoveryEditor(scope: string, documentId: string) {
  const editorId = crypto.randomUUID();
  let preferredId: string | null = null;
  try {
    const previous = window.sessionStorage.getItem(resumeKey(scope, documentId));
    const entry = previous ? readRecoveryEntry(scope, documentId, previous) : null;
    if (previous && !activeEditors.has(previous) &&
      (entry && !entry.active || hasCanvasRecoveryEditorDeparted(scope, documentId, previous))) preferredId = previous;
    window.sessionStorage.setItem(resumeKey(scope, documentId), editorId);
  } catch { /* Draft discovery remains available without tab-local storage. */ }
  activeEditors.add(editorId);
  return { editorId, preferredId };
}

export function closeCanvasRecoveryEditor(scope: string, documentId: string, editorId: string, hasDurableDraft = false) {
  activeEditors.delete(editorId);
  const entry = readRecoveryEntry(scope, documentId, editorId);
  if (entry || hasDurableDraft) {
    try { window.localStorage.setItem(departureKey(scope, documentId, editorId), "1"); }
    catch { /* The durable close still runs when synchronous storage is unavailable. */ }
  }
  if (entry) writeCanvasRecoveryDraft(scope, documentId, entry, editorId, false, entry.editedAt);
}

// A late acknowledgment never rewrites another editor's snapshot. Editors
// join this immutable, request-specific receipt when reading their journal.
export function writeCanvasRecoveryReceipt(scope: string, documentId: string, submission: CanvasRecoverySubmission, version: number): boolean {
  try {
    if (window.localStorage.getItem(receiptKey(scope, documentId, submission.id))) return true;
    window.localStorage.setItem(receiptKey(scope, documentId, submission.id), JSON.stringify({
      ...(submission.expectedStateVersion === undefined ? {} : { expectedStateVersion: submission.expectedStateVersion }), confirmedStateVersion: version }));
    return true;
  } catch { return false; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readFiniteNumber(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeViewport(value: unknown) {
  if (!isRecord(value)) {
    return { ...DEFAULT_VIEWPORT };
  }

  const x = readFiniteNumber(value.x, DEFAULT_VIEWPORT.x);
  const y = readFiniteNumber(value.y, DEFAULT_VIEWPORT.y);
  const zoom = readFiniteNumber(value.zoom, DEFAULT_VIEWPORT.zoom);
  if (value.x === x && value.y === y && value.zoom === zoom) {
    return value as CanvasSnapshot["viewport"];
  }

  return { x, y, zoom };
}

function normalizeImportSource(value: unknown): CanvasSnapshot["importSource"] | undefined {
  if (!isRecord(value) || value.type !== "storyboard-chapter") {
    return undefined;
  }
  const seriesId = String(value.seriesId || "").trim();
  const chapterId = String(value.chapterId || "").trim();
  if (!seriesId || !chapterId) {
    return undefined;
  }
  if (value.seriesId === seriesId && value.chapterId === chapterId) {
    return value as CanvasSnapshot["importSource"];
  }
  return { type: "storyboard-chapter", seriesId, chapterId };
}

export function normalizeCanvasSnapshot(value: unknown): CanvasSnapshot {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    return createEmptyCanvasSnapshot();
  }

  const snapshot = value as Partial<CanvasSnapshot>;
  const sourceGroups = Array.isArray(snapshot.groups) ? snapshot.groups : [];
  let groupsChanged = false;
  const normalizedGroups = sourceGroups.map(group => {
    if (!isRecord(group) || group.background === undefined ||
      typeof group.background === "string" && CANVAS_TEXT_BACKGROUNDS.includes(group.background as CanvasTextBackground)) return group;
    const normalized = { ...group };
    delete normalized.background;
    groupsChanged = true;
    return normalized as CanvasGroup;
  });
  const groups = groupsChanged ? normalizedGroups : sourceGroups;
  const viewport = normalizeViewport(snapshot.viewport);
  const updatedAt = String(snapshot.updatedAt || "").trim() || createEmptyCanvasSnapshot().updatedAt;
  const importSource = normalizeImportSource(snapshot.importSource);
  if (
    snapshot.groups === groups &&
    snapshot.viewport === viewport &&
    snapshot.updatedAt === updatedAt &&
    snapshot.importSource === importSource
  ) {
    return snapshot as CanvasSnapshot;
  }

  return {
    version: 1,
    nodes: snapshot.nodes || [],
    edges: snapshot.edges || [],
    groups,
    ...(importSource ? { importSource } : {}),
    viewport,
    updatedAt
  };
}

export function readLocalCanvasSnapshot(key: string): CanvasSnapshot {
  if (typeof window === "undefined") {
    return createEmptyCanvasSnapshot();
  }

  try {
    const raw = window.localStorage.getItem(`${CANVAS_LOCAL_PREFIX}${key}`);
    if (!raw) {
      return createEmptyCanvasSnapshot();
    }

    return normalizeCanvasSnapshot(JSON.parse(raw));
  } catch {
    return createEmptyCanvasSnapshot();
  }
}

export function writeLocalCanvasSnapshot(key: string, snapshot: CanvasSnapshot): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    window.localStorage.setItem(`${CANVAS_LOCAL_PREFIX}${key}`, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}
