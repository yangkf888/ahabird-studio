import { applyCanvasDocumentOperations, buildCanvasDocumentOperations, type CanvasDocumentChangeSet, type CanvasDocumentOperations, type CanvasDocumentTransition } from "./canvasDocumentOperations";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";
import { normalizeCanvasSnapshot, type CanvasRecoveryDraft, type CanvasRecoveryEntry, type CanvasRecoveryRequest, type CanvasRecoverySource, type CanvasRecoverySubmission } from "./canvasPersistence";
import type { CanvasSnapshot } from "./types";
import type { V2CanvasSafeSnapshot } from "./v2-canvas-document-client";

export type CanvasRecoveryJournalEvent = { scope: string; documentId: string; editorId?: string };
export type CanvasRecoveryJournalOptions = {
  indexedDB?: IDBFactory;
  databaseName?: string;
  checkpointEvery?: number;
  broadcast?: boolean;
  subtle?: SubtleCrypto;
};
type SubmissionRef = Omit<CanvasRecoverySubmission, "snapshot" | "request"> & {
  snapshotId: string; requestId?: string; request?: CanvasRecoveryRequest;
};
type PendingRef = Omit<NonNullable<CanvasRecoveryDraft["pendingSave"]>, "snapshot"> & { snapshotId: string };
type Branch = {
  key: string; documentKey: string; scope: string; documentId: string; editorId: string;
  revision: number; generation: string; deleted: boolean;
  title: string; baseTitle: string; baseSnapshotId: string; baseStateVersion?: number;
  checkpointId: string; checkpointRevision: number; journalCount: number;
  submissions?: SubmissionRef[]; pendingSave?: PendingRef; active: boolean; editedAt: number; requiresReview?: boolean;
};
type SnapshotRecord = { key: string; documentKey: string; branchKey?: string; shared?: boolean; snapshot: V2CanvasSafeSnapshot };
type DeltaRecord = { key: [string, number]; documentKey: string; branchKey: string; revision: number; operations: CanvasDocumentOperations; changes?: CanvasDocumentChangeSet };
type Receipt = { key: string; documentKey: string; submissionId: string; expectedStateVersion?: number; confirmedStateVersion: number };
type RequestRecord = { key: string; documentKey: string; expectedStateVersion?: number; request: CanvasRecoveryRequest };
type ImportRecord = { key: string; documentKey: string; sourceEditorId: string; sourceEditedAt: number; editorId?: string };
type SnapshotRef = { id: string; snapshot: V2CanvasSafeSnapshot; signature: string; shared?: boolean };
type MemoryBranch = {
  entry: CanvasRecoveryEntry | null; durableEntry: CanvasRecoveryEntry | null; persisted: Branch | null;
  epoch: number; pending: number; error: unknown; refs: Map<string, SnapshotRef>; durableRefs: Set<string>;
};
const STORES = ["branches", "snapshots", "journal", "receipts", "requests", "imports"] as const;
const documentKey = (scope: string, documentId: string) => JSON.stringify([scope, documentId]);
const branchKey = (scope: string, documentId: string, editorId: string) => JSON.stringify([scope, documentId, editorId]);
const receiptKey = (scope: string, documentId: string, submissionId: string) => JSON.stringify([scope, documentId, submissionId]);
const snapshotReferences = (branch: Branch) => branch.deleted ? [] : [branch.baseSnapshotId, branch.checkpointId,
  ...(branch.pendingSave ? [branch.pendingSave.snapshotId] : []), ...(branch.submissions?.map(item => item.snapshotId) ?? [])].filter(Boolean);
const failure = (code: string, message: string) => Object.assign(new Error(message), { code });
const request = <T>(value: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  value.onsuccess = () => resolve(value.result);
  value.onerror = () => reject(value.error ?? failure("CANVAS_JOURNAL_REQUEST_FAILED", "画布恢复记录读取失败。"));
});
function transaction<Result>(db: IDBDatabase, mode: IDBTransactionMode, run: (tx: IDBTransaction) => Promise<Result>): Promise<Result> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...STORES], mode, { durability: mode === "readwrite" ? "strict" : "default" });
    let result: Result, cause: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(cause ?? tx.error ?? failure("CANVAS_JOURNAL_ABORTED", "画布本地保存事务未完成。"));
    tx.onerror = () => { cause ??= tx.error; };
    void run(tx).then(value => { result = value; }).catch(error => {
      cause = error;
      try { tx.abort(); } catch { reject(error); }
    });
  });
}
const emptyMemory = (): MemoryBranch => ({ entry: null, durableEntry: null, persisted: null, epoch: 0,
  pending: 0, error: null, refs: new Map(), durableRefs: new Set() });

/** Synchronous UI state plus an IndexedDB durable outbox. Call hydrate first;
 * await write/flush before sending any recorded submission over the network. */
