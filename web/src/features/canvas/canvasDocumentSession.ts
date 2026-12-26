type SetStateAction<T> = T | ((current: T) => T);
type Dispatch<T> = (value: T) => void;
import { createEmptyCanvasSnapshot } from "./canvasState";
import {
  normalizeCanvasSnapshot, readLocalCanvasSnapshot, writeLocalCanvasSnapshot,
  openCanvasRecoveryEditor,
  type CanvasRecoveryDraft, type CanvasRecoveryEntry, type CanvasRecoverySubmission
} from "./canvasPersistence";
import { createCanvasSaveQueue, type CanvasSaveQueue } from "./canvasSaveQueue";
import type { CanvasDocumentRecord, CanvasSnapshot } from "./types";
import { isCanvasContentRejection, type BoundV2CanvasDocumentAdapter } from "./v2-canvas-document-adapter";
import { canvasDocumentContentEqual, canvasDocumentPayload, getCanvasDocumentProjection } from "./canvasDocumentProjection";
import { mergeCanvasAgentSnapshot } from "./canvasAgentMerge";
import { getCanvasSessionRecovery, type CanvasSessionRecovery } from "./canvasSessionRecovery";
import { applyCanvasDocumentOperations, buildCanvasDocumentOperations, combineCanvasDocumentChanges, createCanvasDocumentTransition,
  type CanvasDocumentChangeSet, type CanvasDocumentOperations, type CanvasDocumentTransition, type ResolvedCanvasDocumentChangeSet } from "./canvasDocumentOperations";
import { readCanvasEditorViewport, writeCanvasEditorViewport } from "./canvasEditorViewState";
import { isCanvasInteractionOnlyChange, isCanvasLayoutOnlyChange } from "./canvasInteractionState";
import { CANVAS_NODE_LIMIT } from "./canvasCapacity";
import { hasRecoverableCanvasDraft } from "./canvasRecoveryCompletion";
import { canvasPromptSemanticsEqual, rebaseCanvasPromptMentions } from "./canvasMentionReferences";

export type CanvasDocumentSaveState = "idle" | "loading" | "saving" | "saved" | "error";
export type UseCanvasDocumentOptions = {
  adapter?: BoundV2CanvasDocumentAdapter | null;
  documentId?: string | null;
  onDocumentReady?: (documentId: string) => void;
  // Remote callers supply a stable account + workspace identity, never a token.
  localKey?: string;
  initialTitle?: string;
  saveDelayMs?: number;
  layoutSaveDelayMs?: number;
  externalRevision?: number;
  recovery?: CanvasSessionRecovery;
};
export type UseCanvasDocumentResult = {
  documentId: string | null;
  loadedDocumentId: string | null;
  title: string;
  snapshot: CanvasSnapshot;
  saveState: CanvasDocumentSaveState;
  autoRetryPending: boolean;
  localSaveState: "pending" | "saved" | "error";
  saveReceipt: number;
  error: string;
  errorCode: string;
  unavailableNodeId?: string;
  canSave: boolean;
  hasRecoverableDraft: boolean;
  recoverableDrafts: { id: string; title: string; editedAt: number; nodeCount: number; preview: string }[];
  setTitle: Dispatch<SetStateAction<string>>;
  setSnapshot: Dispatch<SetStateAction<CanvasSnapshot>>;
  commitSnapshot: (value: SetStateAction<CanvasSnapshot>, changes: CanvasDocumentChangeSet) => void;
  dispatchOperations: (operations: CanvasDocumentOperations, changes?: CanvasDocumentChangeSet) => void;
  createNewDocument: (options?: { deletedDocumentId: string }) => Promise<boolean>;
  renameDocument: (title: string) => Promise<boolean>;
  saveNow: () => Promise<boolean>;
  saveLatest: (stillNeeded?: () => boolean) => Promise<boolean>;
  reloadDocument: () => Promise<boolean>;
  recoverDraft: (id?: string) => void;
  discardDraft: (id?: string) => void;
};

type RequestIdentity = { adapter: BoundV2CanvasDocumentAdapter | null; localKey: string; requestedId: string; initialTitle: string };
type DocumentSession = {
  identity: RequestIdentity;
  recovery: CanvasSessionRecovery;
  localWrite?: Promise<void>;
  localPending: number;
  localLayoutBuffered: boolean;
  localError?: unknown;
  onLocalChange: (session: DocumentSession) => void;
  id: string | null;
  loaded: boolean;
  title: string;
  snapshot: CanvasSnapshot;
  baseTitle: string;
  baseSnapshot: CanvasSnapshot;
  // Saving advances the server baseline, but must not make newer edits lose
  // priority when an older recovery copy is restored later in this branch.
  recoveryBaseline: { title: string; snapshot: CanvasSnapshot } | null;
  version?: number;
  persistedPayload: string | null;
  submissions: CanvasRecoverySubmission[];
  editorId: string;
  editorDocumentId: string | null;
  preferredId: string | null;
  stopped: boolean;
  pageDeparted: boolean;
  storedDraft: CanvasRecoveryDraft | null;
  queue: CanvasSaveQueue;
  // An earlier editor's unmerged copy remains available independently from
  // this editor's current cloud-based branch. It must never freeze that branch.
  pendingDraft: CanvasRecoveryEntry | null;
  refreshing: boolean;
  refreshFailed?: boolean;
  externalSeen: string;
  changes: { sequence: number; baseline: number | null; coverageStart: number;
    events: Array<{ sequence: number; changes: ResolvedCanvasDocumentChangeSet }> };
  transition?: CanvasDocumentTransition;
};
const emptyChanges = () => ({ sequence: 0, baseline: null as number | null, coverageStart: 0,
  events: [] as Array<{ sequence: number; changes: ResolvedCanvasDocumentChangeSet }> });
// Viewport and measured DOM dimensions are presentation caches. They accompany
// real saves but cannot create writes, recovery prompts or local merge intent.
const contentSnapshot = (snapshot: CanvasSnapshot) => getCanvasDocumentProjection(snapshot).contentSnapshot;
const payloadFor = canvasDocumentPayload;
const errorCodeFor = (cause: unknown): string => cause && typeof cause === "object" && "code" in cause && typeof cause.code === "string" ? cause.code : "";
const mayStillCommit = (submission: CanvasRecoverySubmission, version?: number) => submission.confirmedStateVersion !== undefined
  ? version === undefined || submission.confirmedStateVersion > version
  : submission.expectedStateVersion === undefined || version === undefined || submission.expectedStateVersion >= version;
const isDirty = (session: DocumentSession) => session.loaded && (session.persistedPayload === null ||
  session.baseTitle !== session.title || !canvasDocumentContentEqual(session.baseSnapshot, session.snapshot) ||
  session.submissions.some(item => mayStillCommit(item, session.version) &&
    (item.title !== session.title || !canvasDocumentContentEqual(item.snapshot, session.snapshot))));
const submissionsFor = (draft: CanvasRecoveryDraft): CanvasRecoverySubmission[] => draft.submissions ?? (draft.pendingSave
  ? [{ id: "legacy", ...draft.pendingSave }] : []);
const draftFor = (session: DocumentSession): CanvasRecoveryDraft => ({ title: session.title, snapshot: session.snapshot,
  baseTitle: session.baseTitle, baseSnapshot: session.baseSnapshot, baseStateVersion: session.version, submissions: session.submissions,
  ...(session.submissions.length ? { pendingSave: session.submissions[session.submissions.length - 1] } : {}) });
