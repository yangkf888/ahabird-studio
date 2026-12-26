import { describe, expect, it } from "vitest";
import { createEmptyCanvasSnapshot, addCanvasNode } from "./canvasState";
import { getDirectorDeskPanoramaInput, normalizeDirectorDeskCaptures } from "./directorDeskBridge";
import { connectCanvasNodes, isCanvasConnectionValid } from "./canvasConnections";

describe("directorDeskBridge", () => {
  it("accepts image captures and rejects unrelated data URLs", () => {
    expect(
      normalizeDirectorDeskCaptures([
        { dataUrl: "data:image/png;base64,abc", fileName: "shot.png" },
        { dataUrl: "data:text/plain;base64,abc" },
        null
      ])
    ).toEqual([{ dataUrl: "data:image/png;base64,abc", fileName: "shot.png" }]);
  });

  it("resolves a connected image as the director panorama input", () => {
    let snapshot = createEmptyCanvasSnapshot();
    snapshot = addCanvasNode(snapshot, {
      id: "image-1",
      kind: "image",
      title: "全景背景",
      position: { x: 0, y: 0 },
      data: { mediaType: "image", mediaUrl: "/media/panorama.png" }
    });
    snapshot = addCanvasNode(snapshot, {
      id: "director-1",
      kind: "director",
      title: "3D 导演台",
      position: { x: 400, y: 0 }
    });
    snapshot = {
      ...snapshot,
      edges: [{ id: "edge-1", source: "image-1", target: "director-1" }]
    };

    expect(getDirectorDeskPanoramaInput(snapshot, "director-1")).toEqual({
      edgeId: "edge-1",
      sourceNodeId: "image-1",
      imageUrl: "/media/panorama.png",
      fileName: "全景背景"
    });
  });

  it("accepts an image connection and stores it as the director background", () => {
    let snapshot = createEmptyCanvasSnapshot();
    snapshot = addCanvasNode(snapshot, {
      id: "image-1",
      kind: "image",
      title: "背景",
      position: { x: 0, y: 0 },
      data: { mediaType: "image", mediaUrl: "/background.png" }
    });
    snapshot = addCanvasNode(snapshot, {
      id: "director-1",
      kind: "director",
      title: "3D 导演台",
      position: { x: 400, y: 0 }
    });

    const connection = { source: "image-1", target: "director-1" };
    expect(isCanvasConnectionValid(snapshot, connection)).toBe(true);

    const connected = connectCanvasNodes(snapshot, connection);
    const director = connected.nodes.find((node) => node.id === "director-1");
    expect(director?.data.referenceImageUrl).toBe("/background.png");
    expect(director?.data.referenceNodeIds).toEqual(["image-1"]);
  });
});
