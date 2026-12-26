import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Play, Search, Square, X } from "lucide-react";
import type { VoiceClone } from "./voice-clone-client";
import { getQwenVoice, getQwenVoiceCatalog, qwenVoiceLabel, QWEN_SPEECH_MODEL_31, type QwenSpeechModel } from "./qwen-voice-catalog";
import { getQwenDialectPresets, getQwenDialectPresetsForVoices, resolveQwenDialectPreset, withQwenDialectInstruction } from "./qwen-dialect-presets";
import "./speech-voice-picker.css";

type SpeechVoicePickerProps = {
  voices: readonly string[]; clones: readonly VoiceClone[]; value: string; onChange: (value: string) => void;
  instruction?: string; onInstructionChange?: (value: string) => void; model?: QwenSpeechModel;
};
export function SpeechVoicePicker(props: SpeechVoicePickerProps) {
  return <ModelSpeechVoicePicker key={props.model ?? QWEN_SPEECH_MODEL_31} {...props} />;
}
function ModelSpeechVoicePicker({ voices, clones, value, onChange, instruction = "", onInstructionChange, model = QWEN_SPEECH_MODEL_31 }: SpeechVoicePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [preview, setPreview] = useState<{ id: string; state: "loading" | "playing" } | null>(null);
  const [error, setError] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null), popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null), listRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<HTMLAudioElement | null>(null);
  const generationRef = useRef(0);
  const id = useId();
  const options = useMemo(() => [
    ...voices.map(id => {
      const voice = getQwenVoice(id, model);
      return { id, voiceId: id, preset: undefined, previewSource: voice?.previewSource ?? "official", name: voice?.name || id, category: voice?.category || "other",
        detail: voice ? [voice.gender && `${voice.gender}声`, voice.description || voice.scene].filter(Boolean).join(" · ") : "",
        search: voice ? [voice.name, voice.description, voice.scene, voice.language, voice.gender && `${voice.gender}声`, voice.id].join(" ") : id,
        previewUrl: voice?.previewUrl, previewLanguage: voice?.previewLanguage };
    }),
    ...(onInstructionChange ? getQwenDialectPresetsForVoices(voices, getQwenDialectPresets(model)) : []).map(preset => {
      const voice = getQwenVoice(preset.voiceId, model);
      const name = `${preset.label} · ${voice?.name || preset.voiceId}`;
      return { id: `dialect:${preset.id}`, voiceId: preset.voiceId, preset, name, category: "dialect", previewSource: preset.previewSource,
        detail: [voice?.gender && `${voice.gender}声`, "方言预设"].filter(Boolean).join(" · "),
        search: [name, preset.instruction, voice?.description, voice?.gender && `${voice.gender}声`, preset.voiceId].filter(Boolean).join(" "), previewUrl: preset.previewUrl, previewLanguage: preset.label };
    }),
    ...clones.filter(voice => model === QWEN_SPEECH_MODEL_31 && voice.targetModel === model && voice.status === "ready").map(voice => ({ id: voice.voiceRef, voiceId: voice.voiceRef, preset: undefined, previewSource: undefined, name: voice.name,
      category: "mine", detail: "我的音色", search: voice.name, previewUrl: undefined, previewLanguage: undefined }))
  ], [voices, clones, onInstructionChange, model]);
  const categories = [{ id: "all", label: "全部" }, { id: "dialect", label: "方言" }, ...getQwenVoiceCatalog(model).categories,
    { id: "other", label: "其他音色" }, { id: "mine", label: "我的音色" }].filter(group =>
    group.id === "all" || options.some(option => option.category === group.id));
  const selectedCategory = categories.some(group => group.id === category) ? category : "all";
  const matches = options.filter(option => (selectedCategory === "all" || selectedCategory === option.category)
    && query.trim().toLocaleLowerCase().split(/[\s/／]+/u).every(term => option.search.toLocaleLowerCase().includes(term)));
  const selectedPreset = onInstructionChange ? resolveQwenDialectPreset(value, instruction, model) : undefined;
  const selected = options.find(option => option.id === (selectedPreset ? `dialect:${selectedPreset.id}` : value));
  const label = selected?.category === "mine" || selected?.category === "dialect" ? selected.name : qwenVoiceLabel(value, model);
  const previewOption = options.find(option => option.id === preview?.id);
  const previewSource = previewOption?.preset ? previewOption.previewSource === "official" ? "官方 · 方言示范" : "本项目生成 · 方言示范"
    : `${previewOption?.previewSource === "generated" ? "本项目生成 · 音色示范" : "官方试听"}${previewOption?.previewLanguage ? ` · ${previewOption.previewLanguage}` : ""}`;
  const mixedPreviews = selectedCategory === "all" && options.some(option => option.category === "dialect");
  const dialectPreviewSources = new Set(matches.filter(option => option.preset).map(option => option.previewSource));
  const dialectPreviewLabel = dialectPreviewSources.size > 1 ? "方言示范 · 官方 / 本项目生成"
    : dialectPreviewSources.has("official") ? "官方 · 方言示范" : "本项目生成 · 方言示范";
  const dialectCount = new Set(matches.filter(option => option.preset).map(option => option.preset!.label)).size;
  const regularPreviewLabel = matches.some(option => option.previewSource === "generated") ? "本项目生成 · 音色示范" : "官方试听";
  const stop = useCallback(() => {
    generationRef.current += 1;
    const player = playerRef.current;
    playerRef.current = null;
    if (player) { player.onended = null; player.onerror = null; player.pause(); player.removeAttribute("src"); }
    setPreview(null);
  }, []);
  const close = useCallback((restoreFocus = true) => {
    stop(); setOpen(false); setError("");
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, [stop]);
  useEffect(() => () => {
    generationRef.current += 1;
    const player = playerRef.current;
    if (player) { player.onended = null; player.onerror = null; player.pause(); player.removeAttribute("src"); }
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popupRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open, close]);
  useLayoutEffect(() => {
    if (!open) return;
    searchRef.current?.focus({ preventScroll: true });
    let frame = 0;
    const place = () => {
      const anchor = triggerRef.current?.getBoundingClientRect(), popup = popupRef.current;
      if (anchor && popup) {
        const width = Math.min(500, window.innerWidth - 24);
        const above = anchor.top - 12, below = window.innerHeight - anchor.bottom - 12;
        const topSide = below < 420 && above > below;
        const height = Math.max(120, Math.min(420, (topSide ? above : below) - 8));
        Object.assign(popup.style, { width: `${width}px`, height: `${height}px`,
          left: `${Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12))}px`,
          top: `${Math.max(12, topSide ? anchor.top - height - 8 : anchor.bottom + 8)}px`, visibility: "visible" });
      }
      // Canvas panning/zooming changes the anchor without a resize event.
      frame = window.requestAnimationFrame(place);
    };
    place();
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const play = async (option: typeof options[number]) => {
    if (!option.previewUrl) return;
    if (preview?.id === option.id) { stop(); return; }
    stop(); setError("");
    const generation = generationRef.current;
    const player = new Audio();
    player.preload = "none";
    player.src = option.previewUrl;
    playerRef.current = player;
    setPreview({ id: option.id, state: "loading" });
    const fail = () => { if (generationRef.current === generation) { stop(); setError("试听暂时无法播放，请重试"); } };
    player.onerror = fail;
    player.onended = () => { if (generationRef.current === generation) stop(); };
    try {
      await player.play();
      if (generationRef.current === generation) setPreview({ id: option.id, state: "playing" });
    } catch { fail(); }
  };
  const resetList = () => { if (listRef.current) listRef.current.scrollTop = 0; stop(); setError(""); };

  return <>
    <button ref={triggerRef} type="button" className="speech-parameter-panel__select ui-select-trigger speech-voice-trigger"
      aria-label="音色" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
      onClick={() => { if (open) close(); else { setQuery(""); setOpen(true); } }}>
      <span>{label}</span><ChevronDown size={15} aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined }} />
    </button>
    {open && createPortal(<div id={id} ref={popupRef} className="speech-voice-picker" role="dialog" aria-label="选择音色"
      style={{ position: "fixed", zIndex: 530, visibility: "hidden" }}
      onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") { event.preventDefault(); close(); }
        else if (event.key === "Tab") {
          const controls = Array.from(popupRef.current?.querySelectorAll<HTMLElement>('input,button:not(:disabled)') || []);
          if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
          else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
        } else if (["ArrowDown", "ArrowUp"].includes(event.key) &&
          (event.target === searchRef.current || (event.target as HTMLElement).classList.contains("speech-voice-picker__choose"))) {
          event.preventDefault();
          const rows = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>(".speech-voice-picker__choose") || []);
          const current = rows.indexOf(document.activeElement as HTMLButtonElement);
          const target = rows[Math.max(0, Math.min(rows.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)))];
          target?.focus(); target?.scrollIntoView?.({ block: "nearest" });
        }
      }}>
      <div className="speech-voice-picker__search"><Search size={16} aria-hidden="true" />
        <input ref={searchRef} type="search" aria-label="搜索音色" placeholder="搜索名称、特点或场景" value={query}
          onChange={event => { setQuery(event.target.value); resetList(); }} />
        <button type="button" aria-label="关闭音色选择" onClick={() => close()}><X size={16} /></button>
      </div>
      <div className="speech-voice-picker__body">
        <nav className="speech-voice-picker__categories" aria-label="音色类型">{categories.map(group =>
          <button type="button" key={group.id} aria-pressed={selectedCategory === group.id} onClick={() => { setCategory(group.id); resetList(); }}>{group.label}</button>)}</nav>
        <div ref={listRef} className="speech-voice-picker__list" aria-label="音色列表">
          {matches.map(option => <div key={option.id} className="speech-voice-picker__row" data-selected={selected?.id === option.id}>
            <button type="button" className="speech-voice-picker__choose" aria-label={`选择${option.name}`} aria-pressed={selected?.id === option.id}
              title={[option.name, option.detail].filter(Boolean).join(" · ")} onClick={() => {
                onChange(option.voiceId);
                onInstructionChange?.(withQwenDialectInstruction(instruction, option.preset));
                close();
              }}>
              <span className="speech-voice-picker__check" aria-hidden="true">{selected?.id === option.id && <Check size={15} />}</span>
              <span className="speech-voice-picker__copy"><strong>{option.name}</strong><span>{option.detail}</span></span>
            </button>
            {document.documentElement.dataset.voicePreviews==="true" && option.previewUrl && <button type="button" className="speech-voice-picker__preview"
              title={option.previewLanguage ? `试听语言：${option.previewLanguage}` : undefined}
              aria-label={`${preview?.id === option.id ? "停止" : ""}${option.preset ? "方言示范" : "试听"}${option.name}`}
              aria-pressed={preview?.id === option.id} onClick={() => void play(option)}>
              {preview?.id === option.id ? preview.state === "loading" ? <LoaderCircle size={15} aria-hidden="true" /> : <Square size={12} fill="currentColor" aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            </button>}
          </div>)}
          {!matches.length && <p className="speech-voice-picker__empty">没有匹配的音色</p>}
        </div>
      </div>
      <div className="speech-voice-picker__footer"><span role="status">{error || (document.documentElement.dataset.voicePreviews!=="true"?"选择要使用的音色":preview ? `${previewSource} · ${preview.state === "loading" ? "正在加载" : "正在试听"} · ${previewOption?.name || ""}`
        : selectedCategory === "dialect" ? dialectPreviewLabel : mixedPreviews ? "音色试听 / 方言示范" : regularPreviewLabel)}</span><span>{selectedCategory === "dialect"
          ? dialectCount === matches.length ? `${dialectCount} 种方言` : `${dialectCount} 种方言 · ${matches.length} 个组合`
          : `${matches.length} ${mixedPreviews ? "项" : "个音色"}`}</span></div>
    </div>, document.body)}
  </>;
}