const confirmedSubmissionFor = (submissions: CanvasRecoverySubmission[], remotePayload: string, remoteVersion?: number, baseVersion?: number) => {
  let selected: CanvasRecoverySubmission | null = null;
  for (const item of submissions) {
    const wasConfirmed = item.confirmedStateVersion !== undefined;
    if (baseVersion !== undefined && (item.expectedStateVersion !== undefined && item.expectedStateVersion < baseVersion ||
      wasConfirmed && item.confirmedStateVersion! <= baseVersion)) continue;
    const exactRead = payloadFor(item.title, item.snapshot) === remotePayload;
    if (exactRead && (item.expectedStateVersion === undefined ||
      remoteVersion !== undefined && remoteVersion > item.expectedStateVersion)) item.confirmedStateVersion = remoteVersion;
    if (item.confirmedStateVersion !== undefined && remoteVersion !== undefined && remoteVersion >= item.confirmedStateVersion &&
      (baseVersion === undefined ? exactRead && !wasConfirmed : item.confirmedStateVersion > baseVersion) &&
      (!selected || item.confirmedStateVersion >= selected.confirmedStateVersion!)) selected = item;
    else if (!wasConfirmed && exactRead && item.expectedStateVersion === undefined) selected = item;
  }
  return selected;
};
const removedAdditions = <T extends { id: string }>(candidate: T[], base: T[], local: T[]) => {
  const prior = new Set(base.map(item => item.id)), latest = new Set(local.map(item => item.id));
  return candidate.filter(item => !prior.has(item.id) && !latest.has(item.id));
};
function revertedFields<Value>(candidate: Value, base: Value, local: Value, remote: Value): Value {
  const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
  if (record(candidate) && record(base) && record(local) && record(remote)) return Object.fromEntries(Object.keys(local).map(key => [key,
    Object.hasOwn(candidate, key) && Object.hasOwn(base, key) && Object.hasOwn(remote, key)
      ? revertedFields(candidate[key], base[key], local[key], remote[key]) : local[key]])) as Value;
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
  return same(local, base) && !same(candidate, base) && same(remote, candidate) ? candidate : local;
}
function legacyRevertedRecords<Value extends { id: string }>(candidate: Value[], base: Value[], local: Value[], remote: Value[]) {
  const c = new Map(candidate.map(item => [item.id, item])), b = new Map(base.map(item => [item.id, item])), r = new Map(remote.map(item => [item.id, item]));
  return local.map(item => c.has(item.id) && b.has(item.id) && r.has(item.id)
    ? revertedFields(c.get(item.id)!, b.get(item.id)!, item, r.get(item.id)!) : item);
}
function draftIntents(draft: CanvasRecoveryDraft, submissions: CanvasRecoverySubmission[], confirmed: CanvasRecoverySubmission | null,
  remotePayload: string, remoteSnapshot: CanvasSnapshot, remoteTitle: string): CanvasRecoverySubmission[] {
  if (draft.baseStateVersion !== undefined) return submissions;
  if (confirmed && payloadFor(confirmed.title, confirmed.snapshot) === remotePayload) return [confirmed];
  // An older copy cannot prove whether ACK history was already consumed. Keep
  // its recorded baseline. Infer undone additions, or a reverted field still
  // showing its submitted value remotely. Other remote progress stays intact.
  const base = creativeSnapshot(draft.baseSnapshot), local = creativeSnapshot(draft.snapshot), remote = creativeSnapshot(remoteSnapshot);
  return submissions.map(item => ({ ...item, title: revertedFields(item.title, draft.baseTitle, draft.title, remoteTitle), snapshot: { ...local,
    nodes: [...legacyRevertedRecords(creativeSnapshot(item.snapshot).nodes, base.nodes, local.nodes, remote.nodes),
      ...removedAdditions(item.snapshot.nodes, base.nodes, local.nodes)],
    edges: [...legacyRevertedRecords(creativeSnapshot(item.snapshot).edges, base.edges, local.edges, remote.edges),
      ...removedAdditions(item.snapshot.edges, base.edges, local.edges)],
    groups: [...legacyRevertedRecords(creativeSnapshot(item.snapshot).groups ?? [], base.groups ?? [], local.groups ?? [], remote.groups ?? []),
      ...removedAdditions(item.snapshot.groups ?? [], base.groups ?? [], local.groups ?? [])]
  } }));
}
const canTransferDraft = (draft: CanvasRecoveryDraft) => draft.baseStateVersion !== undefined ||
  !submissionsFor(draft).some(item => item.confirmedStateVersion !== undefined);
const creativeSnapshot = (snapshot: CanvasSnapshot) => ({ ...snapshot, ...contentSnapshot(snapshot) }) as CanvasSnapshot;
function mergeSnapshotMentions(base: CanvasSnapshot, local: CanvasSnapshot, remote: CanvasSnapshot) {
  const merged = mergeCanvasAgentSnapshot(base, local, remote);
  const baseline = new Map(base.nodes.map(node => [node.id, node]));
  const localNodes = new Map(local.nodes.map(node => [node.id, node]));
  const remoteNodes = new Map(remote.nodes.map(node => [node.id, node]));
  let changed = false;
  const nodes = merged.nodes.map(node => {
    const baseNode = baseline.get(node.id), localNode = localNodes.get(node.id), remoteNode = remoteNodes.get(node.id);
    // Added nodes and surviving deletions choose the same whole-node source as
    // mergeRecords. Its incoming edges can still change in the merged graph.
    let source = localNode ? local : remote;
    let sourcePrompt = (localNode ?? remoteNode)?.data.prompt;
    if (baseNode && localNode && remoteNode) {
      // Renumbering the same media is incidental; reusing a number for another
      // media identity is an authored prompt change, even with identical text.
      const unchanged = canvasPromptSemanticsEqual(base, local, node.id,
        String(baseNode.data.prompt ?? ""), String(localNode.data.prompt ?? ""));
      if (unchanged) { source = remote; sourcePrompt = remoteNode.data.prompt; }
    }
    const prompt = sourcePrompt?.includes("@") ? rebaseCanvasPromptMentions(source, merged, node.id, sourcePrompt) : sourcePrompt;
    if (prompt === node.data.prompt) return node;
    changed = true;
    return { ...node, data: { ...node.data, prompt } };
  });
  return changed ? { ...merged, nodes } : merged;
}
// First preserve edits against the last read baseline. A pending submission
// contributes only edits made after that submission, never proof of a commit.
function mergeRecoverySnapshot(base: CanvasSnapshot, local: CanvasSnapshot, remote: CanvasSnapshot, submissions: CanvasRecoverySubmission[]) {
  const runtime = mergeCanvasAgentSnapshot(base, local, remote);
  const safeLocal = creativeSnapshot(local);
  // Selection, measured geometry and signed previews are interaction state. They cannot turn an
  // unchanged creative node into a local edit that defeats a remote deletion.
  let merged = mergeSnapshotMentions(creativeSnapshot(base), safeLocal, creativeSnapshot(remote));
  for (const item of submissions) merged = mergeSnapshotMentions(creativeSnapshot(item.snapshot), safeLocal, merged);
  const intendedIds = new Set(merged.nodes.map(node => node.id));
  const hydrated = mergeCanvasAgentSnapshot(creativeSnapshot(runtime), runtime, merged);
  return { ...merged, nodes: hydrated.nodes.filter(node => intendedIds.has(node.id)) };
}
const mergeRecoveryTitle = (base: string, local: string, remote: string, submissions: CanvasRecoverySubmission[]) =>
  local !== base || submissions.some(item => item.title !== local) ? local : remote;
// Record order is incidental. Nested reference order and authored fields
// must agree whichever side is applied first. During a live refresh, preserve
// locally edited nodes surviving a remote deletion, as the editor already does.
function mergeAgrees(base: CanvasSnapshot, local: CanvasSnapshot, remote: CanvasSnapshot, merged: CanvasSnapshot,
  keepLocalSurvivors = false) {
  const reverse = mergeRecoverySnapshot(base, remote, local, []);
  const ordered = <T extends { id: string }>(items: T[], required: T[]) => {
    const ids = keepLocalSurvivors ? new Set(required.map(item => item.id)) : null;
    return items.filter(item => !ids || ids.has(item.id)).sort((a, b) => a.id.localeCompare(b.id));
  };
  const comparable = (graph: CanvasSnapshot) => ({ ...graph, nodes: ordered(graph.nodes, reverse.nodes),
    edges: ordered(graph.edges, reverse.edges), groups: ordered(graph.groups ?? [], reverse.groups ?? []) });
  return canvasDocumentContentEqual(comparable(merged), comparable(reverse));
}
function canAutoMerge(baseTitle: string, base: CanvasSnapshot, localTitle: string, local: CanvasSnapshot,
  remoteTitle: string, remote: CanvasSnapshot) {
  if (localTitle !== baseTitle && remoteTitle !== baseTitle && localTitle !== remoteTitle) return false;
  try {
    const merged = mergeRecoverySnapshot(base, local, remote, []);
    createCanvasDocumentTransition(remote, merged, { kind: "content" });
    return mergeAgrees(base, local, remote, merged);
  } catch { return false; }
}
const isRetryableSaveError = (cause: unknown) => Boolean(cause && typeof cause === "object" &&
  ("retryable" in cause && cause.retryable === true || "code" in cause &&
    ["V2_NETWORK_ERROR", "V2_REQUEST_TIMEOUT"].includes(String(cause.code))));
const RETRY_DELAYS = [1000, 3000, 10000, 30000];
// Keep the normal quiet period, but a continuous stream of edits must not
// postpone the first cloud write indefinitely. Respect longer configured delays.
function createSaveTimer(maxWaitMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstEditAt: number | null = null;
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    firstEditAt = null;
  };
  return { cancel, schedule(delay: number, save: () => void) {
    if (timer !== null) clearTimeout(timer);
    const now = Date.now();
    firstEditAt ??= now;
    const remaining = Math.max(delay, maxWaitMs) - (now - firstEditAt);
    timer = setTimeout(() => { cancel(); save(); }, Math.max(0, Math.min(delay, remaining)));
  } };
}
const matchesDrafts = (left: CanvasRecoveryDraft | null, right: CanvasRecoveryDraft | null) => {
  if (!left || !right || left.title !== right.title || left.baseTitle !== right.baseTitle ||
    left.baseStateVersion !== right.baseStateVersion || !canvasDocumentContentEqual(left.snapshot, right.snapshot) ||
    !canvasDocumentContentEqual(left.baseSnapshot, right.baseSnapshot)) return false;
  const a = submissionsFor(left), b = submissionsFor(right);
  // Confirmation receipts can advance independently; immutable submission
  // identity, intended content and expected version determine draft ownership.
  return a.length === b.length && a.every((item, index) => item.id === b[index].id && item.title === b[index].title &&
    item.expectedStateVersion === b[index].expectedStateVersion && canvasDocumentContentEqual(item.snapshot, b[index].snapshot));
};

function adoptStoredConfirmations(session: DocumentSession) {
  if (!session.id) return;
  const stored = session.recovery.read(session.identity.localKey, session.id, session.editorId);
  const receipts = new Map((stored ? submissionsFor(stored) : []).map(item => [item.id, item]));
  session.submissions = session.submissions.map(item => receipts.get(item.id)?.confirmedStateVersion === undefined ? item :
    { ...item, confirmedStateVersion: Math.max(item.confirmedStateVersion ?? 0, receipts.get(item.id)!.confirmedStateVersion!) });
}

