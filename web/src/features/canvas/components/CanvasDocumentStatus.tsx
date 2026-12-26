import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { CanvasTopBar, type CanvasTopBarProps } from "./CanvasTopBar";
import { useCanvasDocumentSelector } from "../hooks/useCanvasDocument";
import type { CanvasMediaType } from "../types";
import type { CanvasDocumentController, UseCanvasDocumentResult } from "../canvasDocumentSession";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

const selectStatus = ({ documentId, title, saveState, localSaveState, autoRetryPending, canSave, error, errorCode, snapshot, unavailableNodeId,
  hasRecoverableDraft, recoverableDrafts, saveNow, reloadDocument, recoverDraft, discardDraft }: UseCanvasDocumentResult) =>
  ({ documentId, title, saveState, localSaveState, autoRetryPending, canSave, error, errorCode, hasRecoverableDraft,
    unavailableNode: unavailableNodeId ? snapshot.nodes.find(node => node.id === unavailableNodeId) : undefined,
    recoverableDrafts, saveNow, reloadDocument, recoverDraft, discardDraft });
const sameStatus = (a: ReturnType<typeof selectStatus>, b: ReturnType<typeof selectStatus>) =>
  (Object.keys(a) as Array<keyof typeof a>).every(key => Object.is(a[key], b[key]));

type ReferenceActions = {
  onLocateNode?: (id: string) => void;
  onReplaceMedia?: (id: string, mediaType: CanvasMediaType) => void;
};

