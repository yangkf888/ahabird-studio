// @vitest-environment jsdom
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCanvasRecoveryJournal, type CanvasRecoveryJournal } from "./canvasRecoveryJournal";
import { addCanvasNode, createEmptyCanvasSnapshot, updateCanvasNodeData } from "./canvasState";
import { buildCanvasDocumentOperations } from "./canvasDocumentOperations";
import { getCanvasDocumentProjection } from "./canvasDocumentProjection";
import type { CanvasRecoveryDraft, CanvasRecoverySubmission } from "./canvasPersistence";

let factory: IDBFactory, name: string;
let journals: CanvasRecoveryJournal[];
beforeEach(() => { factory = new IDBFactory(); name = `canvas-journal-${crypto.randomUUID()}`; journals = []; });
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(journals.map(item => item.close())); });
function create(checkpointEvery = 32, broadcast = false, subtle = webcrypto.subtle as SubtleCrypto) {
  const journal = createCanvasRecoveryJournal({ indexedDB: factory, databaseName: name, checkpointEvery, broadcast, subtle });
  journals.push(journal); return journal;
}
const base = () => addCanvasNode(createEmptyCanvasSnapshot(), { id: "note", kind: "text", title: "Note", position: { x: 0, y: 0 }, data: { outputText: "A" } });
const edit = (snapshot: ReturnType<typeof base>, text: string) => updateCanvasNodeData(snapshot, "note", { outputText: text });
const draft = (text = "A", original = base()): CanvasRecoveryDraft => ({ title: "Board", snapshot: edit(original, text), baseTitle: "Board", baseSnapshot: original,
  baseStateVersion: 1, submissions: [] });
async function rows(store: string): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const opening = factory.open(name);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result, tx = db.transaction(store), get = tx.objectStore(store).getAll();
      get.onsuccess = () => resolve(get.result); get.onerror = () => reject(get.error); tx.oncomplete = () => db.close();
    };
  });
}
async function seedLegacyRecords(run: (tx: IDBTransaction) => void): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const opening = factory.open(name, 3);
    opening.onsuccess = () => resolve(opening.result); opening.onerror = () => reject(opening.error); });
  return new Promise((resolve, reject) => { const tx = db.transaction(["branches", "snapshots"], "readwrite");
    tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => { db.close(); reject(tx.error); }; run(tx); });
}

