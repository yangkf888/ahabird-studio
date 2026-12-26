// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyCanvasSnapshot, addCanvasNode } from "../canvasState";
import { readLocalCanvasSnapshot, writeLocalCanvasSnapshot } from "../canvasPersistence";
import { useCanvasDocument } from "./useCanvasDocument";

const getDocument = vi.fn(), listDocuments = vi.fn(), createDocument = vi.fn(), updateDocument = vi.fn();
const documentAdapter = { get: getDocument, list: listDocuments, create: createDocument,
  update: updateDocument, delete: vi.fn(), downloadBundle: vi.fn() };

beforeEach(() => {
  window.localStorage.clear();
  createDocument.mockReset();
  getDocument.mockReset();
  listDocuments.mockReset();
  updateDocument.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCanvasDocument", () => {
  it("keeps selection changes in memory without rewriting a draft", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "image", kind: "image", title: "Image", position: { x: 0, y: 0 } });
    writeLocalCanvasSnapshot("selection-only", snapshot);
    const { result } = renderHook(() => useCanvasDocument({ localKey: "selection-only" }));
    const write = vi.spyOn(Storage.prototype, "setItem");
    try {
      act(() => result.current.setSnapshot(current => ({ ...current, nodes: current.nodes.map(node => ({ ...node, selected: true })) })));
      expect(result.current.snapshot.nodes[0].selected).toBe(true);
      expect(write).not.toHaveBeenCalled();
    } finally { write.mockRestore(); }
  });
  it("does not postpone an unsaved edit while the user keeps changing selection", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "image", kind: "image", title: "Image", position: { x: 0, y: 0 } });
    const record = { id: "11111111-1111-4111-8111-111111111111", title: "Board", snapshot, createdAt: "", updatedAt: "" };
    const adapter = { get: vi.fn().mockResolvedValue(record), update: vi.fn().mockResolvedValue(record) };
    const { result } = renderHook(() => useCanvasDocument({ adapter: adapter as never, documentId: record.id, saveDelayMs: 600, layoutSaveDelayMs: 600 }));
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    vi.useFakeTimers();
    act(() => result.current.setSnapshot(current => ({ ...current, nodes: current.nodes.map(node => ({ ...node, position: {x:100,y:200} })) })));
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    act(() => result.current.setSnapshot(current => ({ ...current, nodes: current.nodes.map(node => ({ ...node, selected: true })) })));
    await act(async () => { await vi.advanceTimersByTimeAsync(101); });
    expect(adapter.update).toHaveBeenCalledTimes(1);
    expect(adapter.update.mock.calls[0][1].snapshot.nodes[0].position).toEqual({x:100,y:200});
  });
  it("does not rewrite a local draft for a duplicate drag-end snapshot", () => {
    const { result } = renderHook(() => useCanvasDocument({ localKey: "duplicate-drag" }));
    const write = vi.spyOn(Storage.prototype, "setItem");
    try {
      act(() => result.current.setSnapshot(current => current));
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });
  it("does not advance a V2 document version for a delayed duplicate save or refreshed preview URLs", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "video-source", kind: "video", title: "Video", position: { x: 0, y: 0 },
      data: { assetId: "22222222-2222-4222-8222-222222222222", mediaType: "video" } });
    const record = { id: "11111111-1111-4111-8111-111111111111", title: "Board", snapshot, createdAt: "", updatedAt: "" };
    const adapter = { get: vi.fn().mockResolvedValue(record), update: vi.fn().mockResolvedValue(record) };
    const { result } = renderHook(() => useCanvasDocument({ adapter: adapter as never, documentId: record.id, saveDelayMs: 600 }));
    await waitFor(() => expect(result.current.saveState).toBe("saved"));
    vi.useFakeTimers();
    act(() => result.current.setSnapshot(current => addCanvasNode(current, { id: "new-note", kind: "text", title: "Note", position: { x: 100, y: 0 } })));
    await act(async () => { expect(await result.current.saveNow()).toBe(true); });
    expect(adapter.update).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(adapter.update).toHaveBeenCalledTimes(1);
    act(() => result.current.setSnapshot(current => ({ ...current, nodes: current.nodes.map(node => node.id === "video-source"
      ? { ...node, data: { ...node.data, mediaUrl: "/media/fresh.mp4", status: "success" } } : node) })));
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(adapter.update).toHaveBeenCalledTimes(1);
    act(() => result.current.setTitle("Renamed board"));
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(adapter.update).toHaveBeenCalledTimes(2);
    expect(adapter.update).toHaveBeenLastCalledWith(record.id, expect.objectContaining({ title: "Renamed board" }));
  });

  it("uses the current adapter and keeps autosave serialization", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    const adapter = {
      list: vi.fn().mockResolvedValue({ items: [] }),
      get: vi.fn(),
      create: vi.fn().mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111", title: "未命名",
        snapshot: remoteSnapshot, createdAt: "2026-08-21T06:00:00.000Z", updatedAt: "2026-08-21T06:00:00.000Z" }),
      update: vi.fn().mockResolvedValue({ id: "11111111-1111-4111-8111-111111111111", title: "V2 画布",
        snapshot: remoteSnapshot, createdAt: "2026-08-21T06:00:00.000Z", updatedAt: "2026-08-21T06:01:00.000Z" }),
      delete: vi.fn(),
      downloadBundle: vi.fn()
    };
    const { result } = renderHook(() => useCanvasDocument({ adapter, saveDelayMs: 1 }));
    await waitFor(() => expect(result.current.documentId).toBe("11111111-1111-4111-8111-111111111111"));
    expect(listDocuments).not.toHaveBeenCalled();
    act(() => result.current.setTitle("V2 画布"));
    await waitFor(() => expect(adapter.update).toHaveBeenCalled());
    expect(adapter.update).toHaveBeenLastCalledWith("11111111-1111-4111-8111-111111111111", {
      title: "V2 画布", snapshot: remoteSnapshot
    });
  });

  it("uses local draft storage when no document adapter is available", async () => {
    const localSnapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      kind: "text",
      title: "Local note",
      position: { x: 0, y: 0 }
    });
    writeLocalCanvasSnapshot("draft", localSnapshot);

    const { result } = renderHook(() =>
      useCanvasDocument({ localKey: "draft", saveDelayMs: 0 })
    );

    expect(result.current.documentId).toBe(null);
    expect(result.current.snapshot.nodes[0]?.data.title).toBe("Local note");

    act(() => {
      result.current.setSnapshot(
        addCanvasNode(result.current.snapshot, {
          kind: "generation",
          title: "Generate",
          position: { x: 120, y: 80 }
        })
      );
    });

    await waitFor(() => expect(readLocalCanvasSnapshot("draft").nodes).toHaveLength(2));
  });

  it("loads the requested remote document by id", async () => {
    const remoteSnapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      kind: "text",
      title: "Loaded note",
      position: { x: 10, y: 20 }
    });
    getDocument.mockResolvedValueOnce({
      id: "doc-requested",
      title: "Loaded Board",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-requested", saveDelayMs: 0 })
    );

    await waitFor(() => expect(result.current.title).toBe("Loaded Board"));
    expect(result.current.documentId).toBe("doc-requested");
    expect(result.current.title).toBe("Loaded Board");
    expect(result.current.snapshot.nodes[0]?.data.title).toBe("Loaded note");
    expect(getDocument).toHaveBeenCalledWith("doc-requested");
    expect(listDocuments).not.toHaveBeenCalled();
    expect(createDocument).not.toHaveBeenCalled();
  });

  it("loads the latest remote document and reports its id when none is selected", async () => {
    const olderSnapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      kind: "text",
      title: "Older note",
      position: { x: 0, y: 0 }
    });
    const latestSnapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      kind: "generation",
      title: "Latest board",
      position: { x: 120, y: 80 }
    });
    const onDocumentReady = vi.fn();
    getDocument.mockResolvedValueOnce({ id: "doc-latest", title: "Latest Board", snapshot: latestSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z", updatedAt: "2026-05-17T10:10:00.000Z" });
    listDocuments.mockResolvedValueOnce({
      items: [
        {
          id: "doc-older",
          title: "Older Board",
          snapshot: olderSnapshot,
          createdAt: "2026-05-17T10:00:00.000Z",
          updatedAt: "2026-05-17T10:05:00.000Z"
        },
        {
          id: "doc-latest",
          title: "Latest Board",
          snapshot: latestSnapshot,
          createdAt: "2026-05-17T10:00:00.000Z",
          updatedAt: "2026-05-17T10:10:00.000Z"
        }
      ]
    });

    const { result } = renderHook(() =>
      useCanvasDocument({
        adapter: documentAdapter,
        localKey: "draft",
        saveDelayMs: 0,
        onDocumentReady
      })
    );

    await waitFor(() => {
      expect(result.current.documentId).toBe("doc-latest");
      expect(result.current.snapshot).toBe(latestSnapshot);
    });
    expect(result.current.title).toBe("Latest Board");
    expect(listDocuments).toHaveBeenCalledWith();
    expect(getDocument).toHaveBeenLastCalledWith("doc-latest");
    expect(createDocument).not.toHaveBeenCalled();
    expect(onDocumentReady).toHaveBeenCalledWith("doc-latest");
  });

  it("creates a remote default document and reports its id when no saved documents exist", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    const onDocumentReady = vi.fn();
    listDocuments.mockResolvedValueOnce({ items: [] });
    createDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "未命名",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({
        adapter: documentAdapter,
        localKey: "draft",
        saveDelayMs: 0,
        onDocumentReady
      })
    );

    await waitFor(() => {
      expect(result.current.documentId).toBe("doc-1");
      expect(result.current.snapshot).toBe(remoteSnapshot);
    });
    expect(listDocuments).toHaveBeenCalledWith();
    expect(createDocument).toHaveBeenCalledWith({
      title: "未命名",
      snapshot: expect.objectContaining({ version: 1 })
    });
    expect(onDocumentReady).toHaveBeenCalledWith("doc-1");
  });

  it("debounces remote document updates after changes", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    getDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "Board",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });
    updateDocument.mockResolvedValue({
      id: "doc-1",
      title: "Board Updated",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:01:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-1", localKey: "draft", saveDelayMs: 1 })
    );

    await waitFor(() => {
      expect(result.current.documentId).toBe("doc-1");
      expect(result.current.snapshot).toBe(remoteSnapshot);
    });

    act(() => {
      result.current.setTitle("Board Updated");
    });
    expect(updateDocument).not.toHaveBeenCalled();

    await waitFor(() => expect(updateDocument).toHaveBeenCalled());
    expect(updateDocument).toHaveBeenLastCalledWith("doc-1", {
      title: "Board Updated",
      snapshot: remoteSnapshot
    });
  });

  it("serializes overlapping remote saves and writes the latest document state last", async () => {
    let resolveFirstSave: (value: Awaited<ReturnType<typeof updateDocument>>) => void = () => undefined;
    const remoteSnapshot = createEmptyCanvasSnapshot();
    getDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "Board",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });
    updateDocument
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstSave = resolve;
          }) as Promise<Awaited<ReturnType<typeof updateDocument>>>
      )
      .mockResolvedValueOnce({
        id: "doc-1",
        title: "Second change",
        snapshot: remoteSnapshot,
        createdAt: "2026-05-17T10:00:00.000Z",
        updatedAt: "2026-05-17T10:02:00.000Z"
      });

    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-1", saveDelayMs: 1 })
    );

    await waitFor(() => expect(result.current.documentId).toBe("doc-1"));
    act(() => {
      result.current.setTitle("First change");
    });
    await waitFor(() => expect(updateDocument).toHaveBeenCalledTimes(1));

    act(() => {
      result.current.setTitle("Second change");
    });
    await new Promise((resolve) => window.setTimeout(resolve, 20));

    expect(updateDocument).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstSave({
        id: "doc-1",
        title: "First change",
        snapshot: remoteSnapshot,
        createdAt: "2026-05-17T10:00:00.000Z",
        updatedAt: "2026-05-17T10:01:00.000Z"
      });
    });

    await waitFor(() => expect(updateDocument).toHaveBeenCalledTimes(2));
    expect(updateDocument).toHaveBeenLastCalledWith("doc-1", {
      title: "Second change",
      snapshot: remoteSnapshot
    });
  });

  it("saves the current remote document immediately when requested", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    getDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "Board",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });
    updateDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "Manual Save",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:02:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-1", saveDelayMs: 1000 })
    );

    await waitFor(() => expect(result.current.documentId).toBe("doc-1"));
    act(() => {
      result.current.setTitle("Manual Save");
    });
    await act(async () => {
      await result.current.saveNow();
    });

    expect(updateDocument).toHaveBeenCalledWith("doc-1", {
      title: "Manual Save",
      snapshot: remoteSnapshot
    });
  });

  it("saveNow observes a snapshot update issued in the same event", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    const nextSnapshot = addCanvasNode(remoteSnapshot, {
      kind: "image", title: "Queued image", position: { x: 0, y: 0 }
    });
    getDocument.mockResolvedValueOnce({
      id: "doc-1", title: "Board", snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z", updatedAt: "2026-05-17T10:00:00.000Z"
    });
    updateDocument.mockResolvedValueOnce({
      id: "doc-1", title: "Board", snapshot: nextSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z", updatedAt: "2026-05-17T10:02:00.000Z"
    });
    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-1", saveDelayMs: 1000 })
    );
    await waitFor(() => expect(result.current.title).toBe("Board"));

    await act(async () => {
      result.current.setSnapshot(nextSnapshot);
      await result.current.saveNow();
    });

    expect(updateDocument).toHaveBeenCalledWith("doc-1", {
      title: "Board", snapshot: nextSnapshot
    });
  });

  it("renames the current remote document immediately", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    getDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "未命名",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });
    updateDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "第一版分镜画布",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:02:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({ adapter: documentAdapter, documentId: "doc-1", saveDelayMs: 1000 })
    );

    await waitFor(() => {
      expect(result.current.documentId).toBe("doc-1");
      expect(result.current.snapshot).toBe(remoteSnapshot);
    });
    await act(async () => {
      await result.current.renameDocument("第一版分镜画布");
    });

    expect(result.current.title).toBe("第一版分镜画布");
    expect(updateDocument).toHaveBeenCalledWith("doc-1", {
      title: "第一版分镜画布",
      snapshot: remoteSnapshot
    });
  });

  it("creates a fresh remote project from the current canvas", async () => {
    const remoteSnapshot = createEmptyCanvasSnapshot();
    const onDocumentReady = vi.fn();
    getDocument.mockResolvedValueOnce({
      id: "doc-1",
      title: "Board",
      snapshot: remoteSnapshot,
      createdAt: "2026-05-17T10:00:00.000Z",
      updatedAt: "2026-05-17T10:00:00.000Z"
    });
    createDocument.mockResolvedValueOnce({
      id: "doc-2",
      title: "未命名",
      snapshot: createEmptyCanvasSnapshot(),
      createdAt: "2026-05-17T10:03:00.000Z",
      updatedAt: "2026-05-17T10:03:00.000Z"
    });

    const { result } = renderHook(() =>
      useCanvasDocument({
        adapter: documentAdapter,
        documentId: "doc-1",
        saveDelayMs: 1000,
        onDocumentReady
      })
    );

    await waitFor(() => expect(result.current.documentId).toBe("doc-1"));
    await act(async () => {
      await result.current.createNewDocument();
    });

    expect(createDocument).toHaveBeenCalledWith({
      title: "未命名",
      snapshot: expect.objectContaining({ version: 1, nodes: [] })
    });
    expect(result.current.documentId).toBe("doc-2");
    expect(result.current.snapshot.nodes).toEqual([]);
    expect(onDocumentReady).toHaveBeenCalledWith("doc-2");
  });
});
