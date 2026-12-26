import { ChoiceSelect } from "../components/ui/choice-select"
import { onModelChange } from "../app/ui/model-changes"
import { useState, useEffect } from "react"
import { Settings2, Sparkles, Type, Image, Film, AudioLines, Music2 } from "lucide-react"
import { useRead, type Draft } from "./common"
import { editSettings, editModelDefaults } from "./Runner"
import type { RuntimeModelSceneCatalogResponse } from "../features/model-scenes/catalog"
import {
  ratios,
  ratioLabel,
  resolutions,
  speechRates,
  mediaDefaults,
  defaultCreation,
  useCreationPreferences,
  type AppliedPreferences,
} from "../app/ui/creation-defaults"
const modes = { agent: "Agent", text: "文本", image: "图片", video: "视频", audio: "语音", music: "音乐" }
export function modeLabel(mode = "agent") {
  return Object.hasOwn(modes, mode) ? modes[mode as keyof typeof modes] : modes.agent
}
export type Outputs = {
  routeKey?: string
  ratio?: string
  resolution?: string
  duration?: number
  voice?: string
  rate?: string
  instruction?: string
  instrumental?: boolean
  imageCount?: number
}
const modeIcons = { agent: Sparkles, text: Type, image: Image, video: Film, audio: AudioLines, music: Music2 }

type ControlProps = { draft: Draft; change: (value: Draft) => void }

export function initialOutput(mode: string | undefined, prefs: AppliedPreferences): Outputs {
  return mode === "video" && prefs.prefillDuration ? { duration: prefs.defaultSeconds } : {}
}

export function ModeSelect({ draft, change, home = false }: ControlProps & { home?: boolean }) {
  const mode = draft.mode || "agent"
  const prefs = useCreationPreferences()
  const option = Object.hasOwn(modes, mode) ? (mode as keyof typeof modes) : "agent"
  return (
    <ChoiceSelect
      label="创作方式"
      triggerClassName={home ? "home-mode" : undefined}
      value={option}
      menuWidth={168}
      showIcon={home}
      options={Object.entries(modes).map(([key, label]) => ({
        value: key,
        label,
        icon: modeIcons[key as keyof typeof modes],
      }))}
      onChange={(mode) =>
        change({
          ...draft,
          mode,
          output: initialOutput(mode, prefs),
          skillId: mode === "agent" ? draft.skillId : undefined,
        })
      }
    />
  )
}

