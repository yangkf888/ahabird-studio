import { describe, expect, it } from "vitest";
import { applyCanvasMentionReference, applyCanvasSubjectMentionReference, completeCanvasMentionSelection, getCanvasConnectedMentionSuggestions,
  canvasPromptSemanticsEqual, getCanvasMentionSuggestions, rebaseCanvasPromptMentions, remapCanvasPromptMentions } from "./canvasMentionReferences";
import { reorderCanvasReferenceMedia, removeCanvasReferenceMedia } from "./canvasReferenceUpdates";
import type { CanvasNode, CanvasSnapshot } from "./types";

const asset = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const media = (id: string, kind: "image" | "video" | "audio", n: number): CanvasNode => ({ id, type: kind,
  position: { x: 0, y: 0 }, data: { kind, title: `${id} title`, mediaType: kind, assetId: asset(n), mediaUrl: `/media/${id}` } });
const graph = (): CanvasSnapshot => ({ version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 }, groups: [], edges: [],
  nodes: [{ id: "target", type: "video", position: { x: 500, y: 0 }, data: { kind: "video", title: "Target", prompt: "Prompt", mediaType: "video" } },
    media("a", "image", 1), media("b", "image", 2), media("v", "video", 3), media("s", "audio", 4)] });
const options = { getTargetOptions: () => ({ imageReferenceLimit: 2, referenceTotalLimit: 3, mediaSlots: [
  { key: "configured-image", mediaType: "image" as const, limit: 2 },
  { key: "configured-video", mediaType: "video" as const, limit: 1 },
  { key: "configured-audio", mediaType: "audio" as const, limit: 1 }
] }) };
const select = (snapshot: CanvasSnapshot, sourceNodeId: string) => applyCanvasMentionReference({ snapshot,
  targetNodeId: "target", sourceNodeId, connectionOptions: options });

describe("Canvas prompt reference correspondence", () => {
  const connected = (nodeIds = ["a"], prompt = "使用@图片1") => {
    const snapshot = graph();
    snapshot.nodes[0].data.referenceNodeIds = nodeIds;
    snapshot.nodes[0].data.prompt = prompt;
    return snapshot;
  };
  const compareBoth = (before: CanvasSnapshot, after: CanvasSnapshot, expected: boolean) => {
    const beforePrompt = String(before.nodes[0].data.prompt ?? ""), afterPrompt = String(after.nodes[0].data.prompt ?? "");
    expect(canvasPromptSemanticsEqual(before, after, "target", beforePrompt, afterPrompt)).toBe(expected);
    expect(canvasPromptSemanticsEqual(after, before, "target", afterPrompt, beforePrompt)).toBe(expected);
  };

  it.each(["materialization", "regeneration"])("keeps a live node's prompt binding through %s", mode => {
    const before = connected();
    if (mode === "materialization") delete before.nodes[1].data.assetId;
    const after = structuredClone(before);
    after.nodes[1].data.assetId = asset(8);
    compareBoth(before, after, true);
    expect(remapCanvasPromptMentions(before, after, "target")).toBe("使用@图片1");
  });

  it("matches different source nodes for the same Asset when neither has a live node counterpart", () => {
    const before = connected(), after = connected(["b"]);
    after.nodes[2].data.assetId = asset(1);
    compareBoth(before, after, true);
    expect(remapCanvasPromptMentions(before, after, "target")).toBe("使用@图片1");
  });

  it.each(["materialization", "regeneration"])("retains an Asset alias's token when source %s merges its numbered reference", transition => {
    const before = connected(["a", "b"], "使用@图片2");
    if (transition === "materialization") delete before.nodes[1].data.assetId;
    const after = structuredClone(before);
    after.nodes[1].data.assetId = asset(2);
    expect(getCanvasConnectedMentionSuggestions(after, "target").map(item => [item.sourceNodeId, item.value, item.assetId]))
      .toEqual([["a", "@图片1", asset(2)]]);
    expect(remapCanvasPromptMentions(before, after, "target")).toBe("使用@图片1");
    expect(rebaseCanvasPromptMentions(before, after, "target", "使用@图片1 和@图片2")).toBe("使用@图片1 和@图片1");
  });

  it("reserves live node counterparts before matching another node with its previous Asset", () => {
    const before = connected(), after = connected(["b", "a"]);
    after.nodes[1].data.assetId = asset(8);
    after.nodes[2].data.assetId = asset(1);
    compareBoth(before, after, false);
    expect(remapCanvasPromptMentions(before, after, "target")).toBe("使用@图片2");
    expect(rebaseCanvasPromptMentions(after, before, "target", "使用@图片1")).toBe("使用@图片1");
    expect(getCanvasConnectedMentionSuggestions(before, "target").find(item => item.value === "@图片1")?.assetId).toBe(asset(1));
    after.nodes[0].data.prompt = "使用@图片2";
    compareBoth(before, after, true);
  });

  it("protects a prompt whose token was rebound to a different node and Asset", () => {
    compareBoth(connected(), connected(["b"]), false);
  });

  it("protects a prompt whose node-free Asset reference was replaced", () => {
    const before = connected([]), after = connected([]);
    before.nodes = before.nodes.slice(0, 1); after.nodes = after.nodes.slice(0, 1);
    before.nodes[0].data.referenceAssetIds = [asset(1)]; after.nodes[0].data.referenceAssetIds = [asset(2)];
    compareBoth(before, after, false);
  });

  it("accepts aliases and renumbering only when both tokens still name corresponding sources", () => {
    const before = connected(["a", "b"], "使用@subject1 和@image2"), after = connected(["b", "a"], "使用@图片2 和@主体1");
    compareBoth(before, after, true);
  });

  it("keeps deleted and unresolved mentions distinct from authored text or resolved references", () => {
    const before = connected(), removed = connected([], "使用");
    compareBoth(before, removed, false);
    expect(remapCanvasPromptMentions(before, removed, "target")).toBe("使用");
    const unknown = connected([], "使用@图片1");
    compareBoth(before, unknown, false);
    compareBoth(unknown, structuredClone(unknown), true);
    compareBoth(unknown, connected([], "使用@image1"), false);
  });
});

