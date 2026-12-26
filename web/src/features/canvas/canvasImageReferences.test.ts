import { describe, expect, it } from "vitest";
import type { CanvasSnapshot } from "./types";
import {
  buildCanvasImageReferenceOriginalUrls,
  buildCanvasReferenceOriginalUrlsBySlot,
  getCanvasImageReferenceUrls,
  getCanvasReferenceUrlsForSlot,
  getCanvasReferenceAssetIdsForSlot,
  getCanvasReferenceDurationSecondsForSlot
} from "./canvasImageReferences";

describe("canvasImageReferences", () => {
  it("retains existing SDK media slots when capability controls use generic slot keys", () => {
    const data = { kind: "video" as const, title: "Video",
      referenceMediaUrlsBySlot: { "seedance-reference-videos": ["/source.mp4"], "happyhorse-image-input": ["/frame.png"] },
      referenceMediaAssetIdsBySlot: { "seedance-reference-videos": ["video-asset"], "happyhorse-image-input": ["image-asset"] } };
    expect(getCanvasReferenceUrlsForSlot(data, "configured-video")).toEqual(["/source.mp4"]);
    expect(getCanvasReferenceAssetIdsForSlot(data, "configured-video")).toEqual(["video-asset"]);
    expect(getCanvasReferenceUrlsForSlot(data, "configured-image")).toEqual(["/frame.png"]);
    expect(getCanvasReferenceAssetIdsForSlot(data, "configured-image")).toEqual(["image-asset"]);
    const removed = { ...data, referenceMediaUrlsBySlot: { ...data.referenceMediaUrlsBySlot, "configured-video": [] },
      referenceMediaAssetIdsBySlot: { ...data.referenceMediaAssetIdsBySlot, "configured-video": [] } };
    expect(getCanvasReferenceUrlsForSlot(removed, "configured-video")).toEqual([]);
    expect(getCanvasReferenceAssetIdsForSlot(removed, "configured-video")).toEqual([]);
  });
  it("excludes the target from URL matches and refreshes references when source data changes", () => {
    const snapshot: CanvasSnapshot = {version:1,updatedAt:"",viewport:{x:0,y:0,zoom:1},edges:[],nodes:[
      {id:"target",type:"image",position:{x:0,y:0},data:{kind:"image",title:"Target",mediaUrl:"/preview.png",downloadUrl:"/self.png"}},
      {id:"source",type:"image",position:{x:400,y:0},data:{kind:"image",title:"Source",mediaUrl:"/preview.png",downloadUrl:"/original.png"}}
    ]};
    const data = {kind:"image" as const,title:"Target",imageUrls:["/preview.png"]};
    expect(buildCanvasImageReferenceOriginalUrls(snapshot, data, "target")).toEqual(["/original.png"]);
    const refreshed = {...snapshot,nodes:snapshot.nodes.map(node => node.id === "source"
      ? {...node,data:{...node.data,downloadUrl:"/refreshed.png"}} : node)};
    expect(buildCanvasImageReferenceOriginalUrls(refreshed, data, "target")).toEqual(["/refreshed.png"]);
    expect(buildCanvasImageReferenceOriginalUrls(snapshot, data, "target")).toEqual(["/original.png"]);
  });
  it("uses explicit reference images before falling back to the displayed media image", () => {
    expect(
      getCanvasImageReferenceUrls({
        kind: "image",
        title: "Image node",
        imageUrls: ["/media/reference.png"],
        mediaUrl: "/media/generated-output.png",
        mediaType: "image"
      })
    ).toEqual(["/media/reference.png"]);
  });

  it("keeps existing image asset nodes usable as references", () => {
    expect(
      getCanvasImageReferenceUrls({
        kind: "image",
        title: "Image asset",
        mediaUrl: "/media/library-image.png",
        mediaType: "image"
      })
    ).toEqual(["/media/library-image.png"]);
  });

  it("resolves an attached audio duration from the connected canvas media node", () => {
    const audioNode = {
      id: "audio-1",
      type: "audio" as const,
      position: { x: 0, y: 0 },
      data: {
        kind: "audio" as const,
        title: "Avatar audio",
        mediaUrl: "/media/avatar.mp3",
        durationSeconds: 8.4
      }
    };
    const targetData = {
      kind: "video" as const,
      title: "Avatar",
      referenceMediaUrlsBySlot: { "avatar-audio": ["/media/avatar.mp3"] },
      referenceMediaNodeIdsBySlot: { "avatar-audio": ["audio-1"] }
    };

    expect(getCanvasReferenceDurationSecondsForSlot({
      version: 1,
      nodes: [audioNode],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-07-11T00:00:00.000Z"
    }, targetData, "avatar-audio")).toBe(8.4);
  });

  it("uses the connected source download URL for a full image hover preview", () => {
    const sourceNode = {
      id: "image-1",
      type: "image" as const,
      position: { x: 0, y: 0 },
      data: {
        kind: "image" as const,
        title: "Reference image",
        mediaUrl: "/media/reference-thumbnail.png",
        sourceUrl: "https://origin.example.com/reference.png",
        downloadUrl: "/api/media/download/signed-original"
      }
    };
    const snapshot = {
      version: 1 as const,
      nodes: [sourceNode],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-08-09T00:00:00.000Z"
    };

    expect(buildCanvasImageReferenceOriginalUrls(snapshot, {
      kind: "video",
      title: "Video node",
      imageUrls: ["/media/reference-thumbnail.png"],
      referenceNodeIds: ["image-1"]
    })).toEqual(["/api/media/download/signed-original"]);

    expect(buildCanvasReferenceOriginalUrlsBySlot(snapshot, {
      kind: "video",
      title: "Video node",
      referenceMediaUrlsBySlot: { image_urls: ["/media/reference-thumbnail.png"] },
      referenceMediaNodeIdsBySlot: { image_urls: ["image-1"] }
    })).toEqual({ image_urls: ["/api/media/download/signed-original"] });
  });

  it("keeps edited image output as the hover original instead of its lineage source", () => {
    const editedNode = {
      id: "crop-1",
      type: "image" as const,
      position: { x: 0, y: 0 },
      data: {
        kind: "image" as const,
        title: "Cropped image",
        source: "crop",
        mediaUrl: "/media/cropped-image.png",
        sourceUrl: "/media/uncropped-lineage.png"
      }
    };

    expect(buildCanvasImageReferenceOriginalUrls({
      version: 1,
      nodes: [editedNode],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: "2026-08-09T00:00:00.000Z"
    }, {
      kind: "image",
      title: "Target image",
      imageUrls: ["/media/cropped-thumbnail.png"],
      referenceNodeIds: ["crop-1"]
    })).toEqual(["/media/cropped-image.png"]);
  });
});
