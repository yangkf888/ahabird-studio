import type { CanvasArtifactReference, CanvasNodeData } from "./types";

export const ARTIFACT_REFERENCE_NOTICE = "这是文稿摘要，请打开全文后编辑、另存或选择确切版本继续创作。";
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value);
export const readCanvasArtifactReference = (data: CanvasNodeData): CanvasArtifactReference | null => {
  if (data.artifactReference === undefined) return null;
  const value = data.artifactReference;
  if (data.kind !== "text" || !value || typeof value !== "object" || Object.keys(value).length !== 3 ||
    !uuid(value.artifactId) || !uuid(value.revisionId) || !Number.isSafeInteger(value.characterCount) || value.characterCount < 0 || value.characterCount > 500000) {
    throw new TypeError("Canvas artifact reference is invalid");
  }
  const summary = data.outputText ?? "";
  if (typeof summary !== "string" || Array.from(summary).length > 2000 || Array.from(summary).some(character => {
    const point = character.codePointAt(0)!; return point >= 0xd800 && point <= 0xdfff;
  })) throw new TypeError("Canvas artifact summary is invalid");
  return { artifactId: value.artifactId, revisionId: value.revisionId, characterCount: value.characterCount };
};
