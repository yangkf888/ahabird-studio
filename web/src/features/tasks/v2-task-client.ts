export const V2_PUBLIC_TASK_STATUSES = Object.freeze([
  "queued",
  "running",
  "media_processing",
  "success",
  "fail",
  "manual_review"
] as const);

export type V2PublicTaskStatus = (typeof V2_PUBLIC_TASK_STATUSES)[number];
