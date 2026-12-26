// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCanvasRecoveryJournal, type CanvasRecoveryJournal } from "./canvasRecoveryJournal";
import { createCanvasSessionRecovery } from "./canvasSessionRecovery";
import { hasCanvasRecoveryEditorDeparted, openCanvasRecoveryEditor, readCanvasRecoveryDraft, writeCanvasRecoveryDraft, type CanvasRecoveryDraft, type CanvasRecoverySubmission } from "./canvasPersistence";
import type { CanvasSnapshot } from "./types";

let factory: IDBFactory, databaseName: string, journals: CanvasRecoveryJournal[];
beforeEach(() => { factory = new IDBFactory(); databaseName = `migration-${crypto.randomUUID()}`; journals = []; window.localStorage.clear(); });
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(journals.map(journal => journal.close())); window.localStorage.clear(); window.sessionStorage.clear(); });
const snapshot = (text: string): CanvasSnapshot => ({ version: 1, updatedAt: "", nodes: [{ id: "one", type: "text",
  position: { x: 0, y: 0 }, data: { kind: "text", title: "One", outputText: text } }], edges: [], groups: [], viewport: { x: 0, y: 0, zoom: 1 } });
const draft = (text: string): CanvasRecoveryDraft => ({ title: "Board", baseTitle: "Board", snapshot: snapshot(text), baseSnapshot: snapshot("base"), baseStateVersion: 1, submissions: [] });
const create = () => { const journal = createCanvasRecoveryJournal({ indexedDB: factory, databaseName, broadcast: false,
  subtle: webcrypto.subtle as SubtleCrypto }); journals.push(journal); return journal; };
const text = (entry: CanvasRecoveryDraft | null) => entry?.snapshot.nodes[0].data.outputText;
async function importRecords(): Promise<{ key: string; editorId?: string }[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const opening = factory.open(databaseName);
    opening.onsuccess = () => resolve(opening.result); opening.onerror = () => reject(opening.error); });
  return new Promise((resolve, reject) => { const tx = db.transaction("imports"), reading = tx.objectStore("imports").getAll();
    reading.onsuccess = () => resolve(reading.result); reading.onerror = () => reject(reading.error); tx.oncomplete = () => db.close(); });
}

it("retains a concurrently updated legacy B while importing A and discovers B after the first prepare", async () => {
  const journal = create();
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; }), importing = new Promise<void>(resolve => { entered = resolve; });
  const bridge = createCanvasSessionRecovery({ ...journal, importLegacy: async (...args) => {
    await journal.importLegacy(...args); entered(); await gate;
  } });
  writeCanvasRecoveryDraft("user", "board", draft("A"), "old", false, 100);
  const preparing = bridge.prepare("user", "board"); await importing;
  writeCanvasRecoveryDraft("user", "board", draft("B"), "old", false, 100); // Same timestamp is still a different source.
  release(); await preparing;
  expect(text(readCanvasRecoveryDraft("user", "board", "old"))).toBe("B");
  expect(bridge.list("user", "board").map(text)).toContain("B");
  await bridge.prepare("user", "board");
  expect(journal.list("user", "board").map(text).sort()).toEqual(["A", "B"]);
  const reopened = create(), restored = createCanvasSessionRecovery(reopened);
  await restored.prepare("user", "board");
  expect(restored.list("user", "board").map(text).sort()).toEqual(["A", "B"]);
  expect(reopened.list("user", "board")).toHaveLength(2);
  const records = await importRecords();
  expect(records).toHaveLength(2);
  expect(records.every(record => /^[0-9a-f]{64}$/.test(record.key))).toBe(true);
  expect(JSON.stringify(records)).not.toContain("outputText");
});

it("atomically records import tokens with checkpoints and leaves the source intact after quota failure", async () => {
  const journal = create(), bridge = createCanvasSessionRecovery(journal);
  writeCanvasRecoveryDraft("user", "board", draft("A"), "old", false, 100);
  const original = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === "imports") throw new DOMException("quota", "QuotaExceededError");
    return original.apply(this, args);
  });
  await expect(bridge.prepare("user", "board")).rejects.toBeTruthy();
  expect(text(readCanvasRecoveryDraft("user", "board", "old"))).toBe("A");
  const reopened = create(); await reopened.hydrate("user", "board");
  expect(reopened.list("user", "board")).toEqual([]);
  spy.mockRestore(); await bridge.prepare("user", "board");
  expect(bridge.list("user", "board").map(text)).toEqual(["A"]);
});

