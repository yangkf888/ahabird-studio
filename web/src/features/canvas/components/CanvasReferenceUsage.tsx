import { useEffect, useId, useRef, useState } from "react";
import { AudioLines, Image as ImageIcon, Video } from "lucide-react";
import "../styles/canvas-reference-usage.css";

type ReferenceKind = "image" | "video" | "audio";
export type CanvasReferenceUsageProps = {
  counts: Array<{ kind: ReferenceKind; count: number; limit: number }>;
  notice?: string | null;
};

const referenceKinds = {
  image: { label: "图片", unit: "张", Icon: ImageIcon },
  video: { label: "视频", unit: "个", Icon: Video },
  audio: { label: "音频", unit: "段", Icon: AudioLines }
};

export function CanvasReferenceUsage({ counts, notice }: CanvasReferenceUsageProps) {
  const tooltipId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const [activeKind, setActiveKind] = useState<ReferenceKind | null>(null);
  const [pinned, setPinned] = useState(false);
  const items = counts.filter(({ count, limit }) => limit > 0 || count > 0);
  const active = items.find(({ kind }) => kind === activeKind);

  useEffect(() => {
    if (!activeKind) return;
    const dismiss = () => { setActiveKind(null); setPinned(false); };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !groupRef.current?.contains(event.target)) dismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [activeKind]);

  if (!items.length) return null;
  const activeCopy = active ? referenceKinds[active.kind] : null;
  return <div ref={groupRef} className="canvas-reference-usage nodrag nopan" role="group" aria-label="参考素材数量"
    onMouseLeave={() => {
      if (!pinned && !groupRef.current?.contains(document.activeElement)) setActiveKind(null);
    }}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) { setActiveKind(null); setPinned(false); }
    }}>
    {items.map(({ kind, count, limit }) => {
      const { label, unit, Icon } = referenceKinds[kind];
      const state = count > limit ? "over" : count === limit ? "full" : count > 0 ? "used" : "empty";
      const status = state === "over" ? "，已超出上限" : state === "full" ? "，已达到上限" : "";
      return <button key={kind} type="button" className="canvas-reference-usage__item" data-state={state}
        aria-label={`${label}参考：已选 ${count} ${unit}，最多 ${limit} ${unit}${status}`}
        aria-describedby={activeKind === kind ? tooltipId : undefined}
        onPointerDown={event => event.stopPropagation()}
        onMouseEnter={() => { if (!pinned) setActiveKind(kind); }}
        onFocus={() => { setActiveKind(kind); setPinned(false); }}
        onClick={() => {
          const close = activeKind === kind && pinned;
          setActiveKind(close ? null : kind);
          setPinned(!close);
        }}>
        <Icon size={14} aria-hidden="true" />
        <span className="canvas-reference-usage__numbers" aria-hidden="true">
          <span className="canvas-reference-usage__count">{count}</span><span>/{limit}</span>
        </span>
      </button>;
    })}
    {active && activeCopy && <div id={tooltipId} role="tooltip" className="canvas-reference-usage__tooltip">
      <span>{activeCopy.label}参考：已选 {active.count} {activeCopy.unit}，最多 {active.limit} {activeCopy.unit}。</span>
      {active.count > active.limit ? <span className="canvas-reference-usage__error">
        {active.limit === 0 ? `当前模型不支持${activeCopy.label}参考，请移除已选素材。`
          : `超出 ${active.count - active.limit} ${activeCopy.unit}，请移除多余参考素材。`}
      </span> : active.count === active.limit ? <span>已达到该类参考素材上限。</span> : null}
      {notice && <span className="canvas-reference-usage__notice">{notice}</span>}
    </div>}
  </div>;
}
