import { useDeferredValue, useId, useMemo, useState } from "react"
import { ChevronDown, ChevronUp, FileText, Plus } from "lucide-react"
import { ChoiceSelect } from "../components/ui/choice-select"
import { DocumentMarkdown } from "./DocumentMarkdown"
import { formatTime, Notice, useRead } from "./common"
import type { Work, Article, Revision } from "./Project"

type DirectoryProps = {
  work: Work
  count: number
  chapter: number
  disabled: boolean
  step: number
  select: (index: number, chapter: number) => void
  create: () => void
}
export function NovelDirectory({ work, count, chapter, disabled, step, select, create }: DirectoryProps) {
  const [filter, filterBy] = useState("all")
  const [query, search] = useState("")
  const term = useDeferredValue(query.trim().toLocaleLowerCase())
  const [expanded, expand] = useState(false)
  const [range, setRange] = useState<number>()
  const rangeStart = range ?? Math.floor((chapter - 1) / 20) * 20 + 1
  const directory = useId()
  const rows = useMemo(() => {
    const byChapter = new Map<number, Revision[]>()
    for (const v of work.revisions) {
      if (!v.chapter) continue
      if (!byChapter.has(v.chapter)) byChapter.set(v.chapter, [])
      byChapter.get(v.chapter)!.push(v)
    }
    return Array.from({ length: count }, (_, i) => {
      const n = i + 1
      const versions = byChapter.get(n) ?? []
      const manuscript =
        versions.find((r) => r.adopted && r.stage === "revision") ??
        versions.find((r) => r.adopted && r.stage === "draft")
      const outline = versions.find((r) => r.adopted && r.stage === "outline")
      const pending = versions.some(
        (r, i) => !r.adopted && versions.findIndex((v) => v.stage === r.stage) === i,
      )
      const display = [manuscript?.title, outline?.title]
        .map((title) => title?.replace(/^第\s*\d+\s*章\s*[·：:]\s*/u, ""))
        .find((title) => title && !["章节正文", "修订稿", "分章细纲"].includes(title))
      const titleText = display
        ? display
        : manuscript
          ? "已保存正文"
          : outline
            ? "已规划"
            : versions.length
              ? "创作中"
              : "尚未规划"
      return {
        n,
        display: titleText,
        written: !!manuscript,
        revised: manuscript?.stage === "revision",
        planned: !!outline,
        pending,
      }
    })
  }, [work.revisions, count])
  const written = rows.filter((r) => r.written).length
  const useChapter = (n: number) => {
    setRange(undefined)
    expand(false)
    const chosen = rows[n - 1]
    const reading = chosen.revised ? 7 : chosen.written || step === 5 || step === 7 ? 5 : 3
    select(step >= 3 && step !== 5 && step !== 7 && n !== chapter ? step : reading, n)
  }
  const matching = rows.filter(
    (row) =>
      (filter === "all" ||
        (filter === "written" && row.written) ||
        (filter === "unwritten" && !row.written) ||
        (filter === "attention" && row.pending)) &&
      (!term || (String(row.n) + " " + row.display).toLocaleLowerCase().includes(term)),
  )
  const visible = term || filter !== "all" ? matching : matching.slice(rangeStart - 1, rangeStart + 19)
  return (
    <aside className={expanded ? "is-directory-expanded" : ""}>
      <div className="novel-chapter-directory-heading">
        <h2>章节目录</h2>
        <span aria-label={"已有正文 " + written + " 章，共 " + count + " 章"}>
          {written}/{count}
        </span>
        <button
          className="novel-directory-toggle"
          aria-controls={directory}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {expanded ? "收起章节目录" : "展开章节目录"}
        </button>
        <button
          className="local-add-entry"
          aria-label="新增一章"
          title="新增一章"
          disabled={disabled || count >= 10000}
          onClick={() => {
            search("")
            filterBy("all")
            setRange(undefined)
            expand(false)
            create()
          }}
        >
          <Plus size={16} />
        </button>
      </div>
      {count > 1 && (
        <div
          className="novel-book-progress"
          role="progressbar"
          aria-label="正文完成进度"
          aria-valuemin={0}
          aria-valuemax={count}
          aria-valuenow={written}
        >
          <span style={{ width: (written / count) * 100 + "%" }} />
        </div>
      )}
      {count > 1 && (
        <>
          <div className="novel-directory-filters" role="group" aria-label="按章节状态筛选">
            {[
              ["all", "全部"],
              ["written", "有正文"],
              ["unwritten", "待写"],
              ["attention", "待核对"],
            ].map(([value, label]) => (
              <button aria-pressed={filter === value} key={value} onClick={() => filterBy(value)}>
                {label}
              </button>
            ))}
          </div>
          <div className="novel-chapter-workspace__filters">
            <label>
              <span>搜索章节</span>
              <input
                type="search"
                aria-label="搜索章节"
                placeholder="章节号或标题"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {count > 20 && (
              <label>
                章节范围
                <ChoiceSelect
                  label="章节范围"
                  value={rangeStart}
                  onChange={(v) => setRange(Number(v))}
                  disabled={!!term || filter !== "all"}
                  options={Array.from({ length: Math.ceil(count / 20) }, (_, i) => ({
                    label: "第 " + (i * 20 + 1) + "–" + Math.min(count, (i + 1) * 20) + " 章",
                    value: i * 20 + 1,
                  }))}
                />
              </label>
            )}
          </div>
        </>
      )}
      <nav id={directory} aria-label="章节目录">
        {visible.map((row) => (
          <button
            type="button"
            key={row.n}
            aria-current={chapter === row.n ? "page" : undefined}
            disabled={disabled}
            onClick={() => useChapter(row.n)}
          >
            <strong>
              第 {row.n} 章 · {row.display}
            </strong>
            <small
              data-chapter-status={
                row.pending ? "attention" : row.written ? "written" : row.planned ? "planned" : "pending"
              }
            >
              {row.pending ? "有待核对修改" : row.written ? "已有正文" : row.planned ? "细纲完成" : "待规划"}
              {chapter === row.n ? " · 当前进度" : ""}
            </small>
          </button>
        ))}
        {!visible.length && <p>没有匹配章节。</p>}
      </nav>
      <button
        className="local-brief"
        disabled={disabled}
        aria-pressed={step === 0}
        onClick={() => select(0, chapter)}
      >
        <FileText size={15} />
        创作简报
      </button>
    </aside>
  )
}