it("does not import an old source through a tombstone but preserves a later emergency in an independent branch", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const journal = create(); await journal.hydrate("user", "board");
  await journal.write("user", "board", "old", draft("A"), false, 100);
  await journal.remove("user", "board", "old");
  const removed = journal.branchState("user", "board", "old")!;
  writeCanvasRecoveryDraft("user", "board", draft("A"), "old", false, 100);
  const bridge = createCanvasSessionRecovery(journal); await bridge.prepare("user", "board");
  expect(bridge.list("user", "board")).toEqual([]);
  writeCanvasRecoveryDraft("user", "board", draft("new emergency"), "old", false, removed.editedAt + 1);
  bridge.refreshLegacy("user", "board");
  expect(bridge.list("user", "board").map(text)).toEqual(["new emergency"]);
  await bridge.prepare("user", "board");
  expect(journal.read("user", "board", "old")).toBeNull();
  const imported = bridge.list("user", "board");
  expect(imported.map(text)).toEqual(["new emergency"]);
  expect(imported[0].editorId).not.toBe("old");
  expect(imported[0].requiresReview).toBeUndefined();
  now.mockReturnValue(2000);
  await bridge.remove("user", "board", imported[0].editorId);
  // An old tab closing changes the raw active flag, but not the edit watermark.
  writeCanvasRecoveryDraft("user", "board", draft("new emergency"), "old", true, removed.editedAt + 1);
  const reopened = create(), restored = createCanvasSessionRecovery(reopened); await restored.prepare("user", "board");
  expect(restored.list("user", "board")).toEqual([]); // Retained source cannot revive the consumed import.
});

it.each(["content", "metadata"])("preserves a same-millisecond %s change after deletion but requires explicit review", async change => {
  vi.spyOn(Date, "now").mockReturnValue(1000);
  writeCanvasRecoveryDraft("user", "board", draft("A"), "old", true, 1000);
  const journal = create(), bridge = createCanvasSessionRecovery(journal); await bridge.prepare("user", "board");
  const original = bridge.list("user", "board")[0]; await bridge.remove("user", "board", original.editorId);
  const nextText = change === "content" ? "B" : "A";
  writeCanvasRecoveryDraft("user", "board", draft(nextText), "old", false, 1000);
  bridge.refreshLegacy("user", "board");
  expect(bridge.list("user", "board")).toMatchObject([{ active: false, requiresReview: true }]);
  await bridge.prepare("user", "board");
  const imported = bridge.list("user", "board");
  expect(imported).toHaveLength(1);
  expect(text(imported[0])).toBe(nextText);
  expect(imported[0]).toMatchObject({ active: false, requiresReview: true });
  const reopened = create(), restored = createCanvasSessionRecovery(reopened); await restored.prepare("user", "board");
  expect(restored.list("user", "board")).toMatchObject([{ active: false, requiresReview: true }]);
  await restored.closeEditor("user", "board", imported[0].editorId);
  expect(reopened.read("user", "board", imported[0].editorId)?.requiresReview).toBe(true);
  await reopened.write("user", "board", "explicit-restoration", draft(nextText));
  expect(reopened.read("user", "board", "explicit-restoration")?.requiresReview).toBeUndefined();
});

it("retries a legacy-confirmed receipt into IDB before permitting another send", async () => {
  const journal = create(), bridge = createCanvasSessionRecovery(journal);
  const submission: CanvasRecoverySubmission = { id: "mutation", title: "Board", snapshot: snapshot("B"), expectedStateVersion: 1 };
  await bridge.prepare("user", "board"); await bridge.write("user", "board", "editor", { ...draft("B"), submissions: [submission] });
  const original = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === "receipts") throw new DOMException("quota", "QuotaExceededError");
    return original.apply(this, args);
  });
  await expect(bridge.receipt("user", "board", submission, 2)).rejects.toBeTruthy();
  await expect(bridge.flush("user", "board", "editor")).rejects.toBeTruthy();
  spy.mockRestore(); await expect(bridge.flush("user", "board", "editor")).resolves.toBeUndefined();
  const reopened = create(); await reopened.hydrate("user", "board");
  expect(reopened.read("user", "board", "editor")?.submissions?.[0].confirmedStateVersion).toBe(2);
});

it("coalesces two tabs importing the same raw source into one committed recovery branch", async () => {
  writeCanvasRecoveryDraft("user", "board", draft("same source"), "old", false, 100);
  const first = createCanvasSessionRecovery(create()), second = createCanvasSessionRecovery(create());
  await Promise.all([first.prepare("user", "board"), second.prepare("user", "board")]);
  expect(first.list("user", "board").map(text)).toEqual(["same source"]);
  expect(second.list("user", "board").map(text)).toEqual(["same source"]);
  const reopened = create(), restored = createCanvasSessionRecovery(reopened); await restored.prepare("user", "board");
  expect(restored.list("user", "board").map(text)).toEqual(["same source"]);
});

