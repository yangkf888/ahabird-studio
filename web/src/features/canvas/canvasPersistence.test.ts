// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyCanvasSnapshot } from "./canvasState";
import { normalizeCanvasSnapshot, readCanvasRecoveryDraft, readLocalCanvasSnapshot, writeCanvasRecoveryDraft, writeLocalCanvasSnapshot } from "./canvasPersistence";
import { addCanvasNode } from "./canvasState";
import { CANVAS_TEXT_BACKGROUNDS } from "./types";

describe("canvasPersistence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("returns an empty snapshot when no draft exists", () => {
    const snapshot = readLocalCanvasSnapshot("draft");

    expect(snapshot.version).toBe(1);
    expect(snapshot.nodes).toEqual([]);
    expect(snapshot.edges).toEqual([]);
  });

  it("writes and reads a local snapshot by key", () => {
    const snapshot = createEmptyCanvasSnapshot();

    writeLocalCanvasSnapshot("draft", snapshot);

    expect(readLocalCanvasSnapshot("draft")).toEqual(snapshot);
  });

  it("preserves canvas groups in local snapshot storage", () => {
    const snapshot = {
      ...createEmptyCanvasSnapshot(),
      groups: [
        {
          id: "group-1",
          title: "Opening shot",
          nodeIds: ["text-1", "image-1"],
          edgeIds: ["edge-text-image"]
        }
      ]
    };

    writeLocalCanvasSnapshot("draft", snapshot);

    expect(readLocalCanvasSnapshot("draft").groups).toEqual(snapshot.groups);
  });

  it("keeps complete snapshots by reference when no normalization is needed", () => {
    const snapshot = createEmptyCanvasSnapshot();

    expect(normalizeCanvasSnapshot(snapshot)).toBe(snapshot);
  });

  it.each(CANVAS_TEXT_BACKGROUNDS)("retains a valid group %s background by reference and through local storage", background => {
    const snapshot = { ...createEmptyCanvasSnapshot(), groups: [{ id: "group", title: "组", nodeIds: [], edgeIds: [], background }] };
    expect(normalizeCanvasSnapshot(snapshot)).toBe(snapshot);
    writeLocalCanvasSnapshot("group-background", snapshot);
    expect(readLocalCanvasSnapshot("group-background").groups?.[0].background).toBe(background);
  });

  it("drops invalid persisted group backgrounds without changing valid group identities or members", () => {
    const invalid = { id: "group", title: "组", nodeIds: ["a", "b"], edgeIds: ["edge"], background: "url(unsafe)" };
    const snapshot = { ...createEmptyCanvasSnapshot(), groups: [invalid] };
    const normalized = normalizeCanvasSnapshot(snapshot);
    expect(normalized.groups).toEqual([{ id: "group", title: "组", nodeIds: ["a", "b"], edgeIds: ["edge"] }]);
    expect(invalid.background).toBe("url(unsafe)");
  });

  it("normalizes older stored snapshots without dropping nodes", () => {
    window.localStorage.setItem(
      "ahabird.canvas.draft",
      JSON.stringify({
        version: 1,
        nodes: [
          {
            id: "text-1",
            type: "text",
            position: { x: 10, y: 20 },
            data: { kind: "text", title: "Legacy note" }
          }
        ],
        edges: []
      })
    );

    const snapshot = readLocalCanvasSnapshot("draft");

    expect(snapshot.nodes[0]?.data.title).toBe("Legacy note");
    expect(snapshot.edges).toEqual([]);
    expect(snapshot.groups).toEqual([]);
    expect(snapshot.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(snapshot.updatedAt).toEqual(expect.any(String));
  });

  it("repairs malformed viewport data without replacing valid canvas content", () => {
    const snapshot = normalizeCanvasSnapshot({
      version: 1,
      nodes: [
        {
          id: "image-1",
          type: "image",
          position: { x: 0, y: 0 },
          data: { kind: "image", title: "Reference" }
        }
      ],
      edges: [],
      groups: "bad",
      viewport: { x: "120", y: Number.NaN, zoom: "bad" },
      updatedAt: ""
    });

    expect(snapshot.nodes[0]?.id).toBe("image-1");
    expect(snapshot.groups).toEqual([]);
    expect(snapshot.viewport).toEqual({ x: 120, y: 0, zoom: 1 });
    expect(snapshot.updatedAt).toEqual(expect.any(String));
  });

  it("preserves a storyboard chapter import source while normalizing an older snapshot", () => {
    const snapshot = normalizeCanvasSnapshot({
      version: 1,
      nodes: [],
      edges: [],
      importSource: {
        type: "storyboard-chapter",
        seriesId: "series-1",
        chapterId: "chapter-1"
      }
    });

    expect(snapshot.importSource).toEqual({
      type: "storyboard-chapter",
      seriesId: "series-1",
      chapterId: "chapter-1"
    });
  });

  it("falls back to an empty snapshot for invalid local data", () => {
    window.localStorage.setItem("ahabird.canvas.draft", "{bad json");

    const snapshot = readLocalCanvasSnapshot("draft");

    expect(snapshot.version).toBe(1);
    expect(snapshot.nodes).toEqual([]);
  });

  it("falls back to an empty snapshot when local storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });

    const snapshot = readLocalCanvasSnapshot("draft");

    expect(snapshot.version).toBe(1);
    expect(snapshot.nodes).toEqual([]);
  });

  it("does not throw when local storage cannot be written", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(() => writeLocalCanvasSnapshot("draft", createEmptyCanvasSnapshot())).not.toThrow();
  });

  it("keeps a pending save in recovery storage with the same safe media projection as the draft", () => {
    const original = createEmptyCanvasSnapshot();
    const pending = addCanvasNode(original, { id: "pending-media", kind: "image", title: "Pending", position: { x: 0, y: 0 },
      data: { assetId: "22222222-2222-4222-8222-222222222222", mediaUrl: "https://private.example/signed", credentialLabel: "secret" } });
    expect(writeCanvasRecoveryDraft("user:personal", "first", { title: "Original", snapshot: original,
      baseTitle: "Original", baseSnapshot: original, pendingSave: { title: "Pending", snapshot: pending, confirmedStateVersion: 2 } })).toBe(true);
    const stored = readCanvasRecoveryDraft("user:personal", "first");
    expect(stored?.pendingSave?.snapshot.nodes.map(node => node.id)).toEqual(["pending-media"]);
    expect(stored?.pendingSave?.confirmedStateVersion).toBe(2);
    expect(Object.values(window.localStorage).join(" ")).not.toMatch(/private\.example|credentialLabel|secret/);
  });
});
