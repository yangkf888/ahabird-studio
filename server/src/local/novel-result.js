import { renderNovelBibleMarkdown } from "../modules/narrative/novel-bible-document.js"
import {
  readNovelOutlineBatch,
  renderNovelOutlineBatch,
  renderNovelMacroOutline,
} from "../modules/narrative/novel-outline-document.js"
import { renderNovelChapterProduction } from "../modules/narrative/novel-chapter-production-document.js"
import { readNovelChapterProseResult } from "../modules/narrative/novel-chapter-prose-result.js"
import {
  enforceNovelChapterReviewLength,
  normalizeNovelChapterReviewResult,
  renderNovelChapterReviewMarkdown,
} from "../modules/narrative/novel-chapter-review-result.js"
import { mergeNovelMemory, renderNovelMemory } from "../modules/narrative/novel-chapter-memory-ledger.js"
import { problem } from "./errors.js"
import { jsonrepair } from "jsonrepair"
import { writingContent } from "./writing-content.js"

// Local text adapters may already return a human-readable manuscript. When the
// model follows the structured methods, use the same validators and renderers.
export function novelResult(work, plan, response) {
  const raw = response.text?.trim()
  if (!raw) problem("模型未返回文稿，已保留上一步成果。", 502)
  if (!plan.novel) return { body: response.text }
  const { stage, chapter, documentId, novel } = plan
  const source = () => work.revision(documentId, novel.proseId)
  try {
    const { body, document: parsed } = writingContent(raw)
    if (body) {
      if (plan.guided && !["draft", "revision"].includes(stage))
        throw new TypeError("Missing structured result")
      return { body }
    }
    if (stage === "bible") return { body: renderNovelBibleMarkdown(parsed) }
    if (stage === "macro") return { body: renderNovelMacroOutline(parsed, novel.targetChapters) }
    if (stage === "outline") {
      const range = { targetChapters: novel.targetChapters, startChapter: chapter, endChapter: chapter }
      const {
        chapter_cards: [card],
      } = readNovelOutlineBatch(parsed, range)
      return {
        body: renderNovelOutlineBatch(parsed, range),
        title: "第 " + chapter + " 章 · " + Array.from(card.title).slice(0, 175).join(""),
      }
    }
    if (stage === "plan") return { body: renderNovelChapterProduction(parsed) }
    if (stage === "draft" || stage === "revision") return { body: readNovelChapterProseResult(parsed).text }
    if (stage === "review" || stage === "verification") {
      const report = normalizeNovelChapterReviewResult(parsed)
      const checked = novel.targetWordsPerChapter
        ? enforceNovelChapterReviewLength(report, {
            targetWordsPerChapter: novel.targetWordsPerChapter,
            sourceCharacters: Array.from(source().body).length,
          })
        : report
      const assessment = { critical: 0, warning: 0, suggestion: 0 }
      for (const issue of checked.issues) assessment[issue.severity]++
      return { body: renderNovelChapterReviewMarkdown(checked), writingData: { assessment } }
    }
    if (stage === "memory") {
      if (novel.legacyMemory) return { body: legacyText(parsed) }
      const prose = source()
      const previousSnapshot = novel.memoryId && work.writingData(documentId, novel.memoryId)?.snapshot
      const snapshot = mergeNovelMemory({
        chapterIndex: chapter,
        previousSnapshot: previousSnapshot ?? null,
        delta: parsed,
        evidenceSource: {
          documentId,
          chapterIndex: chapter,
          artifactId: prose.id,
          revisionId: prose.id,
          proseConfirmationId: prose.id,
          text: prose.body,
        },
      })
      return { body: renderNovelMemory(snapshot, { revisionNumber: 1 }), writingData: { snapshot } }
    }
  } catch {
    problem(
      "「" + plan.title + "」返回的结构或来源不符合要求。已保留之前的成果，请核对后再试。",
      502,
      "NOVEL_RESULT_INVALID",
    )
  }
  problem("无法识别本阶段的结果。", 502)
}

