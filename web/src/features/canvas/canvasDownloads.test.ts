// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadCanvasMediaFile } from "./canvasDownloads";

const originalCreateObjectUrl = URL.createObjectURL;
const originalRevokeObjectUrl = URL.revokeObjectURL;

describe("canvasDownloads", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    if (originalCreateObjectUrl) {
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: originalCreateObjectUrl
      });
    } else {
      Reflect.deleteProperty(URL, "createObjectURL");
    }
    if (originalRevokeObjectUrl) {
      Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        writable: true,
        value: originalRevokeObjectUrl
      });
    } else {
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
    vi.unstubAllGlobals();
  });

  it("uses the local original and never sends account credentials from other apps", async () => {
    const anchorClick = vi.fn();
    const createdAnchors: HTMLAnchorElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    const createObjectUrl = vi.fn(() => "blob:canvas-media");
    const revokeObjectUrl = vi.fn();
    const fetchMock = vi.fn(async () =>
      new Response("video-bytes", {
        status: 200,
        headers: {
          "content-type": "video/mp4",
          "content-disposition": "attachment; filename=\"canvas-video.mp4\""
        }
      })
    );

    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.setItem("ahabird:selected-team-id", "team-1");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrl
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrl
    });
    vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName.toLowerCase() === "a") {
        element.click = anchorClick;
        createdAnchors.push(element as HTMLAnchorElement);
      }
      return element;
    });

    await downloadCanvasMediaFile({
      url: "/api/media/example",
      title: "Video node",
      mediaType: "video",
      token: "token"
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/api/media/example?download=1`,
      {
        method: "GET",
        headers: {
          "X-Studio-Client": "local"
        }
      }
    );
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(createdAnchors[0]?.download).toBe("canvas-video.mp4");
    expect(createdAnchors[0]?.href).toBe("blob:canvas-media");
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
  });
});
