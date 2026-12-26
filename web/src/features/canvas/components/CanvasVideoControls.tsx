import { useMemo, useSyncExternalStore, type CSSProperties, type SyntheticEvent } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import "../styles/canvas-video-preview.css";

export interface CanvasVideoControlsProps {
  video: HTMLVideoElement;
  onTogglePlayback: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

const mediaEvents = [
  "loadedmetadata", "durationchange", "timeupdate", "play", "pause", "volumechange", "ended"
] as const;

function readVideoState(video: HTMLVideoElement) {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  return {
    duration,
    currentTime: Number.isFinite(video.currentTime) ? Math.min(duration, Math.max(0, video.currentTime)) : 0,
    paused: video.paused || video.ended,
    muted: video.muted,
    volume: Number.isFinite(video.volume) ? Math.min(1, Math.max(0, video.volume)) : 1
  };
}

function createVideoStateStore(video: HTMLVideoElement) {
  let snapshot = readVideoState(video);
  const listeners = new Set<() => void>();
  return {
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      mediaEvents.forEach((event) => video.addEventListener(event, onChange));
      return () => {
        listeners.delete(onChange);
        mediaEvents.forEach((event) => video.removeEventListener(event, onChange));
      };
    },
    refresh() {
      listeners.forEach((onChange) => onChange());
    },
    getSnapshot() {
      const next = readVideoState(video);
      if (next.duration !== snapshot.duration || next.currentTime !== snapshot.currentTime
        || next.paused !== snapshot.paused || next.muted !== snapshot.muted || next.volume !== snapshot.volume) {
        snapshot = next;
      }
      return snapshot;
    }
  };
}

function formatTime(seconds: number) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remainder = String(total % 60).padStart(2, "0");
  return minutes < 60
    ? `${minutes}:${remainder}`
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${remainder}`;
}

function stopPropagation(event: SyntheticEvent) {
  event.stopPropagation();
}

function rangeStyle(fraction: number): CSSProperties {
  return { "--canvas-video-range": `${fraction * 100}%` } as CSSProperties;
}

export function CanvasVideoControls({
  video, onTogglePlayback, onSeek, onVolumeChange, onToggleMute
}: CanvasVideoControlsProps) {
  const store = useMemo(() => createVideoStateStore(video), [video]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const timeLabel = `${formatTime(state.currentTime)} / ${state.duration ? formatTime(state.duration) : "--:--"}`;
  const silent = state.muted || state.volume === 0;

  return (
    <div className="canvas-node__video-controls nodrag nopan nowheel" data-canvas-video-controls
      onPointerDown={stopPropagation} onMouseDown={stopPropagation} onClick={stopPropagation}
      onKeyDown={stopPropagation} onWheel={stopPropagation}>
      <input className="canvas-node__video-range canvas-node__video-progress" type="range"
        aria-label="视频播放进度" aria-valuetext={timeLabel} min={0} max={state.duration || 1} step="any"
        value={state.currentTime} disabled={!state.duration}
        style={rangeStyle(state.duration ? state.currentTime / state.duration : 0)}
        onChange={(event) => {
          const seconds = event.currentTarget.valueAsNumber;
          if (state.duration > 0 && Number.isFinite(seconds)) {
            onSeek(Math.min(state.duration, Math.max(0, seconds)));
            store.refresh();
          }
        }} />
      <div className="canvas-node__video-controls-row">
        <button type="button" className="canvas-node__video-button"
          aria-label={state.paused ? "播放视频" : "暂停视频"} onClick={onTogglePlayback}>
          {state.paused ? <Play size={16} fill="currentColor" aria-hidden="true" />
            : <Pause size={16} fill="currentColor" aria-hidden="true" />}
        </button>
        <span className="canvas-node__video-time">{timeLabel}</span>
        <button type="button" className="canvas-node__video-button"
          aria-label={state.muted ? "取消静音" : "静音"} onClick={onToggleMute}>
          {silent ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
        </button>
        <input className="canvas-node__video-range canvas-node__video-volume" type="range"
          aria-label="视频音量" aria-valuetext={`${Math.round(state.volume * 100)}%`}
          min={0} max={1} step={0.01} value={state.volume} style={rangeStyle(state.volume)}
          onChange={(event) => {
            const volume = event.currentTarget.valueAsNumber;
            if (Number.isFinite(volume)) {
              onVolumeChange(Math.min(1, Math.max(0, volume)));
              store.refresh();
            }
          }} />
      </div>
    </div>
  );
}
