// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { createContext, useContext } from "react"

const fixedRatios = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"] as const
export const ratios = ["auto", ...fixedRatios] as const
// Old workspace preferences use "auto" for the scene default. In a task,
// "auto" explicitly requests adaptive framing.
export const preferenceRatios = ["auto", "adaptive", ...fixedRatios] as const
export const ratioLabel = (value: string) => (value === "auto" || value === "adaptive" ? "自适应" : value)
const sceneRatio = (value: (typeof preferenceRatios)[number]) =>
  value === "auto" ? "16:9" : value === "adaptive" ? "auto" : value
export const resolutions = {
  image: ["1K", "2K", "3K", "4K", "8K"],
  video: ["480p", "720p", "768p", "1080p", "2K", "4K"],
} as const
export const speechRates = ["0.5", "0.75", "1", "1.25", "1.5", "2"] as const
export type CreationPreferences = {
  imageRatio: (typeof preferenceRatios)[number]
  videoRatio: (typeof preferenceRatios)[number]
  imageResolution: (typeof resolutions.image)[number] | "auto"
  videoResolution: (typeof resolutions.video)[number] | "auto"
  prefillDuration: boolean
  inspectMedia: boolean
  speechRate: (typeof speechRates)[number]
  instrumental: boolean
}
export const standardPreferences: CreationPreferences = {
  imageRatio: "auto",
  videoRatio: "auto",
  imageResolution: "auto",
  videoResolution: "auto",
  prefillDuration: false,
  inspectMedia: false,
  speechRate: "1",
  instrumental: true,
}
export type AppliedPreferences = CreationPreferences & { defaultSeconds: number }
export const defaultCreation = { ...standardPreferences, defaultSeconds: 5 }
export const CreationContext = createContext<AppliedPreferences>(defaultCreation)
export const useCreationPreferences = () => useContext(CreationContext)

export function mediaDefaults(mode: string | undefined, prefs: AppliedPreferences) {
  if (mode === "image" || mode === "video") {
    const ratio = prefs[mode === "image" ? "imageRatio" : "videoRatio"]
    const resolution = prefs[mode === "image" ? "imageResolution" : "videoResolution"]
    return {
      ratio: sceneRatio(ratio),
      resolution: resolution === "auto" ? (mode === "image" ? "1K" : "720p") : resolution,
    }
  }
  if (mode === "audio") return { rate: prefs.speechRate }
  if (mode === "music") return { instrumental: prefs.instrumental }
  return {}
}

export const validSeconds = (value: number) => Number.isInteger(value) && value >= 1 && value <= 60

// New local nodes can also be created before the first provider is configured.
export function blankNodeDefaults(kind: "image" | "video", prefs: AppliedPreferences) {
  const image = kind === "image"
  const aspectRatio = image ? prefs.imageRatio : prefs.videoRatio
  const resolution = image ? prefs.imageResolution : prefs.videoResolution
  return {
    aspectRatio: sceneRatio(aspectRatio),
    resolution: resolution === "auto" ? (image ? "2K" : "720p") : resolution,
  }
}