export function ComicDirectory({ work, chapter, count, step, select, create, disabled }: DirectoryProps) {
  const scripts = work.revisions
    .filter((r) => r.stage === "script" && r.adopted)
    .sort((a, b) => a.chapter - b.chapter)
  const sources = work.sources ?? []
  const titles = new Map(scripts.map((s) => [s.chapter, s.title]))
  return (
    <nav className="comic-project-directory" aria-label="漫剧项目目录">
      <section className="comic-project-directory__section">
        <h2 className="comic-project-directory__heading">
          剧集
          <button
            type="button"
            className="local-add-entry"
            aria-label="新增一集"
            title="新增一集"
            disabled={disabled || count >= 10000}
            onClick={create}
          >
            <Plus size={16} />
          </button>
        </h2>
        <ol className="comic-project-directory__list comic-project-directory__episode-list">
          {Array.from({ length: count }, (_, i) => {
            const n = i + 1
            const title = titles.get(n)?.replace(/^第\s*\d+\s*集\s*[·：:]\s*/, "")
            return (
              <li key={n}>
                <button
                  type="button"
                  disabled={disabled}
                  className={
                    "comic-project-directory__item" +
                    (n === chapter ? " comic-project-directory__item--active" : "")
                  }
                  aria-current={n === chapter ? "page" : undefined}
                  onClick={() => select(step, n)}
                >
                  <span className="comic-project-directory__index">第 {n} 集</span>
                  <span className="comic-project-directory__title">
                    {title && title !== "一提剧本"
                      ? title
                      : (sources.find((s) => s.episode === n)?.title ?? (n === 1 ? work.project.title : "新剧集"))}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>
      <section className="comic-project-directory__section">
        <h2 className="comic-project-directory__heading">项目文稿</h2>
        <section className="comic-project-directory__group" aria-label="漫剧文稿">
          <h3 className="comic-project-directory__group-heading">漫剧文稿</h3>
          {scripts.length ? (
            <ul className="comic-project-directory__list comic-project-directory__artifact-list">
              {scripts.map((r) => (
                <li key={r.id}>
                  <button
                    className={
                      "comic-project-directory__item" +
                      (r.chapter === chapter && step === 1 ? " comic-project-directory__item--active" : "")
                    }
                    disabled={disabled}
                    onClick={() => select(1, r.chapter)}
                  >
                    <span className="comic-project-directory__kind">剧本</span>
                    <span className="comic-project-directory__title">{r.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="comic-project-directory__state">漫剧剧本采用后会显示在这里。</p>
          )}
        </section>
        {!!sources.length && (
          <section className="comic-project-directory__group" aria-label="小说来源">
            <h3 className="comic-project-directory__group-heading">小说来源</h3>
            <ul className="comic-project-directory__list">
              {sources.map((s) => (
                <li key={s.episode}>
                  <button
                    className="comic-project-directory__item"
                    disabled={disabled}
                    onClick={() => select(0, s.episode)}
                  >
                    <span className="comic-project-directory__kind">原文</span>
                    <span className="comic-project-directory__title">
                      第 {s.episode} 集 · {s.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </nav>
  )
}

function CanonText({ documentId, item }: { documentId: string; item: Revision }) {
  const { value, error } = useRead<Article>("/work/" + documentId + "/" + item.id)
  return error ? (
    <Notice text={error} />
  ) : value ? (
    <DocumentMarkdown text={value.body} links={false} className="agent-narrative-document" headingOffset={2} />
  ) : (
    <p>正在读取…</p>
  )
}
export function ComicCanon({
  work,
  chapter,
  select,
}: {
  work: Work
  chapter: number
  select: (step: number, n: number) => void
}) {
  const byStage = ["source", "script", "subjects", "shots", "memory"]
  const available = work.revisions
    .filter((r) => r.adopted && byStage.indexOf(r.stage) > 0)
    .sort((a, b) => a.chapter - b.chapter || byStage.indexOf(a.stage) - byStage.indexOf(b.stage))
  const [reading, read] = useState<string>()
  return (
    <section className="comic-reference-panel" aria-label="剧集圣经">
      <h2>剧集圣经</h2>
      <p className="comic-reference-muted">
        汇集已采用的剧本、主体、分镜和承接记忆，便于核对人物、场景和剧情承接。
      </p>
      {!available.length && <p className="comic-reference-muted">采用第一版剧本后，相关文稿会出现在这里。</p>}
      <div className="comic-bible-timeline">
        <ol>
          {available.map((item) => (
            <li key={item.id}>
              <div className="st-row st-spread">
                <strong>
                  {!/^第\s*\d+\s*集/.test(item.title) && "第 " + item.chapter + " 集 · "}
                  {item.title}
                  {chapter === item.chapter ? " · 当前集" : ""}
                </strong>
                <small>{formatTime(item.created)}</small>
              </div>
              <div className="st-row">
                <button
                  className="st-link"
                  aria-expanded={reading === item.id}
                  onClick={() => read(reading === item.id ? undefined : item.id)}
                >
                  {reading === item.id ? "收起" : "查看全文"}
                </button>
                <button className="st-link" onClick={() => select(byStage.indexOf(item.stage), item.chapter)}>
                  打开文稿
                </button>
              </div>
              {reading === item.id && <CanonText documentId={work.project.id} item={item} />}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
