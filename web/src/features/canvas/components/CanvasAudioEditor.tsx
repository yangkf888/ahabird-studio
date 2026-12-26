import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Gauge, LoaderCircle, Pause, Play, RotateCcw, Scissors, X } from "lucide-react";
import { buildCanvasAudioWaveform, loadCanvasAudioForEditing, renderCanvasAudioEditWav } from "../canvasAudioEditing";
import type { CanvasAudioEditDetails, CanvasAudioEditMode } from "../canvasAudioShortcuts";
import "../styles/canvas-audio-editor.css";

export interface CanvasAudioEditorProps {
  audioUrl: string;
  title: string;
  mode: CanvasAudioEditMode;
  onSave: (file: File, details: CanvasAudioEditDetails) => Promise<void>;
  onCancel: () => void;
}

type LoadedAudio = { buffer: AudioBuffer; start: number; end: number; speed: number };
type DragState = {
  mode: "start" | "end" | "move";
  x: number;
  width: number;
  start: number;
  end: number;
  pointerId: number;
};
type AudioPreview = {
  context: AudioContext;
  source: AudioBufferSourceNode;
  start: number;
  end: number;
  speed: number;
  startedAt: number;
  started: boolean;
  released: boolean;
};
const speedPresets = [0.5, 0.75, 1, 1.25, 1.5, 2];

