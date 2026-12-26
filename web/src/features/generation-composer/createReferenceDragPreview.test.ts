// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createReferenceDragPreview } from "./createReferenceDragPreview";

afterEach(() => vi.restoreAllMocks());

it("does not create a second media request when copying image, video and audio reference cards", () => {
  const card = document.createElement("div");
  card.innerHTML = '<span id="position">首帧</span><img src="https://media.example.test/private.png"><video src="https://media.example.test/private.mp4" poster="https://media.example.test/poster.png"><source src="https://media.example.test/second.mp4"></video><svg aria-hidden="true"></svg>';
  const preview = createReferenceDragPreview(card);
  expect(preview.querySelectorAll("img, video, source, [src], [poster]")).toHaveLength(0);
  expect(preview.querySelectorAll("canvas")).toHaveLength(2);
  expect(preview.querySelector("svg")).toBeTruthy();
  expect(preview.textContent).toBe("首帧");
  expect(preview.querySelector("#position")).toBeNull();
  expect(preview.inert).toBe(true);
  expect(card.querySelector("img")?.src).toBe("https://media.example.test/private.png");
});

it("draws an already decoded image into a thumbnail without pixel readback", () => {
  const card = document.createElement("div"), img = document.createElement("img");
  card.append(img);
  Object.defineProperties(img, { naturalWidth: { value: 1200 }, naturalHeight: { value: 800 }, complete: { value: true } });
  vi.spyOn(img, "getBoundingClientRect").mockReturnValue({ width: 48, height: 52 } as DOMRect);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
  const read = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL");
  createReferenceDragPreview(card);
  expect(drawImage).toHaveBeenCalledOnce();
  expect(drawImage.mock.calls[0][0]).toBe(img);
  expect(read).not.toHaveBeenCalled();
});
