import { withoutDeclaredComicSourceData } from "../agents/comic-source-intake.js"

const invalid = () => Object.assign(new Error("本轮漫剧目标不正确或与当前要求冲突，请明确剧集范围和停止阶段。"), { code: "VALIDATION_ERROR" })
const exact = (value, fields) => value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype &&
  Reflect.ownKeys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key))
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max
const sourceIdentity = source => source.sourceKind === "novel_prose"
  ? `chapter:${source.chapterIndex}:${source.proseConfirmationId}:${source.artifactId}:${source.artifactRevisionId}`
  : `artifact:${source.artifactId}:${source.artifactRevisionId}:${source.rangeStart}:${source.rangeEnd}`

const readAdaptationSources = (value, maximum) => {
  if (!Array.isArray(value) || value.length < 1 || value.length > maximum) throw invalid()
  const sources = value.map(source => {
    if (exact(source, ["sourceKind", "chapterIndex", "proseConfirmationId", "artifactId", "artifactRevisionId"]) &&
      source.sourceKind === "novel_prose" && integer(source.chapterIndex, 1, 200) && uuid(source.proseConfirmationId) &&
      uuid(source.artifactId) && uuid(source.artifactRevisionId)) {
      return Object.freeze({ sourceKind: source.sourceKind, chapterIndex: source.chapterIndex, proseConfirmationId: source.proseConfirmationId,
        artifactId: source.artifactId, artifactRevisionId: source.artifactRevisionId })
    }
    if (exact(source, ["sourceKind", "artifactId", "artifactRevisionId", "rangeStart", "rangeEnd"]) &&
      source.sourceKind === "novel_artifact" && uuid(source.artifactId) && uuid(source.artifactRevisionId) &&
      integer(source.rangeStart, 0, Number.MAX_SAFE_INTEGER) && integer(source.rangeEnd, 1, Number.MAX_SAFE_INTEGER) && source.rangeEnd > source.rangeStart) {
      return Object.freeze({ sourceKind: source.sourceKind, artifactId: source.artifactId, artifactRevisionId: source.artifactRevisionId,
        rangeStart: source.rangeStart, rangeEnd: source.rangeEnd })
    }
    throw invalid()
  })
  const identities = sources.map(sourceIdentity), chapterIndices = sources.filter(source => source.sourceKind === "novel_prose").map(source => source.chapterIndex)
  if (new Set(identities).size !== identities.length || new Set(chapterIndices).size !== chapterIndices.length) throw invalid()
  return { sources: Object.freeze(sources), identities: new Set(identities) }
}

const readAdaptationPlan = value => {
  if (!exact(value, ["sources", "firstEpisodeSources", "episodeCount", "episodeDurationMinutes"]) ||
    !integer(value.episodeCount, 1, 200) || !integer(value.episodeDurationMinutes, 1, 60)) throw invalid()
  const all = readAdaptationSources(value.sources, 200), firstEpisode = readAdaptationSources(value.firstEpisodeSources, 20)
  const positions = firstEpisode.sources.map(source => all.sources.findIndex(item => sourceIdentity(item) === sourceIdentity(source)))
  const proseSources = firstEpisode.sources.every(source => source.sourceKind === "novel_prose")
  const singleArtifactSource = firstEpisode.sources.length === 1 && firstEpisode.sources[0].sourceKind === "novel_artifact"
  if ((!proseSources && !singleArtifactSource) || positions.some((position, index) => position < 0 || index > 0 && position !== positions[index - 1] + 1)) throw invalid()
  return Object.freeze({ sources: all.sources, firstEpisodeSources: firstEpisode.sources,
    episodeCount: value.episodeCount, episodeDurationMinutes: value.episodeDurationMinutes })
}

// A manually selected episode has a source but no series timing or future
// split plan. It stays in the new-episode scope only until creation binds it.
const readManualSources = value => {
  const { sources } = readAdaptationSources(value, 20)
  const first = sources[0]
  if (first.sourceKind === "novel_artifact") {
    if (sources.length !== 1 || first.rangeEnd > 500_000 || first.rangeEnd - first.rangeStart < 20) throw invalid()
  } else if (!sources.every(source => source.sourceKind === "novel_prose")) throw invalid()
  return sources
}