/** Mount once per failure so automatic retries share a single grace period. */
function CanvasSyncErrorNotice({ error, errorCode, localSaveState, autoRetryPending, canSave, saveState, saveNow, reloadDocument,
  unavailableNode, onLocateNode, onReplaceMedia, blockedAction }: ReturnType<typeof selectStatus> & ReferenceActions & { blockedAction: string }) {
  const [graceElapsed, setGraceElapsed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGraceElapsed(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);
  const protectedRetry = canSave && localSaveState === "saved" && autoRetryPending;
  if (!error || protectedRetry && !graceElapsed && !blockedAction) return null;
  const busy = saveState === "loading" || saveState === "saving";
  const conflict = errorCode === "CANVAS_DOCUMENT_CONFLICT";
  const unavailable = canSave && errorCode === "CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE";
  const problem = unavailable ? unavailableNode : undefined;
  const data = problem?.data;
  const title = data?.title && Array.from(data.title);
  const label = title ? `「${title.slice(0, 28).join("")}${title.length > 28 ? "…" : ""}」的素材不可用` : "画布中有素材不可用";
  // A generation target may have several inputs. Only offer to replace the
  // node's own file when it is an unambiguous, editable reference.
  const replaceable = data?.canvasRole === "reference" && data.assetId && !data.artifactReference &&
    data.status !== "queued" && data.status !== "running" && !data.referenceAssetIds?.length &&
    !Object.values(data.referenceMediaAssetIdsBySlot ?? {}).some(ids => ids.length) &&
    (data.kind === "image" || data.kind === "video" || data.kind === "audio") ? data.kind : null;
  const message = conflict ? "磁盘上的画布已有更新，暂时未能自动合并。请先重新加载画布，再选择“恢复并同步”。"
    : unavailable ? `${label}。替换素材或移除失效引用后，画布会自动同步。` : error;
  const localProtectionNotice = !canSave ? "" : localSaveState === "saved" ? "修改已保存在此浏览器。"
    : localSaveState === "pending" ? "本地保存仍在进行，请暂勿刷新或关闭页面。"
      : "本地保存也未完成，请暂勿刷新或关闭页面。";
  return <div className="canvas-action-notice canvas-sync-error" role="alert">
    <span>{blockedAction}{message}{localProtectionNotice}</span>
    {problem && onLocateNode && <button type="button" disabled={busy} onClick={() => onLocateNode(problem.id)}>定位节点</button>}
    {problem && replaceable && onReplaceMedia &&
      <button type="button" disabled={busy} onClick={() => onReplaceMedia(problem.id, replaceable)}>替换素材</button>}
    {canSave && !conflict && !(problem && onLocateNode) &&
      <button type="button" disabled={busy} onClick={() => { void saveNow(); }}>重试同步</button>}
    {!unavailable && <button type="button" disabled={busy} onClick={() => { void reloadDocument(); }}>重新加载画布</button>}
  </div>;
}

/** Saving and recovery updates render here, without notifying the canvas tree. */
export function CanvasDocumentStatus({ controller, openingProjectId, openingProjectTitle, actionNotice,
  blockedBySync, onDismissActionNotice, onLocateNode, onReplaceMedia, ...topBar }: ReferenceActions & {
  blockedBySync?: boolean;
  controller: CanvasDocumentController; openingProjectId: string | null; openingProjectTitle?: string; actionNotice: string; onDismissActionNotice?: () => void;
} & Pick<CanvasTopBarProps, "cloudSyncEnabled" | "projectListOpen" | "onTitleCommit" | "onToggleProjectList" | "onNewProject">) {
  const state = useCanvasDocumentSelector(controller, selectStatus, sameStatus);
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const { documentId, title, saveState, localSaveState, autoRetryPending, canSave, error,
    hasRecoverableDraft, recoverableDrafts, recoverDraft, discardDraft } = state;
  const blockedAction = blockedBySync && error ? actionNotice : "";
  const visibleNotice = openingProjectId && documentId === openingProjectId && saveState === "loading" && !error
    ? catalog.workspace.projectNotices.opening(openingProjectTitle || title) : blockedAction ? "" : actionNotice;
  const busy = saveState === "loading" || saveState === "saving";
  const recoveryDisabled = !canSave || busy || localSaveState === "error";
  return <div className="canvas-project-topline">
    <CanvasTopBar {...topBar} title={title} canSave={canSave} />
    {visibleNotice ? <div className="canvas-action-notice canvas-action-notice--dismissible" role="status">
      <span>{visibleNotice}</span>
      {onDismissActionNotice && <button type="button" className="canvas-action-notice__dismiss" aria-label="关闭操作提示" onClick={() => onDismissActionNotice()}>
        <X size={14} aria-hidden="true" />
      </button>}
    </div> : null}
    {error || autoRetryPending ? <CanvasSyncErrorNotice key={documentId} {...state} onLocateNode={onLocateNode}
      onReplaceMedia={onReplaceMedia} blockedAction={blockedAction} /> : null}
    {hasRecoverableDraft ? <details className="canvas-action-notice canvas-recovery-notice">
      <summary>{`有 ${recoverableDrafts.length || 1} 份本地修改待处理`}</summary>
      <p className="canvas-recovery-notice__help">当前已打开磁盘上的画布，本地修改未丢失。恢复后会合并到当前画布并自动同步；删除只会移除此本地副本。</p>
      {recoverableDrafts.length ? recoverableDrafts.map(draft => <div className="canvas-recovery-notice__entry" key={draft.id}>
        <span>{draft.title} · {draft.nodeCount} 个节点 · {draft.editedAt ? new Date(draft.editedAt).toLocaleString(catalog.locale) : "此前修改"}</span>{" "}
        <span>{draft.preview}</span>{" "}
        <button type="button" disabled={recoveryDisabled} onClick={() => recoverDraft(draft.id)}>恢复并同步</button>{" "}
        <button type="button" disabled={recoveryDisabled} onClick={() => discardDraft(draft.id)}>删除此本地副本</button>
      </div>) : <>
        <button type="button" disabled={recoveryDisabled} onClick={() => recoverDraft()}>恢复并同步</button>{" "}
        <button type="button" disabled={recoveryDisabled} onClick={() => discardDraft()}>删除此本地副本</button>
      </>}
    </details> : null}
  </div>;
}
