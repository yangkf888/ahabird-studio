import { canvasDocumentContentEqual, canvasDocumentPayload, getCanvasDocumentProjection } from "./canvasDocumentProjection";
import { mergeCanvasAgentSnapshot } from "./canvasAgentMerge";
import type { CanvasRecoveryDraft, CanvasRecoverySubmission } from "./canvasPersistence";
import type { CanvasSnapshot } from "./types";

const validVersion = (version: number | undefined): version is number =>
  version !== undefined && Number.isSafeInteger(version) && version >= 0;
const submissionsFor = (draft: CanvasRecoveryDraft): CanvasRecoverySubmission[] => draft.submissions ??
  (draft.pendingSave ? [{ id: "legacy", ...draft.pendingSave }] : []);
const mayStillCommit = (submission: CanvasRecoverySubmission, version?: number) => submission.confirmedStateVersion !== undefined
  ? version === undefined || submission.confirmedStateVersion > version
  : submission.expectedStateVersion === undefined || version === undefined || submission.expectedStateVersion >= version;
const creativeSnapshot = (snapshot: CanvasSnapshot) => ({ ...snapshot,
  ...getCanvasDocumentProjection(snapshot).contentSnapshot }) as CanvasSnapshot;
const ordered = (snapshot: CanvasSnapshot): CanvasSnapshot => ({ ...snapshot,
  nodes: [...snapshot.nodes].sort((a, b) => a.id.localeCompare(b.id)),
  edges: [...snapshot.edges].sort((a, b) => a.id.localeCompare(b.id)),
  groups: [...(snapshot.groups ?? [])].sort((a, b) => a.id.localeCompare(b.id)) });

function hasRemainingIntent(draft: CanvasRecoveryDraft, remoteTitle: string, remoteSnapshot: CanvasSnapshot) {
  if (draft.title !== draft.baseTitle && draft.title !== remoteTitle) return true;
  try {
    const merged = mergeCanvasAgentSnapshot(creativeSnapshot(draft.baseSnapshot), creativeSnapshot(draft.snapshot),
      creativeSnapshot(remoteSnapshot));
    // Top-level graph order is incidental. Reference arrays within node data
    // remain ordered because their sequence changes the generated result.
    return !canvasDocumentContentEqual(ordered(merged), ordered(remoteSnapshot));
  } catch { return true; }
}

/**
 * A later Agent/other-editor update can legitimately differ from a completed
 * local intent. Compare against an actual ACK of that exact intent as well as
 * the latest cloud payload; never infer completion from age or editor liveness.
 * A false result permits retiring an inactive copy. Active copies still belong
 * to their editor and must only be hidden, never removed by another session.
 */
export function hasRecoverableCanvasDraft(draft: CanvasRecoveryDraft, remotePayload: string | null, remoteVersion?: number,
  remoteTitle?: string, remoteSnapshot?: CanvasSnapshot) {
  if (remotePayload === null) return true;
  const localPayload = canvasDocumentPayload(draft.title, draft.snapshot);
  const submissions = submissionsFor(draft);
  if (localPayload === remotePayload) return submissions.some(item => mayStillCommit(item, remoteVersion) &&
    canvasDocumentPayload(item.title, item.snapshot) !== localPayload);

  // Without any submitted request, the baseline fully describes local intent.
  // An old source whose changes are already present in the cloud needs no
  // restoration, even when Agent progress has since added unrelated content.
  if (!submissions.length && remoteTitle !== undefined && remoteSnapshot)
    return hasRemainingIntent(draft, remoteTitle, remoteSnapshot);

  // Versionless historical copies cannot prove whether their ACK history was
  // already consumed before later edits. Keep those copies available for review.
  if (!validVersion(draft.baseStateVersion) || !validVersion(remoteVersion)) return true;
  const matchingConfirmation = submissions.filter(item => validVersion(item.confirmedStateVersion) &&
    item.confirmedStateVersion > draft.baseStateVersion! && item.confirmedStateVersion <= remoteVersion &&
    (item.expectedStateVersion === undefined || validVersion(item.expectedStateVersion) && item.confirmedStateVersion > item.expectedStateVersion) &&
    canvasDocumentPayload(item.title, item.snapshot) === localPayload)
    .sort((a, b) => b.confirmedStateVersion! - a.confirmedStateVersion!)[0];
  if (!matchingConfirmation) return true;

  const confirmedVersion = matchingConfirmation.confirmedStateVersion!;
  return submissions.some(item => {
    if (canvasDocumentPayload(item.title, item.snapshot) === localPayload) return false;
    // Returning to an earlier saved value after a different submission is an
    // undo, not a completed draft. An unknown request is harmless only when its
    // version guard proves it cannot commit after the matching acknowledgment.
    if (item.confirmedStateVersion !== undefined)
      return !validVersion(item.confirmedStateVersion) || item.confirmedStateVersion > confirmedVersion;
    return !validVersion(item.expectedStateVersion) || item.expectedStateVersion >= confirmedVersion;
  });
}