describe("Canvas mention references", () => {
  it("appends to legacy direct references without renumbering them when the model uses media slots", () => {
    const before = graph(), sources = Array.from({ length: 10 }, (_, index) => media(`image-${index + 1}`, "image", index + 1));
    before.nodes = [before.nodes[0], ...sources];
    before.nodes[0].data.referenceNodeIds = sources.slice(0, 9).map(node => node.id);
    const prompt = "@图片9 移动 @ 尾部 @图片1";
    before.nodes[0].data.prompt = prompt;
    const connectionOptions = { getTargetOptions: () => ({ mediaSlots: [{ key: "configured-image", mediaType: "image" as const, limit: 10 }] }) };
    const queryStart = prompt.indexOf("@ 尾部");
    const result = applyCanvasMentionReference({ snapshot: before, targetNodeId: "target", sourceNodeId: "image-10", connectionOptions });
    const completed = completeCanvasMentionSelection({ snapshot: before, targetNodeId: "target", result, connectionOptions,
      selection: { value: prompt, query: { rangeStart: queryStart, rangeEnd: queryStart + 1, query: "" } } });
    expect(completed).toMatchObject({ nextValue: "@图片9 移动 @图片10 尾部 @图片1", nextSelectionStart: "@图片9 移动 @图片10".length });
    expect(result?.snapshot.nodes[0].data.referenceMediaNodeIdsBySlot?.["configured-image"]).toEqual(sources.map(node => node.id));
    expect(before.nodes[0].data.prompt).toBe(prompt);
    expect(completeCanvasMentionSelection({ snapshot: before, targetNodeId: "target", result, connectionOptions,
      selection: { value: "stale @", query: { rangeStart: 6, rangeEnd: 7, query: "" } } })).toBeNull();
  });
  it("does not attach the next ready Asset to an earlier pending narrative subject", () => {
    const snapshot = graph();
    delete snapshot.nodes[1].data.assetId;
    delete snapshot.nodes[1].data.mediaUrl;
    snapshot.nodes[0].data.referenceNodeIds = ["a", "b"];
    snapshot.nodes[0].data.referenceAssetIds = [asset(2)];
    snapshot.nodes[0].data.imageUrls = ["/media/b"];
    const suggestions = getCanvasConnectedMentionSuggestions(snapshot, "target", options);
    expect(suggestions.map(item => [item.sourceNodeId, item.value, item.assetId, item.previewUrl])).toEqual([
      ["a", "@图片1", undefined, undefined], ["b", "@图片2", asset(2), "/media/b"]
    ]);
  });

  it("preserves a pending Subject's tag when that same node receives its generated Asset", () => {
    const before = graph();
    delete before.nodes[1].data.assetId;
    delete before.nodes[1].data.mediaUrl;
    before.nodes[0].data.referenceNodeIds = ["a", "b"];
    before.nodes[0].data.prompt = "@图片1 走向 @图片2";
    const after = structuredClone(before);
    after.nodes[1].data.assetId = asset(1);
    after.nodes[1].data.mediaUrl = "/media/a";
    expect(remapCanvasPromptMentions(before, after, "target", options)).toBe(before.nodes[0].data.prompt);
  });

  it("connects a current image node and returns the token from its actual input position without changing the prompt", () => {
    const initial = graph();
    const first = select(initial, "b")!;
    const second = select(first.snapshot, "a")!;
    expect(first.suggestion).toMatchObject({ id: "canvas-node-b", value: "@图片1", mediaType: "image", previewUrl: "/media/b" });
    expect(second.suggestion.value).toBe("@图片2");
    expect(second.snapshot.nodes[0].data.referenceMediaNodeIdsBySlot?.["configured-image"]).toEqual(["b", "a"]);
    expect(second.snapshot.nodes[0].data.referenceMediaAssetIdsBySlot?.["configured-image"]).toEqual([asset(2), asset(1)]);
    expect(second.snapshot.nodes[0].data.prompt).toBe("Prompt");
    expect(initial.edges).toEqual([]);
    expect(initial.nodes[0].data.referenceMediaNodeIdsBySlot).toBeUndefined();
  });

  it("reuses an existing connection even when its input limit is full and independently numbers media types", () => {
    const withImages = select(select(graph(), "b")!.snapshot, "a")!.snapshot;
    const again = select(withImages, "b")!;
    expect(again.snapshot).toBe(withImages);
    expect(again.suggestion.value).toBe("@图片1");
    expect(again.snapshot.edges).toHaveLength(2);
    const withVideo = select(withImages, "v")!;
    expect(withVideo.suggestion.value).toBe("@视频1");
    expect(getCanvasConnectedMentionSuggestions(withVideo.snapshot, "target", options).map(item => item.value)).toEqual(["@图片1", "@图片2", "@视频1"]);
  });

  it("rejects self, text sources, cycles, unsupported media and capacity overflow without evicting references", () => {
    const initial = graph();
    initial.nodes.push({ id: "text", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Text", outputText: "do not suggest" } });
    expect(select(initial, "target")).toBeNull();
    expect(select(initial, "text")).toBeNull();
    initial.edges.push({ id: "cycle", source: "target", target: "a" });
    expect(select(initial, "a")).toBeNull();
    const filled = select(select(select(graph(), "a")!.snapshot, "b")!.snapshot, "v")!.snapshot;
    expect(select(filled, "s")).toBeNull();
    expect(filled.edges).toHaveLength(3);
    const imageGraph = graph(); imageGraph.nodes[0] = { ...imageGraph.nodes[0], type: "image", data: { kind: "image", title: "Image", mediaType: "image" } };
    expect(applyCanvasMentionReference({ snapshot: imageGraph, targetNodeId: "target", sourceNodeId: "v", connectionOptions: options })).toBeNull();
    expect(applyCanvasMentionReference({ snapshot: graph(), targetNodeId: "target", sourceNodeId: "s",
      connectionOptions: { getTargetOptions: () => ({ mediaSlots: [{ key: "configured-image", mediaType: "image", limit: 2 }] }) } })).toBeNull();
  });

  it("rejects a full slot instead of letting the generic connection helper replace its first item", () => {
    const initial = graph(); initial.nodes.push(media("c", "image", 5));
    const filled = select(select(initial, "a")!.snapshot, "b")!.snapshot;
    expect(select(filled, "c")).toBeNull();
    expect(filled.nodes[0].data.referenceMediaAssetIdsBySlot?.["configured-image"]).toEqual([asset(1), asset(2)]);
  });

  it("derives connected tokens from saved node and Asset order even before previews hydrate", () => {
    const initial = graph();
    initial.nodes[0].data.referenceMediaNodeIdsBySlot = { "configured-video": ["v"], "configured-image": ["b", "a"] };
    initial.nodes[0].data.referenceMediaAssetIdsBySlot = { "configured-video": [asset(3)], "configured-image": [asset(2), asset(1)] };
    initial.edges = ["a", "b", "v"].map(source => ({ id: source, source, target: "target", data: { canvasConnection: true } }));
    delete initial.nodes[1].data.mediaUrl;
    const values = getCanvasConnectedMentionSuggestions(initial, "target", options);
    expect(values.map(item => [item.id, item.value])).toEqual([["canvas-node-b", "@图片1"], ["canvas-node-a", "@图片2"], ["canvas-node-v", "@视频1"]]);
    initial.nodes[0].data.referenceMediaNodeIdsBySlot = {};
    expect(getCanvasConnectedMentionSuggestions(initial, "target", options).map(item => item.id)).toEqual(["canvas-node-b", "canvas-node-a", "canvas-node-v"]);
  });

  it("deduplicates aliases of the same durable Asset without introducing another edge or token", () => {
    const initial = graph(); initial.nodes.push(media("alias", "image", 1));
    const connected = select(initial, "a")!.snapshot;
    const reused = select(connected, "alias")!;
    expect(reused.snapshot).toBe(connected);
    expect(reused.suggestion).toMatchObject({ id: "canvas-node-a", value: "@图片1" });
  });

  it("uses Subject selections through existing reference nodes and creates a node only when needed", () => {
    const initial = graph();
    const selection = { id: asset(1), assetId: asset(1), type: "image" as const, title: "Subject", url: "/subject/a", source: "imported-subject" as const };
    const reused = applyCanvasSubjectMentionReference({ snapshot: initial, targetNodeId: "target", selection,
      sourceNodeId: "subject-reference", position: { x: 50, y: 50 }, connectionOptions: options })!;
    expect(reused.snapshot.nodes).toHaveLength(initial.nodes.length);
    expect(reused.suggestion.id).toBe("canvas-node-a");
    const created = applyCanvasSubjectMentionReference({ snapshot: initial, targetNodeId: "target", selection: { ...selection, assetId: asset(8), id: "library-entry" },
      sourceNodeId: "subject-reference", position: { x: 50, y: 50 }, connectionOptions: options })!;
    expect(created.snapshot.nodes.find(node => node.id === "subject-reference")?.data).toMatchObject({ assetId: asset(8), source: "imported-subject", canvasRole: "reference" });
    expect(created.snapshot.nodes[0].data.referenceMediaAssetIdsBySlot?.["configured-image"]).toEqual([asset(8)]);
    expect(created.snapshot.edges).toHaveLength(1);
    expect(initial.nodes).toHaveLength(5);
  });

  it("lists only eligible media nodes, groups connected inputs first and leaves unconnected choices without numeric tokens", () => {
    const initial = graph();
    initial.nodes.push({ id: "text", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "Do not offer", outputText: "Text" } });
    const connected = select(initial, "b")!.snapshot;
    const before = JSON.stringify(connected);
    const suggestions = getCanvasMentionSuggestions(connected, "target", options);
    expect(suggestions.map(item => item.sourceNodeId)).toEqual(["b", "a", "v", "s"]);
    expect(suggestions[0]).toMatchObject({ group: "connected", groupLabel: "已连接", value: "@图片1" });
    expect(suggestions.slice(1).map(item => [item.groupLabel, item.value, item.label])).toEqual([
      ["画布图片", "", "a title"], ["画布视频", "", "v title"], ["画布音频", "", "s title"]
    ]);
    expect(JSON.stringify(connected)).toBe(before);
  });

  it("keeps already attached Asset and URL references when no source node remains in the canvas", () => {
    const initial = graph();
    initial.nodes[0].data.referenceMediaAssetIdsBySlot = { "configured-image": [asset(88)] };
    initial.nodes[0].data.referenceMediaUrlsBySlot = { "configured-image": ["/detached-image"], "configured-audio": ["/detached-audio"] };
    const attached = getCanvasMentionSuggestions(initial, "target", options).filter(item => item.group === "connected");
    expect(attached.map(item => [item.value, item.sourceNodeId, item.previewUrl])).toEqual([
      ["@音频1", "", "/detached-audio"], ["@图片1", "", "/detached-image"]
    ]);
    expect(attached[1].assetId).toBe(asset(88));
  });

  it("remaps existing numeric mentions simultaneously after reorder and removes only known removed-source tokens", () => {
    const before = select(select(graph(), "a")!.snapshot, "b")!.snapshot;
    before.nodes[0].data.prompt = "  @图片1 靠近 @图片2，@未知文字 和 @图片99 保留\n";
    const slots = options.getTargetOptions().mediaSlots;
    const reordered = reorderCanvasReferenceMedia(before, "target", slots[0], slots, ["/media/b", "/media/a"]);
    expect(remapCanvasPromptMentions(before, reordered, "target", options)).toBe("  @图片2 靠近 @图片1，@未知文字 和 @图片99 保留\n");
    const removed = removeCanvasReferenceMedia(before, "target", slots[0], slots, "/media/a");
    expect(remapCanvasPromptMentions(before, removed, "target", options)).toBe("   靠近 @图片1，@未知文字 和 @图片99 保留\n");
    const edited = { ...reordered, nodes: reordered.nodes.map(node => node.id === "target"
      ? { ...node, data: { ...node.data, prompt: "  new user text  " } } : node) };
    expect(remapCanvasPromptMentions(before, edited, "target", options)).toBe("  new user text  ");
  });

  it("does not retain a newly created Subject node when the reference capacity rejects its connection", () => {
    const before = select(select(select(graph(), "a")!.snapshot, "b")!.snapshot, "v")!.snapshot;
    const serialized = JSON.stringify(before);
    const rejected = applyCanvasSubjectMentionReference({ snapshot: before, targetNodeId: "target", sourceNodeId: "subject-extra",
      position: { x: 0, y: 0 }, connectionOptions: options,
      selection: { id: asset(88), assetId: asset(88), type: "image", title: "Extra", url: "/extra", source: "imported-subject" } });
    expect(rejected).toBeNull();
    expect(JSON.stringify(before)).toBe(serialized);
    expect(before.nodes.some(node => node.id === "subject-extra")).toBe(false);
  });

  it("does not connect a transient preview before durable media is ready, while allowing an existing Task delivery", () => {
    const initial = graph();
    delete initial.nodes[1].data.assetId;
    initial.nodes[1].data.mediaUrl = "blob:pending-upload";
    expect(select(initial, "a")).toBeNull();
    expect(getCanvasMentionSuggestions(initial, "target", options).some(item => item.sourceNodeId === "a")).toBe(false);
    initial.nodes[1].data.mediaUrl = "/task-delivery";
    initial.nodes[1].data.taskId = asset(21);
    initial.nodes[1].data.mediaId = asset(22);
    expect(select(initial, "a")?.suggestion.value).toBe("@图片1");
  });

  it("uses the Subject selector's authorized preview when reusing a canvas Asset whose preview has not hydrated", () => {
    const initial = graph();
    delete initial.nodes[1].data.mediaUrl;
    const result = applyCanvasSubjectMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "unused-new-node",
      position: { x: 0, y: 0 }, connectionOptions: options,
      selection: { id: asset(1), assetId: asset(1), type: "image", title: "Subject", url: "/subject/fresh-preview", source: "imported-subject" } })!;
    expect(result.suggestion).toMatchObject({ sourceNodeId: "a", value: "@图片1", previewUrl: "/subject/fresh-preview" });
    expect(result.snapshot.nodes).toHaveLength(initial.nodes.length);
    expect(initial.nodes[1].data.mediaUrl).toBeUndefined();
  });

  it("remaps only exact mention atoms and preserves email-like text and extended identifiers", () => {
    const before = select(select(graph(), "a")!.snapshot, "b")!.snapshot;
    before.nodes[0].data.prompt = "mail@图片1.com @图片1abc @图片1_foo @@图片1 @图片1.com (@图片1) @图片2。";
    const slots = options.getTargetOptions().mediaSlots;
    const reordered = reorderCanvasReferenceMedia(before, "target", slots[0], slots, ["/media/b", "/media/a"]);
    expect(remapCanvasPromptMentions(before, reordered, "target", options))
      .toBe("mail@图片1.com @图片1abc @图片1_foo @@图片1 @图片1.com (@图片2) @图片1。");
  });

  it("retains disabled canvas candidates when capability is unknown while reusing already connected references", () => {
    const initial = select(graph(), "a")!.snapshot;
    const unavailable = { includeUnavailable: true, getTargetOptions: () => ({ ...options.getTargetOptions(), referenceCapabilityKnown: false }) };
    const suggestions = getCanvasMentionSuggestions(initial, "target", unavailable);
    expect(suggestions[0]).toMatchObject({ sourceNodeId: "a", group: "connected", value: "@图片1" });
    expect(suggestions[0].disabled).not.toBe(true);
    expect(suggestions.slice(1).map(item => item.sourceNodeId)).toEqual(["b", "v", "s"]);
    for (const item of suggestions.slice(1)) expect(item).toMatchObject({ value: "", disabled: true,
      disabledReason: "模型信息未加载，暂不能添加引用" });
    expect(applyCanvasMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "b", connectionOptions: unavailable })).toBeNull();
    expect(applyCanvasMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "a", connectionOptions: unavailable })?.snapshot).toBe(initial);
    expect(applyCanvasSubjectMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "subject-new", position: { x: 0, y: 0 }, connectionOptions: unavailable,
      selection: { id: asset(8), assetId: asset(8), type: "image", title: "New", url: "/new", source: "imported-subject" } })).toBeNull();
    const detached = { ...initial, nodes: initial.nodes.filter(node => node.id !== "a") };
    const reused = applyCanvasSubjectMentionReference({ snapshot: detached, targetNodeId: "target", sourceNodeId: "must-not-create", position: { x: 0, y: 0 }, connectionOptions: unavailable,
      selection: { id: asset(1), assetId: asset(1), type: "image", title: "Existing", url: "/fresh", source: "imported-subject" } });
    expect(reused?.snapshot).toBe(detached);
    expect(reused?.suggestion).toMatchObject({ value: "@图片1", sourceNodeId: "" });
    expect(initial.edges).toHaveLength(1);
    expect(initial.nodes).toHaveLength(5);
  });

  it("does not treat an unknown image capability as unlimited and explains unsupported or full media categories", () => {
    const initial = graph(); initial.nodes[0] = { ...initial.nodes[0], type: "image", data: { kind: "image", title: "Image", mediaType: "image" } };
    const unknown = { includeUnavailable: true, getTargetOptions: () => ({ imageReferenceLimit: null, referenceCapabilityKnown: false }) };
    expect(applyCanvasMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "a", connectionOptions: unknown })).toBeNull();
    expect(getCanvasMentionSuggestions(initial, "target", unknown).every(item => item.disabled)).toBe(true);
    const known = { includeUnavailable: true, getTargetOptions: () => ({ imageReferenceLimit: 1, referenceCapabilityKnown: true }) };
    const attached = applyCanvasMentionReference({ snapshot: initial, targetNodeId: "target", sourceNodeId: "a", connectionOptions: known })!.snapshot;
    const choices = getCanvasMentionSuggestions(attached, "target", known);
    expect(choices.find(item => item.sourceNodeId === "b")).toMatchObject({ disabled: true, disabledReason: expect.stringMatching(/数量已满/u) });
    expect(choices.find(item => item.sourceNodeId === "v")).toMatchObject({ disabled: true, disabledReason: expect.stringMatching(/不支持视频参考/u) });
  });
});
