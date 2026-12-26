// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import { triggerBrowserDownload } from "./browserDownload";

afterEach(() => vi.restoreAllMocks());

describe("browser download", () => {
  it("keeps the current workspace open for cross-origin signed URLs", () => {
    let snapshot: { href: string; download: string; target: string; rel: string } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      snapshot = {
        href: this.href,
        download: this.download,
        target: this.target,
        rel: this.rel
      };
    });

    triggerBrowserDownload("https://media.example.test/result.mp4?signed=fresh", "result.mp4");

    expect(snapshot).toEqual({
      href: "https://media.example.test/result.mp4?signed=fresh",
      download: "result.mp4",
      target: "_blank",
      rel: "noopener noreferrer"
    });
  });
});
