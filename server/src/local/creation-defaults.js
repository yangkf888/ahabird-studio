// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { validate } from "./errors.js"

const fixedRatios = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"]
export const ratios = ["auto", ...fixedRatios]
// Stored "auto" predates adaptive framing and means to use the scene default.
const preferenceRatios = ["adaptive", ...fixedRatios]
export const imageSides = { "1K": 1024, "2K": 2048, "3K": 3072, "4K": 4096, "8K": 8192 }
export const videoShortSides = { "480p": 480, "720p": 720, "768p": 768, "1080p": 1080, "2K": 1440, "4K": 2160 }
export const resolutions = { image: Object.keys(imageSides), video: Object.keys(videoShortSides) }
export function normalizeResolution(kind, value) {
  return typeof value === "string"
    ? (resolutions[kind].find((option) => option.toLowerCase() === value.toLowerCase()) ?? value)
    : value
}
export const speechRates = ["0.5", "0.75", "1", "1.25", "1.5", "2"]
export function creationDefaults(input = {}) {
  validate(input && typeof input === "object" && !Array.isArray(input), "创作偏好格式错误。")
  function select(value, choices, fallback = "auto") {
    if (value === undefined) return fallback
    validate(value === fallback || choices.includes(value), "请检查生成比例、分辨率和语速。")
    return value
  }
  function toggle(field, fallback = false) {
    const value = input[field] === undefined ? fallback : input[field]
    validate(typeof value === "boolean", "请检查创作偏好中的开关。")
    return value
  }
  return {
    imageRatio: select(input.imageRatio, preferenceRatios),
    imageResolution: select(normalizeResolution("image", input.imageResolution), resolutions.image),
    videoRatio: select(input.videoRatio, preferenceRatios),
    videoResolution: select(normalizeResolution("video", input.videoResolution), resolutions.video),
    prefillDuration: toggle("prefillDuration"),
    inspectMedia: toggle("inspectMedia"),
    speechRate: select(input.speechRate, speechRates, "1"),
    instrumental: toggle("instrumental", true),
  }
}
export function visualDefaults(prefs, kind, defaults) {
  const ratio = prefs[kind + "Ratio"],
    resolution = prefs[kind + "Resolution"]
  return {
    ratio: ratio === "auto" ? defaults.ratio : ratio === "adaptive" ? "auto" : ratio,
    resolution: resolution === "auto" ? defaults.resolution : resolution,
  }
}
export function agentPreferences(prefs) {
  const descriptions = ["image", "video"].flatMap((k) => {
    const { ratio, resolution } = visualDefaults(prefs, k, {})
    return ratio || resolution
      ? [
          (k === "image" ? "图片" : "视频") +
            [ratio === "auto" ? "自适应画幅（auto）" : ratio, resolution].filter(Boolean).join(" "),
        ]
      : []
  })
  return descriptions.length
    ? "创作偏好为" + descriptions.join("、") + "。用户明确指定的要求优先。视频时长仍须由用户明确提供。"
    : ""
}
