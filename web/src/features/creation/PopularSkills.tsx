import { useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Flame, Sparkles } from "lucide-react"
import type { Skill } from "../../studio/common"
import "./popular-skills.css"

// Personal workspaces have no remote featured list. Keep a stable shelf and
// resolve each entry against the installed catalog so removed skills never appear.
export const homeSkillIds = [
  "ads_ugc",
  "creative_strategy",
  "viral_remake_ugc",
  "image_storyboard_comic",
  "image_hero",
  "skill_134425c16f37",
  "short_drama_commerce",
  "fashion_tryon_video",
  "alien_duo_director",
  "drama_subject_reference_board",
  "skill_b631f66e5f92",
  "skill_ad33d6f2c5e7",
] as const
const galleryCovers: Readonly<Record<string, string>> = {
  commerce: "comic-styles/live_action_pro",
  remake: "comic-styles/urban_3d_chase",
  drama: "comic-styles/guofeng_2d_anime",
  image: "skill-categories/image",
  general: "skill-categories/general",
  creative: "skill-categories/creative",
  video: "skill-categories/video",
  quality: "skill-categories/quality",
}
const skillIllustrations: Readonly<Record<string, string>> = {
  creative_strategy: "skill-categories/commerce",
  image_storyboard_comic: "comic-styles/guofeng_3d_anime",
  skill_b631f66e5f92: "comic-styles/xianxia_live_pro",
  fashion_tryon_video: "comic-styles/western_realistic_pro",
  skill_ad33d6f2c5e7: "skill-categories/video",
  short_drama_commerce: "skill-categories/drama",
  alien_duo_director: "comic-styles/sci_fi_realistic",
  drama_subject_reference_board: "comic-styles/anime_guyan",
}

function SkillRail({ children, count, expand }: { children: ReactNode; count: number; expand: ReactNode }) {
  const rail = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<"start" | "middle" | "end" | "fit">("fit")
  useEffect(() => {
    const row = rail.current
    if (!row) return
    const measure = () => {
      const overflow = row.scrollWidth - row.clientWidth
      setPosition(
        overflow <= 1 ? "fit" : row.scrollLeft < 1 ? "start" : row.scrollLeft >= overflow - 1 ? "end" : "middle",
      )
    }
    measure()
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    observer?.observe(row)
    row.addEventListener("scroll", measure, { passive: true })
    return () => {
      observer?.disconnect()
      row.removeEventListener("scroll", measure)
    }
  }, [count])

  function page(direction: number) {
    const row = rail.current
    const first = row?.querySelector("button")
    if (!row || !first) return
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0
    const step = first.getBoundingClientRect().width + gap
    const visible = Math.max(1, Math.floor((row.clientWidth + gap + 1) / step))
    row.scrollBy({ left: direction * visible * step })
  }

  return (
    <>
      <div className="creation-popular-skills__heading">
        <h2>
          <Flame size={20} aria-hidden="true" />
          热门 Skill
        </h2>
        {position !== "fit" && (
          <div className="creation-skill-paging">
            <button
              type="button"
              aria-label="上一组热门技能"
              disabled={position === "start"}
              onClick={() => page(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button type="button" aria-label="下一组热门技能" disabled={position === "end"} onClick={() => page(1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        {expand}
      </div>
      <div ref={rail} className="creation-popular-skills__items">
        {children}
      </div>
    </>
  )
}

export function PopularSkills({
  catalog,
  failed,
  selectedId,
  disabled,
  onUse,
  onExpand,
}: {
  catalog: Skill[] | null
  failed: boolean
  selectedId?: string
  disabled: boolean
  onUse: (id: string) => void
  onExpand: () => void
}) {
  const items = homeSkillIds.flatMap((id) => {
    const skill = catalog?.find((item) => item.id === id)
    return skill?.execution.kind === "builtin" ? [skill] : []
  })
  if (!catalog && !failed) return <div aria-hidden="true" className="home-shelf-loading" />
  if (!items.length)
    return (
      <div className="creation-featured-status">
        <button onClick={onExpand}>打开 Skill 库</button>
      </div>
    )
  return (
    <section className="creation-popular-skills creation-popular-skills--gallery" aria-label="热门 Skill">
      <SkillRail
        count={items.length}
        expand={
          <button type="button" disabled={disabled} onClick={onExpand}>
            全部 Skill <ArrowRight size={15} aria-hidden="true" />
          </button>
        }
      >
        {items.map((skill) => {
          const cover = skillIllustrations[skill.id] ?? galleryCovers[skill.categoryId]
          const selected = selectedId === skill.id
          return (
            <button
              key={skill.id}
              type="button"
              className="creation-popular-skill"
              aria-label={"使用" + skill.title}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onUse(skill.id)}
              title={skill.description}
            >
              <span className="creation-popular-skill__cover" aria-hidden="true">
                {cover ? (
                  <img src={"/images/" + cover + ".webp"} alt="" loading="lazy" decoding="async" />
                ) : (
                  <Sparkles size={24} />
                )}
              </span>
              <span className="creation-popular-skill__mark" aria-hidden="true">
                {selected ? <Check size={16} /> : <ArrowUpRight size={16} />}
              </span>
              <span>{skill.title}</span>
            </button>
          )
        })}
      </SkillRail>
    </section>
  )
}
