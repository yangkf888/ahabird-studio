// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useState, type ReactNode } from "react"
import { AudioLines, Bot, Frame, Image, Film, Maximize2, Scan, ScanLine } from "lucide-react"
import { ChoiceSelect } from "../../components/ui/choice-select"
import { assignDefault, fields, selectedRoutes, type ChangeSettings, type Lane, type Settings } from "./channels"
import {
  validSeconds,
  preferenceRatios,
  ratioLabel,
  resolutions,
  speechRates,
  standardPreferences,
  type CreationPreferences,
} from "../../app/ui/creation-defaults"
import "./preferences.css"

export function RouteField({
  s,
  lane,
  change,
  compact = false,
}: {
  s: Settings
  lane: Lane
  change: ChangeSettings
  compact?: boolean
}) {
  const options = selectedRoutes(s, lane)
  const ref = s.defaults[lane]
  const current = options.find((item) => ref?.groupId === item.value.groupId && ref.model === item.value.model)
  const fallback = lane === "vision" || lane === "audioUnderstanding"
  const firstAssigned = options.find((o) => o.assigned)
  const placeholder =
    lane === "understanding"
      ? options.length
        ? "请选择支持视频输入的模型"
        : "请先在渠道中添加模型"
      : fallback
        ? "沿用对话与写作"
        : "请先在渠道中添加模型"
  const label = fields[lane]
  const showModelOnly = compact && options.every((o) => o.value.groupId === options[0].value.groupId)
  return (
    <label>
      {label}
      <ChoiceSelect
        label={label + "默认模型"}
        menuWidth={300}
        placeholder={placeholder}
        options={options.map((o) => ({ value: o.id, label: showModelOnly ? o.value.model : o.label }))}
        value={current?.id ?? firstAssigned?.id ?? ""}
        onChange={(id) => {
          const item = options.find((o) => o.id === id)
          if (item) change(assignDefault(s, lane, item.value))
        }}
      />
    </label>
  )
}
function Toggle({
  label,
  detail,
  value,
  onChange,
}: {
  label: string
  detail: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      className="pref-toggle"
      aria-label={label}
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <span>
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
      <span className="cfg-switch" aria-hidden="true" data-on={value}>
        <span />
      </span>
    </button>
  )
}

function RatioIcon({ ratio }: { ratio: string }) {
  if (ratio === "auto") return <Scan size={18} />
  if (ratio === "adaptive") return <Maximize2 size={16} />
  const [x, y] = ratio.split(":").map(Number)
  return (
    <span
      aria-hidden="true"
      className="pref-frame"
      style={{ width: Math.round((18 * x) / Math.max(x, y)), height: Math.round((18 * y) / Math.max(x, y)) }}
    />
  )
}

