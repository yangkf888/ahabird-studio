import type { ComicRunGoal } from "./comic-run-goal"

export type ComicProjectProgress = {
  episode: { id:string; revisionId:string; episodeIndex:number } | null
  stage:ComicRunGoal["stopAfter"]
  status:"ready"|"waiting_task"|"blocked"|"awaiting_adoption"
  goal:ComicRunGoal|null
  suggestedGoal:ComicRunGoal|null
  goalReached:boolean
  sources:{currentMemoryId:string|null;scriptRevisionId:string|null;scriptArtifactId:string|null;shotPlanStateVersion:number|null}
  candidate:{stage:ComicRunGoal["stopAfter"];taskId?:string;candidateId?:string}|null
  blockers:{code:string;message:string;suggestedGoal?:ComicRunGoal}[]
  canvas:{status:"canvas_ready"|"not_started"|"stale"|"unavailable"}
  nextAction:{kind:"generate"|"adopt"|"observe"|"regenerate_stage"|"resume_sequence";stage:ComicRunGoal["stopAfter"];message?:string;goal?:ComicRunGoal}|null
}
