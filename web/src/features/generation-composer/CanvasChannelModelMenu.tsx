import { modelDisplayTags } from "@ahabird/frontend-core/model-display-tags";
import { CanvasModelDescriptionTip } from "./CanvasModelDescriptionTip";
import { createCanvasTagColors } from "./canvas-model-tag-colors";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { Columns3, Layers3, Zap } from "lucide-react";
import type { ModelChannelSection } from "@ahabird/frontend-core/model-channel-groups";
import { ModelFamilyIcon, resolveModelFamilyIcon, splitModelChannel } from "../../components/ui/model-family-icon";
import { SelectContent, SelectItem } from "../../components/ui/select";
import type { GenerationComposerControl, GenerationComposerOption } from "./GenerationComposer";
import "./canvas-channel-model-menu.css";

type Option = GenerationComposerOption;
type Section = ModelChannelSection & { options: Option[] };
const compactQuery = "(max-width: 819px)";
const compact = () => typeof window.matchMedia === "function" && window.matchMedia(compactQuery).matches;
const observeCompact = (change: () => void) => {
  const media = window.matchMedia?.(compactQuery);
  media?.addEventListener("change", change);
  return () => media?.removeEventListener("change", change);
};
const normal = (s: string) => s.normalize("NFKC").toLocaleLowerCase().trim();
const fallback = ""; // Configured IDs are non-empty.
const span = (g: Section) => g.columns || Math.min(4, Math.max(1, Math.ceil(g.options.length / 6)));
const groupSections = (options: readonly Option[]): Section[] => {
  const grouped = new Map<string, Section>();
  for (const option of options) {
    const group = option.channelGroup;
    const id = group?.id ?? fallback;
    if (!grouped.has(id)) grouped.set(id, { ...(group ?? { id, name: "未分组", color: "#65707f", columns: 0, order: Infinity }), options: [] });
    grouped.get(id)!.options.push(option);
  }
  const only = grouped.get(fallback);
  if (grouped.size === 1 && only) return [{ ...only, name: "全部模型" }];
  return [...grouped.values()].sort((a, b) => a.order - b.order);
};
function bandText(hex: string) {
  const linear = (offset: number) => {
    const s = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  };
  return .2126 * linear(1) + .7152 * linear(3) + .0722 * linear(5) > .179 ? "#000" : "#fff";
}
function cardIdentity(option: Option) {
  const prefix = splitModelChannel(option.label);
  const model = prefix?.modelLabel ?? option.label;
  const channel = prefix?.code ?? "";
  const ending = /^(.+?)-(\d{3,4}[pP]?|[1248][kK])(?:-(\d+))?$/u.exec(model);
  let name = model, spec = "", routeSuffix = "";
  if (ending) {
    const [, stem, resolution, suffix] = ending;
    // Keep an explicitly named range intact, e.g. H3-1K-4K.
    if (/(?:^|[-/\s])(?:\d{3,4}p|[1248]k)$/iu.test(stem)) return { name: model, channel, spec: "" };
    const numeric = /^\d+$/.test(resolution);
    const normalized = numeric ? resolution + "p" : resolution.replace(/p/i, "p").replace(/k/i, "K");
    const supported = !numeric || [...(option.resolutionOptions || []), ...modelDisplayTags(option)].some(v => normal(v) === normalized);
    if (supported) {
      name = stem;
      spec = normalized;
      routeSuffix = suffix ? ` · ${resolution}-${suffix}` : "";
    }
  }
  if (prefix && /^[a-zA-Z0-9.-]+$/.test(name)) {
    const brand = resolveModelFamilyIcon({ label: name })?.title;
    name = name.split("-").map(word => brand && normal(word) === normal(brand)
      ? brand : word.replace(/^[a-z]/, letter => letter.toUpperCase())).join(" ");
  }
  return { name: name + routeSuffix, channel, spec };
}
export function CanvasChannelModelMenu({ control, selected }: { control: GenerationComposerControl; selected: Option | null }) {
  const narrow = useSyncExternalStore(observeCompact, compact, () => false);
  const groups = useMemo(() => groupSections(control.options), [control.options]);
  const colorForTag = useMemo(() => createCanvasTagColors(control.options.map(modelDisplayTags)), [control.options]);
  const [query, setQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<string | null>(selected ? selected.channelGroup?.id ?? fallback : groups[0]?.id ?? null);
  const tipId = useId();
  const [preview, setPreview] = useState<{ value: string; anchor: HTMLElement } | null>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keep = useCallback(() => { clearTimeout(tipTimer.current); }, []);
  const dismiss = useCallback(() => { keep(); setPreview(null); }, [keep]);
  useEffect(() => keep, [keep]);
  const leave = () => { keep(); tipTimer.current = setTimeout(dismiss, 140); };
  const inspect = (value: string, anchor: HTMLElement, hover = false) => {
    keep();
    if (hover && preview?.value !== value) {
      setPreview(null);
      tipTimer.current = setTimeout(() => setPreview({ value, anchor }), 250);
    } else setPreview({ value, anchor });
  };
  const terms = useMemo(() => normal(query).split(/\s+/).filter(Boolean), [query]);
  const chosen = narrow && !terms.length && activeGroup !== null && groups.some(g => g.id === activeGroup) ? activeGroup : null;
  const tracks = Math.max(1, Math.min(4, groups.reduce((total, group) => total + span(group), 0)));
  const matched = useMemo(() => groups.filter(group => chosen === null || group.id === chosen).map(group => ({
    group,
    items: group.options.filter(option => {
      if (!terms.length) return true;
      const text = normal([group.name, ...(group.tags || []), option.label, option.model, option.providerLabel, option.providerId,
        option.description, ...modelDisplayTags(option)].filter(Boolean).join(" "));
      return terms.every(term => text.includes(term));
    })
  })).filter(result => result.items.length), [groups, chosen, terms]);
  const count = matched.reduce((n, g) => n + g.items.length, 0);
  const filters = narrow && groups.length > 1 && !terms.length ? <div className="channel-tabs" data-select-filters role="group" aria-label="浏览渠道分组">
    <button type="button" aria-pressed={chosen === null} onClick={() => { setActiveGroup(null); dismiss(); }}>全部</button>
    {groups.map(g => <button type="button" key={g.id} aria-pressed={chosen === g.id} onClick={() => { setActiveGroup(g.id); dismiss(); }}>
      <i style={{ backgroundColor: g.color }} />{g.name} {g.options.length}</button>)}
  </div> : undefined;
  return <SelectContent portal maxHeight={760} ariaLabel={control.ariaLabel} className="ui-composer-menu channel-menu"
    search={{ value: query, onChange: v => { setQuery(v); dismiss(); }, ariaLabel: "搜索模型", placeholder: "搜索模型、分组或标签" }}
    panel={{ width: Math.max(495, tracks * 293 + 40), centerWithin: ".generation-composer-surface", filters,
      heading: <div className="channel-heading"><span className="channel-heading-icon"><Columns3 size={18}/></span><div>
        <strong>{control.channelBoard === "image" ? "选择图片模型" : "选择视频模型"}</strong><small>{count === control.options.length ? count : `${count} / ${control.options.length}`} 款模型</small></div></div>,
      footer: selected && <div className="channel-detail">
        <div className="channel-detail-heading"><ModelFamilyIcon item={selected} size={16} fallbackKind={control.channelBoard} />
          <span className="channel-detail-label">当前选择</span><strong>{selected.label}</strong>
          <span className="channel-detail-price">{selected.badgeText}</span></div>
        {selected.description && <p className="channel-detail-description">{selected.description}</p>}
      </div> }}>
    {count ? <div className="channel-board" style={{ "--board-tracks": tracks } as CSSProperties}>
      {matched.map(({ group, items }) => <div role="group" aria-label={group.name} key={group.id} className="channel-section"
        style={{ "--band": group.color, "--band-text": bandText(group.color), "--span": span(group),
          "--compact-span": Math.min(2, group.columns || Math.ceil(group.options.length / 4)) } as CSSProperties}>
        <div className="channel-band"><Layers3 size={16} aria-hidden/><div className="channel-band-labels"><strong>{group.name}</strong>
          {group.tags?.map(tag => <span className="channel-shared" key={tag}>{tag}</span>)}</div><small>{items.length} 款</small></div>
        <div className="channel-cards">{items.map(option => {
          const identity = cardIdentity(option);
          const tags = modelDisplayTags(option);
          return <div key={option.value} className="channel-card-wrap"
            onPointerEnter={e => { if (e.pointerType !== "touch") inspect(option.value, e.currentTarget, true); }}
            onPointerLeave={leave} onFocus={e => inspect(option.value, e.currentTarget)} onBlur={leave}>
          <SelectItem value={option.value} ariaLabel={[option.label, ...tags, option.badgeText, option.disabledReason].filter(Boolean).join(" · ")}
            ariaDescribedBy={preview?.value === option.value ? tipId : undefined} textValue={option.label} disabled={option.disabled} className="channel-card">
            <div className="channel-card-name">
              <ModelFamilyIcon item={option} size={16} fallbackKind={control.channelBoard} className="channel-model-icon" />
              {identity.channel && <span className="channel-route" title={identity.channel}>{identity.channel}</span>}
              <strong>{identity.name}</strong>
              {identity.spec && <span className="channel-resolution">{identity.spec}</span>}
            </div>
            <div className="channel-card-meta">
              <div className="channel-tags">{tags.map(tag => <span key={tag} className="channel-tag" data-tone={colorForTag(tag)}>
                {tag.startsWith("限时") && <Zap size={10} aria-hidden />}{tag}
              </span>)}</div>
            </div>
            {option.disabledReason && option.disabled && <small className="channel-reason">{option.disabledReason}</small>}
          </SelectItem>
          {preview?.value === option.value && <CanvasModelDescriptionTip id={tipId} anchor={preview.anchor} name={option.label} description={option.description}
            keep={keep} leave={leave} dismiss={dismiss} />}
        </div>; })}</div>
      </div>)}
    </div> : <div className="channel-empty" role="status">没有匹配的模型</div>}
  </SelectContent>;
}
