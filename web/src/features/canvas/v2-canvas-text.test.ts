import { describe, expect, it } from "vitest";

import { createV2CanvasTextIntent, readV2CanvasTextCatalog } from "./v2-canvas-text";

describe("V2 Canvas Text intent", () => {
  it.each([
    [0, 0, "agent.text"], [2, 0, "agent.vision"], [0, 1, "agent.video"], [2, 1, "agent.video"]
  ] as const)("selects the shared default for %i images and %i videos", (referenceImageCount, referenceVideoCount, sceneKey) => {
    const catalogVersion = `v1.${"b".repeat(24)}`;
    const scenes = Object.fromEntries(["agent.text", "agent.vision", "agent.video"].map((lane, index) => {
      const routeKey = `msr_${String(index).repeat(24)}`;
      const option = { bindingId: routeKey, routeKey, model: routeKey, label: lane,
        providerId: "", providerLabel: "", credentialLabel: "", isDefault: true };
      return [lane, { sceneKey: lane, sceneName: lane, sceneGroup: "Agent", sceneType: "fixed", capability: "prompt",
        visibleToUser: true, allowUserSelection: false, defaultBindingId: routeKey, defaultRouteKey: routeKey,
        defaultOption: option, options: [option] }];
    }));
    const selected = readV2CanvasTextCatalog({ catalogVersion, scenes } as never,
      { referenceImageCount, referenceVideoCount });
    expect(selected.sceneKey).toBe(sceneKey);
    expect(createV2CanvasTextIntent({ catalog: selected, referenceImageCount, referenceVideoCount }).sceneKey).toBe(sceneKey);
    if (sceneKey !== "agent.text") expect(() => createV2CanvasTextIntent({
      catalog: { ...selected, sceneKey: "agent.text" }, referenceImageCount, referenceVideoCount
    })).toThrow("Canvas Text intent is invalid");
  });

  it("reads one fixed public route and builds exact reference-count quote params", () => {
    const routeKey = `msr_${"a".repeat(24)}`;
    const catalogVersion = `v1.${"b".repeat(24)}`;
    const option = {
      bindingId: routeKey, routeKey, model: routeKey, label: "Canvas Text",
      providerId: "", providerLabel: "", credentialLabel: "", isDefault: true
    };
    const catalog = readV2CanvasTextCatalog({
      catalogVersion,
      scenes: {
        "agent.video": {
          sceneKey: "agent.video", sceneName: "Agent Video", sceneGroup: "Agent",
          sceneType: "fixed", capability: "prompt", visibleToUser: true, allowUserSelection: false,
          defaultBindingId: routeKey, defaultRouteKey: routeKey, defaultOption: option, options: [option]
        }
      }
    }, { referenceImageCount: 2, referenceVideoCount: 1 });

    expect(createV2CanvasTextIntent({
      catalog, referenceImageCount: 2, referenceVideoCount: 1
    })).toEqual({
      catalogVersion, sceneKey: "agent.video", routeKey, type: "prompt",
      params: { requestCount: 1, referenceImageCount: 2, referenceVideoCount: 1 }
    });
  });

  it("rejects more than eight mixed image and video references", () => {
    expect(() => createV2CanvasTextIntent({
      catalog: { catalogVersion: `v1.${"b".repeat(24)}`, sceneKey: "agent.video",
        routeKey: `msr_${"a".repeat(24)}` },
      referenceImageCount: 6,
      referenceVideoCount: 3
    })).toThrow("Canvas Text intent is invalid");
  });
});
