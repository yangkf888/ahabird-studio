import { afterEach, expect, it, vi } from "vitest";
import * as mentions from "./canvasMentionReferences";
import { remapChangedCanvasPromptMentions } from "./canvasPromptMentionUpdates";
import type { CanvasSnapshot } from "./types";

afterEach(() => vi.restoreAllMocks());
function fixture(): CanvasSnapshot {
  return { version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 }, groups: [],
    nodes: ["a", "b", "target", "other"].map((id, i) => ({ id, type: "image", position: { x: i * 400, y: 0 },
      data: { kind: "image", title: id, mediaUrl: `/${id}.png`,
        prompt: id === "target" ? "@图片1 拿着 @图片2" : id === "other" ? "@图片1 的特写" : "" } })),
    edges: [{ id: "a-target", source: "a", target: "target", data: { canvasConnection: true } },
      { id: "b-target", source: "b", target: "target", data: { canvasConnection: true } },
      { id: "a-other", source: "a", target: "other", data: { canvasConnection: true } }] };
}

it("does not rebuild references when an edge is selected, styled, or interleaved with other targets", () => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  const after = { ...before, edges: [before.edges[2], ...before.edges.slice(0, 2).map(edge => ({ ...edge,
    selected: true, style: { stroke: "red" }, data: { ...edge.data, active: true } }))] };
  expect(remapChangedCanvasPromptMentions(before, after)).toBe(after);
  expect(remap).not.toHaveBeenCalled();
});

it("only remaps the affected target when one incoming connection is removed", () => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  const after = { ...before, edges: before.edges.slice(1) };
  const updated = remapChangedCanvasPromptMentions(before, after);
  expect(remap).toHaveBeenCalledExactlyOnceWith(before, after, "target", {});
  expect(updated.nodes.find(node => node.id === "target")?.data.prompt).toBe(" 拿着 @图片1");
  expect(updated.nodes.find(node => node.id === "other")).toBe(before.nodes[3]);
});

it("detects reordered incoming references even when every edge object is unchanged", () => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  const after = { ...before, edges: [before.edges[1], before.edges[0], before.edges[2]] };
  const updated = remapChangedCanvasPromptMentions(before, after);
  expect(remap).toHaveBeenCalledExactlyOnceWith(before, after, "target", {});
  expect(updated.nodes[2].data.prompt).toBe("@图片2 拿着 @图片1");
});

it("detects canvas-connection membership, source changes and both endpoints of target changes", () => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  for (const patch of [{ data: { canvasConnection: false } }, { source: "b" }, { target: "other" }]) {
    const after = { ...before, edges: before.edges.map((edge, index) => index ? edge : { ...edge, ...patch }) };
    remapChangedCanvasPromptMentions(before, after);
    expect(remap.mock.calls.map(call => call[2])).toEqual("target" in patch ? ["target", "other"] : ["target"]);
    remap.mockClear();
  }
});

it("remaps changed media-slot order without an edge change and retains unrelated targets", () => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  before.nodes[2] = { ...before.nodes[2], type: "video", data: { ...before.nodes[2].data, kind: "video",
    referenceMediaNodeIdsBySlot: { images: ["a", "b"] } } };
  const after = { ...before, nodes: before.nodes.map(node => node.id === "target" ? { ...node, data: { ...node.data,
    referenceMediaNodeIdsBySlot: { images: ["b", "a"] } } } : node) };
  const updated = remapChangedCanvasPromptMentions(before, after);
  expect(remap).toHaveBeenCalledExactlyOnceWith(before, after, "target", {});
  expect(updated.nodes[2].data.prompt).toBe("@图片2 拿着 @图片1");
  expect(updated.nodes[3]).toBe(before.nodes[3]);
});

it("does not remap an already committed mention again when its final prompt happens to be unchanged", () => {
  const before = fixture(), after = { ...before, edges: [before.edges[1], before.edges[0], before.edges[2]] };
  // A transaction can replace an active numeric query while rearranging its inputs.
  // The final text can equal the old text but already refers to the new ordering.
  const updated = remapChangedCanvasPromptMentions(before, after, {}, "target");
  expect(updated.nodes[2].data.prompt).toBe("@图片1 拿着 @图片2");
});

it.each(["prompt", "title", "position"])("skips reference remapping for an ordinary %s update", operation => {
  const before = fixture(), remap = vi.spyOn(mentions, "remapCanvasPromptMentions");
  const after = { ...before, nodes: before.nodes.map(node => node.id !== "target" ? node : operation === "position"
    ? { ...node, position: { x: 850, y: 40 } } : { ...node, data: { ...node.data, [operation]: `${node.data[operation]} updated` } }) };
  expect(remapChangedCanvasPromptMentions(before, after)).toBe(after);
  expect(remap).not.toHaveBeenCalled();
});