// Immutable execution authorization, deliberately separate from CreationPreferences.
export const readComicRunGoal = value => {
  const hasAdaptationPlan = Boolean(value && typeof value === "object" && Object.hasOwn(value, "adaptationPlan"))
  if (!exact(value, ["version", "scope", "stopAfter", ...(hasAdaptationPlan ? ["adaptationPlan"] : [])]) || value.version !== 1 ||
    !["script", "subjects", "shots", "memory"].includes(value.stopAfter)) throw invalid()
  let scope = value.scope
  if (scope?.kind === "new_episode") {
    const anchored = Object.hasOwn(scope, "after"), manual = Object.hasOwn(scope, "sources")
    if (!exact(scope, ["kind", ...(anchored ? ["after"] : []), ...(manual ? ["sources"] : [])]) ||
      manual && hasAdaptationPlan || value.stopAfter === "memory" ||
      anchored && (!exact(scope.after, ["episodeId", "revisionId"]) || !uuid(scope.after.episodeId) || !uuid(scope.after.revisionId))) throw invalid()
    scope = { kind: "new_episode", ...(anchored ? { after: Object.freeze({ ...scope.after }) } : {}),
      ...(manual ? { sources: readManualSources(scope.sources) } : {}) }
  } else if (!exact(scope, ["kind", "episodeId", "expectedEpisodeRevisionId"]) || scope.kind !== "episode" ||
    !uuid(scope.episodeId) || !uuid(scope.expectedEpisodeRevisionId)) throw invalid()
  if (hasAdaptationPlan && scope.kind !== "new_episode") throw invalid()
  return Object.freeze({ version: 1, scope: Object.freeze({ ...scope }), stopAfter: value.stopAfter,
    ...(hasAdaptationPlan ? { adaptationPlan: readAdaptationPlan(value.adaptationPlan) } : {}) })
}

// Quoted manuscript/skill examples are data; only unquoted current instructions veto.
const restrictionText = message => withoutDeclaredComicSourceData(message)
  .replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/gu, " ")
  .replace(/^\s*>.*$/gmu, " ")
  .replace(/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/gu, " ")
const stages = { 剧本: "script", 脚本: "script", 主体: "subjects", 分镜: "shots", 记忆: "memory" }
const rank = { script: 0, subjects: 1, shots: 2 }
const conflicts = (message, goal) => restrictionText(message).split(/[，,。；;!！\n\r]|并且?|然后|接着/u).some(part => {
  const clause = part.split(/[：:]/u).at(-1).trim().replace(/^(?:(?:请帮我|帮我|请|先|现在|暂时|本轮|本次|这次|当前|我想要|我想|我要|我希望)\s*)+/u, "")
  if (/^(?:任务|创作|生成|执行|操作|工作)?(?:取消|停止|结束|暂停)(?:本轮|本次|这次|当前)?(?:任务|创作|生成|执行|操作|工作)?(?:吧|了|即可)?$/u.test(clause) ||
    /^(?:不要|不再|无需|不需要|别|暂不|不)(?:再|继续)?(?:继续|生成|创作|执行)(?:(?:任何|新的?|本轮|本次)?(?:内容|候选|稿件|新稿|结果|任务))?(?:吧|了|即可)?$/u.test(clause) ||
    /^(?:只|仅)(?:做)?(?:讨论|交流|聊聊|分析|查看|阅读|检查|预览|读|看|给建议)|^(?:只|仅)要建议/u.test(clause)) return true
  if (/^(?:只|仅)?(?:先|再|继续)?(?:帮我)?(?:生成|制作|创建|出)(?:一[张个段部份])?(?:本集|这集|本轮|新的?)?(?:的)?(?:角色|人物|主体|场景|道具|参考|封面)?(?:图片|图像|视频|影片|成片)|^(?:采用后)?(?:部署|导入|放到|放置到)(?:生产)?画布/u.test(clause)) return true
  const only = /^(?:只|仅)(?:生成|做|制作|写|到|做到)(剧本|脚本|主体|分镜|记忆)(?:后(?:停止|暂停)|为止|即可|就好)?$/u.exec(clause)
  if (only && stages[only[1]] !== goal.stopAfter) return true
  const prohibit = /^(?:不要|不再|无需|不需要|别|暂不|不)(?:再|继续)?(?:做|生成|制作|写|提炼)?(剧本|脚本|主体|分镜|记忆)(?:阶段)?(?:吧|了|即可)?$/u.exec(clause)
  if (!prohibit) return false
  const stage = stages[prohibit[1]]
  return goal.stopAfter === "memory" ? stage === "memory" : stage !== "memory" && rank[stage] <= rank[goal.stopAfter]
})

export const resolveComicRunGoal = ({ message, explicitGoal }) => {
  if (explicitGoal === undefined) return null
  const goal = readComicRunGoal(explicitGoal)
  if (conflicts(message, goal)) throw invalid()
  return goal
}
