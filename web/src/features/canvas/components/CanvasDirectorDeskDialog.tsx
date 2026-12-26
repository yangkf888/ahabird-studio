import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { resolveRuntimeUrl } from "../../../lib/runtime";
import {
  normalizeDirectorDeskCaptures,
  type DirectorDeskCapture,
  type DirectorDeskPanoramaInput
} from "../directorDeskBridge";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export interface CanvasDirectorDeskDialogProps {
  instanceId: string;
  project?: unknown;
  panorama: DirectorDeskPanoramaInput | null;
  onCaptures: (captures: DirectorDeskCapture[]) => void;
  onProjectChange: (project: unknown) => void;
  onPanoramaRemoved: (input: { edgeId: string; sourceNodeId: string }) => void;
  onClose: () => void;
}

export function CanvasDirectorDeskDialog({
  instanceId,
  project,
  panorama,
  onCaptures,
  onProjectChange,
  onPanoramaRemoved,
  onClose
}: CanvasDirectorDeskDialogProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.directorDesk.dialog;
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loading = loadState === "loading";
  const iframeSrc = "/director-desk/index.html?theme=dark"+(document.documentElement.dataset.localRig==="true"?"&localRig=1":"");

  useEffect(() => {
    if (!loading) return;

    const iframe = iframeRef.current;
    const handleError = () => setLoadState("error");
    // Iframe error events do not bubble to React's delegated event listener.
    iframe?.addEventListener("error", handleError);
    const timeout = window.setTimeout(() => {
      setLoadState((current) => current === "loading" ? "error" : current);
    }, 30_000);
    return () => {
      window.clearTimeout(timeout);
      iframe?.removeEventListener("error", handleError);
    };
  }, [loading, loadAttempt]);

  function retryLoad() {
    setLoadState("loading");
    setLoadAttempt((current) => current + 1);
  }

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, []);

  const postSession = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: "storyai:director-desk-session",
        payload: { instanceId, theme: "dark", project }
      },
      window.location.origin
    );
    if (panorama) {
      iframeRef.current?.contentWindow?.postMessage(
        {
          type: "storyai:director-desk-panorama",
          payload: {
            ...panorama,
            imageUrl: resolveRuntimeUrl(panorama.imageUrl)
          }
        },
        window.location.origin
      );
    }
  }, [instanceId, panorama, project]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) {
        return;
      }

      const type = String(event.data?.type || "");
      if (type === "storyai:director-desk-ready") {
        setLoadState("ready");
        postSession();
        return;
      }
      if (type === "storyai:director-desk-close") {
        onClose();
        return;
      }
      if (type === "storyai:director-desk-captures-sent") {
        const captures = normalizeDirectorDeskCaptures(event.data?.payload?.captures);
        if (captures.length > 0) {
          onCaptures(captures);
        }
        return;
      }
      if (type === "storyai:director-desk-project-changed") {
        onProjectChange(event.data?.payload?.project);
        return;
      }
      if (type === "storyai:director-desk-panorama-removed") {
        const edgeId = String(event.data?.payload?.edgeId || "").trim();
        const sourceNodeId = String(event.data?.payload?.sourceNodeId || "").trim();
        if (edgeId && sourceNodeId) {
          onPanoramaRemoved({ edgeId, sourceNodeId });
        }
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("message", handleMessage);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onCaptures, onClose, onPanoramaRemoved, onProjectChange, postSession]);

  return createPortal(
    <div className="canvas-director-dialog" role="dialog" aria-modal="true" aria-label={copy.ariaLabel}>
      {loading ? (
        <div className="canvas-director-dialog__loading" role="status" aria-live="polite">
          <span className="canvas-director-dialog__spinner" aria-hidden="true" />
          <strong>{copy.loadingTitle}</strong>
          <span className="canvas-director-dialog__description">{copy.loadingDescription}</span>
        </div>
      ) : null}
      {loadState === "error" ? (
        <div className="canvas-director-dialog__loading" role="alert">
          <strong>{copy.errorTitle}</strong>
          <span className="canvas-director-dialog__description">{copy.errorDescription}</span>
          <div className="canvas-director-dialog__actions">
            <button type="button" onClick={retryLoad}>{copy.retry}</button>
            <button type="button" onClick={onClose}>{copy.close}</button>
          </div>
        </div>
      ) : null}
      <iframe
        key={loadAttempt}
        ref={iframeRef}
        className="canvas-director-dialog__frame"
        src={iframeSrc}
        title={copy.iframeTitle}
        allow="fullscreen"
        aria-busy={loading}
        onLoad={postSession}
        onError={() => setLoadState("error")}
      />
    </div>,
    document.body
  );
}
