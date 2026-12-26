import { describe, expect, it } from "vitest";
import { createCanvasTagColors } from "./canvas-model-tag-colors";

describe("canvas model tag colors", () => {
  it("keeps case and full-width variants together while distinguishing their companion tags", () => {
    const color = createCanvasTagColors([["一分钱", "原生1K"], ["原生１ｋ", "木槿"]]);
    expect(color("原生1K")).toBe(color("原生１ｋ"));
    expect(color("一分钱")).not.toBe(color("原生1K"));
    expect(color("木槿")).not.toBe(color("原生１ｋ"));
  });

  it("distributes the longest supported row across the palette with stable reuse", () => {
    const tags = Array.from({ length: 33 }, (_, index) => `自定义 ${index}`);
    const color = createCanvasTagColors([tags]);
    const reordered = createCanvasTagColors([[...tags].reverse()]);
    const counts = new Map<string, number>();
    for (const tag of tags) {
      const tone = color(tag);
      expect(reordered(tag)).toBe(tone);
      counts.set(tone, (counts.get(tone) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
  });
});
