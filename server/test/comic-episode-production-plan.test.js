import assert from "node:assert/strict"
import test from "node:test"
import { createComicEpisodeProductionPlan, readComicEpisodeProductionPlan } from "../src/shared/comic-episode-production-plan.js"

const input = { episodeCount: 2, episodeDurationMinutes: 1, shotDurationSeconds: 30 }
const expected = { version: 1, episodeCount: 2, targetDurationSeconds: 60, shotDurationSeconds: 30,
  targetShotCount: 2, plannedDurationSeconds: 60 }

test("confirmed episode duration and exact shot duration determine a two-scene minute", () => {
  assert.deepEqual(createComicEpisodeProductionPlan(input), expected)
  assert.deepEqual(readComicEpisodeProductionPlan(expected), expected)
  assert.equal(readComicEpisodeProductionPlan(null), null)
})

test("approximate episode targets choose the closest feasible whole-shot duration and expose the actual plan", () => {
  for (const [shotDurationSeconds, targetShotCount, plannedDurationSeconds] of [[22, 3, 66], [24, 3, 72], [25, 2, 50], [31, 2, 62], [60, 1, 60]]) {
    assert.deepEqual(createComicEpisodeProductionPlan({ ...input, shotDurationSeconds }), { ...expected,
      shotDurationSeconds, targetShotCount, plannedDurationSeconds })
  }
})

test("the existing 200-scene script limit is rejected rather than silently clamped", () => {
  assert.equal(createComicEpisodeProductionPlan({ ...input, episodeDurationMinutes: 60, shotDurationSeconds: 18 }).targetShotCount, 200)
  assert.throws(() => createComicEpisodeProductionPlan({ ...input, episodeDurationMinutes: 60, shotDurationSeconds: 17 }),
    error => error.code === "VALIDATION_ERROR" && /200/u.test(error.message))
})

test("production plans reject fabricated derivations, extra fields and non-UI values", () => {
  for (const value of [undefined, [], { ...expected, version: 2 }, { ...expected, episodeCount: 0 }, { ...expected, episodeCount: 201 },
    { ...expected, targetDurationSeconds: 61 }, { ...expected, shotDurationSeconds: 31 }, { ...expected, targetShotCount: 8 },
    { ...expected, plannedDurationSeconds: 240 }, { ...expected, episodeCount: "2" }, { ...expected, extra: true }]) {
    assert.throws(() => readComicEpisodeProductionPlan(value), { code: "VALIDATION_ERROR" })
  }
  for (const patch of [{ episodeDurationMinutes: 0 }, { episodeDurationMinutes: 61 }, { episodeDurationMinutes: 1.5 },
    { shotDurationSeconds: 0 }, { shotDurationSeconds: 61 }, { shotDurationSeconds: 1.5 }, { episodeCount: 0 }, { episodeCount: "2" }, { extra: true }]) {
    assert.throws(() => createComicEpisodeProductionPlan({ ...input, ...patch }), { code: "VALIDATION_ERROR" })
  }
  assert.deepEqual(readComicEpisodeProductionPlan(JSON.parse(JSON.stringify(expected, Object.keys(expected).reverse()))), expected)
})
