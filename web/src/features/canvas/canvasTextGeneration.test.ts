import { describe, expect, it } from "vitest";
import canvasCatalog from "../../localization/catalogs/zh-CN/canvas";
import { applyCanvasTextGenerationResult } from "./canvasTextGeneration";
import type { CanvasSnapshot } from "./types";

function createTextGenerationSnapshot(): CanvasSnapshot {
  return {
    version: 1,
    nodes: [
      {
        id: "source-text",
        type: "text",
        position: { x: 100, y: 120 },
        data: {
          kind: "text",
          title: "Prompt composer",
          prompt: "Expand the prompt to 20 seconds.",
          status: "running"
        }
      },
      {
        id: "target-image",
        type: "image",
        position: { x: 520, y: 120 },
        data: {
          kind: "image",
          title: "Image target",
          prompt: ""
        }
      }
    ],
    edges: [
      {
        id: "edge-source-text-target-image",
        source: "source-text",
        sourceHandle: "source",
        target: "target-image",
        targetHandle: "target",
        type: "canvasBezier",
        data: {
          canvasConnection: true,
          sourceKind: "text",
          targetKind: "image"
        }
      }
    ],
    groups: [
      {
        id: "group-1",
        title: "Prompt chain",
        nodeIds: ["source-text", "target-image"],
        edgeIds: ["edge-source-text-target-image"]
      }
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: "2026-06-09T00:00:00.000Z"
  };
}

describe("canvasTextGeneration", () => {
  it("keeps the composer text node and inserts a connected output node for generated text", () => {
    const next = applyCanvasTextGenerationResult(createTextGenerationSnapshot(), {
      sourceNodeId: "source-text",
      text: "Generated 20 second master prompt.",
      taskId: "text-task-1",
      model: "gpt-5.4",
      providerId: "example-text",
      credentialLabel: "default",
      idFactory: () => "generated-text",
      completedAt: "2026-06-09T02:00:00.000Z"
    });

    const sourceNode = next.nodes.find((node) => node.id === "source-text");
    const resultNode = next.nodes.find((node) => node.id === "generated-text");
    const targetNode = next.nodes.find((node) => node.id === "target-image");

    expect(sourceNode?.data).toMatchObject({
      kind: "text",
      title: "Prompt composer",
      prompt: "Expand the prompt to 20 seconds.",
      status: "idle",
      outputText: ""
    });
    expect(resultNode).toMatchObject({
      id: "generated-text",
      type: "text",
      position: { x: 520, y: 380 },
      data: {
        kind: "text",
        title: "Prompt composer 结果",
        prompt: "Generated 20 second master prompt.",
        outputText: "Generated 20 second master prompt.",
        status: "success",
        source: "canvas-text",
        taskId: "text-task-1",
        model: "gpt-5.4",
        providerId: "example-text",
        credentialLabel: "default",
        createdFromNodeIds: ["source-text"],
        completedAt: "2026-06-09T02:00:00.000Z"
      }
    });
    expect(next.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "source-text",
          target: "generated-text",
          data: expect.objectContaining({
            canvasConnection: true,
            sourceKind: "text",
            targetKind: "text"
          })
        }),
        expect.objectContaining({
          source: "generated-text",
          target: "target-image",
          data: expect.objectContaining({
            canvasConnection: true,
            sourceKind: "text",
            targetKind: "image"
          })
        })
      ])
    );
    expect(targetNode?.data.prompt).toBe("Generated 20 second master prompt.");
    expect(targetNode?.data.promptSourceNodeId).toBe("generated-text");
    expect(next.groups?.[0]?.nodeIds).toEqual(["source-text", "generated-text", "target-image"]);
    expect(next.groups?.[0]?.edgeIds).toHaveLength(2);
  });

  it("preserves the source title when naming a generated text result", () => {
    const next = applyCanvasTextGenerationResult(createTextGenerationSnapshot(), {
      sourceNodeId: "source-text",
      text: "Generated copy.",
      idFactory: () => "generated-text-result",
      catalog: canvasCatalog
    });

    expect(next.nodes.find((node) => node.id === "generated-text-result")?.data.title).toBe("Prompt composer 结果");
  });

  it("keeps old generated text as history while moving downstream targets to the new result", () => {
    const snapshot = createTextGenerationSnapshot();
    const next = applyCanvasTextGenerationResult(
      {
        ...snapshot,
        nodes: [
          snapshot.nodes[0],
          {
            id: "previous-generated-text",
            type: "text",
            position: { x: 520, y: 120 },
            data: {
              kind: "text",
              title: "Prompt composer 结果",
              prompt: "Old generated prompt.",
              outputText: "Old generated prompt.",
              status: "success",
              source: "canvas-text"
            }
          },
          snapshot.nodes[1]
        ],
        edges: [
          {
            id: "edge-source-text-text-result-previous-generated-text",
            source: "source-text",
            sourceHandle: "source",
            target: "previous-generated-text",
            targetHandle: "target",
            type: "canvasBezier",
            data: {
              canvasConnection: true,
              sourceKind: "text",
              targetKind: "text"
            }
          },
          {
            id: "edge-previous-generated-text-target-image",
            source: "previous-generated-text",
            sourceHandle: "source",
            target: "target-image",
            targetHandle: "target",
            type: "canvasBezier",
            data: {
              canvasConnection: true,
              sourceKind: "text",
              targetKind: "image"
            }
          }
        ],
        groups: [
          {
            id: "group-1",
            title: "Prompt chain",
            nodeIds: ["source-text", "previous-generated-text", "target-image"],
            edgeIds: [
              "edge-source-text-text-result-previous-generated-text",
              "edge-previous-generated-text-target-image"
            ]
          }
        ]
      },
      {
        sourceNodeId: "source-text",
        text: "Fresh generated prompt.",
        idFactory: () => "fresh-generated-text"
      }
    );

    expect(next.nodes.find((node) => node.id === "previous-generated-text")?.data.outputText).toBe(
      "Old generated prompt."
    );
    expect(next.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "source-text",
          target: "previous-generated-text"
        }),
        expect.objectContaining({
          source: "source-text",
          target: "fresh-generated-text"
        }),
        expect.objectContaining({
          source: "fresh-generated-text",
          target: "target-image"
        })
      ])
    );
    expect(next.edges.some((edge) => edge.source === "previous-generated-text" && edge.target === "target-image")).toBe(
      false
    );
    expect(next.nodes.find((node) => node.id === "target-image")?.data.prompt).toBe("Fresh generated prompt.");
  });
});