function recordSubmissionReceipt(session: DocumentSession, submission: CanvasRecoverySubmission, version?: number) {
  if (!session.id || version === undefined) return;
  return session.recovery.receipt(session.identity.localKey, session.id, submission, version);
}

function trackLocalWrite(session: DocumentSession, action: () => void | Promise<void>): boolean {
  session.localPending += 1;
  try {
    const pending = action();
    if (pending) {
      session.localWrite = pending;
      void pending.then(() => { if (session.localWrite === pending) session.localError = undefined; }, cause => {
        if (session.localWrite === pending) session.localError = cause;
      }).finally(() => { session.localPending -= 1; session.onLocalChange(session); });
    } else { session.localPending -= 1; session.localError = undefined; }
    session.onLocalChange(session);
    return true;
  } catch (cause) { session.localPending -= 1; session.localError = cause; session.onLocalChange(session); return false; }
}
function removeDraft(session: DocumentSession, editorId: string) {
  if (session.id) trackLocalWrite(session, () => session.recovery.remove(session.identity.localKey, session.id!, editorId));
}

function storeDraft(session: DocumentSession) {
  if (!session.loaded) return true;
  if (!session.identity.adapter) {
    const stored = writeLocalCanvasSnapshot(session.identity.localKey, session.snapshot);
    if (stored) session.localLayoutBuffered = false;
    session.localError = stored ? undefined : new Error("本地草稿保存失败，请保留当前页面后重试。");
    session.onLocalChange(session);
    return stored;
  }
  if (!session.id) return false;
  adoptStoredConfirmations(session);
  // Undo can return to the old baseline while a different payload is still
  // being saved. Keep that undo until the request's outcome is known.
  if (!isDirty(session)) {
    session.localLayoutBuffered = false;
    const stored = session.recovery.read(session.identity.localKey, session.id, session.editorId);
    // Only remove the draft this session wrote or adopted. Another session may
    // have written newer edits, even from the same confirmed baseline.
    if (matchesDrafts(stored, session.storedDraft)) {
      removeDraft(session, session.editorId);
      session.storedDraft = null;
    }
    return true;
  }
  const draft = draftFor(session);
  if (session.recovery.asynchronous && !session.localError && matchesDrafts(draft, session.storedDraft) &&
    matchesDrafts(session.recovery.read(session.identity.localKey, session.id, session.editorId), session.storedDraft)) return true;
  session.localLayoutBuffered = false;
  const stored = trackLocalWrite(session, () => session.recovery.write(session.identity.localKey, session.id!, session.editorId, draft, !session.stopped && !session.pageDeparted,
    session.transition?.after === session.snapshot ? session.transition : undefined));
  if (stored) session.storedDraft = draft;
  return stored;
}


function preserveTransferredDraft(session: DocumentSession, source: CanvasRecoveryEntry) {
  if (!storeDraft(session) || !session.id || source.active || source.editorId === session.editorId || !canTransferDraft(source)) return;
  const retire = () => {
    const latest = session.recovery.list(session.identity.localKey, session.id!).find(entry => entry.editorId === source.editorId);
    if (latest && !latest.active && latest.editedAt === source.editedAt && matchesDrafts(latest, source)) removeDraft(session, source.editorId);
  };
  if (session.recovery.asynchronous) void session.localWrite?.then(retire, () => {});
  else retire();
}

