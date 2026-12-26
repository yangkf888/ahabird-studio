import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";
import { getModelLibraryItems } from "./modelLibraryCatalog";

it("does not reference missing static model-library thumbnails", () => {
  const catalogPath = resolve("src/editor/modelLibrary/modelLibraryCatalog.ts");
  const source = readFileSync(catalogPath, "utf8");
  const missingThumbnails = Array.from(
    source.matchAll(/new URL\(["']([^"']+\.(?:png|jpe?g|webp))["'],\s*import\.meta\.url\)/gu),
    (match) => match[1]
  ).filter((relativePath) => !existsSync(resolve(dirname(catalogPath), relativePath)));

  expect(missingThumbnails).toEqual([]);
});

it("does not advertise built-in models when optional library assets are absent", () => {
  expect(getModelLibraryItems()).toEqual([]);
});
