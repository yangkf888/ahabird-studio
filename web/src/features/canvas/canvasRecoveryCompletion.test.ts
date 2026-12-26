import { describe, expect, it } from "vitest";
import { hasRecoverableCanvasDraft } from "./canvasRecoveryCompletion";
import { canvasDocumentPayload } from "./canvasDocumentProjection";
import type { CanvasRecoveryDraft, CanvasRecoverySubmission } from "./canvasPersistence";
import { addCanvasNode, createEmptyCanvasSnapshot, updateCanvasNodeData } from "./canvasState";

const base = createEmptyCanvasSnapshot();
const local = addCanvasNode(base, { id: "note", kind: "text", title: "Saved note", position: { x: 0, y: 0 } });
const remote = addCanvasNode(local, { id: "agent", kind: "text", title: "Agent progress", position: { x: 500, y: 0 } });
const submission: CanvasRecoverySubmission = {
  id: "confirmed", title: "Board", snapshot: local, expectedStateVersion: 1, confirmedStateVersion: 2
};
const draft = (change: Partial<CanvasRecoveryDraft> = {}): CanvasRecoveryDraft => ({
  title: "Board", snapshot: local, baseTitle: "Board", baseSnapshot: base, baseStateVersion: 1,
  submissions: [submission], ...change
});
const payload = canvasDocumentPayload("Board", remote);

describe("historical recovery completion evidence", () => {
  it("recognizes an exact acknowledged local intent despite later cloud progress", () => {
    expect(hasRecoverableCanvasDraft(draft(), payload, 3)).toBe(false);
  });

  it("retains a different title or creative edit even if the earlier snapshot was acknowledged", () => {
    expect(hasRecoverableCanvasDraft(draft({ title: "Unsaved name" }), payload, 3)).toBe(true);
    expect(hasRecoverableCanvasDraft(draft({ snapshot: remote }), canvasDocumentPayload("Board", local), 3)).toBe(true);
  });

  it("does not infer completion from an unknown or older remote version", () => {
    expect(hasRecoverableCanvasDraft(draft(), payload)).toBe(true);
    expect(hasRecoverableCanvasDraft(draft(), payload, 1)).toBe(true);
    expect(hasRecoverableCanvasDraft(draft(), null, 3)).toBe(true);
  });

  it("does not consume legacy ACK history or a return to an older confirmed value", () => {
    expect(hasRecoverableCanvasDraft(draft({ baseStateVersion: undefined }), payload, 3)).toBe(true);
    expect(hasRecoverableCanvasDraft(draft({ baseStateVersion: 3, baseSnapshot: remote }), payload, 3)).toBe(true);
  });

  it.each([undefined, 2, 3])("retains a later or unordered different pending submission: expectedVersion=%s", expectedStateVersion => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [submission,
      { id: "other", title: "Board", snapshot: remote, expectedStateVersion }] }), payload, 4)).toBe(true);
  });

  it("can disregard a different unknown submission that cannot commit after the matching ACK", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [submission,
      { id: "older", title: "Board", snapshot: remote, expectedStateVersion: 1 }] }), payload, 3)).toBe(false);
  });

  it("retains undo intent when a later different submission is acknowledged", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [submission,
      { id: "later", title: "Board", snapshot: remote, expectedStateVersion: 2, confirmedStateVersion: 3 }] }), payload, 3)).toBe(true);
  });

  it("does not mistake invalid confirmation versions for evidence", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [{ ...submission, confirmedStateVersion: 1 }] }), payload, 3)).toBe(true);
    expect(hasRecoverableCanvasDraft(draft({ submissions: [{ ...submission, confirmedStateVersion: NaN }] }), payload, 3)).toBe(true);
  });

  it("keeps exact-remote copies hidden while retaining a different request that could still commit", () => {
    const exact = canvasDocumentPayload("Board", local);
    expect(hasRecoverableCanvasDraft(draft(), exact, 2)).toBe(false);
    expect(hasRecoverableCanvasDraft(draft({ submissions: [submission,
      { id: "in-flight", title: "Board", snapshot: remote, expectedStateVersion: 2 }] }), exact, 2)).toBe(true);
  });

  it("recognizes all local changes already present alongside later remote additions", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [] }), payload, 3, "Board", remote)).toBe(false);
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], baseStateVersion: undefined }), payload, 3, "Board", remote)).toBe(false);
  });

  it("does not mistake an unchanged baseline for an unsaved edit after cloud progress", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], snapshot: base }), payload, 3, "Renamed remotely", remote)).toBe(false);
  });

  it("keeps a changed title and changed creative fields when remote content differs", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], title: "Local name" }), payload, 3, "Board", remote)).toBe(true);
    const localEdit = updateCanvasNodeData(local, "note", { outputText: "My unsaved words" });
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], snapshot: localEdit }), payload, 3, "Board", remote)).toBe(true);
  });

  it("preserves local deletion intent until the deleted content is absent remotely", () => {
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], baseSnapshot: local, snapshot: base }),
      payload, 3, "Board", remote)).toBe(true);
    const deletedRemote = { ...remote, nodes: remote.nodes.filter(node => node.id !== "note") };
    expect(hasRecoverableCanvasDraft(draft({ submissions: [], baseSnapshot: local, snapshot: base }),
      canvasDocumentPayload("Board", deletedRemote), 3, "Board", deletedRemote)).toBe(false);
  });

  it("ignores top-level graph ordering while retaining nested reference order", () => {
    const original = addCanvasNode(remote, { id: "image", kind: "image", title: "Image", position: { x: 0, y: 300 },
      data: { referenceNodeIds: ["note", "agent"] } });
    const desired = updateCanvasNodeData(original, "image", { referenceNodeIds: ["agent", "note"] });
    const reversed = { ...desired, nodes: [...desired.nodes].reverse() };
    const source = draft({ submissions: [], baseSnapshot: original, snapshot: desired });
    expect(hasRecoverableCanvasDraft(source, canvasDocumentPayload("Board", reversed), 3, "Board", reversed)).toBe(false);
    expect(hasRecoverableCanvasDraft(source, canvasDocumentPayload("Board", original), 3, "Board", original)).toBe(true);
  });
});