type Props = {
  s: Settings
  change: ChangeSettings
  voices: string
  writeVoices: (value: string) => void
  initialMedia?: "image" | "video"
  children?: ReactNode
}
export function Preferences({ s, change, voices, writeVoices, initialMedia = "image", children }: Props) {
  const timeValid = validSeconds(s.defaultSeconds)
  const [kind, choose] = useState<"image" | "video">(timeValid ? initialMedia : "video")
  const video = kind === "video"
  const type = video ? "视频" : "图片"
  const prefs = s.creation ?? standardPreferences
  const patch = (values: Partial<CreationPreferences>) => change({ creation: { ...prefs, ...values } })
  const ratio = video ? prefs.videoRatio : prefs.imageRatio
  const resolution = video ? prefs.videoResolution : prefs.imageResolution
  return (
    <div className="cfg-preferences">
      <div className="pref-intro">
        <h3>创作偏好</h3>
        <p>模型选择与「默认模型」同步，手动设置优先。</p>
        {children}
      </div>
      <div className="pref-columns">
        <div className="pref-stack">
          <section className="pref-section pref-generation" aria-label="生成偏好">
            <div className="pref-top">
              <h4>
                <Frame size={17} />
                生成偏好
              </h4>
              <div className="cfg-segments" role="group" aria-label="偏好类型">
                <button type="button" aria-pressed={!video} onClick={() => choose("image")}>
                  <Image size={14} />
                  图片
                </button>
                <button type="button" aria-pressed={video} onClick={() => choose("video")}>
                  <Film size={14} />
                  视频
                </button>
              </div>
            </div>
            <RouteField key={kind} s={s} lane={kind} change={change} />
            <div className="pref-control">
              <span>画面比例</span>
              <div className="pref-ratios" role="group" aria-label={type + "画面比例"}>
                {preferenceRatios.map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={ratio === value}
                    onClick={() => patch(video ? { videoRatio: value } : { imageRatio: value })}
                  >
                    <span>
                      <RatioIcon ratio={value} />
                    </span>
                    {value === "auto" ? "按场景" : ratioLabel(value)}
                  </button>
                ))}
              </div>
            </div>
            <div className="pref-control">
              <span>分辨率</span>
              <div className="pref-resolutions" data-kind={kind} role="group" aria-label={type + "分辨率"}>
                {(["auto", ...resolutions[kind]] as const).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={resolution === value}
                    onClick={() =>
                      patch(
                        video
                          ? { videoResolution: value as CreationPreferences["videoResolution"] }
                          : { imageResolution: value as CreationPreferences["imageResolution"] },
                      )
                    }
                  >
                    {value === "auto" ? "按场景" : value}
                  </button>
                ))}
              </div>
            </div>
            {ratio === "adaptive" ? (
              <p className="pref-explainer">由模型决定画幅。仅接收像素尺寸的接口会同时自动选择分辨率。</p>
            ) : !video && resolution === "auto" ? (
              <p className="pref-explainer">按场景时，首页生图使用 1K，新建画布图片节点使用 2K。</p>
            ) : null}
            {video && (
              <>
                <div className="pref-time">
                  <label htmlFor="pref-duration">画布默认视频时长（秒）</label>
                  <div className="pref-time-choices">
                    {[5, 10, 15].map((n) => (
                      <button
                        type="button"
                        key={n}
                        aria-pressed={s.defaultSeconds === n}
                        onClick={() => change({ defaultSeconds: n })}
                      >
                        {n} 秒
                      </button>
                    ))}
                    <input
                      id="pref-duration"
                      type="number"
                      min={1}
                      max={60}
                      step={1}
                      inputMode="numeric"
                      aria-invalid={!timeValid}
                      className="st-field"
                      value={s.defaultSeconds || ""}
                      onChange={(e) => change({ defaultSeconds: Number(e.target.value) })}
                    />
                  </div>
                  {!timeValid && <small className="cfg-danger">请填写 1 至 60 秒的整数。</small>}
                </div>
                <Toggle
                  label="直接生成时预填时长"
                  detail="切换到视频模式时使用上面的秒数。Agent 仍需你明确时长。"
                  value={prefs.prefillDuration}
                  onChange={(prefillDuration) => patch({ prefillDuration })}
                />
              </>
            )}
          </section>
          <section className="pref-section pref-delivery" aria-label="交付偏好">
            <h4>
              <ScanLine size={17} />
              交付偏好
            </h4>
            <Toggle
              label="生成后检查规格"
              detail="通过本机 FFmpeg 核对画幅和时长，结果见任务中心。无需调用模型。"
              value={prefs.inspectMedia}
              onChange={(inspectMedia) => patch({ inspectMedia })}
            />
          </section>
        </div>
        <div className="pref-stack">
          <section className="pref-section" aria-label="Agent 模型">
            <h4>
              <Bot size={18} />
              Agent 模型
            </h4>
            <div className="pref-agent-models">
              {(["text", "vision", "understanding", "audioUnderstanding"] as const).map((lane) => (
                <RouteField compact key={lane} s={s} lane={lane} change={change} />
              ))}
            </div>
            <p>视频理解需单独选择支持视频输入的模型。图片和音频理解可沿用对话模型。</p>
          </section>
          <section className="pref-section pref-audio" aria-label="语音与音乐">
            <h4>
              <AudioLines size={17} />
              语音与音乐
            </h4>
            <div className="pref-speech">
              <label>
                自定义音色 ID
                <input
                  className="st-field"
                  value={voices}
                  placeholder="多个音色用逗号分隔"
                  onChange={(e) => writeVoices(e.target.value)}
                />
              </label>
              <label>
                默认语速
                <ChoiceSelect
                  label="默认语速"
                  options={speechRates.map((rate) => ({ label: rate + "×", value: rate }))}
                  value={prefs.speechRate}
                  onChange={(value) => patch({ speechRate: value as CreationPreferences["speechRate"] })}
                />
              </label>
            </div>
            <Toggle
              label="启用自定义音色接口"
              detail="默认语音模型需支持 /audio/voices。仅使用已获授权的声音样本。"
              value={s.cloneVoice}
              onChange={(cloneVoice) => change({ cloneVoice })}
            />
            <Toggle
              label="默认生成纯音乐"
              detail="音乐模式默认使用纯伴奏，创作时可以单独调整。"
              value={prefs.instrumental}
              onChange={(instrumental) => patch({ instrumental })}
            />
          </section>
        </div>
      </div>
    </div>
  )
}
