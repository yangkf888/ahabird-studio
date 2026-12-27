export type ComicRunGoal = Readonly<{
  version: 1;
  scope: Readonly<{ kind: "episode"; episodeId: string; expectedEpisodeRevisionId: string }> |
    Readonly<{ kind: "new_episode"; after?: Readonly<{ episodeId: string; revisionId: string }>; sources?: readonly ComicAdaptationSource[] }>;
  stopAfter: "script" | "subjects" | "shots" | "memory";
  adaptationPlan?: ComicAdaptationPlan;
}>;
export type ComicAdaptationSource = Readonly<
  { sourceKind: "novel_prose"; chapterIndex: number; proseConfirmationId: string; artifactId: string; artifactRevisionId: string } |
  { sourceKind: "novel_artifact"; artifactId: string; artifactRevisionId: string; rangeStart: number; rangeEnd: number }
>;
export type ComicAdaptationPlan = Readonly<{ sources: readonly ComicAdaptationSource[]; firstEpisodeSources: readonly ComicAdaptationSource[];
  episodeCount: number; episodeDurationMinutes: number }>;
