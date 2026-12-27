import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import type { NovelComicScope, NovelComicSourcePreview, NovelComicTarget } from "./novel-comic-project-client";
import "./novel-comic-scope.css";

export function NovelComicProjectScopeDialog({ preview, onCancel, onConfirm, disabled=false, error="" }: {
  disabled?: boolean; error?: string; preview: NovelComicSourcePreview; onCancel: () => void; onConfirm: (scope: NovelComicScope, target?: NovelComicTarget) => void;
}) {
  const titleId = useId(), root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [targetId, setTargetId] = useState(preview.targets?.length === 1 ? preview.targets[0].documentId : "");
  const target = preview.targets?.find(item => item.documentId === targetId);
  const [range, setRange] = useState({ start: preview.chapters[0]?.chapterIndex ?? 1, end: preview.chapters.at(-1)?.chapterIndex ?? 1 });
  const imported = (chapterIndex: number) => target?.chapters.find(chapter => chapter.chapterIndex === chapterIndex);
  const eligible = preview.chapters.filter(chapter => !chapter.hasPendingEdit && chapter.characterCount >= 20 && !imported(chapter.chapterIndex));
  const chosen = eligible.filter(chapter => selected.includes(chapter.chapterIndex));
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const submit = () => !disabled && onConfirm({ version: 1, expectedDocumentStateVersion: preview.documentStateVersion,
    chapters: chosen.map(({ chapterIndex, proseConfirmationId, artifactId, artifactRevisionId }) => ({ chapterIndex, proseConfirmationId, artifactId, artifactRevisionId })) },
    target ? { documentId: target.documentId, expectedDocumentStateVersion: target.documentStateVersion } : undefined);
  return createPortal(<div className="novel-comic-scope-backdrop" onClick={onCancel}>
    <div ref={root} className="novel-comic-scope-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); onCancel(); }
        if (event.key !== "Tab") return;
        const controls = root.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)");
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <header><div><h2 id={titleId}>选择改编范围</h2><p>{preview.title} · 选择已确认正文和目标漫剧。</p></div><button type="button" onClick={onCancel} aria-label="关闭范围选择">×</button></header>
      <div className="novel-comic-scope-target"><div className="novel-comic-scope-target-control"><span>改编到</span>
        <Select value={targetId || "new"} onValueChange={value => { setTargetId(value === "new" ? "" : value); setSelected([]); }}>
          <SelectTrigger aria-label="改编到" title={target ? `${target.title} · 已有 ${target.chapters.length} 章来源` : "新建独立漫剧"}>
            <SelectValue>{target ? `${target.title} · 已有 ${target.chapters.length} 章来源` : "新建独立漫剧"}</SelectValue>
          </SelectTrigger>
          <SelectContent ariaLabel="改编到" className="novel-comic-scope-target-menu">
            <SelectItem value="new">新建独立漫剧</SelectItem>{preview.targets?.map(item => <SelectItem key={item.documentId} value={item.documentId}>
              {item.title} · 已有 {item.chapters.length} 章来源
            </SelectItem>)}
          </SelectContent>
        </Select>
      </div><p>{target ? "加入的章节可用于后续建集，已有剧集和画布会保留。" : "所选正文将保存到新的漫剧项目。"}</p></div>
      <div className="novel-comic-scope-range"><label>起始章<input type="number" min={1} max={200} value={range.start} onChange={event => setRange({ ...range, start: Number(event.target.value) })} /></label>
        <label>结束章<input type="number" min={range.start} max={200} value={range.end} onChange={event => setRange({ ...range, end: Number(event.target.value) })} /></label>
        <button type="button" disabled={range.end < range.start || !Number.isInteger(range.start) || !Number.isInteger(range.end)} onClick={() =>
          setSelected(eligible.filter(chapter => chapter.chapterIndex >= range.start && chapter.chapterIndex <= range.end).map(chapter => chapter.chapterIndex))}>选中范围</button>
        <button type="button" onClick={() => setSelected([])}>清空</button></div>
      <div className="novel-comic-scope-chapters">{preview.chapters.length ? preview.chapters.map(chapter => <label key={chapter.proseConfirmationId}>
        <input type="checkbox" disabled={chapter.hasPendingEdit || chapter.characterCount < 20 || Boolean(imported(chapter.chapterIndex))} checked={chosen.some(row => row.chapterIndex === chapter.chapterIndex)} onChange={event =>
          setSelected(event.target.checked ? [...selected, chapter.chapterIndex] : selected.filter(index => index !== chapter.chapterIndex))} />
        <span><strong>第{chapter.chapterIndex}章 · {chapter.title}</strong><small>{chapter.characterCount.toLocaleString()} 字 · {imported(chapter.chapterIndex) ?
          imported(chapter.chapterIndex)?.proseConfirmationId === chapter.proseConfirmationId ? "已加入此漫剧" : "此漫剧已保留本章的早期版本，请在漫剧中核对来源变更" :
          chapter.hasPendingEdit ? "有未确认编辑，先确认正文再选择" : chapter.characterCount < 20 ? "正文不足20字，请补全并确认" : `已确认 v${chapter.revisionNumber}`}</small></span>
      </label>) : <p>暂无可选择的已确认正文，请先回到小说确认章节。</p>}</div>
      {error && <p role="alert" className="st-error">{error}</p>}
      <footer><p>{chosen.length ? `已选 ${chosen.length} 章：${chosen.map(chapter => chapter.chapterIndex).join("、")}` : "请勾选章节，或选择起止范围。"}</p>
        <button type="button" onClick={onCancel}>取消</button><button type="button" className="novel-comic-scope-submit" disabled={disabled || !chosen.length} onClick={submit}>{target ? "追加到所选漫剧" : "用所选版本创建漫剧"}</button></footer>
    </div>
  </div>, document.body);
}