describe("Canvas IndexedDB recovery journal", () => {
  it("shares one immutable snapshot across concurrent editors in the same scope and document", async () => {
    const left = create(), right = create(), original = base();
    await left.hydrate("user", "board"); await right.hydrate("user", "board");
    await Promise.all([left.write("user", "board", "left", draft("A", original)), right.write("user", "board", "right", draft("A", original))]);
    const snapshots = await rows("snapshots");
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ shared: true, documentKey: '["user","board"]' });
    expect(snapshots[0]).not.toHaveProperty("branchKey");
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "left")?.baseSnapshot).toBe(reopened.read("user", "board", "right")?.baseSnapshot);
  });

  it("never shares identical content across accounts, workspaces or documents", async () => {
    const journal = create(), original = base();
    for (const [scope, document] of [["user-a:personal", "one"], ["user-b:personal", "one"], ["user-a:team", "one"], ["user-a:personal", "two"]]) {
      await journal.hydrate(scope, document); await journal.write(scope, document, "editor", draft("A", original));
    }
    const snapshots = await rows("snapshots") as { key: string; documentKey: string }[];
    expect(snapshots).toHaveLength(4);
    expect(new Set(snapshots.map(item => item.key)).size).toBe(4);
    expect(new Set(snapshots.map(item => item.documentKey)).size).toBe(4);
  });

  it("preserves another branch's checkpoint, baseline and unknown submission when deleting and compacting shared content", async () => {
    const journal = create(1), original = base();
    const submission = { id: "pending", title: "Board", snapshot: edit(original, "B"), expectedStateVersion: 1 };
    await journal.hydrate("user", "board");
    for (const editor of ["one", "two"]) await journal.write("user", "board", editor, { ...draft("C", original), submissions: [submission] });
    expect(await rows("snapshots")).toHaveLength(3);
    await journal.remove("user", "board", "one");
    expect(await rows("snapshots")).toHaveLength(3);
    await journal.write("user", "board", "two", { ...draft("D", original), submissions: [submission] });
    expect(await rows("snapshots")).toHaveLength(3);
    await journal.write("user", "board", "two", { ...draft("C", original), submissions: [submission] });
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "one")).toBeNull();
    expect(reopened.read("user", "board", "two")?.snapshot.nodes[0].data.outputText).toBe("C");
    expect(reopened.read("user", "board", "two")?.submissions?.[0].snapshot.nodes[0].data.outputText).toBe("B");
    await journal.remove("user", "board", "two");
    expect(await rows("snapshots")).toHaveLength(0);
  });

  it("reads schema-3 UUID snapshots and migrates only written branches without deleting another legacy branch", async () => {
    const first = create(), original = base(); await first.hydrate("user", "board");
    for (const editor of ["one", "two"]) await first.write("user", "board", editor, draft("A", original));
    const branches = await rows("branches") as { key: string; editorId: string; baseSnapshotId: string; checkpointId: string }[];
    const snapshots = await rows("snapshots") as { key: string; snapshot: unknown }[];
    await first.close();
    await seedLegacyRecords(tx => {
      for (const stored of snapshots) tx.objectStore("snapshots").delete(stored.key);
      for (const branch of branches) {
        const id = `legacy-${branch.editorId}`;
        tx.objectStore("snapshots").put({ key: id, documentKey: '["user","board"]', branchKey: branch.key, snapshot: snapshots[0].snapshot });
        tx.objectStore("branches").put({ ...branch, baseSnapshotId: id, checkpointId: id });
      }
    });
    const journal = create(); await journal.hydrate("user", "board");
    expect(journal.read("user", "board", "two")?.snapshot.nodes[0].data.outputText).toBe("A");
    await journal.write("user", "board", "one", draft("B", original));
    expect(await rows("snapshots")).toEqual(expect.arrayContaining([expect.objectContaining({ key: "legacy-two" })]));
    expect((await rows("snapshots") as { key: string }[]).some(item => item.key === "legacy-one")).toBe(false);
    await journal.write("user", "board", "two", draft("C", original));
    expect((await rows("snapshots") as { shared?: boolean }[]).every(item => item.shared === true)).toBe(true);
    expect(await rows("snapshots")).toHaveLength(3);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "one")?.baseSnapshot).toBe(reopened.read("user", "board", "two")?.baseSnapshot);
  });

  it("hashes no full graph during 40 deltas and hashes only the new immutable submission when needed", async () => {
    const digest = vi.fn((webcrypto.subtle as SubtleCrypto).digest.bind(webcrypto.subtle));
    const journal = create(100, false, { digest } as unknown as SubtleCrypto), original = base();
    await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", draft("A", original));
    expect(digest).toHaveBeenCalledTimes(1); digest.mockClear();
    for (let i = 0; i < 40; i += 1) await journal.write("user", "board", "editor", draft(`typed-${i}`, original));
    expect(digest).not.toHaveBeenCalled();
    const latest = draft("typed-39", original);
    await journal.write("user", "board", "editor", { ...latest, submissions: [{ id: "new-submit", title: "Board", snapshot: latest.snapshot, expectedStateVersion: 1 }] });
    expect(digest).toHaveBeenCalledTimes(1);
  });

  it("does not publish a shared snapshot or head after an aborted new-branch transaction", async () => {
    const journal = create(), original = base(); await journal.hydrate("user", "board"); await journal.write("user", "board", "one", draft("A", original));
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "branches") throw new DOMException("Storage full", "QuotaExceededError");
      return originalPut.apply(this, args);
    });
    await expect(journal.write("user", "board", "two", draft("B", original))).rejects.toBeTruthy();
    expect(await rows("snapshots")).toHaveLength(1);
    await expect(journal.flush("user", "board", "two")).rejects.toBeTruthy();
    put.mockRestore(); await journal.write("user", "board", "two", draft("B", original));
    expect(await rows("snapshots")).toHaveLength(2);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "one")?.snapshot.nodes[0].data.outputText).toBe("A");
    expect(reopened.read("user", "board", "two")?.snapshot.nodes[0].data.outputText).toBe("B");
  });

  it("rejects inconsistent content under a colliding digest rather than overwriting a shared snapshot", async () => {
    const journal = create(1, false, { digest: async () => new ArrayBuffer(32) } as unknown as SubtleCrypto), original = base();
    await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", draft("A", original));
    await expect(journal.write("user", "board", "editor", draft("B", original))).rejects.toMatchObject({ code: "CANVAS_JOURNAL_SNAPSHOT_CONFLICT" });
    expect(await rows("snapshots")).toHaveLength(1);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("A");
  });

  it("publishes edits synchronously, but waits for durable transactions before flush can allow sending", async () => {
    const journal = create(), listener = vi.fn(); journal.subscribe(listener);
    await journal.hydrate("user", "board");
    const writing = journal.write("user", "board", "editor", draft("B"));
    expect(journal.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("B");
    let sent = false;
    const sending = journal.flush("user", "board", "editor").then(() => { sent = true; });
    expect(sent).toBe(false);
    await writing; await sending;
    expect(sent).toBe(true);
    expect(listener).toHaveBeenCalledWith({ scope: "user", documentId: "board", editorId: "editor" });
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("B");
  });

  it("isolates account, document and editor identities", async () => {
    const journal = create();
    for (const [scope, doc, editor, text] of [["u1", "d1", "e1", "A"], ["u1", "d1", "e2", "B"], ["u2", "d1", "e1", "C"], ["u1", "d2", "e1", "D"]]) {
      await journal.hydrate(scope, doc); await journal.write(scope, doc, editor, draft(text));
    }
    expect(journal.list("u1", "d1").map(item => item.editorId).sort()).toEqual(["e1", "e2"]);
    expect(journal.read("u2", "d1", "e1")?.snapshot.nodes[0].data.outputText).toBe("C");
    expect(journal.read("u1", "d2", "e1")?.snapshot.nodes[0].data.outputText).toBe("D");
  });

  it("appends only changed records during typing instead of rewriting current and baseline graphs", async () => {
    const journal = create(100), original = base();
    for (let i = 1; i < 100; i += 1) original.nodes.push({ id: `note-${i}`, type: "text", position: { x: i * 100, y: 0 },
      data: { kind: "text", title: `Note ${i}`, outputText: "x".repeat(2000) } });
    await journal.hydrate("user", "board");
    await journal.write("user", "board", "editor", draft("A", original));
    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    for (let i = 0; i < 40; i += 1) await journal.write("user", "board", "editor", draft(`typed-${i}`, original));
    const snapshotWrites = put.mock.contexts.filter(store => (store as IDBObjectStore).name === "snapshots");
    const journalWrites = put.mock.calls.filter((_, index) => (put.mock.contexts[index] as IDBObjectStore).name === "journal");
    expect(snapshotWrites).toHaveLength(0);
    expect(journalWrites).toHaveLength(40);
    expect(JSON.stringify(put.mock.calls).length).toBeLessThan(100_000);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("typed-39");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes).toHaveLength(100);
  });

  it("retains unknown submitted snapshots and exact request bodies when checkpoint compaction drops old deltas", async () => {
    const journal = create(2), original = base(), submitted = edit(original, "submitted-B");
    const submission: CanvasRecoverySubmission = { id: "mutation-1", title: "Board", snapshot: submitted, expectedStateVersion: 1,
      request: { title: "Board", operations: buildCanvasDocumentOperations(getCanvasDocumentProjection(original).safeSnapshot,
        getCanvasDocumentProjection(submitted).safeSnapshot) } };
    await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", draft("A", original));
    await journal.write("user", "board", "editor", { ...draft("submitted-B", original), submissions: [submission], pendingSave: submission });
    await journal.write("user", "board", "editor", { ...draft("A", original), submissions: [submission], pendingSave: submission });
    expect(await rows("journal")).toHaveLength(0);
    const reopened = create(); await reopened.hydrate("user", "board");
    const restored = reopened.read("user", "board", "editor")!;
    expect(restored.snapshot.nodes[0].data.outputText).toBe("A");
    expect(restored.submissions?.[0].snapshot.nodes[0].data.outputText).toBe("submitted-B");
    expect(restored.submissions?.[0].request).toEqual(submission.request);
    expect(restored.submissions?.[0].confirmedStateVersion).toBeUndefined();
  });

  it("stores a pending full wire request once, rather than copying it into every journal head", async () => {
    const journal = create(100), original = base();
    for (let i = 1; i < 100; i += 1) original.nodes.push({ id: `note-${i}`, type: "text", position: { x: i * 100, y: 0 },
      data: { kind: "text", title: `Note ${i}`, outputText: "x".repeat(2000) } });
    const submission: CanvasRecoverySubmission = { id: "full-mutation", title: "Board", snapshot: original, expectedStateVersion: 1,
      request: { title: "Board", snapshot: getCanvasDocumentProjection(original).safeSnapshot } };
    await journal.hydrate("user", "board");
    await journal.write("user", "board", "editor", { ...draft("A", original), submissions: [submission] });
    const put = vi.spyOn(IDBObjectStore.prototype, "put");
    for (let i = 0; i < 40; i += 1) await journal.write("user", "board", "editor", { ...draft(`typed-${i}`, original), submissions: [submission] });
    expect(put.mock.contexts.filter(store => ["requests", "snapshots"].includes((store as IDBObjectStore).name))).toHaveLength(0);
    expect(JSON.stringify(put.mock.calls).length).toBeLessThan(100_000);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.submissions?.[0].request).toEqual(submission.request);
  });

  it("rejects reusing a persisted mutation id with a different wire request", async () => {
    const journal = create(), original = base();
    const submission: CanvasRecoverySubmission = { id: "mutation", title: "First", snapshot: original, expectedStateVersion: 1, request: { title: "First" } };
    await journal.hydrate("user", "board");
    await journal.write("user", "board", "editor", { ...draft("A", original), submissions: [submission] });
    const different = { ...submission, title: "Different", request: { title: "Different" } };
    await expect(journal.write("user", "board", "editor", { ...draft("B", original), submissions: [different] }))
      .rejects.toMatchObject({ code: "CANVAS_JOURNAL_REQUEST_CONFLICT" });
    await expect(journal.flush("user", "board", "editor")).rejects.toMatchObject({ code: "CANVAS_JOURNAL_REQUEST_CONFLICT" });
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.submissions?.[0].request).toEqual({ title: "First" });
  });

  it("retains another editor's shared request when a checkpoint retires this editor's submission", async () => {
    const journal = create(1), original = base();
    const submission: CanvasRecoverySubmission = { id: "shared", title: "Renamed", snapshot: original, expectedStateVersion: 1, request: { title: "Renamed" } };
    await journal.hydrate("user", "board");
    for (const editor of ["one", "two"]) await journal.write("user", "board", editor, { ...draft("A", original), submissions: [submission] });
    await journal.write("user", "board", "one", draft("B", original));
    expect(await rows("requests")).toHaveLength(1);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "two")?.submissions?.[0].request).toEqual(submission.request);
  });

  it("adds a late receipt only to its submission, preserving newer local edits", async () => {
    const journal = create(), original = base();
    const submission = { id: "mutation", title: "Board", snapshot: edit(original, "B"), expectedStateVersion: 1 };
    await journal.hydrate("user", "board");
    await journal.write("user", "board", "editor", { ...draft("B", original), submissions: [submission] });
    await journal.write("user", "board", "editor", { ...draft("C", original), submissions: [submission] });
    await journal.receipt("user", "board", submission, 2);
    expect(journal.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("C");
    expect(journal.read("user", "board", "editor")?.submissions?.[0].confirmedStateVersion).toBe(2);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("C");
    expect(reopened.read("user", "board", "editor")?.submissions?.[0].confirmedStateVersion).toBe(2);
  });

  it("does not revive a removed head when a delayed ACK still confirms another editor's copy", async () => {
    const journal = create(), original = base();
    const submission = { id: "mutation", title: "Board", snapshot: edit(original, "B"), expectedStateVersion: 1 };
    await journal.hydrate("user", "board");
    for (const editor of ["old", "copy"]) await journal.write("user", "board", editor, { ...draft("C", original), submissions: [submission] });
    await journal.remove("user", "board", "old"); await journal.receipt("user", "board", submission, 2);
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "old")).toBeNull();
    expect(reopened.read("user", "board", "copy")?.submissions?.[0].confirmedStateVersion).toBe(2);
    expect(reopened.read("user", "board", "copy")?.snapshot.nodes[0].data.outputText).toBe("C");
  });

  it("tombstones queued old writes and permits a later explicit new branch", async () => {
    const journal = create(); await journal.hydrate("user", "board");
    const writing = journal.write("user", "board", "editor", draft("old"));
    const removing = journal.remove("user", "board", "editor");
    await expect(writing).rejects.toMatchObject({ code: "CANVAS_JOURNAL_REMOVED" });
    await removing;
    await expect(journal.flush("user", "board", "editor")).rejects.toMatchObject({ code: "CANVAS_JOURNAL_REMOVED" });
    await journal.write("user", "board", "editor", draft("new"));
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("new");
  });

  it("does not let an already-started stale transaction revive a branch removed while its read is pending", async () => {
    const journal = create(); await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", draft("A"));
    const originalGet = IDBObjectStore.prototype.get;
    let removing!: Promise<void>, scheduled = false;
    const get = vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (this: IDBObjectStore, ...args) {
      const result = originalGet.apply(this, args);
      if (this.name === "branches" && !scheduled) {
        scheduled = true; queueMicrotask(() => { removing = journal.remove("user", "board", "editor"); });
      }
      return result;
    });
    await expect(journal.write("user", "board", "editor", draft("late-B"))).rejects.toMatchObject({ code: "CANVAS_JOURNAL_REMOVED" });
    await removing; get.mockRestore();
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")).toBeNull();
  });

  it("rejects a stale writer after another instance removes the same editor", async () => {
    const first = create(); await first.hydrate("user", "board"); await first.write("user", "board", "editor", draft("A"));
    const stale = create(); await stale.hydrate("user", "board");
    await first.remove("user", "board", "editor");
    await expect(stale.write("user", "board", "editor", draft("stale"))).rejects.toMatchObject({ code: "CANVAS_JOURNAL_CONFLICT" });
    await expect(stale.flush("user", "board", "editor")).rejects.toMatchObject({ code: "CANVAS_JOURNAL_CONFLICT" });
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")).toBeNull();
  });

  it.each(["QuotaExceededError", "abort"])("rejects flush on %s without partial persistence and retries from the durable checkpoint", async mode => {
    const journal = create(), original = base(); await journal.hydrate("user", "board");
    await journal.write("user", "board", "editor", draft("A", original));
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "journal") {
        if (mode === "abort") { const result = originalPut.apply(this, args); this.transaction.abort(); return result; }
        throw new DOMException("Storage is full", "QuotaExceededError");
      }
      return originalPut.apply(this, args);
    });
    await expect(journal.write("user", "board", "editor", draft("B", original))).rejects.toBeTruthy();
    await expect(journal.flush("user", "board", "editor")).rejects.toBeTruthy();
    put.mockRestore();
    await journal.hydrate("user", "board");
    expect(journal.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("B");
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("A");
    await journal.write("user", "board", "editor", draft("C", original)); await journal.flush("user", "board", "editor");
    await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("C");
  });

  it("keeps pending local edits while a hydrate reads another instance's updates", async () => {
    const journal = create(); await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", draft("A"));
    const writing = journal.write("user", "board", "editor", draft("B"));
    await journal.hydrate("user", "board");
    expect(journal.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("B");
    await writing;
  });

  it("keeps flush rejected until a failed receipt transaction is durably retried", async () => {
    const journal = create(), original = base();
    const submission = { id: "mutation", title: "Board", snapshot: original, expectedStateVersion: 1 };
    await journal.hydrate("user", "board"); await journal.write("user", "board", "editor", { ...draft("B", original), submissions: [submission] });
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "receipts") throw new DOMException("Storage is full", "QuotaExceededError");
      return originalPut.apply(this, args);
    });
    await expect(journal.receipt("user", "board", submission, 2)).rejects.toBeTruthy();
    await expect(journal.flush("user", "board", "editor")).rejects.toBeTruthy();
    expect(journal.read("user", "board", "editor")?.submissions?.[0].confirmedStateVersion).toBeUndefined();
    put.mockRestore(); await journal.receipt("user", "board", submission, 2); await journal.flush("user", "board", "editor");
    expect(journal.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("B");
  });

  it("does not block an independent editor on another branch's failed receipt", async () => {
    const journal = create(), original = base();
    const submission = { id: "old-mutation", title: "Board", snapshot: original, expectedStateVersion: 1 };
    await journal.hydrate("user", "board");
    await journal.write("user", "board", "old-editor", { ...draft("B", original), submissions: [submission] });
    await journal.write("user", "board", "new-editor", draft("C", original));
    const originalPut = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "receipts") throw new DOMException("Storage is full", "QuotaExceededError");
      return originalPut.apply(this, args);
    });
    await expect(journal.receipt("user", "board", submission, 2)).rejects.toBeTruthy();
    put.mockRestore();
    await expect(journal.flush("user", "board", "old-editor")).rejects.toBeTruthy();
    await expect(journal.flush("user", "board", "new-editor")).resolves.toBeUndefined();
  });

  it("closes notifications while allowing already-queued writes to finish durably", async () => {
    const journal = create(32, true); await journal.hydrate("user", "board");
    const writing = journal.write("user", "board", "editor", draft("last-edit"));
    const closing = journal.close(); await writing; await closing;
    await expect(journal.flush("user", "board", "editor")).rejects.toMatchObject({ code: "CANVAS_JOURNAL_CLOSED" });
    const reopened = create(); await reopened.hydrate("user", "board");
    expect(reopened.read("user", "board", "editor")?.snapshot.nodes[0].data.outputText).toBe("last-edit");
  });

  it("rejects writes before hydration and receipts whose version has not advanced", async () => {
    const journal = create();
    await expect(journal.write("user", "board", "editor", draft())).rejects.toMatchObject({ code: "CANVAS_JOURNAL_NOT_LOADED" });
    await expect(journal.receipt("user", "board", { id: "mutation", title: "Board", snapshot: base(), expectedStateVersion: 2 }, 2))
      .rejects.toMatchObject({ code: "CANVAS_JOURNAL_INVALID_RECEIPT" });
  });

  it("broadcasts committed changes so another loaded tab refreshes its recovery list", async () => {
    const first = create(32, true), second = create(32, true), observed = vi.fn(); second.subscribe(observed);
    await first.hydrate("user", "board"); await second.hydrate("user", "board");
    await first.write("user", "board", "other-tab", draft("shared"));
    await vi.waitFor(() => expect(second.read("user", "board", "other-tab")?.snapshot.nodes[0].data.outputText).toBe("shared"));
    expect(observed).toHaveBeenCalledWith({ scope: "user", documentId: "board" });
    await first.remove("user", "board", "other-tab");
    await vi.waitFor(() => expect(second.read("user", "board", "other-tab")).toBeNull());
  });
});
