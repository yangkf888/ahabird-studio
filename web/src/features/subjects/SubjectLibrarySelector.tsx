import { useLayoutEffect, useRef, useState } from "react";
import { Box, Loader2, Search } from "lucide-react";
import { SubjectLibraryMedia, type SubjectPreviewResolver } from "./SubjectLibraryMedia";
import { useSubjectLibrary } from "./useSubjectLibrary";
import { SUBJECT_CATEGORIES, isSubjectAssetEligible, type SubjectCategory, type SubjectLibraryItem } from "./subject-library-client";
import type { UploadAssetKind } from "../../lib/uploadLimits";
import "./subject-library-selector.css";

export type SubjectLibrarySelection = {
  id: string;
  assetId: string;
  type: UploadAssetKind;
  url: string;
  title: string;
  source: "imported-subject";
};

export function buildSubjectLibrarySelection(item: SubjectLibraryItem): SubjectLibrarySelection | null {
  const assetId = String(item.assetId || "").trim();
  const url = String(item.previewUrl || "").trim();
  if (!item.mediaKind || !url || !isSubjectAssetEligible({ assetId, name: item.name, mediaKind: item.mediaKind })) return null;
  return { id: assetId, assetId, type: item.mediaKind, url, title: item.name, source: "imported-subject" };
}

function SubjectChoice({ item, onSelect, resolvePreview, scopeKey }: {
  item: SubjectLibraryItem;
  onSelect: (asset: SubjectLibrarySelection) => void;
  resolvePreview: SubjectPreviewResolver;
  scopeKey: string;
}) {
  const identity = JSON.stringify([scopeKey, item.source, item.id, item.assetId]);
  const activeIdentity = useRef<string | null>(identity);
  useLayoutEffect(() => {
    activeIdentity.current = identity;
    return () => { activeIdentity.current = null; };
  }, [identity]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const eligible = Boolean(item.assetId && item.mediaKind && isSubjectAssetEligible({
    assetId: item.assetId, name: item.name, mediaKind: item.mediaKind
  }));
  const category = SUBJECT_CATEGORIES.find(value => value.id === item.category);
  const choose = async () => {
    if (!eligible || pending) return;
    setPending(true); setError("");
    try {
      const resolved = await resolvePreview(item);
      if (activeIdentity.current !== identity) return;
      const selection = buildSubjectLibrarySelection(resolved);
      if (selection) onSelect(selection);
      else setError("当前主体不可用");
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError")) setError("主体读取失败，请重试");
    } finally { setPending(false); }
  };
  return <button type="button" className="subject-selector-choice" disabled={!eligible || pending}
    aria-label={`插入主体 ${item.name}`} title={error || item.name} onClick={() => { void choose(); }}>
    <SubjectLibraryMedia item={item} resolvePreview={resolvePreview} scopeKey={scopeKey} className="subject-selector-media" />
    <span className="subject-selector-caption"><strong>{item.name}</strong><span>{error || (pending ? "正在读取…" : category?.label)}</span></span>
  </button>;
}

export function SubjectLibrarySelector({ onSelect, allowedTypes = ["image", "video", "audio"] }: {
  onSelect: (asset: SubjectLibrarySelection) => void;
  allowedTypes?: readonly UploadAssetKind[];
}) {
  const [category, setCategory] = useState<SubjectCategory | "all">("all");
  const [search, setSearch] = useState("");
  const library = useSubjectLibrary({ category, search });
  const items = library.items.filter(item => item.mediaKind && allowedTypes.includes(item.mediaKind));
  const select = (selection: SubjectLibrarySelection) => {
    if (library.canView && allowedTypes.includes(selection.type) && library.items.some(item =>
      item.assetId === selection.assetId && item.mediaKind === selection.type)) onSelect(selection);
  };
  return <div className="subject-selector">
    <div className="subject-selector-toolbar">
      <div className="subject-selector-categories" role="group" aria-label={"主体分类"}>
        <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>{"全部"}</button>
        {SUBJECT_CATEGORIES.map(value => <button type="button" key={value.id} aria-pressed={category === value.id}
          onClick={() => setCategory(value.id)}>{value.label}</button>)}
      </div>
      <label className="subject-selector-search"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label={"搜索主体"} placeholder={"搜索主体"}
          value={search} onChange={event => setSearch(event.target.value)} />
      </label>
    </div>
    {!library.canView ? <div className="subject-selector-state" role="status">{"当前空间没有查看主体的权限"}</div>
      : library.error ? <div className="subject-selector-state" role="alert">{library.error}<button type="button" onClick={() => void library.refresh()}>{"重试"}</button></div>
        : <div className="subject-selector-results" aria-busy={library.loading}>
          {library.loading ? <div className="subject-selector-state" role="status"><Loader2 size={24} className="animate-spin" />{"正在读取主体…"}</div>
            : items.length ? <div className="subject-selector-grid">{items.map(item => <SubjectChoice key={`${item.source}:${item.id}`}
              item={item} resolvePreview={library.resolvePreview} scopeKey={library.previewScopeKey} onSelect={select} />)}</div>
              : <div className="subject-selector-state"><Box size={34} strokeWidth={1.1} />{library.hasMore
                ? "当前页没有匹配的主体"
                : search.trim() ? "没有找到相关主体" : "暂无可用主体"}</div>}
          {library.hasMore && !library.loading ? <button type="button" className="subject-selector-more" disabled={library.loadingMore}
            onClick={() => void library.loadMore()}>{library.loadingMore ? "正在加载…" : "加载更多"}</button> : null}
        </div>}
  </div>;
}
