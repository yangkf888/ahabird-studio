import { createCanvasRecoveryJournal, type CanvasRecoveryJournal, type CanvasRecoveryJournalEvent } from "./canvasRecoveryJournal";
import type { CanvasDocumentTransition } from "./canvasDocumentOperations";
import { applyCanvasRecoveryReceipts, closeCanvasRecoveryEditor, readCanvasRecoveryDraft,
  readCanvasRecoveryDrafts, removeCanvasRecoveryDraft, writeCanvasRecoveryDraft, writeCanvasRecoveryReceipt,
  readCanvasRecoverySources,
  hasCanvasRecoveryEditorDeparted, removeCanvasRecoveryEditorDeparture, reopenCanvasRecoveryEditor,
  type CanvasRecoveryDraft, type CanvasRecoveryEntry, type CanvasRecoverySource, type CanvasRecoverySubmission } from "./canvasPersistence";

/** Legacy storage is an import/emergency path. Normal editing writes the IDB journal. */
export function createCanvasSessionRecovery(journal: CanvasRecoveryJournal | null) {
  const prepared = new Map<string, Promise<void>>();
  const key = (scope: string, documentId: string) => JSON.stringify([scope, documentId]);
  const legacySources = new Map<string, CanvasRecoverySource[]>();
  const sources = (scope: string, documentId: string, refresh = false) => {
    const identity = key(scope, documentId);
    let current = legacySources.get(identity);
    if (!current || refresh) {
      current = readCanvasRecoverySources(scope, documentId);
      legacySources.set(identity, current);
    }
    return current;
  };
  const refreshLegacy = (scope: string, documentId: string) => { sources(scope, documentId, true); };
  const join = (scope: string, documentId: string, entry: CanvasRecoveryEntry | null) => {
    if (!entry) return null;
    const inactive = entry.active && hasCanvasRecoveryEditorDeparted(scope, documentId, entry.editorId)
      ? { ...entry, active: false } : entry;
    return applyCanvasRecoveryReceipts(scope, documentId, inactive);
  };
  const localFailure = () => new Error("本地草稿保存失败，请保留当前页面后重试。");
  return {
    asynchronous: Boolean(journal),
    async prepare(scope: string, documentId: string) {
      if (!journal) return;
      let promise = prepared.get(key(scope, documentId));
      if (!promise) {
        promise = (async () => {
          try {
            await journal.hydrate(scope, documentId);
            for (const source of sources(scope, documentId, true)) await journal.importLegacy(scope, documentId, source);
          } finally {
            // A legacy tab can write B while A is awaiting its IDB commit.
            refreshLegacy(scope, documentId);
          }
          // localStorage has no atomic compare-delete across tabs. Retain the
          // source; the durable raw-content token suppresses only that exact copy.
        })();
        prepared.set(key(scope, documentId), promise);
        void promise.finally(() => { if (prepared.get(key(scope, documentId)) === promise) prepared.delete(key(scope, documentId)); }).catch(() => undefined);
      }
      await promise;
    },
    read(scope: string, documentId: string, editorId: string): CanvasRecoveryDraft | null {
      return journal ? join(scope, documentId, journal.read(scope, documentId, editorId))
        : readCanvasRecoveryDraft(scope, documentId, editorId);
    },
    list(scope: string, documentId: string): CanvasRecoveryEntry[] {
      if (!journal) return readCanvasRecoveryDrafts(scope, documentId);
      const entries = new Map(sources(scope, documentId).filter(source => {
        if (journal.isLegacyImported(scope, documentId, source)) return false;
        return source.entry.editedAt >= journal.legacyRetiredAt(scope, documentId, source.editorId);
      }).map(source => {
        const retiredAt = journal.legacyRetiredAt(scope, documentId, source.editorId);
        const entry = retiredAt >= 0 && source.entry.editedAt === retiredAt ? { ...source.entry, requiresReview: true } : source.entry;
        return [source.editorId, join(scope, documentId, entry)!] as const;
      }));
      for (const entry of journal.list(scope, documentId)) {
        // An unimported source may be a newer emergency even with the same
        // millisecond timestamp. Prepare will preserve it in its own branch.
        if (!entries.has(entry.editorId)) entries.set(entry.editorId, join(scope, documentId, entry)!);
      }
      return [...entries.values()].sort((a, b) => b.editedAt - a.editedAt);
    },
    write(scope: string, documentId: string, editorId: string, draft: CanvasRecoveryDraft, active = true, transition?: CanvasDocumentTransition): void | Promise<void> {
      if (active) reopenCanvasRecoveryEditor(scope, documentId, editorId);
      if (journal) return journal.write(scope, documentId, editorId, draft, active, Date.now(), undefined, transition);
      if (!writeCanvasRecoveryDraft(scope, documentId, draft, editorId, active)) throw localFailure();
    },
    remove(scope: string, documentId: string, editorId: string): void | Promise<void> {
      if (!journal) { removeCanvasRecoveryDraft(scope, documentId, editorId); removeCanvasRecoveryEditorDeparture(scope, documentId, editorId); return; }
      // Retained legacy sources are filtered by durable tokens/tombstones; an
      // async remove must not erase a newer emergency written by another tab.
      return journal.remove(scope, documentId, editorId).then(() => { removeCanvasRecoveryEditorDeparture(scope, documentId, editorId); });
    },
    receipt(scope: string, documentId: string, submission: CanvasRecoverySubmission, version: number): void | Promise<void> {
      // This small immutable receipt also supports an older still-open editor.
      const legacyStored = writeCanvasRecoveryReceipt(scope, documentId, submission, version);
      if (journal) return journal.receipt(scope, documentId, submission, version);
      if (!legacyStored) throw localFailure();
    },
    async flush(scope: string, documentId: string, editorId: string) {
      if (!journal) return;
      const entry = join(scope, documentId, journal.read(scope, documentId, editorId));
      for (const submission of entry?.submissions ?? []) {
        const version = submission.confirmedStateVersion;
        if (version !== undefined && Number.isSafeInteger(version) && version >= 0 &&
          (submission.expectedStateVersion === undefined || version > submission.expectedStateVersion)) {
          // A successful legacy receipt may outlive a failed IDB transaction.
          // Re-store that exact acknowledgment; errors must still block sending.
          await journal.receipt(scope, documentId, submission, version);
        }
      }
      await journal.flush(scope, documentId, editorId);
    },
    closeEditor(scope: string, documentId: string, editorId: string): void | Promise<void> {
      const entry = journal?.read(scope, documentId, editorId);
      closeCanvasRecoveryEditor(scope, documentId, editorId, Boolean(entry));
      if (journal) refreshLegacy(scope, documentId);
      return entry ? journal!.write(scope, documentId, editorId, entry, false, entry.editedAt) : undefined;
    },
    reopenEditor(scope: string, documentId: string, editorId: string): void | Promise<void> {
      reopenCanvasRecoveryEditor(scope, documentId, editorId);
      if (journal) refreshLegacy(scope, documentId);
      const entry = journal?.read(scope, documentId, editorId);
      return entry && !entry.active ? journal!.write(scope, documentId, editorId, entry, true, entry.editedAt) : undefined;
    },
    emergency(scope: string, documentId: string, editorId: string, draft: CanvasRecoveryDraft, active = false) {
      const stored = writeCanvasRecoveryDraft(scope, documentId, draft, editorId, active);
      if (stored && journal) refreshLegacy(scope, documentId);
      return stored;
    },
    refreshLegacy,
    subscribe(listener: (event: CanvasRecoveryJournalEvent) => void) { return journal?.subscribe(listener) ?? (() => {}); }
  };
}
export type CanvasSessionRecovery = ReturnType<typeof createCanvasSessionRecovery>;
const journals = new WeakMap<IDBFactory, CanvasSessionRecovery>();
const legacyRecovery = createCanvasSessionRecovery(null);
export function getCanvasSessionRecovery(): CanvasSessionRecovery {
  if (typeof indexedDB === "undefined") return legacyRecovery;
  let recovery = journals.get(indexedDB);
  if (!recovery) { recovery = createCanvasSessionRecovery(createCanvasRecoveryJournal({ indexedDB })); journals.set(indexedDB, recovery); }
  return recovery;
}
