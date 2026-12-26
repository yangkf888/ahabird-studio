import { MAX_COMIC_SHOT_SECONDS, MAX_COMIC_SHOT_MILLISECONDS } from "./comic-shot-duration.js"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const exact = (value, keys) => Boolean(value && Object.getPrototypeOf(value) === Object.prototype &&
  Reflect.ownKeys(value).length === keys.length && keys.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    return descriptor?.enumerable && Object.hasOwn(descriptor, "value")
  }))
const invalid = path => Object.assign(new TypeError("逐镜提炼计划不符合契约。"), {
  code: "NARRATIVE_SHOT_SEQUENCE_INVALID", path
})
const text = (value, maximum, path, singleLine = false) => {
  if (typeof value !== "string" || !value || value !== value.trim() || Array.from(value).length > maximum ||
    singleLine && /[\r\n\u2028\u2029]/u.test(value) ||
    Array.from(value).some(character => {
      const point = character.codePointAt(0)
      return point <= 31 && ![9, 10, 13].includes(point) || point === 127
    })) throw invalid(path)
  return value
}

export const readNarrativeShotPlan = plan => {
  if (!Array.isArray(plan) || plan.length < 1 || plan.length > 500) throw invalid("sequence.plan")
  return Object.freeze(Array.from(plan, (entry, index) => {
    const path = `sequence.plan[${index}]`
    if (!exact(entry, ["title", "sceneTitle", "visualTask", "entryState", "exitState",
      ...(Object.hasOwn(entry ?? {}, "durationSeconds") ? ["durationSeconds"] : [])])) throw invalid(path)
    if (Object.hasOwn(entry, "durationSeconds") && (!Number.isSafeInteger(entry.durationSeconds) ||
      entry.durationSeconds < 1 || entry.durationSeconds > MAX_COMIC_SHOT_SECONDS)) throw invalid(`${path}.durationSeconds`)
    return Object.freeze({ title: text(entry.title, 200, `${path}.title`, true),
      sceneTitle: text(entry.sceneTitle, 200, `${path}.sceneTitle`, true),
      visualTask: text(entry.visualTask, 2000, `${path}.visualTask`),
      entryState: text(entry.entryState, 2000, `${path}.entryState`),
      exitState: text(entry.exitState, 2000, `${path}.exitState`),
      ...(Object.hasOwn(entry, "durationSeconds") ? { durationSeconds: entry.durationSeconds } : {}) })
  }))
}

export const readNarrativeShotPlanDurations = (plan, maximumMilliseconds) => {
  if (!Number.isSafeInteger(maximumMilliseconds) || maximumMilliseconds < 1000 ||
    maximumMilliseconds > MAX_COMIC_SHOT_MILLISECONDS || maximumMilliseconds % 1000 !== 0) throw invalid("sequence.duration")
  return Object.freeze(readNarrativeShotPlan(plan).map((entry, index) => {
    const duration = (entry.durationSeconds ?? maximumMilliseconds / 1000) * 1000
    if (duration > maximumMilliseconds) throw invalid(`sequence.plan[${index}].durationSeconds`)
    return duration
  }))
}

export const readNarrativeShotSequence = value => {
  const retry = Object.hasOwn(value ?? {}, "retryOfTaskId")
  if (!exact(value, ["version", "plan", "index", "previousTaskId", "previousMarkdown", ...(retry ? ["retryOfTaskId"] : [])]) ||
    value.version !== 1 || retry && (typeof value.retryOfTaskId !== "string" || !UUID.test(value.retryOfTaskId))) {
    throw invalid("sequence")
  }
  const plan = readNarrativeShotPlan(value.plan)
  if (!Number.isSafeInteger(value.index) || value.index < 1 || value.index > plan.length) throw invalid("sequence.index")
  if (value.index === 1) {
    if (value.previousTaskId !== null || value.previousMarkdown !== null) throw invalid("sequence.previousTaskId")
  } else {
    if (typeof value.previousTaskId !== "string" || !UUID.test(value.previousTaskId)) throw invalid("sequence.previousTaskId")
    text(value.previousMarkdown, 1_000_000, "sequence.previousMarkdown")
  }
  return Object.freeze({ version: 1, plan, index: value.index,
    previousTaskId: value.previousTaskId, previousMarkdown: value.previousMarkdown, ...(retry ? { retryOfTaskId: value.retryOfTaskId } : {}) })
}