export function createCanvasRecoveryJournal(options: CanvasRecoveryJournalOptions = {}) {
  const factory = options.indexedDB ?? globalThis.indexedDB;
  const databaseName = options.databaseName ?? "ahabird-canvas-recovery";
  const checkpointEvery = Math.max(1, options.checkpointEvery ?? 32);
  const instanceId = crypto.randomUUID();
  const memory = new Map<string, MemoryBranch>();
  const receipts = new Map<string, Receipt>();
  const receiptErrors = new Map<string, unknown>();
  const imports = new Map<string, ImportRecord>();
  const legacyTokens = new Map<string, { raw: string; token: string }>();
  const hydrated = new Set<string>();
  const queues = new Map<string, Promise<void>>();
  const listeners = new Set<(event: CanvasRecoveryJournalEvent) => void>();
  const wireSnapshots = new WeakMap<CanvasSnapshot, CanvasSnapshot>();
  const wireRequests = new WeakMap<CanvasRecoveryRequest, CanvasRecoveryRequest>();
  const requestSignatures = new WeakMap<CanvasRecoveryRequest, string>();
  const durableRequests = new Map<string, { expectedStateVersion?: number; signature: string }>();
  const signatures = new WeakMap<CanvasSnapshot, string>();
  const sharedSnapshots = new Map<string, string>();
  const pendingInterns = new Map<string, Map<string, Promise<SnapshotRef>>>();
  let closed = false;
  let opened: Promise<IDBDatabase> | null = null;
  const channel = options.broadcast !== false && typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel(`${databaseName}:changes`) : null;
  const emit = (event: CanvasRecoveryJournalEvent, publish = false) => {
    for (const listener of listeners) { try { listener(event); } catch { /* Observers cannot abort a durable write. */ } }
    if (publish && !closed) { try { channel?.postMessage({ ...event, instanceId }); } catch { /* Notification failure is not a failed commit. */ } }
  };
  const assertOpen = () => { if (closed) throw failure("CANVAS_JOURNAL_CLOSED", "画布恢复存储已关闭。"); };
  const open = () => {
    if (!opened) opened = new Promise<IDBDatabase>((resolve, reject) => {
      if (!factory) { reject(failure("CANVAS_JOURNAL_UNAVAILABLE", "浏览器不支持画布本地恢复存储。")); return; }
      const opening = factory.open(databaseName, 3);
      opening.onupgradeneeded = () => {
        for (const name of STORES) {
          if (opening.result.objectStoreNames.contains(name)) continue;
          const store = opening.result.createObjectStore(name, { keyPath: "key" });
          store.createIndex("byDocument", "documentKey");
          if (name === "snapshots" || name === "journal") store.createIndex("byBranch", "branchKey");
        }
      };
      opening.onerror = () => reject(opening.error);
      opening.onblocked = () => reject(failure("CANVAS_JOURNAL_BLOCKED", "画布恢复存储暂时被其他窗口占用。"));
      opening.onsuccess = () => { opening.result.onversionchange = () => opening.result.close(); resolve(opening.result); };
    });
    return opened;
  };
  const enqueue = (key: string, run: () => Promise<void>): Promise<void> => {
    const next = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(run);
    queues.set(key, next);
    // The caller still receives the rejecting promise; retaining a rejected
    // queue must not create an unhandled rejection before flush is awaited.
    void next.catch(() => undefined);
    return next;
  };
  const safeSnapshot = (snapshot: CanvasSnapshot): CanvasSnapshot => {
    let safe = wireSnapshots.get(snapshot);
    if (!safe) { safe = normalizeCanvasSnapshot(getCanvasDocumentProjection(snapshot).safeSnapshot); wireSnapshots.set(snapshot, safe); }
    return safe;
  };
  const copyRequest = (value: CanvasRecoveryRequest | undefined) => {
    if (!value) return undefined;
    let copy = wireRequests.get(value);
    if (!copy) { copy = structuredClone(value); wireRequests.set(value, copy); }
    return copy;
  };
  const requestSignature = (value: CanvasRecoveryRequest) => {
    let signature = requestSignatures.get(value);
    if (!signature) { signature = JSON.stringify(value); requestSignatures.set(value, signature); }
    return signature;
  };
  const copyDraft = (draft: CanvasRecoveryDraft, editorId: string, active: boolean, editedAt: number): CanvasRecoveryEntry => ({
    ...draft, snapshot: safeSnapshot(draft.snapshot), baseSnapshot: safeSnapshot(draft.baseSnapshot), editorId, active, editedAt,
    ...(draft.pendingSave ? { pendingSave: { ...draft.pendingSave, snapshot: safeSnapshot(draft.pendingSave.snapshot) } } : {}),
    ...(draft.submissions ? { submissions: draft.submissions.map(item => ({ ...item, snapshot: safeSnapshot(item.snapshot),
      ...(item.request ? { request: copyRequest(item.request) } : {}) })) } : {})
  });
  const withReceipts = (scope: string, documentId: string, entry: CanvasRecoveryEntry): CanvasRecoveryEntry => {
    if (!entry.submissions) return entry;
    let changed = false;
    const submissions = entry.submissions.map(item => {
      const receipt = receipts.get(receiptKey(scope, documentId, item.id));
      if (!receipt || receipt.expectedStateVersion !== item.expectedStateVersion ||
        receipt.confirmedStateVersion <= (item.confirmedStateVersion ?? -1)) return item;
      changed = true;
      return { ...item, confirmedStateVersion: receipt.confirmedStateVersion };
    });
    return changed ? { ...entry, submissions, pendingSave: submissions[submissions.length - 1] } : entry;
  };
  const intern = async (state: MemoryBranch, snapshot: CanvasSnapshot, docKey: string): Promise<SnapshotRef> => {
    let signature = signatures.get(snapshot);
    const safe = getCanvasDocumentProjection(snapshot).safeSnapshot;
    if (!signature) { signature = JSON.stringify(safe); signatures.set(snapshot, signature); }
    const cached = state.refs.get(signature);
    if (cached?.shared) return cached;
    const subtle = options.subtle ?? globalThis.crypto?.subtle;
    if (!subtle) throw failure("CANVAS_JOURNAL_UNAVAILABLE", "浏览器无法校验画布本地快照，请保留当前页面。");
    let scoped = pendingInterns.get(docKey);
    if (!scoped) { scoped = new Map(); pendingInterns.set(docKey, scoped); }
    let pending = scoped.get(signature);
    if (!pending) {
      const content = signature;
      pending = subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([docKey, content]))).then(digest => {
        const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
        return { id: JSON.stringify(["snapshot-v1", docKey, hash]), snapshot: safe, signature: content, shared: true };
      });
      scoped.set(signature, pending);
      const current = pending, source = scoped;
      void pending.finally(() => { if (source.get(content) === current) source.delete(content);
        if (!source.size && pendingInterns.get(docKey) === source) pendingInterns.delete(docKey); }).catch(() => undefined);
    }
    const ref = await pending;
    state.refs.set(signature, ref);
    return ref;
  };
  // All branch references are read inside the same document write transaction.
  // Legacy UUID snapshots and content-addressed shared snapshots use identical
  // pin rules; an editor can never collect another editor's unknown submission.
  const collectUnreferenced = async (tx: IDBTransaction, docKey: string) => {
    const [branches, snapshots, requests] = await Promise.all([
      request(tx.objectStore("branches").index("byDocument").getAll(docKey)) as Promise<Branch[]>,
      request(tx.objectStore("snapshots").index("byDocument").getAllKeys(docKey)),
      request(tx.objectStore("requests").index("byDocument").getAllKeys(docKey))
    ]);
    const pinned = new Set(branches.flatMap(snapshotReferences));
    const used = new Set(branches.flatMap(branch => branch.deleted ? [] : branch.submissions?.flatMap(item => item.requestId ? [item.requestId] : []) ?? []));
    const removedSnapshots: string[] = [], removedRequests: string[] = [];
    for (const id of snapshots) if (!pinned.has(String(id))) { tx.objectStore("snapshots").delete(id); removedSnapshots.push(String(id)); }
    for (const id of requests) if (!used.has(String(id))) { tx.objectStore("requests").delete(id); removedRequests.push(String(id)); }
    return { removedSnapshots, removedRequests };
  };
  const adoptCollection = (collected: { removedSnapshots: string[]; removedRequests: string[] }) => {
    for (const id of collected.removedSnapshots) sharedSnapshots.delete(id);
    for (const id of collected.removedRequests) durableRequests.delete(id);
  };
  const read = (scope: string, documentId: string, editorId: string) => {
    const entry = memory.get(branchKey(scope, documentId, editorId))?.entry;
    return entry ? withReceipts(scope, documentId, entry) : null;
  };
  const list = (scope: string, documentId: string) => [...memory.entries()].flatMap(([key, state]) => {
    const identity = JSON.parse(key) as string[];
    return identity[0] === scope && identity[1] === documentId && state.entry ? [withReceipts(scope, documentId, state.entry)] : [];
  }).sort((left, right) => right.editedAt - left.editedAt);

  const hydrate = async (scope: string, documentId: string): Promise<void> => {
    assertOpen();
    const key = documentKey(scope, documentId), db = await open();
    const [storedBranches, storedSnapshots, storedDeltas, storedReceipts, storedRequests, storedImports] = await transaction(db, "readonly", tx => Promise.all([
      request(tx.objectStore("branches").index("byDocument").getAll(key)) as Promise<Branch[]>,
      request(tx.objectStore("snapshots").index("byDocument").getAll(key)) as Promise<SnapshotRecord[]>,
      request(tx.objectStore("journal").index("byDocument").getAll(key)) as Promise<DeltaRecord[]>,
      request(tx.objectStore("receipts").index("byDocument").getAll(key)) as Promise<Receipt[]>,
      request(tx.objectStore("requests").index("byDocument").getAll(key)) as Promise<RequestRecord[]>,
      request(tx.objectStore("imports").index("byDocument").getAll(key)) as Promise<ImportRecord[]>
    ]));
    if (closed) return;
    const snapshots = new Map(storedSnapshots.map(item => [item.key, item.snapshot]));
    const normalizedSnapshots = new Map<string, CanvasSnapshot>();
    for (const item of storedSnapshots) if (item.shared) sharedSnapshots.set(item.key, JSON.stringify(item.snapshot));
    const requests = new Map(storedRequests.map(item => [item.key, item.request]));
    for (const item of storedRequests) durableRequests.set(item.key, {
      expectedStateVersion: item.expectedStateVersion, signature: requestSignature(item.request) });
    const resolveSnapshot = (id: string) => {
      const normalized = normalizedSnapshots.get(id);
      if (normalized) return normalized;
      const snapshot = snapshots.get(id);
      if (!snapshot) throw failure("CANVAS_JOURNAL_CORRUPT", "画布恢复快照不完整，请保留本地副本。");
      const result = normalizeCanvasSnapshot(snapshot); normalizedSnapshots.set(id, result); return result;
    };
    for (const receipt of storedReceipts) receipts.set(receipt.key, receipt);
    for (const record of storedImports) imports.set(record.key, record);
    const nextStates = new Map<string, MemoryBranch>();
    for (const stored of storedBranches) {
      const existing = memory.get(stored.key);
      if (existing && (existing.pending || existing.error)) continue;
      if (existing?.persisted && existing.persisted.revision > stored.revision) continue;
      const state = existing ? { ...existing, refs: new Map<string, SnapshotRef>(), durableRefs: new Set<string>() } : emptyMemory();
      state.persisted = stored;
      state.refs.clear(); state.durableRefs.clear();
      const referenced = new Set(snapshotReferences(stored));
      for (const item of storedSnapshots.filter(item => referenced.has(item.key))) {
        const signature = JSON.stringify(item.snapshot);
        if (!state.refs.get(signature)?.shared || item.shared) state.refs.set(signature, { id: item.key, snapshot: item.snapshot, signature, shared: item.shared });
        state.durableRefs.add(item.key);
      }
      if (stored.deleted) { state.entry = null; state.durableEntry = null; nextStates.set(stored.key, state); continue; }
      let head = getCanvasDocumentProjection(resolveSnapshot(stored.checkpointId)).safeSnapshot;
      const deltas = storedDeltas.filter(item => item.branchKey === stored.key && item.revision > stored.checkpointRevision && item.revision <= stored.revision)
        .sort((left, right) => left.revision - right.revision);
      if (deltas.length !== stored.journalCount) throw failure("CANVAS_JOURNAL_CORRUPT", "画布增量恢复记录不完整。");
      for (const delta of deltas) head = applyCanvasDocumentOperations(head, delta.operations);
      const entry: CanvasRecoveryEntry = { editorId: stored.editorId, active: stored.active, editedAt: stored.editedAt,
        ...(stored.requiresReview ? { requiresReview: true } : {}),
        title: stored.title, snapshot: normalizeCanvasSnapshot(head), baseTitle: stored.baseTitle, baseSnapshot: resolveSnapshot(stored.baseSnapshotId),
        ...(stored.baseStateVersion === undefined ? {} : { baseStateVersion: stored.baseStateVersion }),
        ...(stored.submissions ? { submissions: stored.submissions.map(({ snapshotId, requestId, ...item }) => {
          const wireRequest = requestId ? requests.get(requestId) : item.request;
          if (requestId && !wireRequest) throw failure("CANVAS_JOURNAL_CORRUPT", "画布待发送请求记录不完整。");
          return { ...item, snapshot: resolveSnapshot(snapshotId), ...(wireRequest ? { request: wireRequest } : {}) };
        }) } : {}),
        ...(stored.pendingSave ? { pendingSave: { title: stored.pendingSave.title, snapshot: resolveSnapshot(stored.pendingSave.snapshotId),
          ...(stored.pendingSave.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: stored.pendingSave.confirmedStateVersion }) } } : {}) };
      state.entry = withReceipts(scope, documentId, entry); state.durableEntry = state.entry;
      nextStates.set(stored.key, state);
    }
    for (const [id, state] of nextStates) memory.set(id, state);
    hydrated.add(key);
    emit({ scope, documentId });
  };

  const write = (scope: string, documentId: string, editorId: string, draft: CanvasRecoveryDraft, active = true, editedAt = Date.now(),
    source?: ImportRecord, transition?: CanvasDocumentTransition): Promise<void> => {
    try {
      assertOpen();
      const docKey = documentKey(scope, documentId), key = branchKey(scope, documentId, editorId);
      if (!hydrated.has(docKey)) throw failure("CANVAS_JOURNAL_NOT_LOADED", "画布恢复记录尚未加载。");
      const state = memory.get(key) ?? emptyMemory(), epoch = state.epoch;
      const entry = copyDraft(draft, editorId, active, editedAt);
      if (!source) state.entry = entry;
      state.pending += 1; memory.set(key, state);
      if (!source) emit({ scope, documentId, editorId });
      return enqueue(docKey, async () => {
        try {
          if (state.epoch !== epoch) throw failure("CANVAS_JOURNAL_REMOVED", "该画布恢复分支已关闭。");
          const previous = state.persisted, prior = state.durableEntry;
          const revision = (previous?.revision ?? 0) + 1;
          const directTransition = prior && transition?.after === draft.snapshot && prior.snapshot === safeSnapshot(transition.before);
          const operations = directTransition ? transition.operations : prior && prior.snapshot !== entry.snapshot
            ? buildCanvasDocumentOperations(getCanvasDocumentProjection(prior.snapshot).safeSnapshot,
              getCanvasDocumentProjection(entry.snapshot).safeSnapshot) : { version: 1 as const, commands: [] };
          const checkpoint = !prior || !sharedSnapshots.has(previous!.checkpointId) ||
            (previous?.journalCount ?? 0) + Number(operations.commands.length > 0) >= checkpointEvery;
          const needed = [...new Set([entry.baseSnapshot, ...(checkpoint ? [entry.snapshot] : []),
            ...(entry.submissions?.map(item => item.snapshot) ?? []), ...(entry.pendingSave ? [entry.pendingSave.snapshot] : [])])];
          // Hash only new checkpoint/base/submission snapshots, before opening
          // the transaction. Ordinary deltas reuse their immutable base digest.
          const refs = await Promise.all(needed.map(snapshot => intern(state, snapshot, docKey)));
          const uniqueRefs = new Map<string, SnapshotRef>();
          for (const ref of refs) {
            if (uniqueRefs.has(ref.id) && uniqueRefs.get(ref.id)!.signature !== ref.signature)
              throw failure("CANVAS_JOURNAL_SNAPSHOT_CONFLICT", "本地快照摘要与内容不一致，请保留恢复副本。");
            uniqueRefs.set(ref.id, ref);
          }
          const references = new Map(needed.map((snapshot, index) => [snapshot, refs[index].id]));
          const requestRefs: RequestRecord[] = [];
          const reference = (snapshot: CanvasSnapshot) => references.get(snapshot)!;
          const requestReference = (item: CanvasRecoverySubmission) => {
            if (!item.request) return undefined;
            if (item.request.title !== item.title) throw failure("CANVAS_JOURNAL_REQUEST_CONFLICT", "待发送请求标题与提交记录不一致。");
            const id = receiptKey(scope, documentId, item.id);
            requestRefs.push({ key: id, documentKey: docKey, expectedStateVersion: item.expectedStateVersion, request: item.request });
            return id;
          };
          const record: Branch = { key, documentKey: docKey, scope, documentId, editorId, revision,
            generation: previous && !previous.deleted ? previous.generation : crypto.randomUUID(), deleted: false,
            title: entry.title, baseTitle: entry.baseTitle, baseSnapshotId: reference(entry.baseSnapshot),
            ...(entry.baseStateVersion === undefined ? {} : { baseStateVersion: entry.baseStateVersion }),
            checkpointId: checkpoint ? reference(entry.snapshot) : previous!.checkpointId,
            checkpointRevision: checkpoint ? revision : previous!.checkpointRevision,
            journalCount: checkpoint ? 0 : previous!.journalCount + Number(operations.commands.length > 0),
            ...(entry.submissions ? { submissions: entry.submissions.map(({ snapshot, request: wireRequest, ...item }) => ({ ...item,
              snapshotId: reference(snapshot), ...(wireRequest ? { requestId: requestReference({ ...item, snapshot, request: wireRequest }) } : {}) })) } : {}),
            ...(entry.pendingSave ? { pendingSave: { title: entry.pendingSave.title, snapshotId: reference(entry.pendingSave.snapshot),
              ...(entry.pendingSave.confirmedStateVersion === undefined ? {} : { confirmedStateVersion: entry.pendingSave.confirmedStateVersion }) } } : {}),
            active, editedAt, ...(entry.requiresReview ? { requiresReview: true } : {}) };
          const pinned = new Set([record.checkpointId, ...refs.map(ref => ref.id)]);
          let collected = { removedSnapshots: [] as string[], removedRequests: [] as string[] };
          const imported = await transaction(await open(), "readwrite", async tx => {
            if (source) {
              const priorImport = await request(tx.objectStore("imports").get(source.key)) as ImportRecord | undefined;
              if (priorImport) return { record: priorImport, skipped: true };
              const origin = await request(tx.objectStore("branches").get(branchKey(scope, documentId, source.sourceEditorId))) as Branch | undefined;
              const history = await request(tx.objectStore("imports").index("byDocument").getAll(docKey)) as ImportRecord[];
              const importedBranches = await Promise.all(history.filter(item => item.sourceEditorId === source.sourceEditorId && item.editorId)
                .map(item => request(tx.objectStore("branches").get(branchKey(scope, documentId, item.editorId!))) as Promise<Branch | undefined>));
              const retiredAt = Math.max(-1, ...[origin, ...importedBranches].flatMap(item => item?.deleted ? [item.editedAt] : []));
              if (source.sourceEditedAt < retiredAt) {
                const ignored: ImportRecord = { ...source, editorId: undefined };
                tx.objectStore("imports").put(ignored);
                return { record: ignored, skipped: true };
              }
              if (retiredAt >= 0 && source.sourceEditedAt === retiredAt) {
                // Equal millisecond timestamps cannot distinguish a new edit
                // from an old tab only changing metadata after deletion.
                record.requiresReview = true;
                entry.requiresReview = true;
              }
            }
            const stored = await request(tx.objectStore("branches").get(key)) as Branch | undefined;
            if (state.epoch !== epoch) throw failure("CANVAS_JOURNAL_REMOVED", "该画布恢复分支已关闭。");
            if ((stored?.revision ?? 0) !== (previous?.revision ?? 0) || stored?.generation !== previous?.generation)
              throw failure("CANVAS_JOURNAL_CONFLICT", "另一个编辑器已更新该恢复副本，请保留当前修改后重新加载。");
            for (const ref of uniqueRefs.values()) {
              const known = sharedSnapshots.get(ref.id);
              if (known !== undefined && known !== ref.signature)
                throw failure("CANVAS_JOURNAL_SNAPSHOT_CONFLICT", "本地快照摘要与内容不一致，请保留恢复副本。");
              if (known !== undefined) {
                if (await request(tx.objectStore("snapshots").getKey(ref.id)) === undefined) tx.objectStore("snapshots").put({
                  key: ref.id, documentKey: docKey, shared: true, snapshot: ref.snapshot } satisfies SnapshotRecord);
              } else {
                const existing = await request(tx.objectStore("snapshots").get(ref.id)) as SnapshotRecord | undefined;
                if (existing && (existing.documentKey !== docKey || JSON.stringify(existing.snapshot) !== ref.signature))
                  throw failure("CANVAS_JOURNAL_SNAPSHOT_CONFLICT", "本地快照摘要与内容不一致，请保留恢复副本。");
                if (!existing) tx.objectStore("snapshots").put({
                  key: ref.id, documentKey: docKey, shared: true, snapshot: ref.snapshot } satisfies SnapshotRecord);
              }
            }
            for (const ref of requestRefs) {
              const known = durableRequests.get(ref.key), signature = requestSignature(ref.request);
              if (known && (known.signature !== signature || known.expectedStateVersion !== ref.expectedStateVersion))
                throw failure("CANVAS_JOURNAL_REQUEST_CONFLICT", "同一提交标识不能重用于不同请求。");
              if (known) {
                // Another tab may have compacted an unreferenced request since
                // hydration. Checking its key avoids rewriting the full body.
                if (await request(tx.objectStore("requests").getKey(ref.key)) === undefined) tx.objectStore("requests").put(ref);
              } else {
                const existing = await request(tx.objectStore("requests").get(ref.key)) as RequestRecord | undefined;
                if (existing && (existing.expectedStateVersion !== ref.expectedStateVersion || requestSignature(existing.request) !== signature))
                  throw failure("CANVAS_JOURNAL_REQUEST_CONFLICT", "同一提交标识不能重用于不同请求。");
                if (!existing) tx.objectStore("requests").put(ref);
              }
            }
            if (!checkpoint && operations.commands.length) tx.objectStore("journal").put({
              key: [key, revision], documentKey: docKey, branchKey: key, revision, operations,
              ...(directTransition ? { changes: { kind: transition.changes.kind, affectedNodeIds: transition.changes.affectedNodeIds,
                affectedEdgeIds: transition.changes.affectedEdgeIds, affectedGroupIds: transition.changes.affectedGroupIds } } : {}) } satisfies DeltaRecord);
            tx.objectStore("branches").put(record);
            if (source) tx.objectStore("imports").put(source);
            if (checkpoint) {
              const deltas = await request(tx.objectStore("journal").index("byBranch").getAllKeys(key));
              // Every submission has its own immutable snapshot, so deleting
              // checkpointed deltas cannot discard an unknown request's base.
              for (const id of deltas) tx.objectStore("journal").delete(id);
              collected = await collectUnreferenced(tx, docKey);
            }
            return source ? { record: source, skipped: false } : null;
          });
          if (imported) imports.set(imported.record.key, imported.record);
          if (imported?.skipped) {
            if (memory.get(key) === state) memory.delete(key);
            emit({ scope, documentId }, true);
            return;
          }
          if (source) state.entry = entry;
          state.persisted = record; state.durableEntry = entry;
          for (const ref of refs) { state.durableRefs.add(ref.id); sharedSnapshots.set(ref.id, ref.signature); }
          for (const ref of requestRefs) durableRequests.set(ref.key, { expectedStateVersion: ref.expectedStateVersion, signature: requestSignature(ref.request) });
          adoptCollection(collected);
          if (checkpoint) {
            state.refs = new Map([...state.refs].filter(([, ref]) => pinned.has(ref.id)));
            state.durableRefs = pinned;
          }
          if (state.epoch === epoch) state.error = null;
          emit({ scope, documentId, editorId }, true);
        } catch (error) {
          if (source && !state.persisted && memory.get(key) === state) memory.delete(key);
          else if (state.epoch === epoch) state.error = error;
          throw error;
        }
        finally { state.pending -= 1; }
      });
    } catch (error) { return Promise.reject(error); }
  };

  const isLegacyImported = (scope: string, documentId: string, source: CanvasRecoverySource) => {
    const cached = legacyTokens.get(branchKey(scope, documentId, source.editorId));
    return cached?.raw === source.raw && imports.has(cached.token);
  };
  const importToken = async (scope: string, documentId: string, source: CanvasRecoverySource) => {
    const identity = branchKey(scope, documentId, source.editorId), cached = legacyTokens.get(identity);
    if (cached?.raw === source.raw) return cached.token;
    const subtle = options.subtle ?? globalThis.crypto?.subtle;
    if (!subtle) throw failure("CANVAS_JOURNAL_UNAVAILABLE", "浏览器无法校验旧画布副本，请保留本地记录。");
    const digest = await subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([scope, documentId, source.editorId, source.raw])));
    const token = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
    // Only the latest observed raw source is cached per legacy editor. The IDB
    // ledger stores fixed-size digests, not another copy of the legacy graph.
    legacyTokens.set(identity, { raw: source.raw, token });
    return token;
  };
  const branchState = (scope: string, documentId: string, editorId: string) => {
    const record = memory.get(branchKey(scope, documentId, editorId))?.persisted;
    return record ? { deleted: record.deleted, editedAt: record.editedAt, generation: record.generation } : null;
  };
  const legacyRetiredAt = (scope: string, documentId: string, editorId: string) => {
    const ids = [editorId, ...[...imports.values()].filter(item => item.documentKey === documentKey(scope, documentId) &&
      item.sourceEditorId === editorId && item.editorId).map(item => item.editorId!)];
    return Math.max(-1, ...ids.flatMap(id => { const branch = branchState(scope, documentId, id); return branch?.deleted ? [branch.editedAt] : []; }));
  };
  const importLegacy = async (scope: string, documentId: string, source: CanvasRecoverySource): Promise<void> => {
    const token = await importToken(scope, documentId, source);
    if (imports.has(token)) return;
    const editorId = `legacy-import:${crypto.randomUUID()}`;
    await write(scope, documentId, editorId, source.entry, source.entry.active, source.entry.editedAt, {
      key: token, documentKey: documentKey(scope, documentId), sourceEditorId: source.editorId,
      sourceEditedAt: source.entry.editedAt, editorId
    });
    // A competing tab may have won the token and stored a different branch ID.
    // Do not hide the retained source before that winning head is locally visible.
    await hydrate(scope, documentId);
  };

  const receipt = (scope: string, documentId: string, submission: CanvasRecoverySubmission, version: number): Promise<void> => {
    try {
      assertOpen();
      if (!Number.isSafeInteger(version) || version < 0 || submission.expectedStateVersion !== undefined && version <= submission.expectedStateVersion)
        throw failure("CANVAS_JOURNAL_INVALID_RECEIPT", "保存确认版本未推进。");
      const docKey = documentKey(scope, documentId), key = receiptKey(scope, documentId, submission.id);
      const value: Receipt = { key, documentKey: docKey, submissionId: submission.id,
        ...(submission.expectedStateVersion === undefined ? {} : { expectedStateVersion: submission.expectedStateVersion }), confirmedStateVersion: version };
      return enqueue(docKey, async () => {
        try {
          const stored = await transaction(await open(), "readwrite", async tx => {
            const prior = await request(tx.objectStore("receipts").get(key)) as Receipt | undefined;
            if (prior && prior.expectedStateVersion !== submission.expectedStateVersion)
              throw failure("CANVAS_JOURNAL_RECEIPT_CONFLICT", "保存确认与原请求不匹配。");
            const next = prior ?? value;
            if (!prior) tx.objectStore("receipts").put(next);
            return next;
          });
          receipts.set(key, stored); receiptErrors.delete(key); emit({ scope, documentId }, true);
        } catch (error) { receiptErrors.set(key, error); throw error; }
      });
    } catch (error) { return Promise.reject(error); }
  };

  const remove = (scope: string, documentId: string, editorId: string): Promise<void> => {
    try {
      assertOpen();
      const docKey = documentKey(scope, documentId), key = branchKey(scope, documentId, editorId);
      if (!hydrated.has(docKey)) throw failure("CANVAS_JOURNAL_NOT_LOADED", "画布恢复记录尚未加载。");
      const state = memory.get(key) ?? emptyMemory(); state.epoch += 1;
      const epoch = state.epoch, removedAt = Date.now(); state.entry = null; state.pending += 1; memory.set(key, state); emit({ scope, documentId, editorId });
      return enqueue(docKey, async () => {
        try {
          let collected = { removedSnapshots: [] as string[], removedRequests: [] as string[] };
          const tombstone = await transaction(await open(), "readwrite", async tx => {
            const prior = await request(tx.objectStore("branches").get(key)) as Branch | undefined;
            if ((prior?.revision ?? 0) !== (state.persisted?.revision ?? 0) || prior?.generation !== state.persisted?.generation)
              throw failure("CANVAS_JOURNAL_CONFLICT", "另一个编辑器已更新该恢复副本，删除未生效。");
            const record: Branch = { key, documentKey: docKey, scope, documentId, editorId, revision: (prior?.revision ?? 0) + 1,
              generation: crypto.randomUUID(), deleted: true, title: "", baseTitle: "", baseSnapshotId: "", checkpointId: "",
              checkpointRevision: 0, journalCount: 0, active: false, editedAt: removedAt };
            tx.objectStore("branches").put(record);
            const keys = await request(tx.objectStore("journal").index("byBranch").getAllKeys(key));
            for (const id of keys) tx.objectStore("journal").delete(id);
            collected = await collectUnreferenced(tx, docKey);
            return record;
          });
          state.persisted = tombstone; state.durableEntry = null; state.refs.clear(); state.durableRefs.clear();
          adoptCollection(collected);
          if (state.epoch === epoch) state.error = null;
          emit({ scope, documentId, editorId }, true);
        } catch (error) { if (state.epoch === epoch) state.error = error; throw error; }
        finally { state.pending -= 1; }
      });
    } catch (error) { return Promise.reject(error); }
  };
  const flush = async (scope: string, documentId: string, editorId: string): Promise<void> => {
    assertOpen();
    const key = documentKey(scope, documentId);
    let pending: Promise<void> | undefined;
    do { pending = queues.get(key); await pending?.catch(() => undefined); } while (pending !== queues.get(key));
    assertOpen();
    const state = memory.get(branchKey(scope, documentId, editorId));
    if (state?.error) throw state.error;
    const referencedReceipts = new Set(state?.entry?.submissions?.map(item => receiptKey(scope, documentId, item.id)) ?? []);
    for (const [id, error] of receiptErrors) if (referencedReceipts.has(id)) throw error;
    if (!state?.entry) throw failure("CANVAS_JOURNAL_REMOVED", "该画布恢复分支已关闭。");
  };
  if (channel) channel.onmessage = event => {
    const value = event.data as Partial<CanvasRecoveryJournalEvent> & { instanceId?: string };
    if (!value || value.instanceId === instanceId || typeof value.scope !== "string" || typeof value.documentId !== "string" || closed) return;
    if (hydrated.has(documentKey(value.scope, value.documentId))) void hydrate(value.scope, value.documentId).catch(() => {
      emit({ scope: value.scope!, documentId: value.documentId! });
    });
  };
  return {
    hydrate, read, list, write, receipt, remove, flush, branchState, legacyRetiredAt, isLegacyImported, importLegacy,
    subscribe(listener: (event: CanvasRecoveryJournalEvent) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async close() {
      if (closed) return;
      closed = true; channel?.close(); listeners.clear();
      await Promise.allSettled([...queues.values()]);
      if (opened) (await opened.catch(() => null))?.close();
    }
  };
}

export type CanvasRecoveryJournal = ReturnType<typeof createCanvasRecoveryJournal>;
