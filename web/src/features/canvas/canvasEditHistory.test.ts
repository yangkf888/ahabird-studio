import { describe, expect, it, vi } from "vitest";
import { createCanvasEditHistory } from "./canvasEditHistory";
import type { CanvasSnapshot } from "./types";

const snapshot = (text: string): CanvasSnapshot => ({ version: 1, updatedAt: "", viewport: { x: 0, y: 0, zoom: 1 },
  edges: [], groups: [], nodes: [{ id: "a", type: "text", position: { x: 0, y: 0 }, data: { kind: "text", title: "A", outputText: text } }] });
const text = (state: CanvasSnapshot, value: string) => ({ ...state, nodes: state.nodes.map(node => node.id === "a" ? { ...node, data: { ...node.data, outputText: value } } : node) });

describe("canvas text edit history", () => {
  it("coalesces continuous typing across cloud saves and undoes the complete session", () => {
    const history = createCanvasEditHistory(); let current = snapshot("");
    for (let i = 0; i < 600; i++) { const next = text(current, String(i)); history.record(current, next, { key: "text:a", now: i * 50 }); current = next; }
    expect(history.size).toBe(1);
    expect(history.undo(current)?.nodes[0].data.outputText).toBe("");
  });
  it("coalesces fresh presentation wrappers without serializing the full graph", () => {
    const history = createCanvasEditHistory();
    let current = { ...snapshot(""), nodes: [snapshot("").nodes[0], ...Array.from({ length: 99 }, (_, index) => ({
      ...snapshot("unchanged manuscript ".repeat(2000)).nodes[0], id: `other-${index}` }))] };
    const stringify = vi.spyOn(JSON, "stringify");
    try {
      for (let i = 0; i < 40; i++) {
        // The new wrapper can originate from a cloud ACK or renderer hydration.
        const before = { ...current, viewport: { x: i, y: 0, zoom: 1 } }, next = text(before, `Input ${i}`);
        history.record(before, next, { key: "text:a", now: i * 20 }); current = next;
      }
      expect(stringify.mock.calls.filter(([value]) => value && typeof value === "object" && "nodes" in value)).toHaveLength(0);
      expect(history.size).toBe(1);
      expect(history.undo(current)?.nodes[0].data.outputText).toBe("");
    } finally { stringify.mockRestore(); }
  });
  it.each(["blur", "pause", "other-node", "discrete"])("separates edits at a %s boundary", boundary => {
    const history = createCanvasEditHistory(), a = snapshot(""), b = text(a, "one"), c = text(b, "two");
    history.record(a, b, { key: "text:a", now: 0 });
    if (boundary === "blur") history.endGroup();
    history.record(b, c, { key: boundary === "discrete" ? undefined : boundary === "other-node" ? "text:b" : "text:a", now: boundary === "pause" ? 1200 : 20 });
    expect(history.size).toBe(2); expect(history.undo(c)?.nodes[0].data.outputText).toBe("one");
  });
  it("keeps a slow IME composition together", () => {
    const history = createCanvasEditHistory(), a = snapshot(""), b = text(a, "ni"), c = text(b, "你");
    history.record(a, b, { key: "text:a", now: 0, composing: true });
    history.record(b, c, { key: "text:a", now: 3000, composing: true });
    expect(history.size).toBe(1); expect(history.undo(c)?.nodes[0].data.outputText).toBe("");
  });
  it("joins the final input after compositionend without joining later idle typing", () => {
    const history = createCanvasEditHistory(), a = snapshot(""), b = text(a, "ni"), c = text(b, "你"), d = text(c, "你好");
    history.record(a, b, { key: "text:a", now: 0, composing: true });
    history.endComposition(3000);
    history.record(b, c, { key: "text:a", now: 3001, composing: false });
    expect(history.size).toBe(1);
    history.endComposition(4000);
    history.record(c, d, { key: "text:a", now: 6000, composing: false });
    expect(history.size).toBe(2);
    expect(history.undo(d)?.nodes[0].data.outputText).toBe("你");
    expect(history.undo(c)?.nodes[0].data.outputText).toBe("");
  });
  it("does not absorb an Agent update into a typing group, or undo remote nodes/fields", () => {
    const history = createCanvasEditHistory(), a = snapshot(""), b = text(a, "one");
    history.record(a, b, { key: "text:a", now: 0 });
    const remote = { ...b, nodes: [{ ...b.nodes[0], data: { ...b.nodes[0].data, title: "Agent title" } }, { ...snapshot("remote").nodes[0], id: "agent" }] };
    const c = text(remote, "two"); history.record(remote, c, { key: "text:a", now: 20 });
    expect(history.size).toBe(2);
    const undoSecond = history.undo(c)!; const undoFirst = history.undo(undoSecond)!;
    expect(undoFirst.nodes.map(node => node.id)).toEqual(["a", "agent"]);
    expect(undoFirst.nodes[0].data).toMatchObject({ title: "Agent title", outputText: "" });
    expect(undoFirst.nodes[1].data.outputText).toBe("remote");
  });
  it("does not overwrite a newer remote value in the edited field", () => {
    const history = createCanvasEditHistory(), a = snapshot("before"), b = text(a, "mine");
    history.record(a, b); expect(history.undo(text(b, "new remote"))?.nodes[0].data.outputText).toBe("new remote");
  });
  it("retains an undo entry until its candidate is accepted and committed", () => {
    const history = createCanvasEditHistory(), before = snapshot("before"), after = text(before, "mine");
    history.record(before, after);
    expect(history.undo(after, () => false)).toBeNull();
    expect(history.size).toBe(1);
    expect(() => history.undo(after, () => { throw new TypeError("Invalid candidate"); })).toThrow("Invalid candidate");
    expect(history.size).toBe(1);
    expect(history.undo(after, candidate => candidate.nodes[0].data.outputText === "before")?.nodes[0].data.outputText).toBe("before");
    expect(history.size).toBe(0);
  });
  it("preserves an unrelated empty Agent group while undoing a local text edit", () => {
    const history = createCanvasEditHistory(), a = snapshot("before"), b = text(a, "mine");
    history.record(a, b);
    const remote = { ...b, groups: [{ id: "agent-group", title: "Agent section", nodeIds: [], edgeIds: [] }] };
    const undone = history.undo(remote)!;
    expect(undone.nodes[0].data.outputText).toBe("before");
    expect(undone.groups).toEqual(remote.groups);
  });
  it("redoes grouped text edits and supports another undo", () => {
    const history = createCanvasEditHistory(), before = snapshot(""), first = text(before, "one"), after = text(first, "two");
    history.record(before, first, { key: "text:a", now: 0 });
    history.record(first, after, { key: "text:a", now: 20 });
    const undone = history.undo(after)!;
    expect(history.size).toBe(0);
    expect(history.redoSize).toBe(1);
    const redone = history.redo(undone)!;
    expect(redone.nodes[0].data.outputText).toBe("two");
    expect(history.redoSize).toBe(0);
    expect(history.size).toBe(1);
    expect(history.undo(redone)?.nodes[0].data.outputText).toBe("");
  });
  it("discards redo when a new local edit begins and clears both stacks", () => {
    const history = createCanvasEditHistory(), before = snapshot(""), after = text(before, "one");
    history.record(before, after);
    const undone = history.undo(after)!;
    history.record(undone, text(undone, "different"));
    expect(history.redoSize).toBe(0);
    expect(history.redo(undone)).toBeNull();
    history.undo(text(undone, "different"));
    expect(history.redoSize).toBe(1);
    history.record(before, after);
    history.record(after, text(after, "two"));
    history.undo(text(after, "two"));
    expect(history.size).toBe(1);
    expect(history.redoSize).toBe(1);
    history.clear();
    expect(history.size).toBe(0);
    expect(history.redoSize).toBe(0);
  });
  it("retains a redo entry until the candidate is accepted and committed", () => {
    const history = createCanvasEditHistory(), before = snapshot("before"), after = text(before, "mine");
    history.record(before, after);
    const undone = history.undo(after)!;
    expect(history.redo(undone, () => false)).toBeNull();
    expect(history.redoSize).toBe(1);
    expect(history.size).toBe(0);
    expect(() => history.redo(undone, () => { throw new TypeError("Invalid candidate"); })).toThrow("Invalid candidate");
    expect(history.redoSize).toBe(1);
    expect(history.redo(undone, candidate => candidate.nodes[0].data.outputText === "mine")?.nodes[0].data.outputText).toBe("mine");
    expect(history.redoSize).toBe(0);
    expect(history.size).toBe(1);
  });
  it("redoes only fields actually undone and keeps later Agent fields and nodes", () => {
    const history = createCanvasEditHistory(), before = snapshot("before"), edited = text(before, "mine");
    const after = { ...edited, nodes: [{ ...edited.nodes[0], data: { ...edited.nodes[0].data, title: "My title" } }] };
    history.record(before, after);
    const remote = { ...after, nodes: [{ ...after.nodes[0], data: { ...after.nodes[0].data, title: "Agent title" } }] };
    const undone = history.undo(remote)!;
    expect(undone.nodes[0].data).toMatchObject({ outputText: "before", title: "Agent title" });
    // Returning to the old title must not make redo claim a field that undo
    // skipped because the Agent had already overwritten it.
    const latest = { ...undone, nodes: [{ ...undone.nodes[0], data: { ...undone.nodes[0].data, title: "A" } },
      { ...snapshot("Agent addition").nodes[0], id: "agent" }] };
    const redone = history.redo(latest)!;
    expect(redone.nodes[0].data).toMatchObject({ outputText: "mine", title: "A" });
    expect(redone.nodes[1]).toEqual(latest.nodes[1]);
    expect(history.undo(redone)?.nodes[0].data).toMatchObject({ outputText: "before", title: "A" });
  });
  it("does not let another undo reclaim fields skipped by redo after an Agent update", () => {
    const history = createCanvasEditHistory(), before = snapshot("before"), after = text(before, "mine");
    history.record(before, after);
    const undone = history.undo(after)!;
    const latest = text(undone, "Agent revision");
    const redone = history.redo(latest)!;
    expect(redone.nodes[0].data.outputText).toBe("Agent revision");
    expect(history.size).toBe(0);
    expect(history.undo(text(redone, "mine"))).toBeNull();
  });
  it("does not create redo work when an Agent has already overwritten the entire local edit", () => {
    const history = createCanvasEditHistory(), before = snapshot("before"), after = text(before, "mine");
    history.record(before, after);
    const undone = history.undo(text(after, "Agent revision"))!;
    expect(undone.nodes[0].data.outputText).toBe("Agent revision");
    expect(history.redoSize).toBe(0);
    expect(history.redo(text(undone, "before"))).toBeNull();
  });
});
