import { useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CloudCheck, CloudOff, CloudUpload } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { CanvasNavigationContext, type CanvasDestination } from "../canvasNavigation";
import type { CanvasDocumentController } from "../canvasDocumentSession";
import "../styles/canvas-leave.css";

type Phase = "saving" | "slow" | "failed";
type Panel = {
  phase: Phase;
  action: string;
  stay: () => void;
  leave: () => void;
  retry: () => void;
};

function LeaveDialog({ controller, panel }: { controller: CanvasDocumentController; panel: Panel }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId(), detail = useId();
  const { localSaveState, saveState, errorCode, autoRetryPending } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const protection = controller.getLeaveState();
  const failed = panel.phase === "failed";
  const recovered = failed && protection === "clean" && saveState === "saved";
  const local = protection === "local";
  const correction = errorCode === "CANVAS_DOCUMENT_CONFLICT" ? "本机有其他修改，请留在画布核对。"
    : errorCode === "CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE" ? "请留在画布处理不可用的素材。"
    : errorCode === "CANVAS_DOCUMENT_VALIDATION_ERROR" ? "请留在画布检查最近的修改。" : "";
  const retrying = failed && saveState === "saving";
  const Icon = recovered ? CloudCheck : failed && !retrying ? CloudOff : CloudUpload;
  let heading = "正在保存画布";
  let message = `保存完成后将${panel.action}。`;
  if (recovered) {
    heading = "画布已同步";
    message = `现在可以${panel.action}。`;
  } else if (retrying) {
    heading = "正在重试保存";
    message = "同步成功后，你可以选择继续或留在画布。";
  } else if (failed) {
    heading = "画布尚未同步";
    const network = errorCode === "V2_NETWORK_ERROR" || errorCode === "V2_REQUEST_TIMEOUT";
    const guidance = correction || (network ? "网络不稳定，请检查连接后重试。" : "换设备暂时看不到最新修改。");
    message = local ? `修改已保存在此浏览器。\n${guidance}`
      : localSaveState === "pending" ? "正在保存本地草稿，请暂勿关闭页面。"
        : "本地草稿也未能保存，请留在画布重试，暂勿刷新或关闭页面。";
  } else if (panel.phase === "slow") {
    message = local ? `修改已保存在此浏览器。\n本机仍在同步，你可以先${panel.action}。`
      : "保存比平时久一些，请稍候。你也可以留在画布继续编辑。";
  }
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
    element.querySelector("button")?.focus();
    return () => element.close?.();
  }, []);
  return createPortal(<dialog ref={dialog} className="canvas-leave" aria-modal="true" aria-labelledby={title}
    aria-describedby={detail} onCancel={event => { event.preventDefault(); panel.stay(); }}
    onKeyDown={event => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); panel.stay(); } }}>
    <div className="canvas-leave__body">
      <span className="canvas-leave__icon" aria-hidden="true"><Icon size={23} strokeWidth={1.8} /></span>
      <div aria-live="polite" aria-atomic="true">
        <h2 id={title}>{heading}</h2>
        <p id={detail}>{message}</p>
      </div>
    </div>
    {(!failed || retrying) && <div className="canvas-leave__track" aria-hidden="true"><span /></div>}
    <div className="canvas-leave__actions">
      <Button type="button" size="sm" onClick={panel.stay}>留在画布</Button>
      {recovered ? <Button type="button" size="sm" variant="primary" onClick={panel.leave}>继续前往</Button>
        : <>
          {local && panel.phase !== "saving" &&
            <Button type="button" size="sm" onClick={panel.leave}>保留草稿并离开</Button>}
          {failed && !correction && !retrying && <Button type="button" size="sm" variant="primary" onClick={panel.retry}>
            {autoRetryPending ? "立即重试" : "重试保存"}</Button>}
        </>}
    </div>
  </dialog>, document.body);
}

/** Only subscribe to live save progress while a navigation is actually pending. */
export function CanvasLeaveTransition({ controller }: { controller: CanvasDocumentController }) {
  const navigation = useContext(CanvasNavigationContext);
  const [panel, setPanel] = useState<(Panel & { owner: typeof navigation; controller: CanvasDocumentController }) | null>(null);
  useLayoutEffect(() => {
    if (!navigation) return;
    let active: CanvasDestination | null = null;
    let reveal: number | undefined, slow: number | undefined;
    const clearTimers = () => { window.clearTimeout(reveal); window.clearTimeout(slow); };
    const begin = (destination: CanvasDestination, retry = false) => {
      if (active) return true;
      if (controller.getLeaveState() === "clean") return false;
      active = destination;
      const current = () => active === destination;
      const stay = () => {
        if (!current()) return;
        clearTimers();
        active = null;
        setPanel(null);
      };
      const leave = () => {
        if (!current() || controller.getLeaveState() === "unsaved") return;
        stay();
        destination.proceed();
      };
      const retrySave = () => {
        if (!current()) return;
        stay();
        if (!begin({ ...destination }, true)) destination.proceed();
      };
      const display = (phase: Phase) => {
        if (current()) setPanel({ owner: navigation, controller, phase, action: destination.action, stay, leave, retry: retrySave });
      };
      if (!retry && controller.getSnapshot().saveState === "error") {
        display("failed");
        return true;
      }
      if (retry) display("saving");
      else reveal = window.setTimeout(() => display("saving"), 200);
      slow = window.setTimeout(() => display("slow"), 3000);
      const complete = (saved: boolean) => {
        if (!current()) return;
        clearTimers();
        if (saved && controller.getLeaveState() === "clean") leave();
        else display("failed");
      };
      void controller.getSnapshot().saveLatest(current).then(complete, () => complete(false));
      return true;
    };
    const unregister = navigation.register(begin);
    return () => { active = null; clearTimers(); unregister(); };
  }, [controller, navigation]);
  return panel && panel.owner === navigation && panel.controller === controller
    ? <LeaveDialog controller={controller} panel={panel} /> : null;
}
