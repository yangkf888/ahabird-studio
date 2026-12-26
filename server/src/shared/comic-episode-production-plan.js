import { MAX_COMIC_SHOT_SECONDS } from "./comic-shot-duration.js"
import { readNarrativeShotPlan } from "./narrative-shot-sequence.js"

const fields = ["version", "episodeCount", "targetDurationSeconds", "shotDurationSeconds", "targetShotCount", "plannedDurationSeconds"]
const plain = value => value && Object.getPrototypeOf(value) === Object.prototype
const exact = (value, keys) => plain(value) && Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const integer = (value, minimum, maximum) => Number.isSafeInteger(value) && value >= minimum && value <= maximum
const invalid = message => { throw Object.assign(new TypeError(message ?? "剧集时长规划不正确，请核对总集数、每集目标和每镜精确时长。"), { code: "VALIDATION_ERROR", path: "productionPlan" }) }

// The script owner currently supports at most 200 scenes. A scene maps to one
// exact-duration shot; the approximate episode target selects the nearest
// feasible number of whole shots, with positive halfway values rounded up.
export const createComicEpisodeProductionPlan = value => {
  if (!exact(value, ["episodeCount", "episodeDurationMinutes", "shotDurationSeconds"]) ||
    !integer(value.episodeCount, 1, 200) || !integer(value.episodeDurationMinutes, 1, 60) || !integer(value.shotDurationSeconds, 1, MAX_COMIC_SHOT_SECONDS)) invalid()
  const targetDurationSeconds = value.episodeDurationMinutes * 60
  const targetShotCount = Math.round(targetDurationSeconds / value.shotDurationSeconds)
  if (targetShotCount > 200) invalid(`按每集约 ${value.episodeDurationMinutes} 分钟、每镜 ${value.shotDurationSeconds} 秒需规划 ${targetShotCount} 场，超过当前剧本200场上限；请调整目标或每镜时长，不会自动缩减。`)
  return Object.freeze({ version: 1, episodeCount: value.episodeCount, targetDurationSeconds,
    shotDurationSeconds: value.shotDurationSeconds, targetShotCount, plannedDurationSeconds: targetShotCount * value.shotDurationSeconds })
}

export const readComicEpisodeProductionPlan = value => {
  if (value === null) return null
  if (!exact(value, fields) || value.version !== 1 || !integer(value.targetDurationSeconds, 60, 3600) || value.targetDurationSeconds % 60 !== 0) invalid()
  const expected = createComicEpisodeProductionPlan({ episodeCount: value.episodeCount,
    episodeDurationMinutes: value.targetDurationSeconds / 60, shotDurationSeconds: value.shotDurationSeconds })
  if (fields.some(field => value[field] !== expected[field])) invalid()
  return expected
}
// The immutable episode revision is the authority even when a fresh chat has
// no local preference loaded. This validation adds no Task input/wire fields.
export const assertComicEpisodeShotPlan = ({ productionPlan, shotDurationSeconds, targetShotCount, sceneOutline, sequencePlan, scriptDurationSeconds }) => {
  const plan = readComicEpisodeProductionPlan(productionPlan ?? null)
  if (!plan) return
  if (shotDurationSeconds !== plan.shotDurationSeconds || scriptDurationSeconds !== undefined && scriptDurationSeconds !== plan.shotDurationSeconds) {
    invalid(`本集规划已固定每镜 ${plan.shotDurationSeconds} 秒、${plan.targetShotCount} 场，计划累计 ${plan.plannedDurationSeconds} 秒；请沿用已确认时长，不能因当前会话缺少偏好而改成其他时长。`)
  }
  if (!Array.isArray(sceneOutline) || sceneOutline.length !== plan.targetShotCount || targetShotCount !== plan.targetShotCount) {
    invalid(`本集约 ${plan.targetDurationSeconds} 秒的规划要求 ${plan.targetShotCount} 场、每镜 ${plan.shotDurationSeconds} 秒；当前正式剧本场次数或分镜目标不一致。请通过原剧本修订与采用流程核对，不会在三提静默拆合场次。`)
  }
  if (sequencePlan !== undefined) {
    const shots = readNarrativeShotPlan(sequencePlan)
    if (shots.length !== plan.targetShotCount || shots.some((shot, index) =>
      (shot.durationSeconds ?? shotDurationSeconds) !== plan.shotDurationSeconds || shot.sceneTitle !== sceneOutline[index].sceneTitle)) {
      invalid(`逐镜规划须按正式剧本原顺序保留 ${plan.targetShotCount} 场，每镜精确 ${plan.shotDurationSeconds} 秒，累计 ${plan.plannedDurationSeconds} 秒；不能在逐镜计划中更换时长或场次。`)
    }
  }
}
