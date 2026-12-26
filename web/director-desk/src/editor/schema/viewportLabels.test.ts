import { expect, it } from "vitest";
import {
  VIEWPORT_OBJECT_LABEL_VISUAL_CLEARANCE,
  getViewportObjectLabelY,
} from "./viewportLabels";

it("keeps viewport labels visually clear of character heads", () => {
  expect(VIEWPORT_OBJECT_LABEL_VISUAL_CLEARANCE).toBeGreaterThanOrEqual(0.25);
  expect(getViewportObjectLabelY(2.04)).toBeCloseTo(2.32);
});
