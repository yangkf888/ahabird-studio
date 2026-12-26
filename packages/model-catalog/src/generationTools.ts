import { GENERATION_COPY } from "@ahabird/generation-schema/copy";

import type { PrimaryTool } from "@ahabird/generation-schema/types";
export type { PrimaryTool, GenerationSubTool } from "@ahabird/generation-schema/types";

export const primaryTools: Array<{ id: PrimaryTool; label: string }> = [
  { id: "video", label: GENERATION_COPY.primaryTools.video },
  { id: "image", label: GENERATION_COPY.primaryTools.image }
];