export function draftScene(draft: Draft) {
  const mode = draft.mode ?? "agent"
  if (mode !== "agent" && mode !== "text") return "canvas." + mode
  if (draft.assets.some((f) => f.type === "video")) return "agent.video"
  if (draft.assets.some((f) => f.type === "audio")) return "agent.audio"
  return draft.assets.length ? "agent.vision" : "agent.text"
}
export function withDraftAssets(draft: Draft, assets: Draft["assets"]): Draft {
  const next = { ...draft, assets }
  if (draft.output?.routeKey && draftScene(next) !== draftScene(draft)) {
    next.output = { ...draft.output, routeKey: undefined }
  }
  return next
}
export function Controls({ draft, change, showMode = true }: ControlProps & { showMode?: boolean }) {
  const [revision, reload] = useState(0)
  const { value: models } = useRead<RuntimeModelSceneCatalogResponse>("/models", revision)
  useEffect(() => onModelChange(() => reload((r) => r + 1)), [])
  const mode = draft.mode || "agent"
  const field = draftScene(draft)
  const needsVideo = field === "agent.video"
  const options = (models?.scenes[field]?.options ?? []).filter(
    (item): item is typeof item & { routeKey: string } => Boolean(item.routeKey),
  )
  const initial = mediaDefaults(mode, useCreationPreferences())
  const output = draft.output ?? {}
  const update = (patch: Partial<Outputs>) => change({ ...draft, output: { ...output, ...patch } })
  const current = options.find((item) => item.routeKey === output.routeKey) || options[0]
  useEffect(() => {
    if (models && output.routeKey && current?.routeKey !== output.routeKey)
      change({ ...draft, output: { ...output, routeKey: undefined, voice: undefined } })
  }, [models, current?.routeKey, output.routeKey, draft, change, output])
  const voices = current?.modelCapability?.schema.fields.find((f) => f.path === "voice")?.enum ?? []
  const imageLimit =
    mode === "image" ? (current?.modelCapability?.schema.fields.find((f) => f.path === "outputCount")?.max ?? 8) : 8
  useEffect(() => {
    if (mode === "image" && output.imageCount && output.imageCount > imageLimit)
      change({ ...draft, output: { ...output, imageCount: imageLimit } })
  }, [mode, imageLimit, output, draft, change])
  const visual = mode === "image" || mode === "video"
  return (
    <div className="st-mode st-row">
      {showMode && <ModeSelect draft={draft} change={change} />}
      {!showMode && models && !options.length && (
        <p>
          {needsVideo
            ? "请在默认模型中单独选择支持视频输入的视频理解模型。"
            : "当前用途还没有可用模型，可在模型设置中添加。"}
        </p>
      )}
      {options.length > 0 && !showMode && (field === "agent.video" || field === "agent.audio") && (
        <strong>{needsVideo ? "视频理解" : "音频理解"}</strong>
      )}
      {options.length > 0 && (
        <ChoiceSelect
          label="使用模型"
          className="st-direct-model"
          menuWidth={260}
          value={current?.routeKey ?? ""}
          options={options.map((item) => ({ value: item.routeKey, label: item.label }))}
          onChange={(routeKey) => update({ routeKey, voice: undefined })}
        />
      )}
      {visual && (
        <>
          <ChoiceSelect
            label="画幅"
            menuWidth={120}
            value={output.ratio ?? initial.ratio ?? "16:9"}
            options={ratios.map((value) => ({ value, label: ratioLabel(value) }))}
            onChange={(ratio) => update({ ratio })}
          />
          <ChoiceSelect
            label="分辨率"
            menuWidth={124}
            value={output.resolution ?? initial.resolution ?? ""}
            options={mode === "image" ? resolutions.image : resolutions.video}
            onChange={(resolution) => update({ resolution })}
          />
        </>
      )}
      {mode === "video" && (
        <label>
          <input
            aria-label="视频秒数"
            placeholder="时长"
            type="number"
            min={1}
            max={60}
            value={output.duration ?? ""}
            onChange={(e) => update({ duration: e.target.value ? Number(e.target.value) : undefined })}
          />
          秒
        </label>
      )}
      {mode === "image" && (
        <ChoiceSelect
          label="图片数量"
          menuWidth={124}
          value={output.imageCount ?? 1}
          disabled={imageLimit === 1}
          options={[1, 2, 3, 4, 5, 6, 7, 8].slice(0, imageLimit).map((n) => ({ value: n, label: n + " 张" }))}
          onChange={(n) => update({ imageCount: Number(n) })}
        />
      )}
      {mode === "audio" && voices.length > 0 && (
        <>
          <ChoiceSelect
            label="音色"
            className="st-voice-choice"
            menuWidth={235}
            value={output.voice ?? String(voices[0])}
            options={voices.map(String)}
            onChange={(voice) => update({ voice })}
          />
          <ChoiceSelect
            label="语速"
            menuWidth={126}
            value={output.rate ?? initial.rate ?? "1"}
            options={speechRates.map((rate) => ({ value: rate, label: rate + "×" }))}
            onChange={(rate) => update({ rate })}
          />
        </>
      )}
      {mode === "music" && (
        <label>
          <input
            type="checkbox"
            checked={output.instrumental ?? initial.instrumental ?? true}
            onChange={(e) => update({ instrumental: e.target.checked })}
          />
          纯音乐
        </label>
      )}
      {models && !options.length && showMode && (
        <button onClick={needsVideo ? editModelDefaults : editSettings} className="st-link">
          <Settings2 size={14} />
          {needsVideo ? "选择视频理解模型" : "设置模型"}
        </button>
      )}
    </div>
  )
}
export function requestFromDraft(id: string, draft: Draft, prefs = defaultCreation) {
  const { imageCount, ...output } = draft.output || {}
  return {
    documentId: id,
    kind: draft.mode || "agent",
    prompt: draft.message,
    skillId: draft.skillId,
    assetIds: draft.assets.map((a) => a.id),
    ...mediaDefaults(draft.mode, prefs),
    ...output,
    ...(imageCount ? { outputSettings: { imageCount } } : {}),
  }
}