function releasePreview(preview: AudioPreview) {
  if (preview.released) return;
  preview.released = true;
  preview.source.onended = null;
  if (preview.started) {
    try { preview.source.stop(); } catch { /* The scheduled selection already ended. */ }
  }
  preview.source.disconnect();
  void preview.context.close().catch(() => undefined);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function timeLabel(seconds: number) {
  const totalCentiseconds = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(totalCentiseconds / 6000);
  const remainder = (totalCentiseconds % 6000) / 100;
  return `${String(minutes).padStart(2, "0")}:${remainder.toFixed(2).padStart(5, "0")}`;
}

function CanvasAudioEditorSession({ audioUrl, title, mode, onSave, onCancel }: CanvasAudioEditorProps) {
  const [loaded, setLoaded] = useState<LoadedAudio | null>(null);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const panelRef = useRef<HTMLElement | null>(null);
  const previewRef = useRef<AudioPreview | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const playbackRequestRef = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  const isTrim = mode === "trim";

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    panelRef.current?.focus({ preventScroll: true });
    void loadCanvasAudioForEditing(audioUrl, { signal: controller.signal }).then(buffer => {
      if (controller.signal.aborted) return;
      setLoaded({ buffer, start: 0, end: buffer.duration, speed: 1 });
      setError("");
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "音频读取失败，请重试");
    });
    return () => {
      controller.abort();
      playbackRequestRef.current += 1;
      if (previewRef.current) {
        releasePreview(previewRef.current);
        previewRef.current = null;
      }
    };
  }, [audioUrl, retryCount]);

  const duration = loaded?.buffer.duration ?? 0;
  const start = loaded?.start ?? 0;
  const end = loaded?.end ?? 0;
  const speed = loaded?.speed ?? 1;
  const resultDuration = loaded ? (end - start) / speed : 0;
  const minSelection = Math.min(0.01, duration);
  const buffer = loaded?.buffer;
  const bars = useMemo(() => buffer ? buildCanvasAudioWaveform(buffer, 180) : [], [buffer]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let lastPaint = -Infinity;
    const updateProgress = (timestamp: number) => {
      const preview = previewRef.current;
      if (!preview) return;
      if (preview.started && timestamp - lastPaint >= 50) {
        setCurrentTime(clamp(preview.start + (preview.context.currentTime - preview.startedAt) * preview.speed, preview.start, preview.end));
        lastPaint = timestamp;
      }
      frame = requestAnimationFrame(updateProgress);
    };
    // The audio source schedules the exact end; RAF only paints its clock.
    frame = requestAnimationFrame(updateProgress);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const pausePreview = () => {
    playbackRequestRef.current += 1;
    if (previewRef.current) {
      releasePreview(previewRef.current);
      previewRef.current = null;
    }
    setPlaying(false);
  };

  const cancelEditing = () => {
    if (savingRef.current) return;
    pausePreview();
    onCancel();
  };

  const updateSelection = (nextStart: number, nextEnd: number) => {
    if (!loaded || savingRef.current) return;
    pausePreview();
    const selectedStart = clamp(nextStart, 0, duration - minSelection);
    const selectedEnd = clamp(nextEnd, selectedStart + minSelection, duration);
    setLoaded({ ...loaded, start: selectedStart, end: selectedEnd });
    setCurrentTime(selectedStart);
  };

  const updateSpeed = (nextSpeed: number) => {
    if (!loaded || savingRef.current) return;
    pausePreview();
    setLoaded({ ...loaded, speed: clamp(nextSpeed, 0.5, 2) });
    setCurrentTime(0);
  };

  const togglePreview = async () => {
    if (!loaded || savingRef.current) return;
    if (previewRef.current) { pausePreview(); return; }
    const playbackRequest = ++playbackRequestRef.current;
    let context: AudioContext | null = null;
    let preview: AudioPreview | null = null;
    try {
      const AudioContextCtor = globalThis.AudioContext ||
        (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) throw new Error("当前浏览器不支持音频试听");
      context = new AudioContextCtor();
      const source = context.createBufferSource();
      source.buffer = loaded.buffer;
      source.playbackRate.value = speed;
      source.connect(context.destination);
      preview = { context, source, start, end, speed, startedAt: 0, started: false, released: false };
      previewRef.current = preview;
      const currentPreview = preview;
      source.onended = () => {
        if (previewRef.current !== currentPreview) return;
        previewRef.current = null;
        releasePreview(currentPreview);
        setCurrentTime(currentPreview.end);
        setPlaying(false);
      };
      setCurrentTime(start);
      setPlaying(true);
      // resume begins inside the user's gesture; reuse already decoded PCM.
      await context.resume();
      if (playbackRequest !== playbackRequestRef.current || previewRef.current !== preview || controllerRef.current?.signal.aborted) {
        releasePreview(preview);
        return;
      }
      preview.startedAt = context.currentTime;
      source.start(0, start, end - start);
      preview.started = true;
    } catch {
      if (preview) {
        if (previewRef.current === preview) previewRef.current = null;
        releasePreview(preview);
      } else if (context) {
        void context.close().catch(() => undefined);
      }
      if (playbackRequest === playbackRequestRef.current) {
        setPlaying(false);
        setError("无法试听音频，请重试");
      }
    }
  };

  const startDrag = (event: PointerEvent<HTMLElement>, dragMode: DragState["mode"]) => {
    event.preventDefault();
    event.stopPropagation();
    if (!loaded || savingRef.current) return;
    pausePreview();
    dragRef.current = {
      mode: dragMode, x: event.clientX, start, end,
      width: Math.max(1, surfaceRef.current?.getBoundingClientRect().width ?? 1),
      pointerId: event.pointerId
    };
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* Capture may already be released. */ }
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const delta = (event.clientX - drag.x) / drag.width * duration;
    if (drag.mode === "start") updateSelection(clamp(drag.start + delta, 0, drag.end - minSelection), drag.end);
    else if (drag.mode === "end") updateSelection(drag.start, clamp(drag.end + delta, drag.start + minSelection, duration));
    else {
      const width = drag.end - drag.start;
      const nextStart = clamp(drag.start + delta, 0, duration - width);
      updateSelection(nextStart, nextStart + width);
    }
  };

  const stopDrag = (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    dragRef.current = null;
    try { event.currentTarget.releasePointerCapture?.(event.pointerId); } catch { /* Optional capture is already gone. */ }
  };

  const moveWithKeyboard = (event: KeyboardEvent<HTMLElement>, handle: DragState["mode"]) => {
    const step = event.shiftKey ? 1 : 0.1;
    const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!direction && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    event.stopPropagation();
    if (handle === "start") {
      updateSelection(event.key === "Home" ? 0 : event.key === "End" ? end - minSelection : clamp(start + direction * step, 0, end - minSelection), end);
    } else if (handle === "end") {
      updateSelection(start, event.key === "Home" ? start + minSelection : event.key === "End" ? duration : clamp(end + direction * step, start + minSelection, duration));
    } else {
      const width = end - start;
      const nextStart = event.key === "Home" ? 0 : event.key === "End" ? duration - width : clamp(start + direction * step, 0, duration - width);
      updateSelection(nextStart, nextStart + width);
    }
  };

  const save = async () => {
    const controller = controllerRef.current;
    if (!loaded || savingRef.current || !controller || controller.signal.aborted) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    pausePreview();
    try {
      const rendered = await renderCanvasAudioEditWav(loaded.buffer, {
        startSeconds: start, endSeconds: end, speed,
        fileName: `${title || "audio"}-${isTrim ? "trim" : "speed"}.wav`,
        signal: controller.signal
      });
      if (controller.signal.aborted) return;
      await onSave(rendered.file, { startSeconds: start, endSeconds: end, speed, durationSeconds: rendered.durationSeconds });
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "保存失败，请重试");
    } finally {
      if (!controller.signal.aborted) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  };

  const selectionStartPercent = duration ? start / duration * 100 : 0;
  const selectionEndPercent = duration ? end / duration * 100 : 100;
  const playheadPercent = duration ? clamp(currentTime / duration * 100, 0, 100) : 0;

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className={`canvas-audio-editor canvas-audio-editor--${mode} nodrag nopan nowheel`}
      aria-label={isTrim ? "截取音频" : "音频变速"}
      aria-busy={saving || (!loaded && !error)}
      onPointerDown={event => event.stopPropagation()}
      onPointerMove={event => event.stopPropagation()}
      onPointerUp={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" && !savingRef.current) { event.preventDefault(); cancelEditing(); }
      }}
    >
      <header className="canvas-audio-editor__header">
        <span className="canvas-audio-editor__heading">{isTrim ? <Scissors size={16} /> : <Gauge size={16} />}{isTrim ? "截取音频" : "音频变速"}</span>
        <span className="canvas-audio-editor__source-title" title={title}>{title}</span>
        <button type="button" className="canvas-audio-editor__icon-button" aria-label="取消音频编辑" data-canvas-tooltip="取消" onClick={cancelEditing} disabled={saving}><X size={16} /></button>
      </header>

      {!loaded ? (
        <div className="canvas-audio-editor__loading" role={error ? undefined : "status"}>
          {error ? <button type="button" className="canvas-audio-editor__retry" onClick={() => { setError(""); setRetryCount(count => count + 1); }}><RotateCcw size={14} />重新加载</button> : <><LoaderCircle className="canvas-audio-editor__spinner" size={17} />正在读取音频…</>}
        </div>
      ) : isTrim ? (
        <>
          <div className="canvas-audio-editor__hint"><span>拖动两端截取，拖动中间移动选区</span><span>保留 {resultDuration.toFixed(2)}s</span></div>
          <div ref={surfaceRef} className="canvas-audio-editor__waveform" aria-label="音频波形" onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}>
            <div className="canvas-audio-editor__bars" aria-hidden="true">{bars.map((height, index) => <span key={index} style={{ height: `${Math.max(2, height * 100)}%` }} />)}</div>
            <div className="canvas-audio-editor__shade" style={{ width: `${selectionStartPercent}%` }} />
            <div className="canvas-audio-editor__shade canvas-audio-editor__shade--end" style={{ width: `${100 - selectionEndPercent}%` }} />
            <div className="canvas-audio-editor__selection" aria-label="移动截取选区" role="group" tabIndex={saving ? -1 : 0} style={{ left: `${selectionStartPercent}%`, width: `${selectionEndPercent - selectionStartPercent}%` }} onPointerDown={event => startDrag(event, "move")} onKeyDown={event => moveWithKeyboard(event, "move")}>
              <button type="button" role="slider" className="canvas-audio-editor__handle canvas-audio-editor__handle--start" aria-label="截取开始位置" aria-valuemin={0} aria-valuemax={Math.max(0, end - minSelection)} aria-valuenow={start} aria-valuetext={timeLabel(start)} disabled={saving} onPointerDown={event => startDrag(event, "start")} onKeyDown={event => moveWithKeyboard(event, "start")} />
              <button type="button" role="slider" className="canvas-audio-editor__handle canvas-audio-editor__handle--end" aria-label="截取结束位置" aria-valuemin={start + minSelection} aria-valuemax={duration} aria-valuenow={end} aria-valuetext={timeLabel(end)} disabled={saving} onPointerDown={event => startDrag(event, "end")} onKeyDown={event => moveWithKeyboard(event, "end")} />
            </div>
            {playing && <span className="canvas-audio-editor__playhead" aria-hidden="true" style={{ left: `${playheadPercent}%` }} />}
          </div>
          <div className="canvas-audio-editor__ruler" aria-hidden="true"><span>00:00.00</span><span>{timeLabel(duration)}</span></div>
          <div className="canvas-audio-editor__time-fields">
            <label><span>开始</span><input type="number" aria-label="开始时间（秒）" min={0} max={Math.max(0, end - minSelection)} step="0.01" value={Number(start.toFixed(3))} onChange={event => updateSelection(clamp(event.target.valueAsNumber, 0, end - minSelection), end)} disabled={saving} /><span>s</span></label>
            <span className="canvas-audio-editor__time-separator">—</span>
            <label><span>结束</span><input type="number" aria-label="结束时间（秒）" min={start + minSelection} max={duration} step="0.01" value={Number(end.toFixed(3))} onChange={event => updateSelection(start, event.target.valueAsNumber)} disabled={saving} /><span>s</span></label>
            <button type="button" className="canvas-audio-editor__reset" onClick={() => updateSelection(0, duration)} disabled={saving}><RotateCcw size={12} />重置</button>
          </div>
        </>
      ) : (
        <div className="canvas-audio-editor__speed-body">
          <div className="canvas-audio-editor__speed-value"><strong>{Number(speed.toFixed(2))}<small>×</small></strong><span>播放速度</span></div>
          <div className="canvas-audio-editor__presets" role="group" aria-label="常用速度">{speedPresets.map(preset => <button type="button" key={preset} aria-pressed={Math.abs(speed - preset) < 0.001} onClick={() => updateSpeed(preset)} disabled={saving}>{preset}×</button>)}</div>
          <input className="canvas-audio-editor__speed-slider" type="range" aria-label="播放速度" aria-valuetext={`${Number(speed.toFixed(2))}倍速`} min="0.5" max="2" step="0.05" value={speed} onChange={event => updateSpeed(event.target.valueAsNumber)} disabled={saving} />
          <div className="canvas-audio-editor__speed-scale"><span>0.5× 慢放</span><span>2× 快放</span></div>
          <div className="canvas-audio-editor__duration"><span>原时长 <b>{timeLabel(duration)}</b></span><span aria-hidden="true">→</span><span>变速后 <b aria-label="变速后时长">{timeLabel(resultDuration)}</b></span></div>
          <p className="canvas-audio-editor__pitch-note">音调随速度变化</p>
        </div>
      )}

      {error && <p className="canvas-audio-editor__error" role="alert">{error}</p>}
      <footer className="canvas-audio-editor__footer">
        <button type="button" className={`canvas-audio-editor__preview${playing ? " canvas-audio-editor__preview--active" : ""}`} aria-label={playing ? "暂停试听" : isTrim ? "试听选区" : "试听变速"} onClick={() => void togglePreview()} disabled={!loaded || saving}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}<span>{playing ? "暂停" : "试听"}</span></button>
        <span className="canvas-audio-editor__timing">{timeLabel(Math.max(0, currentTime - start) / speed)}<span> / {timeLabel(resultDuration)}</span></span>
        <button type="button" className="canvas-audio-editor__cancel" onClick={cancelEditing} disabled={saving}>取消</button>
        <button type="button" className="canvas-audio-editor__confirm" aria-label={saving ? "正在保存…" : isTrim ? "确认截取" : "确认变速"} disabled={!loaded || saving} onClick={() => void save()}>{saving ? <LoaderCircle className="canvas-audio-editor__spinner" size={14} /> : <Check size={14} />}{saving ? "正在保存…" : "确认"}</button>
      </footer>
    </section>
  );
}

export function CanvasAudioEditor(props: CanvasAudioEditorProps) {
  return <CanvasAudioEditorSession key={`${props.mode}:${props.audioUrl}`} {...props} />;
}
