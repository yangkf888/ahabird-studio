import { useCallback, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { beginCanvasVideoHover, isCanvasVideoControlTarget, type CanvasVideoHoverSession } from "../canvasVideoHover";
import { acquireCanvasVideoElement, evictCanvasVideoElement, type CanvasVideoLease } from "../canvasVideoElementPool";
import { watchCanvasMediaVisibility } from "../canvasMediaVisibility";
import { resolveCanvasVideoOverviewAtZoom } from "../canvasRenderDetailPolicy";
import { CanvasVideoOverviewContext } from "../canvasVideoOverviewContext";
import { CanvasVideoPrewarmContext } from "../canvasVideoPrewarmContext";

type Options = {
  enabled: boolean;
  src: string;
  fallbackSrc?: string;
  poster: string;
  dragging?: boolean;
  selected?: boolean;
  viewportZoom: number;
  visibilityRef: RefObject<HTMLElement | null>;
  onLoadedMetadata: (video: HTMLVideoElement) => void;
  onError: () => void;
};

/** Playback permission belongs to a hover session; decoded media belongs to a
 * bounded pool. Returning a paused element never grants it permission to play. */
export function useCanvasVideoPreview(options: Options) {
  const [failedPrimary, setFailedPrimary] = useState<{ src: string; fallback: string } | null>(null);
  const preparedSrc = options.fallbackSrc && failedPrimary?.src === options.src && failedPrimary.fallback === options.fallbackSrc
    ? options.fallbackSrc : options.src;
  const latest = useRef({ ...options, preparedSrc });
  useLayoutEffect(() => { latest.current = { ...options, preparedSrc }; });
  const owner = useRef({});
  const poolDocument = useRef<Document | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const elementRef = useRef<HTMLVideoElement | null>(null);
  const session = useRef<CanvasVideoHoverSession | null>(null);
  const lease = useRef<CanvasVideoLease | null>(null);
  const hoverSource = useRef("");
  const wantsPlayback = useRef(false);
  const playbackEpoch = useRef(0);
  const detachEvents = useRef<(() => void) | null>(null);
  const cancelSeek = useRef<(() => void) | null>(null);
  const audio = useRef({ muted: false, volume: 1, lastAudibleVolume: 1 });
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const overview = useRef(false);
  const stageOverview = useContext(CanvasVideoOverviewContext);
  const prewarm = useContext(CanvasVideoPrewarmContext);

  const canPreview = useCallback(() => !overview.current &&
    !hostRef.current?.closest(".canvas-stage--viewport-moving"), []);

  const stop = useCallback((retain = true) => {
    hoverSource.current = "";
    wantsPlayback.current = false;
    playbackEpoch.current += 1;
    session.current?.dispose(); session.current = null;
    prewarm?.releaseHover(owner.current);
    cancelSeek.current?.(); cancelSeek.current = null;
    detachEvents.current?.(); detachEvents.current = null;
    const current = lease.current;
    lease.current = null;
    elementRef.current = null;
    current?.release({ retain: retain && !poolDocument.current?.hidden });
    if (!retain && poolDocument.current) evictCanvasVideoElement(poolDocument.current, owner.current);
    setVideo(null);
  }, [prewarm]);

  const isCurrentHover = useCallback(() => {
    const current = latest.current;
    return current.enabled && !current.dragging && canPreview() && current.src === hoverSource.current &&
      !poolDocument.current?.hidden && Boolean(session.current?.isCurrent());
  }, [canPreview]);

  const guardPlayback = useCallback((current: CanvasVideoLease) => {
    // The same element can already belong to a newer lease when this old
    // promise settles. Only the pool can decide whether it is still idle.
    if (lease.current !== current || !current.isCurrent()) { current.pauseIfIdle(); return; }
    if (!isCurrentHover() || !current.video.isConnected) { stop(); return; }
    if (!wantsPlayback.current) current.video.pause();
  }, [isCurrentHover, stop]);

  const play = useCallback((current: CanvasVideoLease) => {
    if (lease.current !== current || !current.isCurrent()) return;
    if (!isCurrentHover()) { stop(); return; }
    const element = current.video;
    const epoch = ++playbackEpoch.current;
    wantsPlayback.current = true;
    element.muted = audio.current.muted;
    element.volume = audio.current.volume;
    cancelSeek.current?.(); cancelSeek.current = null;
    const stillRequested = () => lease.current === current && current.isCurrent() &&
      playbackEpoch.current === epoch && wantsPlayback.current;
    const playMuted = () => {
      if (!stillRequested()) return;
      if (!isCurrentHover()) { stop(); return; }
      element.muted = true;
      try {
        const pending = element.play();
        if (pending && typeof pending.then === "function") void pending.then(() => guardPlayback(current), () => undefined);
      } catch { /* Browser policy or an unavailable source may reject a preview. */ }
    };
    const start = () => {
      cancelSeek.current = null;
      if (!stillRequested()) return;
      if (!isCurrentHover()) { stop(); return; }
      try {
        const pending = element.play();
        if (pending && typeof pending.then === "function") void pending.then(() => guardPlayback(current), playMuted);
      } catch { playMuted(); }
    };
    if (element.seeking) {
      element.addEventListener("seeked", start, { once: true });
      cancelSeek.current = () => element.removeEventListener("seeked", start);
    } else start();
  }, [guardPlayback, isCurrentHover, stop]);

  const attach = useCallback(function attachVideo(sourceOverride?: string, shouldPlay = true) {
    const host = hostRef.current;
    if (!host || !isCurrentHover()) { stop(); return; }
    const currentOptions = latest.current;
    const source = sourceOverride ?? currentOptions.preparedSrc;
    const current = acquireCanvasVideoElement(host.ownerDocument, owner.current, source);
    lease.current = current;
    poolDocument.current = host.ownerDocument;
    const element = current.video;
    elementRef.current = element;
    element.className = "canvas-node__video-element";
    if (currentOptions.poster) element.poster = currentOptions.poster;
    else element.removeAttribute("poster");
    const onMetadata = () => { if (lease.current === current) latest.current.onLoadedMetadata(element); };
    const onError = () => {
      if (lease.current !== current) return;
      if (!isCurrentHover()) { stop(false); return; }
      const fallback = latest.current.fallbackSrc;
      if (fallback && source !== fallback) {
        // A derivative is optional. Transfer the existing hover permission to
        // the original, without allowing a late error to create a new session.
        setFailedPrimary({ src: latest.current.src, fallback });
        const wasRequested = wantsPlayback.current;
        playbackEpoch.current += 1;
        wantsPlayback.current = false;
        cancelSeek.current?.(); cancelSeek.current = null;
        detachEvents.current?.(); detachEvents.current = null;
        lease.current = null;
        elementRef.current = null;
        current.release({ retain: false });
        attachVideo(fallback, wasRequested);
        return;
      }
      stop(false);
      latest.current.onError();
    };
    const onPlay = () => guardPlayback(current);
    const onEnded = () => { if (lease.current === current) wantsPlayback.current = false; };
    element.addEventListener("loadedmetadata", onMetadata);
    element.addEventListener("error", onError);
    element.addEventListener("play", onPlay);
    element.addEventListener("playing", onPlay);
    element.addEventListener("ended", onEnded);
    const target = currentOptions.visibilityRef.current;
    const unwatch = target ? watchCanvasMediaVisibility(target, visible => {
      if (!visible && lease.current === current) stop(false);
    }) : () => {};
    detachEvents.current = () => {
      unwatch();
      element.removeEventListener("loadedmetadata", onMetadata);
      element.removeEventListener("error", onError);
      element.removeEventListener("play", onPlay);
      element.removeEventListener("playing", onPlay);
      element.removeEventListener("ended", onEnded);
    };
    // An already-known offscreen observation may cancel synchronously.
    if (lease.current !== current) { detachEvents.current(); detachEvents.current = null; return; }
    host.appendChild(element);
    try { if (element.currentTime !== 0) element.currentTime = 0; } catch { /* Not seekable before metadata. */ }
    if (element.readyState >= 1) onMetadata();
    setVideo(element);
    if (shouldPlay) play(current);
  }, [guardPlayback, isCurrentHover, play, stop]);

  useLayoutEffect(() => () => stop(false), [options.enabled, options.src, options.fallbackSrc, stop]);
  useLayoutEffect(() => {
    const element = options.visibilityRef.current;
    if (!prewarm || !options.enabled || options.dragging || !preparedSrc || !element) return;
    // Record the document even before first hover so source/unmount cleanup
    // also releases speculative media prepared for this component's owner.
    poolDocument.current = element.ownerDocument;
    const unregister = prewarm.register({ owner: owner.current, element, src: preparedSrc, selected: Boolean(options.selected) });
    // A fallback source or selection update can replace the candidate while
    // the same hover still owns playback. Keep background work suspended.
    if (session.current?.isCurrent()) prewarm.prioritizeHover(owner.current);
    return unregister;
  }, [prewarm, options.enabled, options.dragging, options.selected, options.visibilityRef, preparedSrc]);
  // A drag transition revokes the previous preview before the next frame.
  useLayoutEffect(() => () => stop(), [options.dragging, stop]);
  useLayoutEffect(() => {
    overview.current = stageOverview ?? resolveCanvasVideoOverviewAtZoom(options.viewportZoom, overview.current);
    // Zoom revokes permission without discarding a warm decoder. Returning to
    // full detail only permits a fresh hover; it never resumes an old request.
    return () => stop();
  }, [options.viewportZoom, stageOverview, stop]);
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    if (options.poster) element.poster = options.poster;
    else element.removeAttribute("poster");
  }, [options.poster]);

  const onMouseEnter = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const current = latest.current;
    if (!current.enabled || !current.src || current.dragging || !canPreview() || event.buttons > 0 || event.currentTarget.ownerDocument.hidden) return;
    if (isCurrentHover()) return;
    stop();
    prewarm?.prioritizeHover(owner.current);
    hoverSource.current = current.src;
    poolDocument.current = event.currentTarget.ownerDocument;
    session.current = beginCanvasVideoHover(event.currentTarget, event, attach, () => stop());
  }, [attach, canPreview, isCurrentHover, prewarm, stop]);
  const onMouseLeave = useCallback(() => {
    if (!session.current?.isInteractingWithControls()) stop();
  }, [stop]);
  const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!isCanvasVideoControlTarget(event.currentTarget, event.target)) stop();
  }, [stop]);
  const onPointerCancel = useCallback(() => stop(), [stop]);
  const onTogglePlayback = useCallback(() => {
    const current = lease.current;
    if (!current || !isCurrentHover()) return;
    if (current.video.paused || current.video.ended || !wantsPlayback.current) {
      if (current.video.ended) { try { current.video.currentTime = 0; } catch { /* Non-seekable source. */ } }
      play(current);
    } else {
      wantsPlayback.current = false;
      playbackEpoch.current += 1;
      cancelSeek.current?.(); cancelSeek.current = null;
      current.video.pause();
    }
  }, [isCurrentHover, play]);
  const onSeek = useCallback((seconds: number) => {
    const element = elementRef.current;
    if (!element || !isCurrentHover() || !Number.isFinite(seconds) || !Number.isFinite(element.duration) || element.duration <= 0) return;
    try { element.currentTime = Math.min(element.duration, Math.max(0, seconds)); } catch { /* Non-seekable source. */ }
  }, [isCurrentHover]);
  const onVolumeChange = useCallback((volume: number) => {
    const element = elementRef.current;
    if (!element || !isCurrentHover() || !Number.isFinite(volume)) return;
    audio.current.volume = Math.min(1, Math.max(0, volume));
    element.volume = audio.current.volume;
    if (volume > 0) {
      audio.current.lastAudibleVolume = element.volume;
      audio.current.muted = false;
      element.muted = false;
    }
  }, [isCurrentHover]);
  const onToggleMute = useCallback(() => {
    const element = elementRef.current;
    if (!element || !isCurrentHover()) return;
    const shouldUnmute = element.muted || element.volume === 0;
    audio.current.muted = !shouldUnmute;
    element.muted = !shouldUnmute;
    if (shouldUnmute && element.volume === 0) {
      audio.current.volume = audio.current.lastAudibleVolume;
      element.volume = audio.current.volume;
    }
  }, [isCurrentHover]);

  return { hostRef, video, onMouseEnter, onMouseLeave, onPointerDown, onPointerCancel,
    onTogglePlayback, onSeek, onVolumeChange, onToggleMute };
}
