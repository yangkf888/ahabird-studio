import { expect, it, vi } from "vitest";
import { createCanvasRuntimeProjection } from "./canvasRuntimeProjection";
import { getCanvasNodeDependencyToken } from "./canvasGraphIndex";
import type { CanvasNode, CanvasSnapshot } from "./types";
const node = (id: string): CanvasNode => ({ id, type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: id } });
it("does not rebuild the other 99 runtime nodes when a single unconnected node changes", () => {
  const cache = createCanvasRuntimeProjection(), build = vi.fn((value: CanvasNode) => ({ ...value, data: { ...value.data, __viewportZoom: 1 } }));
  const initial: CanvasSnapshot = { version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 }, edges: [], groups: [], nodes: Array.from({ length: 100 }, (_, i) => node(String(i))) };
  const project = (snapshot: CanvasSnapshot) => cache.reconcile(snapshot.nodes.map(value => cache.project(value,
    [getCanvasNodeDependencyToken(snapshot, value), 1], () => build(value))));
  const before = project(initial); build.mockClear();
  const next = { ...initial, nodes: initial.nodes.map(value => value.id === "0" ? { ...value, data: { ...value.data, outputText: "changed" } } : value) };
  const after = project(next);
  expect(build).toHaveBeenCalledTimes(1);
  expect(after.filter((value, index) => value !== before[index]).map(value => value.id)).toEqual(["0"]);
  expect(project(next)).toBe(after);
});
it("invalidates a dependent text node when its incoming media changes", () => {
  const cache = createCanvasRuntimeProjection(), source: CanvasNode = { ...node("source"), type: "image", data: { kind: "image", title: "Image", mediaUrl: "/old.png" } };
  const target = node("target"), graph: CanvasSnapshot = { version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 }, nodes: [source, target], edges: [{ id: "e", source: "source", target: "target" }], groups: [] };
  const build = vi.fn(() => target);
  cache.project(target, [getCanvasNodeDependencyToken(graph, target)], build);
  const updated = { ...graph, nodes: [{ ...source, data: { ...source.data, mediaUrl: "/new.png" } }, target] };
  cache.project(target, [getCanvasNodeDependencyToken(updated, target)], build);
  expect(build).toHaveBeenCalledTimes(2);
});
