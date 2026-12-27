import { useState } from "react"

const subjectTypeLabels = { character: "角色", scene: "场景", prop: "道具" } as const
type Category = keyof typeof subjectTypeLabels
export type ComicCard = {
  type: Category | "shot"
  name: string
  description: string
  prompt: string
  duration?: number
  number?: number
  narration?: string
  subjects?: string[]
}

export function ComicCards({
  cards,
  adopted,
  refresh,
  stage,
}: {
  cards: ComicCard[]
  adopted: boolean
  refresh: () => void
  stage: string
}) {
  const [filter, select] = useState<Category | "all">("all")
  const subjects = stage === "subjects"
  const list = filter === "all" ? cards : cards.filter((c) => c.type === filter)
  return (
    <section
      className="narrative-episode-canon narrative-episode-canon--comic"
      aria-label={subjects ? "本集主体与场景" : "本集分镜"}
    >
      <div className="comic-canon-toolbar">
        <strong>
          {cards.length} {subjects ? "个主体" : "个镜头"}
        </strong>
        <div className="comic-canon-toolbar-actions">
          {subjects && (
            <div className="comic-canon-filters" role="group" aria-label="按主体类型筛选">
              {(["all", "character", "scene", "prop"] as const).map((type) => {
                const label = type === "all" ? "全部" : subjectTypeLabels[type]
                const count = type === "all" ? cards.length : cards.filter((c) => c.type === type).length
                return (
                  <button
                    key={type}
                    type="button"
                    aria-label={label + " " + count}
                    aria-pressed={filter === type}
                    onClick={() => select(type)}
                  >
                    {label}
                    <span>{count}</span>
                  </button>
                )
              })}
            </div>
          )}
          <button type="button" className="comic-canon-refresh" onClick={refresh}>
            刷新成果
          </button>
        </div>
      </div>
      <div className="narrative-episode-canon-list">
        {list.length === 0 && <p className="comic-canon-empty">此类型暂无主体</p>}
        {list.map((item, i) => (
          <article
            className="narrative-episode-canon-card narrative-episode-canon-card--comic"
            key={item.type + i + item.name}
          >
            <header>
              {item.type === "shot" ? (
                <span className="comic-shot-index">{String(item.number ?? i + 1).padStart(2, "0")}</span>
              ) : (
                <span className="comic-canon-type">{subjectTypeLabels[item.type]}</span>
              )}
              <strong>{item.name}</strong>
              <span className="comic-canon-status">
                {item.type === "shot" && item.duration
                  ? item.duration + " 秒"
                  : adopted
                    ? "已采用"
                    : "待采用"}
              </span>
            </header>
            {item.description && <p className="project-storyboard-prose">{item.description}</p>}
            {item.narration && <p className="project-storyboard-prose">旁白／对白　{item.narration}</p>}
            {item.subjects?.length ? (
              <p className="comic-canon-bindings">关联主体　{item.subjects.join("、")}</p>
            ) : null}
            {item.prompt && (
              <details className="comic-canon-prompt">
                <summary>查看提示词</summary>
                <section aria-label={item.name + "提示词"}>
                  <p className="project-storyboard-prose">{item.prompt}</p>
                </section>
              </details>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