it("does not re-read or parse retained legacy bodies during repeated list publication", async () => {
  const large = draft("x".repeat(2000));
  large.snapshot = { ...large.snapshot, nodes: Array.from({ length: 100 }, (_, index) => ({ ...large.snapshot.nodes[0], id: `note-${index}` })) };
  writeCanvasRecoveryDraft("user", "board", large, "old", false, 100);
  const bridge = createCanvasSessionRecovery(create()); await bridge.prepare("user", "board");
  const getItem = vi.spyOn(Storage.prototype, "getItem"), parse = vi.spyOn(JSON, "parse");
  for (let index = 0; index < 40; index += 1) expect(bridge.list("user", "board")).toHaveLength(1);
  expect(getItem.mock.calls.filter(([key]) => key.startsWith("ahabird.canvas.recovery.v2.") || key === 'ahabird.canvas.recovery.["user","board"]')).toHaveLength(0);
  expect(parse.mock.calls.filter(([raw]) => typeof raw === "string" && raw.includes('"outputText"'))).toHaveLength(0);
});

it("refreshes a changed storage source explicitly and refreshes this tab's emergency automatically", async () => {
  writeCanvasRecoveryDraft("user", "board", draft("A"), "old", false, 100);
  const bridge = createCanvasSessionRecovery(create()); await bridge.prepare("user", "board");
  writeCanvasRecoveryDraft("user", "board", draft("B"), "old", false, 100);
  bridge.refreshLegacy("user", "board"); // The session's storage event handler calls this before publishing.
  expect(bridge.list("user", "board").map(text)).toContain("B");
  await bridge.prepare("user", "board");
  expect(bridge.list("user", "board").map(text).sort()).toEqual(["A", "B"]);
  expect(bridge.emergency("user", "board", "emergency", draft("C"))).toBe(true);
  expect(bridge.list("user", "board").map(text)).toContain("C");
});

it("does not treat an inherited tab resume ID as evidence that an active IDB editor has departed", async () => {
  const journal = create(), bridge = createCanvasSessionRecovery(journal);
  await bridge.prepare("user", "board");
  // A duplicated tab inherits sessionStorage, but the original editor is still active.
  await journal.write("user", "board", "other-tab", draft("active edit"), true);
  window.sessionStorage.setItem('ahabird.canvas.editor.["user","board"]', "other-tab");
  expect(openCanvasRecoveryEditor("user", "board").preferredId).toBeNull();
  expect(bridge.list("user", "board")).toMatchObject([{ editorId: "other-tab", active: true }]);
});

it("uses the synchronous departure receipt to find the same tab among multiple durable branches", async () => {
  const journal = create(), bridge = createCanvasSessionRecovery(journal);
  await bridge.prepare("user", "board");
  const editor = openCanvasRecoveryEditor("user", "board");
  await bridge.write("user", "board", editor.editorId, draft("this tab"));
  await journal.write("user", "board", "other-tab", draft("other tab"), true);
  const closing = bridge.closeEditor("user", "board", editor.editorId);
  expect(hasCanvasRecoveryEditorDeparted("user", "board", editor.editorId)).toBe(true);
  expect(openCanvasRecoveryEditor("user", "board").preferredId).toBe(editor.editorId);
  expect(bridge.list("user", "board").find(entry => entry.editorId === editor.editorId)?.active).toBe(false);
  expect(bridge.list("user", "board").find(entry => entry.editorId === "other-tab")?.active).toBe(true);
  await closing;
});

it("revokes departure evidence and durably marks an editor active when a cached page resumes", async () => {
  const journal = create(), bridge = createCanvasSessionRecovery(journal);
  await bridge.prepare("user", "board");
  const editor = openCanvasRecoveryEditor("user", "board");
  await bridge.write("user", "board", editor.editorId, draft("this tab"));
  await bridge.closeEditor("user", "board", editor.editorId);
  expect(hasCanvasRecoveryEditorDeparted("user", "board", editor.editorId)).toBe(true);
  await bridge.reopenEditor("user", "board", editor.editorId);
  expect(hasCanvasRecoveryEditorDeparted("user", "board", editor.editorId)).toBe(false);
  const reopened = create(); await reopened.hydrate("user", "board");
  expect(reopened.list("user", "board")).toMatchObject([{ editorId: editor.editorId, active: true }]);
  expect(openCanvasRecoveryEditor("user", "board").preferredId).toBeNull();
});
