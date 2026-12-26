import { expect, it } from "vitest";
import { GLOBAL_UPLOAD_SIZE_LIMIT_BYTES, GLOBAL_UPLOAD_SIZE_LIMIT_MB } from "./uploadLimits";

it("uses the current product media upload budgets for every reference surface", () => {
  expect(GLOBAL_UPLOAD_SIZE_LIMIT_MB).toEqual({ image: 50, audio: 100, video: 300 });
  expect(GLOBAL_UPLOAD_SIZE_LIMIT_BYTES).toEqual({ image: 50 * 1024 * 1024,
    audio: 100 * 1024 * 1024, video: 300 * 1024 * 1024 });
});
