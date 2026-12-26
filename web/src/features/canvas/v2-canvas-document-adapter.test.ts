import { describe, expect, it, vi } from "vitest";

import { addCanvasNode, createEmptyCanvasSnapshot } from "./canvasState";
import { buildV2CanvasSafeSnapshot, createV2CanvasDocumentAdapter, projectV2CanvasContentSnapshot } from "./v2-canvas-document-adapter";

const DOCUMENT_ID = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-08-21T06:00:00.000Z";

describe("V2 Canvas Document adapter", () => {
  it.each([true, false])("preserves titleEdited=%s across save and reopen for every node kind", async titleEdited => {
    const kinds = ["text", "image", "video", "audio", "director", "generation", "task", "output"] as const;
    let snapshot = createEmptyCanvasSnapshot();
    for (const kind of kinds) snapshot = addCanvasNode(snapshot, {
      id: `${kind}-one`, kind, title: `命名 ${kind}`, position: { x: 0, y: 0 },
      data: { titleEdited, source: "generated" }
    });
    let record = { id: DOCUMENT_ID, title: "Board", stateVersion: 1,
      snapshot: buildV2CanvasSafeSnapshot(createEmptyCanvasSnapshot()), createdAt: NOW, updatedAt: NOW };
    const client = { get: vi.fn(async () => record), update: vi.fn(async (_id, _key, input) => {
      record = { ...record, snapshot: structuredClone(input.snapshot), stateVersion: record.stateVersion + 1 };
      return record;
    }) };
    const adapter = createV2CanvasDocumentAdapter({ client: client as never });
    await adapter.get(DOCUMENT_ID);
    await adapter.update(DOCUMENT_ID, { snapshot });
    const saved = client.update.mock.calls[0][2].snapshot.nodes as Array<{ data: Record<string, unknown> }>;
    expect(saved.map(node => node.data.titleEdited)).toEqual(kinds.map(() => titleEdited));
    const reopened = (await adapter.get(DOCUMENT_ID)).snapshot;
    expect(reopened.nodes.map(node => node.data)).toEqual(kinds.map(kind => ({ kind, title: `命名 ${kind}`, source: "generated", titleEdited })));
  });

  it("keeps legacy titles unmarked and never coerces malformed titleEdited flags", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), {
      id: "image-one", kind: "image", title: "Legacy model label", position: { x: 0, y: 0 }, data: { source: "generated" }
    });
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    const legacyNode = (safe.nodes as Array<Record<string, unknown>>)[0];
    const record = { id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const get = vi.fn().mockResolvedValue(record);
    const adapter = createV2CanvasDocumentAdapter({ client: { get } as never });
    expect((await adapter.get(DOCUMENT_ID)).snapshot.nodes[0].data).not.toHaveProperty("titleEdited");
    for (const titleEdited of ["true", "false", 1, 0, null, {}, []]) {
      const malformed = structuredClone(snapshot);
      Object.assign(malformed.nodes[0].data, { titleEdited });
      const sanitized = buildV2CanvasSafeSnapshot(malformed);
      expect((sanitized.nodes as Array<{ data: Record<string, unknown> }>)[0].data).not.toHaveProperty("titleEdited");
      get.mockResolvedValueOnce({ ...record, snapshot: { ...safe, nodes: [{ ...legacyNode,
        data: { ...snapshot.nodes[0].data, titleEdited } }] } });
      await expect(adapter.get(DOCUMENT_ID)).rejects.toThrow("Canvas Document snapshot is invalid");
    }
  });

  it.each(["default", "teal", "indigo", "purple", "orange", "yellow"] as const)("saves and reloads the %s group background through the safe document payload", async background => {
    const base = addCanvasNode(createEmptyCanvasSnapshot(), { id: "image-one", kind: "image", title: "Reference", position: { x: 0, y: 0 } });
    const group = { id: "group-one", title: "Scene group", nodeIds: ["image-one"], edgeIds: [], background };
    const snapshot = { ...base, groups: [group] };
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    expect(safe.groups).toEqual([group]);
    let record = { id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const client = { get: vi.fn(async () => record), update: vi.fn(async (_id, _key, input) => {
      record = { ...record, snapshot: structuredClone(input.snapshot), stateVersion: record.stateVersion + 1 };
      return record;
    }) };
    const adapter = createV2CanvasDocumentAdapter({ client: client as never });
    await adapter.get(DOCUMENT_ID);
    await adapter.update(DOCUMENT_ID, { snapshot });
    expect(client.update.mock.calls[0][2].snapshot.groups).toEqual([group]);
    expect((await adapter.get(DOCUMENT_ID)).snapshot.groups).toEqual([group]);
  });

  it("keeps old groups without a background and rejects unrecognized backgrounds or group fields from the server", async () => {
    const group = { id: "group-one", title: "Old group", nodeIds: [] as string[], edgeIds: [] as string[] };
    const snapshot = { ...createEmptyCanvasSnapshot(), groups: [group] };
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    expect(safe.groups).toEqual([group]);
    const record = { id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const get = vi.fn().mockResolvedValue(record);
    const adapter = createV2CanvasDocumentAdapter({ client: { get } as never });
    expect((await adapter.get(DOCUMENT_ID)).snapshot.groups).toEqual([group]);
    for (const patch of [{ background: "#fff" }, { background: "url(private)" }, { background: null },
      { background: 1 }, { background: "teal", style: "color:red" }]) {
      get.mockResolvedValueOnce({ ...record, snapshot: { ...safe, groups: [{ ...group, ...patch }] } });
      await expect(adapter.get(DOCUMENT_ID)).rejects.toThrow("Canvas Document snapshot is invalid");
    }
  });

  it("round-trips panorama identity on image nodes so reopening retains the viewer and generation contract", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "panorama", kind: "image", title: "720°全景图", position: { x: 0, y: 0 },
      data: { panorama720: true, aspectRatio: "2:1", resolution: "4K", prompt: "雪山营地" } });
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    expect(safe).toMatchObject({ nodes: [{ data: { panorama720: true, aspectRatio: "2:1", resolution: "4K" } }] });
    const adapter = createV2CanvasDocumentAdapter({ client: { get: vi.fn().mockResolvedValue({ id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW }) } as never });
    expect((await adapter.get(DOCUMENT_ID)).snapshot.nodes[0].data.panorama720).toBe(true);
    snapshot.nodes[0].type = "video";
    snapshot.nodes[0].data.kind = "video";
    expect(buildV2CanvasSafeSnapshot(snapshot)).toMatchObject({ nodes: [{ data: { kind: "video" } }] });
    expect(JSON.stringify(buildV2CanvasSafeSnapshot(snapshot))).not.toContain("panorama720");
  });
  it("does not advance an open document save version from project-list metadata", async () => {
    const safe = buildV2CanvasSafeSnapshot(createEmptyCanvasSnapshot());
    const record = { id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const client = { get: vi.fn(async () => record), list: vi.fn(async () => ({ items: [{ ...record, stateVersion: 2 }] })), update: vi.fn(async () => ({ ...record, stateVersion: 3 })) };
    const adapter = createV2CanvasDocumentAdapter({ client: client as never });
    await adapter.get(DOCUMENT_ID);
    await adapter.list();
    await adapter.update(DOCUMENT_ID, { title: "Local change" });
    expect(client.update).toHaveBeenCalledWith(DOCUMENT_ID, expect.any(String), { expectedStateVersion: 1, title: "Local change" });
  });

  it.each(["default", "teal", "indigo", "purple", "orange", "yellow"] as const)("round-trips the %s text background with the same text and dimensions", async textBackground => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "text-one", kind: "text", title: "Agent draft", position: { x: 0, y: 0 },
      data: { outputText: "Keep this manuscript", textBackground } });
    Object.assign(snapshot.nodes[0], { width: 480, height: 360, measured: { width: 480, height: 360 } });
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    expect(safe).toMatchObject({ nodes: [{ id: "text-one", width: 480, height: 360, measured: { width: 480, height: 360 },
      data: { outputText: "Keep this manuscript", textBackground } }] });
    const adapter = createV2CanvasDocumentAdapter({ client: { get: vi.fn().mockResolvedValue({ id: DOCUMENT_ID, title: "Board", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW }) } as never });
    expect((await adapter.get(DOCUMENT_ID)).snapshot.nodes[0].data.textBackground).toBe(textBackground);
  });

  it("excludes unrecognized text backgrounds and background fields on media nodes", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "text-one", kind: "text", title: "Text", position: { x: 0, y: 0 }, data: { textBackground: "url(private)" as never } });
    const withImage = addCanvasNode(snapshot, { id: "image-one", kind: "image", title: "Image", position: { x: 500, y: 0 }, data: { textBackground: "teal" } });
    for (const node of buildV2CanvasSafeSnapshot(withImage).nodes as { data: Record<string, unknown> }[]) expect(node.data).not.toHaveProperty("textBackground");
  });

  it("recognizes an identical already-saved draft after a version conflict without repeating PATCH", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "one", kind: "text", title: "Draft", position: { x: 0, y: 0 }, data: { prompt: "retained draft" } });
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    const conflict = Object.assign(new Error("Canvas document changed"), { code: "CANVAS_DOCUMENT_CONFLICT" });
    const record = { id: DOCUMENT_ID, title: "画布", stateVersion: 309, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const remote = { ...record, stateVersion: 310, snapshot: Object.fromEntries(Object.entries(safe).reverse()) };
    const get = vi.fn().mockResolvedValueOnce(record).mockResolvedValueOnce(remote);
    const update = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValueOnce({ ...remote, title: "新标题", stateVersion: 311 });
    const adapter = createV2CanvasDocumentAdapter({ client: { get, update } as never, idGenerator: vi.fn().mockReturnValueOnce("first").mockReturnValueOnce("next") });
    await adapter.get(DOCUMENT_ID);
    await expect(adapter.update(DOCUMENT_ID, { title: "画布", snapshot })).resolves.toMatchObject({ title: "画布" });
    expect(get).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(1);
    await adapter.update(DOCUMENT_ID, { title: "新标题", snapshot });
    expect(update.mock.calls[1][2]).toMatchObject({ expectedStateVersion: 310, title: "新标题" });
    expect(update.mock.calls.map(call => call[1])).toEqual(["canvas-first", "canvas-next"]);
  });

  it.each([
    { remoteVersion: 308, titleOnly: false }, { remoteVersion: 309, titleOnly: false },
    { remoteVersion: 308, titleOnly: true }, { remoteVersion: 309, titleOnly: true }
  ])("rejects matching conflict evidence at version $remoteVersion for titleOnly=$titleOnly without advancing the loaded version", async ({ remoteVersion, titleOnly }) => {
    const snapshot = createEmptyCanvasSnapshot(), safe = buildV2CanvasSafeSnapshot(snapshot);
    const loaded = { id: DOCUMENT_ID, title: "画布", stateVersion: 309, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const conflict = Object.assign(new Error("Canvas document changed"), { code: "CANVAS_DOCUMENT_CONFLICT" });
    const get = vi.fn().mockResolvedValueOnce(loaded).mockResolvedValue({ ...loaded, stateVersion: remoteVersion });
    const update = vi.fn().mockRejectedValue(conflict);
    const adapter = createV2CanvasDocumentAdapter({ client: { get, update } as never, idGenerator: () => "same-intent" });
    await adapter.get(DOCUMENT_ID);
    const input = { title: "画布", ...(titleOnly ? { expectedContentSnapshot: snapshot } : { snapshot }) };
    await expect(adapter.update(DOCUMENT_ID, input)).rejects.toBe(conflict);
    await expect(adapter.update(DOCUMENT_ID, input)).rejects.toBe(conflict);
    expect(update.mock.calls.map(call => call[2].expectedStateVersion)).toEqual([309, 309]);
    expect(update.mock.calls.map(call => call[1])).toEqual(["canvas-same-intent", "canvas-same-intent"]);
  });

  it("projects content without mutating the wire snapshot or discarding editable geometry", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "one", kind: "image", title: "Image", position: { x: 10, y: 20 }, data: { prompt: "Keep content" } });
    Object.assign(snapshot.nodes[0], { width: 480, height: 360, measured: { width: 479.99, height: 360.01 } });
    snapshot.viewport = { x: 120, y: 50, zoom: 0.6 };
    snapshot.groups = [{ id: "group", title: "Group", nodeIds: ["one"], edgeIds: [] }];
    const safe = buildV2CanvasSafeSnapshot(snapshot), original = structuredClone(safe);
    const content = projectV2CanvasContentSnapshot(safe);
    expect(Object.keys(content)).toEqual(["version", "nodes", "edges", "groups"]);
    expect(content.nodes).toEqual([{ id: "one", type: "image", position: { x: 10, y: 20 }, width: 480, height: 360,
      data: { kind: "image", title: "Image", prompt: "Keep content" } }]);
    expect(content.groups).toEqual(snapshot.groups);
    expect(safe).toEqual(original);
    expect(safe).toMatchObject({ viewport: snapshot.viewport, nodes: [{ measured: snapshot.nodes[0].measured }] });
  });

  it.each(["viewport", "measured", "viewport and measured", "measured absent"])("recognizes saved content after a %s-only conflict read", async difference => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "one", kind: "image", title: "Image", position: { x: 0, y: 0 } });
    Object.assign(snapshot.nodes[0], { width: 480, height: 360, measured: { width: 480, height: 360 } });
    const remoteSnapshot = structuredClone(snapshot);
    if (difference.includes("viewport")) remoteSnapshot.viewport = { x: 120, y: 50, zoom: 0.6 };
    if (difference.includes("measured")) remoteSnapshot.nodes[0].measured = { width: 479.9999, height: 360.0001 };
    if (difference === "measured absent") delete remoteSnapshot.nodes[0].measured;
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    const remote = { id: DOCUMENT_ID, title: "画布", stateVersion: 310, snapshot: buildV2CanvasSafeSnapshot(remoteSnapshot), createdAt: NOW, updatedAt: NOW };
    const conflict = Object.assign(new Error("Canvas document changed"), { code: "CANVAS_DOCUMENT_CONFLICT" });
    const get = vi.fn().mockResolvedValue(remote), update = vi.fn().mockRejectedValueOnce(conflict)
      .mockResolvedValueOnce({ ...remote, title: "新标题", stateVersion: 311 });
    const adapter = createV2CanvasDocumentAdapter({ client: { get, update } as never });
    await expect(adapter.update(DOCUMENT_ID, { title: "画布", snapshot, expectedStateVersion: 309 }))
      .resolves.toMatchObject({ stateVersion: 310, snapshot: remote.snapshot });
    expect(get).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    // The comparison projection must not alter the wire snapshot.
    expect(update.mock.calls[0][2]).toEqual({ title: "画布", snapshot: safe, expectedStateVersion: 309 });
    await adapter.update(DOCUMENT_ID, { title: "新标题", snapshot });
    expect(update.mock.calls[1][2].expectedStateVersion).toBe(310);
  });

  it.each(["title", "snapshot", "position", "width", "height", "reference", "node order", "edge order", "group order", "group title"])("preserves a real %s conflict without advancing cached version or writing again", async difference => {
    const first = addCanvasNode(createEmptyCanvasSnapshot(), { id: "one", kind: "text", title: "One", position: { x: 0, y: 0 }, data: { prompt: "local" } });
    const snapshot = addCanvasNode(first, { id: "two", kind: "text", title: "Two", position: { x: 100, y: 0 } });
    snapshot.edges = [{ id: "edge-1", source: "one", target: "two" }, { id: "edge-2", source: "two", target: "one" }];
    snapshot.groups = [{ id: "group-1", title: "One", nodeIds: ["one"], edgeIds: [] }, { id: "group-2", title: "Two", nodeIds: ["two"], edgeIds: [] }];
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    const record = { id: DOCUMENT_ID, title: "画布", stateVersion: 309, snapshot: safe, createdAt: NOW, updatedAt: NOW };
    const remote = structuredClone({ ...record, stateVersion: 310 });
    if (difference === "title") remote.title = "远端标题";
    if (difference === "snapshot") (remote.snapshot.nodes as { data: { prompt: string } }[])[0].data.prompt = "remote";
    if (difference === "position") (remote.snapshot.nodes as { position: { x: number; y: number } }[])[0].position.x = 80;
    if (difference === "width" || difference === "height") (remote.snapshot.nodes as Record<string, unknown>[])[0][difference] = 800;
    if (difference === "reference") (remote.snapshot.nodes as { data: Record<string, unknown> }[])[0].data.referenceNodeIds = ["two"];
    if (difference === "node order") (remote.snapshot.nodes as unknown[]).reverse();
    if (difference === "edge order") (remote.snapshot.edges as unknown[]).reverse();
    if (difference === "group order") (remote.snapshot.groups as unknown[]).reverse();
    if (difference === "group title") (remote.snapshot.groups as { title: string }[])[0].title = "Remote group";
    const conflict = Object.assign(new Error("Canvas document changed"), { code: "CANVAS_DOCUMENT_CONFLICT" });
    const get = vi.fn().mockResolvedValueOnce(record).mockResolvedValue(remote);
    const update = vi.fn().mockRejectedValue(conflict);
    const adapter = createV2CanvasDocumentAdapter({ client: { get, update } as never, idGenerator: () => "same-intent" });
    await adapter.get(DOCUMENT_ID);
    const input = { title: "画布", snapshot };
    await expect(adapter.update(DOCUMENT_ID, input)).rejects.toBe(conflict);
    expect(update).toHaveBeenCalledTimes(1);
    await expect(adapter.update(DOCUMENT_ID, input)).rejects.toBe(conflict);
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls.map(call => call[2].expectedStateVersion)).toEqual([309, 309]);
    expect(update.mock.calls.map(call => call[1])).toEqual(["canvas-same-intent", "canvas-same-intent"]);
  });

  it("retains failed request keys while viewport differences still define distinct wire intents", async () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "one", kind: "text", title: "Draft", position: { x: 0, y: 0 } });
    const network = new Error("Connection lost");
    const update = vi.fn().mockRejectedValue(network), get = vi.fn();
    let key = 0;
    const adapter = createV2CanvasDocumentAdapter({ client: { get, update } as never, idGenerator: () => String(++key) });
    const original = { title: "画布", snapshot, expectedStateVersion: 9 };
    const zoomed = { ...original, snapshot: { ...snapshot, viewport: { x: 20, y: 0, zoom: 0.8 } } };
    for (const input of [original, original, zoomed, original]) await expect(adapter.update(DOCUMENT_ID, input)).rejects.toBe(network);
    expect(get).not.toHaveBeenCalled();
    expect(update.mock.calls.map(call => call[1])).toEqual(["canvas-1", "canvas-1", "canvas-2", "canvas-1"]);
    expect(update.mock.calls.every(call => call[2].expectedStateVersion === 9)).toBe(true);
  });

  it("round-trips exact artifact references and refuses malformed or oversized summary projections", async () => {
    const artifactReference = { artifactId: DOCUMENT_ID, revisionId: "22222222-2222-4222-8222-222222222222", characterCount: 50000 };
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "long-document", kind: "text", title: "长文稿", position: { x: 0, y: 0 }, data: { outputText: "摘要", artifactReference } });
    expect(buildV2CanvasSafeSnapshot(snapshot)).toMatchObject({ nodes: [{ data: { artifactReference, outputText: "摘要" } }] });
    const safe = buildV2CanvasSafeSnapshot(snapshot), adapter = createV2CanvasDocumentAdapter({ client: { get: vi.fn().mockResolvedValue({ id: DOCUMENT_ID, title: "项目", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW }) } as never });
    expect((await adapter.get(DOCUMENT_ID)).snapshot.nodes[0].data.artifactReference).toEqual(artifactReference);
    for (const patch of [{ kind: "image" }, { outputText: "长".repeat(2001) }, { artifactReference: { ...artifactReference, characterCount: 500001 } }]) {
      const invalid = structuredClone(snapshot); Object.assign(invalid.nodes[0].data, patch); if (patch.kind) invalid.nodes[0].type = "image";
      expect(() => buildV2CanvasSafeSnapshot(invalid)).toThrow();
    }
  });
  it("retains editable pixel controls without storing any Provider payload", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "pixel", kind: "image", title: "像素图", position: { x: 0, y: 0 },
      data: { imageWidth: 1536, imageHeight: 1024, imageQuality: "high", imageOutputFormat: "webp", imageGoogleSearch: false } });
    expect(buildV2CanvasSafeSnapshot(snapshot)).toMatchObject({ nodes: [{ data: { imageWidth: 1536, imageHeight: 1024, imageQuality: "high", imageOutputFormat: "webp", imageGoogleSearch: false } }] });
  });
  it("preserves a 200-code-point node title without imposing a UTF-16 length cap", () => {
    const title = "😀".repeat(200), snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "short", kind: "text", title, position: { x: 0, y: 0 }, data: { outputText: "短文" } });
    expect((buildV2CanvasSafeSnapshot(snapshot).nodes as { data: { title: string } }[])[0].data.title).toBe(title);
  });
  it("strips private URLs, provider facts, transients, import source, and updatedAt", () => {
    const snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "node-1", kind: "image", title: "参考图",
      position: { x: 10, y: 20 }, data: { assetId: "22222222-2222-4222-8222-222222222222",
        mediaUrl: "https://private.example/view", downloadUrl: "https://private.example/download",
        providerId: "private", credentialLabel: "secret", status: "success", progress: 100 } });
    snapshot.importSource = { type: "storyboard-chapter", seriesId: "legacy", chapterId: "legacy" };
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    expect(safe).toMatchObject({ version: 1, nodes: [{ id: "node-1", data: {
      kind: "image", title: "参考图", assetId: "22222222-2222-4222-8222-222222222222" } }] });
    expect(JSON.stringify(safe)).not.toMatch(/private|credential|status|progress|updatedAt|importSource/iu);
  });

  it("persists ordered reference slot node identities without reference URLs", () => {
    let snapshot = addCanvasNode(createEmptyCanvasSnapshot(), { id: "source-image", kind: "image", title: "参考图",
      position: { x: 0, y: 0 }, data: { assetId: "22222222-2222-4222-8222-222222222222",
        mediaType: "image", mediaUrl: "https://private.example/view" } });
    snapshot = addCanvasNode(snapshot, { id: "video-one", kind: "video", title: "视频",
      position: { x: 300, y: 0 }, data: { prompt: "Fly", mediaType: "video",
        referenceMediaNodeIdsBySlot: { omnireference: ["source-image"] },
        referenceMediaUrlsBySlot: { omnireference: ["https://private.example/view"] } } });

    const safe = buildV2CanvasSafeSnapshot(snapshot);

    expect((safe.nodes as Array<{ data: Record<string, unknown> }>)[1]?.data).toMatchObject({
      referenceMediaNodeIdsBySlot: { omnireference: ["source-image"] }
    });
    expect(JSON.stringify(safe)).not.toContain("private.example");
  });

  it("keeps one idempotency key across retry and version-fences the next save", async () => {
    const snapshot = createEmptyCanvasSnapshot();
    const safe = buildV2CanvasSafeSnapshot(snapshot);
    const create = vi.fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ id: DOCUMENT_ID, title: "未命名", stateVersion: 0, snapshot: safe, createdAt: NOW, updatedAt: NOW });
    const update = vi.fn().mockResolvedValue({ id: DOCUMENT_ID, title: "画布", stateVersion: 1, snapshot: safe, createdAt: NOW, updatedAt: NOW });
    const adapter = createV2CanvasDocumentAdapter({ idGenerator: () => "intent-1", client: {
      list: vi.fn(), get: vi.fn(), create, update
    } as never });
    await expect(adapter.create({ title: "未命名", snapshot })).rejects.toThrow("network");
    await adapter.create({ title: "未命名", snapshot });
    expect(create.mock.calls[0]?.[0]).toBe(create.mock.calls[1]?.[0]);
    await adapter.update(DOCUMENT_ID, { title: "画布", snapshot });
    expect(update.mock.calls[0]?.[2]).toMatchObject({ expectedStateVersion: 0, title: "画布" });
  });

  it("keeps one deletion intent until a version-fenced tombstone succeeds", async () => {
    const remove = vi.fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ replayed: false, id: DOCUMENT_ID });
    const adapter = createV2CanvasDocumentAdapter({ idGenerator: () => "delete-intent", client: {
      list: vi.fn().mockResolvedValue({ items: [{
        id: DOCUMENT_ID, title: "画布", stateVersion: 3, createdAt: NOW, updatedAt: NOW
      }], nextCursor: null }),
      get: vi.fn(), create: vi.fn(), update: vi.fn(), delete: remove
    } as never });

    await adapter.list();
    await expect(adapter.delete(DOCUMENT_ID)).rejects.toThrow("network");
    await expect(adapter.delete(DOCUMENT_ID)).resolves.toEqual({ id: DOCUMENT_ID });
    expect(remove.mock.calls[0]).toEqual([DOCUMENT_ID, "canvas-delete-intent", 3]);
    expect(remove.mock.calls[1]).toEqual(remove.mock.calls[0]);
  });

  it("hides Canvas version and browser ZIP triggering behind one bundle method", async () => {
    const url = "https://assets.example.test/canvas.zip?signed=download";
    const downloadBundle = vi.fn().mockResolvedValue({ url, fileName: "canvas_nodes.zip", includedCount: 2,
      expiresAt: "2026-08-21T06:05:00.000Z" });
    const triggerDownload = vi.fn();
    const adapter = createV2CanvasDocumentAdapter({ client: {
      list: vi.fn().mockResolvedValue({ items: [{ id: DOCUMENT_ID, title: "画布", stateVersion: 5,
        createdAt: NOW, updatedAt: NOW }], nextCursor: null }),
      get: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), downloadBundle
    } as never, triggerDownload });
    await adapter.list();
    await expect(adapter.downloadBundle(DOCUMENT_ID, ["text-one", "video-one"])).resolves.toBe(2);
    expect(downloadBundle).toHaveBeenCalledWith(DOCUMENT_ID, { expectedStateVersion: 5,
      nodeIds: ["text-one", "video-one"] });
    expect(triggerDownload).toHaveBeenCalledWith(url, "canvas_nodes.zip");
  });

  it("discards a prepared ZIP after changing Canvas scope without fetching its bytes", async () => {
    const payload = { url: "https://assets.example.test/canvas.zip?signed=download",
      fileName: "canvas_nodes.zip", includedCount: 1, expiresAt: "2026-08-21T06:05:00.000Z" };
    let resolve!: (value: typeof payload) => void;
    const prepared = new Promise<typeof payload>(done => { resolve = done; });
    const downloadBundle = vi.fn().mockReturnValue(prepared);
    const triggerDownload = vi.fn();
    const adapter = createV2CanvasDocumentAdapter({ client: {
      list: vi.fn().mockResolvedValue({ items: [{ id: DOCUMENT_ID, title: "画布", stateVersion: 5,
        createdAt: NOW, updatedAt: NOW }], nextCursor: null }), downloadBundle
    } as never, triggerDownload });
    await adapter.list();
    let current = true;
    const result = adapter.downloadBundle(DOCUMENT_ID, ["video-one"], { isCurrent: () => current });
    expect(triggerDownload).not.toHaveBeenCalled();
    current = false;
    resolve(payload);
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(triggerDownload).not.toHaveBeenCalled();
  });
});
