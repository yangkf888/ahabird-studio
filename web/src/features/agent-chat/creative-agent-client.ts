export type AgentOutputAsset = { id: string; mediaType: "image" | "video" | "audio"; originalName: string; taskId?: string; mediaId?: string };
export type CreativeSkillDraft = { skillId: string; message: string; assets: AgentOutputAsset[];
  preferences: Partial<{imageRouteKey:string|null; videoRouteKey:string|null; imageAspectRatio:string; videoAspectRatio:string;
   imageResolution:string; videoResolution:string; videoDurationSeconds:number}> };