// Pre-workflow projects may have saved the transport JSON itself. Present a
// readable view on GET and export, leaving both the stored source and ID alone.
const legacyFields = {
  logline: "故事承诺",
  theme: "主题与情感落点",
  originality_design: "原创设计",
  distinctive_core: "独特之处",
  trope_rebuilds: "母题处理",
  identity_anchors: "辨识特征",
  similarity_red_flags: "相似性风险",
  style_convention: "风格约定",
  point_of_view: "叙事视角",
  tone: "基调",
  pacing: "节奏",
  dialogue: "对白",
  visual_language: "视觉语言",
  avoid: "避免事项",
  world: "世界观",
  era_and_scope: "时代与范围",
  core_rules: "核心规则",
  social_pressure: "外部压力",
  visual_motifs: "视觉母题",
  role: "身份",
  appearance_anchor: "外形特征",
  public_profile: "公开身份",
  hidden_profile: "隐秘经历",
  core_belief: "信念",
  want: "愿望",
  need: "需求",
  flaw: "缺点",
  voice: "说话方式",
  relationships: "关系",
  target: "对象",
  relation: "关系",
  tension: "矛盾",
  type: "类型",
  visual_anchor: "视觉特征",
  story_function: "故事作用",
  related_characters: "相关人物",
  locked_facts: "已确认事实",
  main_arc: "故事主线",
  core_conflict: "核心冲突",
  ending: "结局",
  phases: "故事阶段",
  chapter_range: "章节范围",
  chapter_cards: "章节卡",
  chapter_index: "章节",
  title: "标题",
  goal: "目标",
  turning_point: "转折",
  conflict: "冲突",
  events: "事件",
  characters: "人物",
  locations: "地点",
  state_change: "状态变化",
  hook: "悬念",
  chapter_goal: "本章目标",
  opening_entry: "开场",
  scenes: "场景",
  event_chain: "事件链",
  key_dialogues: "关键对白",
  protagonist_decision: "主角抉择",
  payoff_or_reversal: "兑现与反转",
  ending_state_change: "结尾变化",
  ending_hook: "结尾悬念",
  hard_constraints: "约束",
  summary: "摘要",
  issues: "问题",
  passed: "通过",
  adaptation_readiness: "改编准备",
  dimension: "维度",
  severity: "等级",
  location: "位置",
  description: "说明",
  suggestion: "修改建议",
  score: "评分",
  strengths: "优点",
  risks: "风险",
  version: "版本",
  brief_zh: "本章摘要",
  brief_evidence: "摘要依据",
  evidence: "依据",
  character_state_updates: "人物状态",
  relationship_state_updates: "人物关系",
  prop_state_updates: "道具状态",
  threads_opened: "新增线索",
  threads_resolved: "收束线索",
  handoff_zh: "下一章承接",
  suggestions_zh: "建议",
  key: "条目",
  value: "内容",
  quote: "原文",
  resolution: "结果",
  name: "名称",
  text: "正文",
  body: "正文",
  content: "内容",
  markdown: "文稿",
  script: "剧本",
  subjects: "主体",
  shots: "分镜",
}
function legacyText(value, depth = 0) {
  if (depth > 15) return ""
  if (Array.isArray(value))
    return value
      .map((item) => legacyText(item, depth + 1))
      .filter(Boolean)
      .map((s) => "- " + s)
      .join("\n")
  if (value && typeof value === "object")
    return Object.entries(value)
      .map(([key, v]) => {
        const label = Object.hasOwn(legacyFields, key) ? legacyFields[key] : key
        const content = legacyText(v, depth + 1)
        if (!content) return ""
        return depth === 0 ? "## " + label + "\n\n" + content : "**" + label + "**　" + content
      })
      .filter(Boolean)
      .join("\n\n")
  if (typeof value === "boolean") return value ? "是" : "否"
  return String(value ?? "")
}

export function readableArticle(work, id, article) {
  if (!article.origin.startsWith("agent") || article.stage.includes("-")) return article
  const raw = article.body.trim().replace(/^\x60{3}(?:json|markdown|md)?\s*|\s*\x60{3}$/giu, "")
  if (!raw.startsWith("{") && !raw.startsWith("[")) return article
  let parsed,
    incomplete = false
  try {
    parsed = JSON.parse(raw)
  } catch {
    // Reading a truncated *historical* response must never promote it to
    // a valid candidate. Keep only the text fields that actually arrived.
    try {
      parsed = JSON.parse(jsonrepair(raw))
      incomplete = true
    } catch {
      return { ...article, incomplete: true }
    }
  }
  if (!parsed || typeof parsed !== "object") return article
  let body
  if (!incomplete && work.project(id).projectType === "novel") {
    const rows = work.list(id)
    const source = (stage) => rows.find((r) => r.stage === stage && article.sources.includes(r.id))?.id
    const targets = work.novelInput(id, rows)
    try {
      body = novelResult(
        work,
        {
          documentId: id,
          stage: article.stage,
          chapter: article.chapter,
          novel: {
            ...targets,
            targetChapters: targets.targetChapters ?? Math.max(1, article.chapter),
            proseId: source("revision") ?? source("draft"),
            memoryId: source("memory"),
          },
        },
        { text: raw },
      ).body
    } catch {
      /* Preserve partial legacy documents without changing their adoption. */
    }
  }
  if (!body) {
    const keys = Object.keys(parsed)
    const single =
      keys.length === 1 &&
      ["text", "markdown", "body", "content", "scriptMarkdown", "subjectMarkdown", "shotMarkdown"].includes(
        keys[0],
      ) &&
      parsed[keys[0]]
    body = typeof single === "string" ? single : legacyText(parsed)
  }
  return body?.trim() ? { ...article, body, incomplete } : article
}