export function createCanvasDocumentSession({ adapter = null, documentId: requestedDocumentId, onDocumentReady,
  localKey = "draft", initialTitle = "未命名", saveDelayMs: initialSaveDelay = 600,
  layoutSaveDelayMs: initialLayoutDelay = 10000, externalRevision: initialExternalRevision,
  recovery = getCanvasSessionRecovery() }: UseCanvasDocumentOptions) {
  let saveDelayMs = initialSaveDelay, layoutSaveDelayMs = initialLayoutDelay, externalRevision = initialExternalRevision;
  const requestedId = String(requestedDocumentId || "").trim();
  const requestIdentity = { adapter, localKey, requestedId, initialTitle };
  const mounted = { current: false }, sessionRef = { current: null as DocumentSession | null };
  const ownedSessions = { current: new Set<DocumentSession>() }, onReady = { current: onDocumentReady };
  const currentIdentity = { current: requestIdentity };
  let documentId: string | null = requestedId || null, loadedDocumentId: string | null = null, title = initialTitle;
  let snapshot = adapter ? createEmptyCanvasSnapshot() : readLocalCanvasSnapshot(localKey);
  let saveState: CanvasDocumentSaveState = adapter ? "loading" : "saved", error = "", errorCode = "";
  let unavailableNodeId: string | undefined;
  let saveReceiptState: {session: DocumentSession; receipt: number} | null = null;
  let hasRecoverableDraft = false, recoverableDrafts: UseCanvasDocumentResult["recoverableDrafts"] = [];
  const listeners = new Set<() => void>();
  let view: UseCanvasDocumentResult;
  let transitionDepth = 0, notificationPending = false;
  const transition = (change: () => void) => { transitionDepth += 1; try { change(); } finally {
    transitionDepth -= 1; if (!transitionDepth && notificationPending) { notificationPending = false; emit(); }
  } };
  const contentTimer = createSaveTimer(5000), layoutTimer = createSaveTimer(10000);
  let retryTimer: ReturnType<typeof setTimeout> | null = null, retryAttempt = 0, serverRetryAt = 0;
  let retrySession: DocumentSession | null = null;
  let retryTarget: "save" | "load" | "refresh" = "save", autoRetryPending = false;
  const setAutoRetryPending = (value: boolean) => { if (autoRetryPending !== value) { autoRetryPending = value; emit(); } };
  const clearRetry = () => { if (retryTimer !== null) clearTimeout(retryTimer); retryTimer = null; serverRetryAt = 0; };
  const resetRetry = () => { clearRetry(); retryAttempt = 0; retrySession = null; setAutoRetryPending(false); };
  const runRetry = (session: DocumentSession) => {
    if (!isCurrent(session)) return;
    if (retryTarget === "load") void session.queue.requestSave(() => loadSession(session, true), "reload");
    else if (retryTarget === "refresh") refreshExternal(true);
    else if (isDirty(session)) void saveNow();
  };
  const scheduleRetry = (session: DocumentSession, cause: unknown, target: "save" | "load" | "refresh" = "save") => {
    if (!isCurrent(session)) return;
    if (session.localError || !isRetryableSaveError(cause)) { resetRetry(); return; }
    retrySession = session; retryTarget = target;
    if (retryTimer !== null) return;
    if (retryAttempt >= RETRY_DELAYS.length) { setAutoRetryPending(false); return; }
    const retryAfter = cause && typeof cause === "object" && "retryAfterSeconds" in cause &&
      typeof cause.retryAfterSeconds === "number" && Number.isFinite(cause.retryAfterSeconds) ? Math.max(0, cause.retryAfterSeconds * 1000) : 0;
    const cooldown = Math.min(retryAfter, 300000);
    serverRetryAt = Date.now() + cooldown;
    const delay = Math.max(RETRY_DELAYS[retryAttempt++], cooldown);
    retryTimer = setTimeout(() => { retryTimer = null;
      runRetry(session);
    }, delay);
    setAutoRetryPending(true);
  };
  let pendingLayoutSession: DocumentSession | null = null;
  const clearScheduledSaves = () => {
    contentTimer.cancel(); layoutTimer.cancel(); pendingLayoutSession = null;
  };
  let refreshScheduled = false, stopAllowsBackgroundSave = false, disposeEffects: (() => void)[] = [];
  const emit = () => {
    if (transitionDepth) { notificationPending = true; return; }
    const current = sessionRef.current;
    view = { documentId, loadedDocumentId, title, snapshot, saveState, autoRetryPending, error, errorCode, unavailableNodeId,
      localSaveState: current?.localError ? "error" : current?.localPending || current?.localLayoutBuffered ? "pending" : "saved",
      saveReceipt: saveReceiptState?.session === current && current && isCurrent(current) ? saveReceiptState.receipt : 0,
      canSave: Boolean(current && isCurrent(current) && current.loaded), hasRecoverableDraft, recoverableDrafts,
      setTitle, setSnapshot, commitSnapshot, dispatchOperations, createNewDocument, renameDocument, saveNow, saveLatest, reloadDocument, recoverDraft, discardDraft };
    listeners.forEach(listener => listener());
  };
  const scheduleRefresh = () => { if (refreshScheduled || !mounted.current) return; refreshScheduled = true;
    queueMicrotask(() => { refreshScheduled = false; if (mounted.current) refreshExternal(); }); };
  const autoSave = (session: DocumentSession) => {
    // The scheduled retry resolves the original request before saving any
    // newer edits. Debounce timers must not bypass it or reset its budget.
    if (isCurrent(session) && !(retrySession === session && retryTimer !== null)) void saveNow();
  };
  const scheduleContentSave = () => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !isDirty(session)) { contentTimer.cancel(); return; }
    contentTimer.schedule(saveDelayMs, () => autoSave(session));
  };
  const setDocumentId = (value: string | null) => { if (value !== documentId) { documentId = value; emit(); } };
  const setLoadedDocumentId = (value: string | null) => { if (value !== loadedDocumentId) { loadedDocumentId = value; emit(); } };
  const setTitleState = (value: string) => { if (value !== title) { title = value; emit(); scheduleContentSave(); } };
  const setSnapshotState = (value: CanvasSnapshot) => { if (value !== snapshot) { snapshot = value; emit(); } };
  const setSaveState = (value: SetStateAction<CanvasDocumentSaveState>) => { const next = typeof value === "function" ? value(saveState) : value;
    if (next !== saveState) { saveState = next; emit(); scheduleRefresh(); } };
  const setError = (value: string, code = "", nodeId?: string) => {
    const nextCode = value ? code : "";
    if (value !== error || nextCode !== errorCode || nodeId !== unavailableNodeId) {
      error = value; errorCode = nextCode; unavailableNodeId = nodeId; emit();
    }
  };
  const setSaveReceiptState = (value: (current: typeof saveReceiptState) => typeof saveReceiptState) => { saveReceiptState = value(saveReceiptState); emit(); };
  const setRecoverableDrafts = (value: typeof recoverableDrafts) => { recoverableDrafts = value; emit(); };
  const setHasRecoverableDraft = (value: boolean) => { if (value !== hasRecoverableDraft) { hasRecoverableDraft = value; emit(); } };
  const scheduleLayoutSave = (session: DocumentSession) => {
    pendingLayoutSession = session;
    layoutTimer.schedule(layoutSaveDelayMs, () => {
      pendingLayoutSession = null;
      autoSave(session);
    });
  };

  const isCurrent = (session: DocumentSession) => mounted.current && !session.pageDeparted && sessionRef.current === session &&
    currentIdentity.current === session.identity;

  const publishSession = (session: DocumentSession, scheduleSave = true) => transition(() => {
    if (!isCurrent(session)) return;
    setDocumentId(session.id);
    setLoadedDocumentId(session.loaded ? session.id : null);
    setTitleState(session.title);
    setSnapshotState(session.snapshot);
    if (scheduleSave) scheduleContentSave();
    const workingDraft = draftFor(session);
    const needsRecovery = (entry: CanvasRecoveryEntry) => {
      // An emergency import may duplicate the branch already restored into
      // this editor. Keep its durable copy until ACK, but do not ask the user
      // to restore content/intents already on screen. This editor may have
      // added its own submission since adoption; every source submission must
      // still be represented exactly, including its identity and version.
      const sourceIds = new Set(submissionsFor(entry).map(item => item.id));
      const represented = !entry.active && !entry.requiresReview && matchesDrafts(entry, { ...workingDraft,
        submissions: session.submissions.filter(item => sourceIds.has(item.id)) });
      return !represented && hasRecoverableCanvasDraft(entry, session.persistedPayload, session.version, session.baseTitle, session.baseSnapshot);
    };
    const entries = session.loaded && session.id ? session.recovery.list(session.identity.localKey, session.id)
      .filter(entry => (entry.editorId !== session.editorId || session.pendingDraft?.editorId === entry.editorId) &&
        needsRecovery(entry)) : [];
    setRecoverableDrafts(entries.map(entry => {
      const text = entry.snapshot.nodes.find(node => node.type === "text" && typeof node.data?.outputText === "string" && node.data.outputText.trim())?.data.outputText;
      const content = typeof text === "string" ? text : String(entry.snapshot.nodes[0]?.data?.title || entry.title);
      return { id: entry.editorId, title: entry.title, editedAt: entry.editedAt, nodeCount: entry.snapshot.nodes.length,
        preview: Array.from(content.trim().replace(/\s+/gu, " ")).slice(0, 80).join("") };
    }));
    // Another active editor still owns its storage. Hide a cloud-equivalent copy
    // without deleting it, and retain any different submission that may commit later.
    setHasRecoverableDraft(Boolean(session.loaded && (entries.length || session.pendingDraft && needsRecovery(session.pendingDraft))));
  });

  const persistSession = async (session: DocumentSession, conflictRetries = 1, allowCorrection = true): Promise<boolean> => {
    if (session.stopped || !session.loaded) return false;
    if (!isDirty(session)) {
      if (isCurrent(session)) transition(() => { resetRetry(); setError(""); setSaveState("saved"); });
      return true;
    }
    const durableMutations = Boolean(session.identity.adapter?.supportsOperations && session.recovery.asynchronous && session.version !== undefined);
    // An unknown sent batch must be resolved with its original ID/body before
    // coalescing subsequent edits (especially an undo) into another batch.
    const retry = durableMutations ? session.submissions.find(item => item.request &&
      item.confirmedStateVersion === undefined && item.expectedStateVersion === session.version) : undefined;
    // A fresh PATCH already includes all content and layout changes up to
    // this point. Leave later edits and retries of uncertain requests alone.
    if (!retry && isCurrent(session)) clearScheduledSaves();
    const submittedTitle = retry?.title ?? session.title, submitted = retry?.snapshot ?? session.snapshot;
    const submittedSequence = retry ? undefined : session.changes.sequence;
    const payload = payloadFor(submittedTitle, submitted);
    if (isCurrent(session)) setSaveState("saving");
    if (!session.identity.adapter) {
      if (!storeDraft(session)) return false;
      session.baseTitle = submittedTitle;
      session.baseSnapshot = submitted;
      session.persistedPayload = payload;
      if (isCurrent(session)) { setError(""); setSaveState("saved"); }
      return true;
    }
    if (!session.id) return false;
    adoptStoredConfirmations(session);
    let submission: CanvasRecoverySubmission | null = null;
    try {
      if (isDirty(session)) {
        // A title-only command must still prove the complete journal snapshot.
        // A different unknown submission may commit after an undo to the base;
        // keep sending the full graph in that case so the undo is not lost.
        const titleOnly = session.version !== undefined &&
          canvasDocumentContentEqual(submitted, session.baseSnapshot) &&
          !session.submissions.some(item => mayStillCommit(item, session.version) &&
            !canvasDocumentContentEqual(item.snapshot, submitted));
        const legacyUnknown = session.submissions.some(item => !item.request && mayStillCommit(item, session.version) &&
          !canvasDocumentContentEqual(item.snapshot, submitted));
        const affected = !retry && session.changes.baseline !== null && session.changes.baseline >= session.changes.coverageStart
          ? combineCanvasDocumentChanges(session.changes.events.filter(event => event.sequence > session.changes.baseline!).map(event => event.changes)) : undefined;
        const operations = durableMutations && !titleOnly && !legacyUnknown
          ? buildCanvasDocumentOperations(getCanvasDocumentProjection(session.baseSnapshot).safeSnapshot,
            getCanvasDocumentProjection(submitted).safeSnapshot, affected) : undefined;
        const request = retry?.request ?? { title: submittedTitle,
          ...(titleOnly ? {} : operations?.commands.length ? { operations } : { snapshot: getCanvasDocumentProjection(submitted).safeSnapshot }) };
        submission = retry ?? { id: crypto.randomUUID(), title: submittedTitle, snapshot: submitted,
          ...(session.version === undefined ? {} : { expectedStateVersion: session.version }),
          ...(durableMutations ? { request } : {}) };
        if (!retry) session.submissions = [...session.submissions, submission];
        if (!storeDraft(session)) throw session.localError ?? new Error("本地草稿未保存，暂未发送本机请求。");
        if (session.recovery.asynchronous) {
          await session.localWrite;
          await session.recovery.flush(session.identity.localKey, session.id, session.editorId);
        }
        if (session.stopped) return false;
        const record = await session.identity.adapter.update(session.id, { title: submittedTitle,
          ...(request.operations ? { operations: request.operations, expectedContentSnapshot: submitted }
            : request.snapshot ? { snapshot: submitted } : { expectedContentSnapshot: submitted }),
          ...(durableMutations ? { clientMutationId: submission.id } : {}),
          ...(submission.expectedStateVersion === undefined ? {} : { expectedStateVersion: submission.expectedStateVersion }) });
        const stored = session.recovery.read(session.identity.localKey, session.id, session.editorId);
        const ownsDraft = matchesDrafts(stored, session.storedDraft);
        const receiptWrite = recordSubmissionReceipt(session, submission, record?.stateVersion);
        if (receiptWrite) await receiptWrite;
        session.version = record?.stateVersion ?? session.version;
        session.baseTitle = submittedTitle;
        session.baseSnapshot = submitted;
        session.changes.baseline = submittedSequence !== undefined && submittedSequence >= session.changes.coverageStart ? submittedSequence : null;
        session.changes.events = submittedSequence === undefined ? [] : session.changes.events.filter(event => event.sequence > submittedSequence);
        session.persistedPayload = payload;
        session.submissions = session.submissions.filter(item => item.id !== submission!.id && mayStillCommit(item, session.version));
        // A departed save must not remove a newer draft for the same document.
        if (ownsDraft && stored && payloadFor(stored.title, stored.snapshot) === payload) {
          removeDraft(session, session.editorId);
          session.storedDraft = null;
        }
        // Edits are already stored synchronously. Only rebase that exact draft;
        // a reopened session may have saved newer edits while this PATCH waited.
        if (isDirty(session) && (isCurrent(session) || ownsDraft)) storeDraft(session);
        // A revert may have cancelled its timer against the previous baseline.
        // Re-evaluate autosave now that the completed request changed it.
        if (isCurrent(session) && (session.title !== submittedTitle || !isCanvasLayoutOnlyChange(submitted, session.snapshot)))
          scheduleContentSave();
      }
      if (isCurrent(session)) transition(() => {
        resetRetry();
        // The ACK can make another editor's copy cloud-equivalent. Refresh the
        // notice from this session's latest draft without scheduling another save.
        publishSession(session, false);
        const dirty = isDirty(session);
        setError(""); setSaveState(dirty ? "saving" : "saved");
        // React can batch saving and saved into one render. Publish an explicit
        // receipt only when this real ACK leaves the current editor fully saved.
        if (submission && !dirty) setSaveReceiptState(current => ({ session,
          receipt: current?.session === session ? current.receipt + 1 : 1 }));
      });
      if (retry && !session.stopped && isDirty(session)) return persistSession(session, conflictRetries, allowCorrection);
      return true;
    } catch (cause) {
      const stored = session.recovery.read(session.identity.localKey, session.id, session.editorId);
      const ownsDraft = matchesDrafts(stored, session.storedDraft);
      // Retire only the rejected request, never the working draft or another
      // uncertain submission. A correction must diff against the last ACK.
      const conflict = errorCodeFor(cause) === "CANVAS_DOCUMENT_CONFLICT";
      const invalidContent = isCanvasContentRejection(errorCodeFor(cause));
      if ((conflict || invalidContent) && submission) session.submissions = session.submissions.filter(item => item.id !== submission!.id);
      if (isCurrent(session) || ownsDraft) storeDraft(session);
      // Older browsers kept rejected batches in IndexedDB. If an edit or undo
      // already superseded one, settle the latest graph without another click.
      if (invalidContent && submission && allowCorrection && isCurrent(session) && !session.localError &&
        !session.submissions.length && !canvasDocumentContentEqual(submitted, session.snapshot)) {
        return persistSession(session, conflictRetries, false);
      }
      if (conflict && conflictRetries > 0 && isCurrent(session) && !session.localError && !session.submissions.length) {
        try {
          const remote = await session.identity.adapter.get(session.id);
          if (!isCurrent(session) || session.stopped) return false;
          const remoteSnapshot = normalizeCanvasSnapshot(remote.snapshot);
          if (remote.id === session.id && remote.stateVersion !== undefined && session.version !== undefined &&
            remote.stateVersion > session.version && canAutoMerge(session.baseTitle, session.baseSnapshot,
              session.title, session.snapshot, remote.title, remoteSnapshot)) {
            const merged = mergeRecoverySnapshot(session.baseSnapshot, session.snapshot, remoteSnapshot, []);
            // Validate the combined graph (including the 500-node limit) before
            // replacing the working branch. Failed merges keep both originals.
            createCanvasDocumentTransition(remoteSnapshot, merged, { kind: "content" });
            session.title = mergeRecoveryTitle(session.baseTitle, session.title, remote.title, []);
            session.snapshot = merged;
            session.baseTitle = remote.title; session.baseSnapshot = remoteSnapshot;
            session.version = remote.stateVersion; session.persistedPayload = payloadFor(remote.title, remoteSnapshot);
            session.changes = emptyChanges(); session.transition = undefined;
            writeEdit(session); publishSession(session, false);
            return persistSession(session, conflictRetries - 1, allowCorrection);
          }
        } catch (refreshCause) {
          if (isCurrent(session) && isRetryableSaveError(refreshCause)) {
            transition(() => { setError(refreshCause instanceof Error ? refreshCause.message : "画布更新暂时不可用。", errorCodeFor(refreshCause));
              setSaveState("error"); scheduleRetry(session, refreshCause); });
            return false;
          }
        }
      }
      if (isCurrent(session)) transition(() => {
        // Map the position against this exact submitted graph, never a newer
        // selection or node order. Only the local editor resolves a title.
        const index = cause && typeof cause === "object" && "unavailableNodeIndex" in cause ? cause.unavailableNodeIndex : null;
        const nodes = typeof index === "number" && Number.isSafeInteger(index) ? getCanvasDocumentProjection(submitted).safeSnapshot.nodes : null;
        const nodeId = Array.isArray(nodes) && typeof index === "number" ? nodes[index]?.id : undefined;
        setError(cause instanceof Error ? cause.message : "Failed to save canvas document", errorCodeFor(cause), nodeId);
        setSaveState("error");
        scheduleRetry(session, cause);
      });
      return false;
    }
  };

  const loadSession = async (session: DocumentSession, retrying = false): Promise<boolean> => {
    if (session.stopped) return false;
    if (isCurrent(session) && !retrying) resetRetry();
    session.loaded = false;
    if (isCurrent(session)) { setLoadedDocumentId(null); if (!retrying) setError(""); setSaveState("loading"); }
    try {
      await Promise.resolve();
      if (!isCurrent(session) || session.stopped) return false;
      if (!session.identity.adapter) {
        session.id = null;
        session.title = session.identity.initialTitle;
        session.snapshot = readLocalCanvasSnapshot(session.identity.localKey);
      } else {
        let record: CanvasDocumentRecord;
        if (session.id) record = await session.identity.adapter.get(session.id);
        else {
          const response = await session.identity.adapter.list();
          if (!isCurrent(session)) return false;
          const latest = [...response.items].sort((left, right) =>
            (Date.parse(right.updatedAt || right.createdAt || "") || 0) - (Date.parse(left.updatedAt || left.createdAt || "") || 0))[0];
          record = latest ? await session.identity.adapter.get(latest.id) : await session.identity.adapter.create({
            title: session.identity.initialTitle, snapshot: createEmptyCanvasSnapshot()
          });
        }
        if (!isCurrent(session)) return false;
        session.id = record.id;
        await session.recovery.prepare(session.identity.localKey, record.id);
        if (!isCurrent(session)) return false;
        session.title = record.title || session.identity.initialTitle;
        session.snapshot = normalizeCanvasSnapshot(record.snapshot);
        const viewport = readCanvasEditorViewport(session.identity.localKey, record.id);
        if (viewport) session.snapshot = { ...session.snapshot, viewport };
        session.version = record.stateVersion;
      }
      if (!isCurrent(session)) return false;
      session.loaded = true;
      session.refreshFailed = false;
      session.recoveryBaseline ??= { title: session.title, snapshot: session.snapshot };
      session.baseTitle = session.title;
      session.baseSnapshot = session.snapshot;
      session.persistedPayload = payloadFor(session.title, session.snapshot);
      session.submissions = [];
      session.storedDraft = null;
      session.pendingDraft = null;
      if (session.identity.adapter && session.id) {
        if (session.editorDocumentId !== session.id) {
          const editor = openCanvasRecoveryEditor(session.identity.localKey, session.id);
          session.editorId = editor.editorId; session.preferredId = editor.preferredId; session.editorDocumentId = session.id;
        }
        // Check every copy, not only the one selected for recovery. Exact
        // cloud evidence can retire old saved copies without erasing a real
        // divergent edit or an undo whose submission may still commit.
        const entries = session.recovery.list(session.identity.localKey, session.id).filter(entry => {
          if (!entry.active && !hasRecoverableCanvasDraft(entry, session.persistedPayload, session.version, session.baseTitle, session.baseSnapshot)) {
            removeDraft(session, entry.editorId);
            return false;
          }
          return true;
        });
        const draft = entries.find(entry => entry.editorId === session.editorId) ??
          entries.find(entry => entry.editorId === session.preferredId && !entry.active && !entry.requiresReview) ??
          (entries.length === 1 && !entries[0].active && !entries[0].requiresReview ? entries[0] : null);
        if (draft) {
          session.storedDraft = draft;
          session.submissions = submissionsFor(draft).map(item => ({ ...item }));
          const confirmedPending = confirmedSubmissionFor(session.submissions, session.persistedPayload, session.version, draft.baseStateVersion);
          if (payloadFor(draft.title, draft.snapshot) === session.persistedPayload) {
            session.submissions = session.submissions.filter(item => mayStillCommit(item, session.version));
            if (!isDirty(session)) { removeDraft(session, draft.editorId); session.storedDraft = null; }
            else preserveTransferredDraft(session, draft);
          } else if (payloadFor(draft.baseTitle, draft.baseSnapshot) === session.persistedPayload ||
            confirmedPending && payloadFor(confirmedPending.title, confirmedPending.snapshot) === session.persistedPayload ||
            // A closed copy may come from a previous browser session with no
            // same-tab identity. Its recorded baseline and a symmetric merge
            // are sufficient evidence; active/review copies remain explicit.
            !draft.active && !draft.requiresReview &&
              !session.submissions.length && canAutoMerge(draft.baseTitle, draft.baseSnapshot,
                draft.title, draft.snapshot, session.title, session.snapshot)) {
            const baseSnapshot = confirmedPending?.snapshot ?? draft.baseSnapshot;
            const merged = mergeRecoverySnapshot(baseSnapshot, draft.snapshot, session.snapshot,
              draftIntents(draft, session.submissions, confirmedPending, session.persistedPayload, session.baseSnapshot, session.baseTitle));
            createCanvasDocumentTransition(session.baseSnapshot, merged, { kind: "content" });
            session.title = mergeRecoveryTitle(confirmedPending?.title ?? draft.baseTitle, draft.title, session.title, session.submissions);
            session.snapshot = merged;
            session.submissions = session.submissions.filter(item => mayStillCommit(item, session.version));
            // Persist a read-confirmed baseline before publishing it. Leaving
            // immediately must not bring back the previous unknown candidate.
            preserveTransferredDraft(session, draft);
          } else {
            session.pendingDraft = draft;
            // Reload can discover a divergence in this editor's own copy.
            // Retire its identity before editing the newly read cloud branch,
            // so subsequent saves cannot replace the unmerged recovery copy.
            if (draft.editorId === session.editorId) {
              trackLocalWrite(session, () => session.recovery.closeEditor(session.identity.localKey, session.id!, session.editorId));
              const editor = openCanvasRecoveryEditor(session.identity.localKey, session.id);
              session.editorId = editor.editorId; session.preferredId = editor.preferredId;
              session.pendingDraft = { ...draft, active: false };
              session.recoveryBaseline = { title: session.title, snapshot: session.snapshot };
            }
            session.storedDraft = null;
            session.submissions = [];
          }
        }
      }
      session.changes = emptyChanges();
      if (payloadFor(session.title, session.snapshot) === session.persistedPayload) session.changes.baseline = 0;
      session.transition = undefined;
      transition(() => { resetRetry(); publishSession(session);
        // Loading the cloud succeeded, but protecting an adopted local branch
        // can still fail. Keep that failure visible instead of clearing it.
        if (session.localError) {
          setError(session.localError instanceof Error ? session.localError.message : "本地草稿保存失败，请保留当前页面后重试。", errorCodeFor(session.localError));
          setSaveState("error");
        } else { setError(""); setSaveState(isDirty(session) ? "saving" : "saved"); } });
      if (!session.identity.requestedId && session.id) onReady.current?.(session.id);
      return true;
    } catch (cause) {
      if (isCurrent(session)) transition(() => {
        // A failed load is never an editable/savable empty document.
        session.loaded = false;
        setError(cause instanceof Error ? cause.message : "Failed to load canvas document", errorCodeFor(cause));
        setSaveState("error");
        scheduleRetry(session, cause, "load");
      });
      return false;
    }
  };

  const writeEdit = (session: DocumentSession) => {
    if (!storeDraft(session) && isCurrent(session)) {
      setError("本地草稿保存失败，请保存成功后再离开画布。", errorCodeFor(session.localError));
      setSaveState("error");
    } else if (isCurrent(session) && !session.localError && (saveState === "idle" || isCanvasContentRejection(errorCode)) && !isDirty(session)) {
      // Undo can restore the exact baseline. There is then no new PATCH or ACK.
      clearScheduledSaves(); resetRetry(); setError(""); setSaveState("saved");
    }
  };

  const commitSnapshot = (value: SetStateAction<CanvasSnapshot>, hints: CanvasDocumentChangeSet = { kind: "content" }) => transition(() => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.loaded) return;
    const next = typeof value === "function" ? value(session.snapshot) : value;
    if (next === session.snapshot) return;
    const previous = session.snapshot;
    const interactionOnly = isCanvasInteractionOnlyChange(previous, next);
    const layoutOnly = !interactionOnly && isCanvasLayoutOnlyChange(previous, next);
    // Build and validate the transaction before publishing any candidate state.
    // A rejected edit must leave the current graph and durable branch usable.
    const edit = interactionOnly ? null : createCanvasDocumentTransition(previous, next, { ...hints, kind: layoutOnly ? "layout" : "content" });
    session.snapshot = next;
    if (session.id && previous.viewport !== next.viewport) writeCanvasEditorViewport(session.identity.localKey, session.id, next.viewport);
    setSnapshotState(session.snapshot);
    if (!edit) return;
    if (!edit.operations.commands.some(command => command.type !== "setViewport")) return;
    session.transition = edit;
    session.changes.sequence += 1;
    session.changes.events.push({ sequence: session.changes.sequence, changes: edit.changes });
    if (session.changes.events.length > 1024) {
      // Losing an optimization hint falls back to a complete diff. A long
      // offline session must not retain an unbounded sequence of edit metadata.
      session.changes.coverageStart = session.changes.sequence; session.changes.events = []; session.changes.baseline = null;
    }
    if (layoutOnly) {
      setSaveState(state => state === "saved" ? "idle" : state);
      if (!isDirty(session)) { writeEdit(session); return; }
      if (session.recovery.asynchronous) writeEdit(session);
      else { session.localLayoutBuffered = true; emit(); }
      scheduleLayoutSave(session);
      return;
    }
    // A content rejection applies to the submitted graph. A new content edit
    // may have fixed it, even if the user leaves before the debounce fires.
    // Keep the notice until the replacement is acknowledged.
    setSaveState(state => state === "saved" || (state === "error" && isCanvasContentRejection(errorCode)) ? "idle" : state);
    scheduleContentSave();
    writeEdit(session);
  });
  const setSnapshot = (value: SetStateAction<CanvasSnapshot>) => commitSnapshot(value, { kind: "content" });
  const dispatchOperations = (operations: CanvasDocumentOperations, hints?: CanvasDocumentChangeSet) => commitSnapshot(current => {
    const next = normalizeCanvasSnapshot(applyCanvasDocumentOperations(getCanvasDocumentProjection(current).safeSnapshot, operations));
    return mergeCanvasAgentSnapshot(current, current, next);
  }, hints ?? { kind: operations.commands.every(command => command.type === "moveNodes" || command.type === "setViewport") ? "layout" : "content" });

  const setTitle = (value: SetStateAction<string>) => transition(() => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.loaded) return;
    const next = typeof value === "function" ? value(session.title) : value;
    if (next === session.title) return;
    session.title = next;
    setTitleState(session.title);
    setSaveState(state => state === "saved" ? "idle" : state);
    writeEdit(session);
  });

  const saveNow = async () => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.loaded) return false;
    clearRetry();
    // Retry the read that failed before a clean local graph can be mistaken
    // for a successful sync. A failed refresh must not advance the baseline.
    if (session.refreshFailed && !session.refreshing && externalRevision !== undefined) {
      if (!await refreshExternal(true) || !isCurrent(session)) return false;
    }
    const saved = await session.queue.requestSave(() => persistSession(session));
    return isCurrent(session) && saved;
  };

  // An ACK covers the submitted revision only. Actions which consume the
  // current document must also wait for edits made during that request.
  const saveLatest = async (stillNeeded?: () => boolean) => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.loaded) return false;
    // Join an autosave already sending this edit. Enqueuing another PATCH
    // immediately would silently retry a permanent rejection before showing it.
    const pending = session.queue.pending();
    if (pending) {
      const saved = await pending;
      if (!isCurrent(session) || !session.loaded || session.localError || stillNeeded?.() === false) return false;
      if (!isDirty(session)) return saveState === "saved";
      if (!saved && saveState === "error") return false;
    }
    for (;;) {
      const before = session.snapshot, beforeTitle = session.title;
      if (!await saveNow() || !isCurrent(session) || !session.loaded || session.localError || stillNeeded?.() === false) return false;
      if (!isDirty(session)) return saveState === "saved";
      // A legacy write without a version receipt cannot settle an unknown
      // submission by repeatedly sending the same payload.
      if (before === session.snapshot && beforeTitle === session.title) return false;
    }
  };

  const reloadDocument = async () => {
    const session = sessionRef.current;
    if (!session || session.stopped || !isCurrent(session)) return false;
    if (!storeDraft(session)) return false;
    if (session.recovery.asynchronous && session.localWrite) {
      try { await session.localWrite; } catch { return false; }
      if (!isCurrent(session)) return false;
    }
    return session.queue.requestSave(() => loadSession(session), "reload");
  };

  const recoverDraft = (id?: string) => {
    const initial = sessionRef.current;
    if (!initial || initial.stopped || !isCurrent(initial) || !initial.loaded || !initial.id) return;
    if (initial.recovery.asynchronous && initial.localPending && initial.localWrite) {
      void initial.localWrite.then(() => { if (isCurrent(initial)) recoverDraft(id); }, () => {});
      return;
    }
    if (initial.localError) return;
    let session: DocumentSession = initial;
    const documentId = initial.id;
    const entries = session.recovery.list(session.identity.localKey, documentId);
    const draft = entries.find(entry => entry.editorId === (id ?? session.pendingDraft?.editorId)) ??
      (!id ? entries.find(entry => entry.editorId !== session.editorId) : null);
    if (!draft) return;
    const working = session;
    const mergeEntry = (entry: CanvasRecoveryEntry) => {
      const submissions = submissionsFor(entry).map(item => ({ ...item }));
      const confirmedPending = confirmedSubmissionFor(submissions, working.persistedPayload!, working.version, entry.baseStateVersion);
      const baseTitle = confirmedPending?.title ?? entry.baseTitle;
      const baseSnapshot = confirmedPending?.snapshot ?? entry.baseSnapshot;
      const intents = draftIntents(entry, submissions, confirmedPending, working.persistedPayload!, working.baseSnapshot, working.baseTitle);
      const recoveredTitle = mergeRecoveryTitle(baseTitle, entry.title, working.baseTitle, intents);
      const recoveredSnapshot = mergeRecoverySnapshot(baseSnapshot, entry.snapshot, working.baseSnapshot, intents);
      // Restore the older copy onto the cloud baseline first, then apply this
      // editor's newer changes. Drag positions, titles and hydrated previews
      // made while the recovery notice was visible keep their latest values.
      const branchBase = working.recoveryBaseline ?? { title: working.baseTitle, snapshot: working.baseSnapshot };
      const title = mergeRecoveryTitle(branchBase.title, working.title, recoveredTitle, working.submissions);
      const nodeOrder = new Map(working.snapshot.nodes.map((node, index) => [node.id, index]));
      const merged = mergeRecoverySnapshot(branchBase.snapshot, working.snapshot, recoveredSnapshot, working.submissions);
      const snapshot = { ...merged, nodes: [...merged.nodes].sort((left, right) =>
        (nodeOrder.get(left.id) ?? nodeOrder.size) - (nodeOrder.get(right.id) ?? nodeOrder.size)) };
      if (snapshot.nodes.length > CANVAS_NODE_LIMIT) throw new Error(`合并后将超过 ${CANVAS_NODE_LIMIT} 个节点。请先删除当前画布中不需要的节点，再恢复这份修改；本地副本已保留。`);
      createCanvasDocumentTransition(working.snapshot, snapshot, { kind: "content" });
      return { title, snapshot, submissions: [...new Map([...working.submissions, ...submissions].map(item => [item.id, item])).values()]
        .filter(item => mayStillCommit(item, working.version)) };
    };
    let recovered: ReturnType<typeof mergeEntry>;
    try { recovered = mergeEntry(draft); }
    catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message
        : "这份修改暂时无法合并，请先整理当前画布后重试；本地副本已保留。", "CANVAS_RECOVERY_MERGE_FAILED");
      setSaveState("error"); return;
    }
    // Validate before retiring the current editor or writing either branch.
    if (draft.editorId !== session.editorId && isDirty(session) && entries.some(entry => entry.editorId === session.editorId)) {
      const previous = session;
      previous.stopped = true; previous.queue.cancelPending();
      const editor = openCanvasRecoveryEditor(previous.identity.localKey, previous.id!);
      session = { ...previous, ...editor, changes: emptyChanges(), transition: undefined, localPending: 0, localLayoutBuffered: false, localWrite: undefined, localError: undefined, stopped: false, queue: createCanvasSaveQueue(), storedDraft: null,
        pendingDraft: null, refreshing: false, submissions: previous.submissions.map(item => ({ ...item })) };
      sessionRef.current = session;
      ownedSessions.current.add(session);
    }
    Object.assign(session, recovered);
    session.changes = emptyChanges(); session.transition = undefined;
    session.pendingDraft = null;
    preserveTransferredDraft(session, draft);
    publishSession(session);
    setError(""); setSaveState(isDirty(session) ? "saving" : "saved");
  };

  const discardDraft = (id?: string) => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.id) return;
    const target = id ?? session.pendingDraft?.editorId ?? session.recovery.list(session.identity.localKey, session.id).find(entry => entry.editorId !== session.editorId)?.editorId ?? session.editorId;
    removeDraft(session, target);
    if (target === session.pendingDraft?.editorId) session.pendingDraft = null;
    if (target === session.editorId) {
      session.pendingDraft = null; session.submissions = []; session.storedDraft = null;
      session.title = session.baseTitle; session.snapshot = session.baseSnapshot;
      setError(""); setSaveState("saved");
    }
    publishSession(session);
  };

  const createNewDocument = async (options?: { deletedDocumentId: string }) => {
    const previous = sessionRef.current;
    if (!previous || !isCurrent(previous)) return false;
    if (options && options.deletedDocumentId !== previous.id) return false;
    if (!storeDraft(previous)) return false;
    if (previous.recovery.asynchronous && previous.localWrite) {
      try { await previous.localWrite; } catch { return false; }
      if (!isCurrent(previous)) return false;
    }
    if (!options && previous.loaded && isDirty(previous) && !await saveLatest()) return false;
    if (!isCurrent(previous)) return false;
    const session: DocumentSession = { ...previous, changes: emptyChanges(), transition: undefined, localPending: 0, localLayoutBuffered: false, localWrite: undefined, localError: undefined, id: null, loaded: false, snapshot: createEmptyCanvasSnapshot(),
      recoveryBaseline: null,
      queue: createCanvasSaveQueue(), submissions: [], storedDraft: null, pendingDraft: null, refreshing: false, refreshFailed: false, externalSeen: "", stopped: false,
      editorId: crypto.randomUUID(), editorDocumentId: null, preferredId: null };
    sessionRef.current = session;
    ownedSessions.current.add(session);
    setError(""); setSaveState("saving");
    try {
      const record = adapter ? await adapter.create({ title: initialTitle, snapshot: session.snapshot }) : null;
      if (!isCurrent(session)) return false;
      session.id = record?.id ?? null;
      if (session.id) await session.recovery.prepare(session.identity.localKey, session.id);
      if (!isCurrent(session)) return false;
      session.title = record?.title || initialTitle;
      session.snapshot = record ? normalizeCanvasSnapshot(record.snapshot) : session.snapshot;
      session.recoveryBaseline = { title: session.title, snapshot: session.snapshot };
      session.baseTitle = session.title;
      session.baseSnapshot = session.snapshot;
      session.version = record?.stateVersion;
      session.persistedPayload = payloadFor(session.title, session.snapshot);
      session.loaded = true;
      publishSession(session);
      if (!adapter) writeLocalCanvasSnapshot(localKey, session.snapshot);
      setSaveState("saved");
      if (session.id) onReady.current?.(session.id);
      return true;
    } catch (cause) {
      if (isCurrent(session)) {
        sessionRef.current = previous;
        publishSession(previous);
        setError(cause instanceof Error ? cause.message : "Failed to create canvas document", errorCodeFor(cause)); setSaveState("error");
      }
      return false;
    }
  };

  const renameDocument = async (nextTitle: string) => {
    const session = sessionRef.current;
    if (!session || !isCurrent(session) || !session.loaded) return false;
    setTitle(String(nextTitle || "").trim() || initialTitle);
    return saveNow();
  };

  const refreshExternal = (retrying = false) => {
    const session = sessionRef.current;
    const refreshKey = `${documentId}:${externalRevision}`;
    if (!session || session.stopped || !isCurrent(session) || !adapter || !documentId || externalRevision === undefined || !session.loaded ||
      session.refreshing || !retrying && session.externalSeen === refreshKey) return;
    const refreshingDocumentId = documentId;
    session.refreshing = true;
    return session.queue.requestSave(async () => {
      try {
        if (!isCurrent(session) || session.stopped) return false;
        const remote = await adapter.get(refreshingDocumentId);
        if (!isCurrent(session)) return false;
        const remoteSnapshot = normalizeCanvasSnapshot(remote.snapshot);
        const remotePayload = payloadFor(remote.title, remoteSnapshot);
        adoptStoredConfirmations(session);
        const confirmedPending = confirmedSubmissionFor(session.submissions, remotePayload, remote.stateVersion, session.version);
        const mergeBase = confirmedPending?.snapshot ?? session.baseSnapshot;
        const mergeBaseTitle = confirmedPending?.title ?? session.baseTitle;
        if (confirmedPending) {
          const receiptWrite = recordSubmissionReceipt(session, confirmedPending, confirmedPending.confirmedStateVersion);
          if (receiptWrite) await receiptWrite;
          if (!isCurrent(session)) return false;
        }
        // Edits may have arrived during the GET or receipt write. Compute a
        // candidate now and validate it before changing either live baseline.
        const local = session.snapshot;
        const merged = mergeRecoverySnapshot(mergeBase, local, remoteSnapshot, session.submissions);
        try {
          createCanvasDocumentTransition(remoteSnapshot, merged, { kind: "content" });
          if (!canvasDocumentContentEqual(local, mergeBase) && !canvasDocumentContentEqual(remoteSnapshot, mergeBase) &&
            !mergeAgrees(mergeBase, local, remoteSnapshot,
              session.submissions.length ? mergeRecoverySnapshot(mergeBase, local, remoteSnapshot, []) : merged, true)) {
            throw new Error("Conflicting canvas edits");
          }
        } catch {
          session.externalSeen = refreshKey;
          session.refreshFailed = false;
          clearScheduledSaves();
          transition(() => {
            resetRetry();
            writeEdit(session);
            if (!session.localError) setError("磁盘上的画布已有更新，暂时未能自动合并。", "CANVAS_DOCUMENT_CONFLICT");
            setSaveState("error");
          });
          return false;
        }
        session.snapshot = merged;
        session.title = mergeRecoveryTitle(mergeBaseTitle, session.title, remote.title, session.submissions);
        session.baseTitle = remote.title;
        session.baseSnapshot = remoteSnapshot;
        session.changes = emptyChanges(); session.transition = undefined;
        session.version = remote.stateVersion;
        session.persistedPayload = payloadFor(remote.title, remoteSnapshot);
        session.submissions = session.submissions.filter(item => mayStillCommit(item, session.version));
        session.externalSeen = refreshKey;
        session.refreshFailed = false;
        transition(() => { resetRetry(); setError(""); publishSession(session); writeEdit(session);
          if (!session.localError) setSaveState(isDirty(session) ? "saving" : "saved"); });
        return true;
      } catch (cause) {
        if (isCurrent(session)) transition(() => {
          // Suppress the immediate refresh scheduler; only the bounded retry
          // path may re-read this failed revision until new progress arrives.
          session.externalSeen = refreshKey;
          session.refreshFailed = true;
          setError(cause instanceof Error ? cause.message : "画布更新暂时不可用。", errorCodeFor(cause));
          setSaveState("error"); scheduleRetry(session, cause, "refresh");
        });
        return false;
      } finally { session.refreshing = false; }
    }, "refresh").then(saved => { if (isCurrent(session)) scheduleRefresh(); return saved; });
  };

  const initialize = () => {
    const emptySnapshot = adapter ? createEmptyCanvasSnapshot() : readLocalCanvasSnapshot(localKey);
    const editor = requestedId && adapter ? openCanvasRecoveryEditor(localKey, requestedId) : { editorId: crypto.randomUUID(), preferredId: null };
    const session: DocumentSession = { identity: requestIdentity, recovery, changes: emptyChanges(), localPending: 0, localLayoutBuffered: false,
      onLocalChange: changed => { if (isCurrent(changed)) {
        if (changed.localError) { error = changed.localError instanceof Error ? changed.localError.message : "本地保存失败";
          errorCode = errorCodeFor(changed.localError); saveState = "error"; }
        emit();
      } }, id: requestedId || null, loaded: !adapter,
      title: initialTitle, snapshot: emptySnapshot, baseTitle: initialTitle, baseSnapshot: emptySnapshot, recoveryBaseline: null,
      persistedPayload: adapter ? null : payloadFor(initialTitle, emptySnapshot), submissions: [], storedDraft: null,
      ...editor, editorDocumentId: requestedId || null, stopped: false, pageDeparted: false,
      queue: createCanvasSaveQueue(), pendingDraft: null, refreshing: false, externalSeen: "" };
    sessionRef.current = session;
    const scopeSessions = ownedSessions.current;
    scopeSessions.add(session);
    publishSession(session);
    if (adapter) void loadSession(session);
    else { setError(""); setSaveState("saved"); }
    return () => {
      const sameScope = stopAllowsBackgroundSave;
      for (const owned of scopeSessions) {
        if (owned.identity !== session.identity) continue;
        owned.pageDeparted = true;
        if (!sameScope) { owned.stopped = true; owned.queue.cancelPending(); }
        // Layout writes are batched during editing; capture their final state
        // synchronously before this editor leaves or changes account/project.
        storeDraft(owned);
        if (owned.id) trackLocalWrite(owned, () => owned.recovery.closeEditor(owned.identity.localKey, owned.id!, owned.editorId));
        // A same-scope project switch can flush its active working editor.
        // Account changes, unmounts and retired alternatives cannot start work.
        if (sameScope && !owned.stopped && owned.loaded && isDirty(owned) && saveState !== "error") {
          // Leaving with a confirmed local copy keeps an ongoing write alive.
          // Only queue a follow-up for genuinely newer edits.
          const alreadySending = owned.queue.pending() && owned.submissions.some(item => item.title === owned.title &&
            canvasDocumentContentEqual(item.snapshot, owned.snapshot));
          if (!alreadySending) void owned.queue.requestSave(() => persistSession(owned));
        }
        scopeSessions.delete(owned);
      }
    };
  };

  const listenStorage = () => {
    const handleStorage = (event: StorageEvent) => {
      const session = sessionRef.current;
      if (!session?.id || event.key && !event.key.startsWith("ahabird.canvas.recovery.")) return;
      if (event.key) {
        try {
          const identity: unknown = JSON.parse(event.key.slice(event.key.indexOf("[")));
          if (!Array.isArray(identity) || identity[0] !== session.identity.localKey || identity[1] !== session.id) return;
        } catch { return; }
      }
      if (!event.key?.startsWith("ahabird.canvas.recovery.receipt.")) session.recovery.refreshLegacy(session.identity.localKey, session.id);
      publishSession(session, false);
    };
    window.addEventListener("storage", handleStorage);
    const unsubscribe = recovery.subscribe(event => {
      const session = sessionRef.current;
      if (session?.id === event.documentId && session.identity.localKey === event.scope) publishSession(session, false);
    });
    return () => { window.removeEventListener("storage", handleStorage); unsubscribe(); };
  };
  const listenPage = () => {
    let lastForegroundAttempt = -Infinity;
    const retryOnReconnect = () => {
      const session = sessionRef.current;
      if (retryTimer !== null && Date.now() < serverRetryAt) return;
      if (session && session === retrySession && isCurrent(session) && (retryTarget !== "save" || isDirty(session))) {
        // Preserve the continuous failure episode while restarting its budget.
        clearRetry(); retryAttempt = 0; setAutoRetryPending(true); runRetry(session);
      }
    };
    const retryOnForeground = () => {
      if (Date.now() - lastForegroundAttempt < 1000) return;
      lastForegroundAttempt = Date.now(); retryOnReconnect();
    };
    const handleVisibility = () => {
      if (document.visibilityState !== "hidden") { retryOnForeground(); return; }
      const session = sessionRef.current;
      // Flush while the page still has execution time. Unload keeps the durable
      // copy as the fallback; no successful cloud write is assumed on departure.
      if (session && isCurrent(session) && isDirty(session) && saveState !== "error") void saveNow();
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      const session = sessionRef.current;
      if (event.persisted && session) transition(() => {
        session.pageDeparted = false;
        if (session.id) trackLocalWrite(session, () =>
          session.recovery.reopenEditor(session.identity.localKey, session.id!, session.editorId));
        publishSession(session);
        if (session.loaded && !isDirty(session) && !session.localError) { resetRetry(); setError(""); setSaveState("saved"); }
      });
      if (event.persisted) retryOnReconnect();
    };
    const handlePageExit = (event: BeforeUnloadEvent) => {
      const session = sessionRef.current;
      if (session) {
        const stored = storeDraft(session);
        const emergency = session.id && session.recovery.asynchronous && (session.localPending > 0 || session.localError)
          ? session.recovery.emergency(session.identity.localKey, session.id, session.editorId, draftFor(session)) : stored;
        if (!emergency) { event.preventDefault(); event.returnValue = ""; }
      }
    };
    const handlePageHide = () => {
      const session = sessionRef.current;
      if (session) { session.pageDeparted = true; storeDraft(session);
        if (session.id && session.recovery.asynchronous && (session.localPending > 0 || session.localError))
          session.recovery.emergency(session.identity.localKey, session.id, session.editorId, draftFor(session));
      }
      if (session?.id) trackLocalWrite(session, () => session.recovery.closeEditor(session.identity.localKey, session.id!, session.editorId));
    };
    window.addEventListener("beforeunload", handlePageExit);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("online", retryOnReconnect);
    window.addEventListener("focus", retryOnForeground);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handlePageShow);
    return () => { window.removeEventListener("beforeunload", handlePageExit); window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("online", retryOnReconnect); window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("focus", retryOnForeground); document.removeEventListener("visibilitychange", handleVisibility); };
  };
  let indexedNodes: CanvasSnapshot["nodes"] | null = null;
  let nodesById = new Map<string, CanvasSnapshot["nodes"][number]>();
  const getNode = (id: string | null | undefined) => {
    if (!id) return undefined;
    if (indexedNodes !== snapshot.nodes) {
      indexedNodes = snapshot.nodes; nodesById = new Map(snapshot.nodes.map(node => [node.id, node]));
    }
    return nodesById.get(id);
  };
  emit();
  return {
    getSnapshot: () => view,
    // Only a durable copy of this exact working branch permits leaving
    // without a cloud ACK. A previous autosave or another tab is insufficient.
    getLeaveState(): "clean" | "local" | "unsaved" {
      const session = sessionRef.current;
      if (!session || !isCurrent(session) || !isDirty(session)) return "clean";
      if (!session.id || session.localError || session.localPending || session.localLayoutBuffered) return "unsaved";
      const stored = session.recovery.read(session.identity.localKey, session.id, session.editorId);
      return matchesDrafts(stored, draftFor(session)) ? "local" : "unsaved";
    },
    getNode,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    subscribeSelector<Selection>(selector: (state: UseCanvasDocumentResult) => Selection,
      listener: (selection: Selection, previous: Selection) => void, equality: (left: Selection, right: Selection) => boolean = Object.is) {
      let selection = selector(view);
      const changed = () => { const next = selector(view); if (!equality(selection, next)) {
        const previous = selection; selection = next; listener(next, previous);
      } };
      listeners.add(changed); return () => { listeners.delete(changed); };
    },
    start() { if (mounted.current) return; mounted.current = true;
      disposeEffects = [initialize(), listenStorage(), listenPage()].filter((value): value is () => void => typeof value === "function"); emit(); scheduleRefresh(); },
    stop({ allowBackgroundSave = false }: { allowBackgroundSave?: boolean } = {}) {
      mounted.current = false; stopAllowsBackgroundSave = allowBackgroundSave;
      resetRetry();
      clearScheduledSaves();
      disposeEffects.forEach(dispose => dispose()); disposeEffects = [];
    },
    configure(options: Pick<UseCanvasDocumentOptions, "onDocumentReady" | "externalRevision" | "saveDelayMs" | "layoutSaveDelayMs">) {
      onReady.current = options.onDocumentReady;
      const nextSaveDelay = options.saveDelayMs ?? 600, nextLayoutDelay = options.layoutSaveDelayMs ?? 10000;
      if (saveDelayMs !== nextSaveDelay) { saveDelayMs = nextSaveDelay; scheduleContentSave(); }
      if (layoutSaveDelayMs !== nextLayoutDelay) {
        layoutSaveDelayMs = nextLayoutDelay;
        if (pendingLayoutSession && isCurrent(pendingLayoutSession)) scheduleLayoutSave(pendingLayoutSession);
      }
      if (externalRevision !== options.externalRevision) { externalRevision = options.externalRevision; scheduleRefresh(); }
    }
  };
}

export type CanvasDocumentController = ReturnType<typeof createCanvasDocumentSession>;
