import { checkToolArguments } from "../modules/agents/agent-tool-schema-check.js"
import { estimateCreativeVoiceover } from "../modules/agents/creative-agent-voiceover.js"
import { readImageSetInput } from "../modules/agents/creative-agent-image-set.js"
import { searchStudioSkills, studioSkills } from "../modules/agents/studio-skills.js"
import { currentAgentSkillSpecs } from "../modules/agents/agent-skill-spec.js"
import { describeAgentDecisionIssue } from "../shared/agent-decision-diagnostic-summary.js"
import { methodFor } from "./plans.js"
import { ratios, resolutions } from "./creation-defaults.js"
import { validate, problem } from "./errors.js"
import { askWritingAgent } from "./writing-dialogue.js"
import { videoFirstResult, videoFirstTools } from "./canvas-video.js"

const str = (maximum = 500) => ({ type: "string", minLength: 1, maxLength: maximum })
const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
})
const tool = (name, description, parameters) => ({ type: "function", function: { name, description, parameters } })
const seconds = { type: "integer", minimum: 1, maximum: 60 }
const referenceAssetIds = { type: "array", items: str(80), maxItems: 30, uniqueItems: true }
const aspectRatio = { type: "string", enum: ratios, description: "自适应画幅使用 auto，固定画幅按用户指定的比例。" }
function mediaParameters(kind, extra = {}) {
  const required = { title: str(120), prompt: str(20000), aspectRatio, referenceAssetIds, ...extra }
  const resolution = {
    type: "string",
    enum: resolutions[kind],
    description: "仅在用户明确指定分辨率时填写。省略时沿用工作空间偏好。",
  }
  return object({ ...required, resolution }, Object.keys(required))
}
const imageItem = mediaParameters("image", { role: { type: "string", enum: ["main", "detail"] } })
const count = { type: "integer", minimum: 0, maximum: 50 }
export const studioAgentTools = [
  tool("search_skills", "按创作目标查询专业方法，返回方法 ID 和适用范围。", object({ query: str() })),
  tool("load_skill", "阅读一个方法的完整制作规则和包内资料，按需组合方法。", object({ id: str(100) })),
  tool(
    "check_voiceover",
    "按成片秒数粗估台词时长，不会合成或播放音频。",
    object(
      {
        text: str(10000),
        durationSeconds: seconds,
        pace: { type: "string", enum: ["relaxed", "natural", "brisk"] },
      },
      ["text", "durationSeconds"],
    ),
  ),
  tool(
    "write_artifact",
    "交付用户要的可复用正文、脚本或提示词，保存为项目文稿。",
    object({ title: str(160), text: str(50000) }),
  ),
  tool("ask_user", "缺少关键材料或未给视频时长时直接向用户提问。", object({ question: str(1200) })),
  tool(
    "generate_image",
    "交付一份完整的图片制作方案，提交给用户确认，不能直接创建付费任务。",
    mediaParameters("image"),
  ),
  tool(
    "generate_video",
    "用户已明确秒数和素材时交付一份待确认的视频制作方案。不可省略时长。",
    mediaParameters("video", { durationSeconds: seconds }),
  ),
  tool(
    "prepare_image_set",
    "准备电商主图及详情页套图。仅在用户指定数目时使用，清单数量分别匹配，内容和标题各自独立。交付后由用户确认。",
    object({
      mainCount: count,
      detailCount: count,
      items: { type: "array", items: imageItem, minItems: 2, maxItems: 50 },
    }),
  ),
]
const definitions = new Map(studioAgentTools.map((t) => [t.function.name, t.function]))
const specs = new Map(currentAgentSkillSpecs.map((spec) => [spec.id, spec]))
const toolsPolicy = `你可以按需调用已定义的工具，或用普通文本直接回复。只使用实际提供的资料。不得执行外部脚本或把模型推断的内容当成观察事实。
日常问候、闲聊或询问你能做什么时直接回答。只有具体创作需求才按需检索和阅读相关方法。
用户只要提示词、方法、脚本、复刻拆解或写作时，直接交付文字。用户要求出图、制作视频、整套商品图时，使用对应工具交付可确认的制作方案。每个方案都要有完整可执行的提示词。
referenceAssetIds 只能填写本次媒体清单中实际用于生成的 ID，按提示词的 @图片1、@视频1、@音频1 顺序。仅供拆解的参考视频不作为生成输入。没有引用时填空数组。
用户未给视频生成时长，先用 ask_user 询问，不按默认时长猜测。不要编造视频时长和套图数量。不要将费用说明、推理或自检写入创作正文。
write_artifact、ask_user、generate_image、generate_video 与 prepare_image_set 作为本轮唯一一个最终工具调用。禁止声称已提交模型生成、生成媒体或已采用作品。`
const plainResult = (content) =>
  Array.isArray(content) ? content.map((s) => s?.text ?? "").join("\n") : content

function perform(call, plan, files, analysisOnly) {
  const name = call.function?.name
  const fn = definitions.get(name)
  validate(fn, "该工具不存在。")
  let args
  try {
    args = JSON.parse(call.function.arguments)
  } catch {
    problem("工具参数须为完整 JSON。")
  }
  const issues = checkToolArguments(fn.parameters, args)
  if (issues.length) {
    // Missing and unknown fields are reported on their parent, often "$".
    const feedback = issues.slice(0, 5).map(describeAgentDecisionIssue)
    if (issues.some(({ path, rule }) => path === "$" && rule.startsWith("unknownField:")))
      feedback.push("顶层仅允许填写 " + Object.keys(fn.parameters.properties).join("、"))
    if (issues.some(({ rule }) => rule === "required:durationSeconds"))
      feedback.push("请沿用用户已确定的时长，未确定时先询问用户")
    problem(`请修正 ${fn.name} 的参数。${feedback.join("。")}。`)
  }
  if (name === "search_skills")
    return {
      observation: searchStudioSkills(args.query)
        .slice(0, 10)
        .map((s) => ({ id: s.id, title: s.title, description: s.description })),
    }
  if (name === "load_skill") {
    const skill = studioSkills.find((s) => s.id === args.id)
    validate(skill, "请选择目录中存在的方法。")
    return { observation: { title: skill.title, method: methodFor(specs.get(skill.id)) }, title: skill.title }
  }
  if (name === "check_voiceover") {
    const check = estimateCreativeVoiceover({ ...args, language: "按原文语种", projectIntent: plan.projectType })
    return {
      observation: {
        status: check.status,
        minSeconds: check.minSeconds,
        maxSeconds: check.maxSeconds,
        durationSeconds: args.durationSeconds,
        advisory: true,
      },
    }
  }
  if (name === "ask_user") return { text: args.question, question: true }
  if (name === "write_artifact") return { text: args.text, title: args.title }
  const set = name === "prepare_image_set"
  const kind = name === "generate_video" ? "video" : "image"
  const seconds = args.durationSeconds
  if (kind === "video") {
    const request = plan.prompt
    const durations = [...request.matchAll(/(?:^|[^\d.])(\d{1,2})\s*(?:秒|s(?:ec(?:ond)?s?)?\b)/giu)].map((m) =>
      Number(m[1]),
    )
    if (!durations.includes(seconds))
      return { question: true, text: "这条视频希望生成多少秒？请给出明确时长，我再整理视频方案。" }
  }
  const items = set ? readImageSetInput(args).items : [args]
  const proposals = items.map((item) => {
    const assetIds = item.referenceAssetIds
    validate(
      assetIds.every((id) => files.some((f) => f.id === id)),
      "引用只能选择本轮提供的文件。",
    )
    validate(
      !assetIds.some((id) => {
        const f = files.find((file) => file.id === id)
        return (kind === "image" && f.type !== "image") || (f.type === "video" && analysisOnly)
      }),
      "不能将仅用于拆解的媒体传给生成模型。",
    )
    return {
      kind,
      title: item.title,
      role: item.role,
      prompt: item.prompt,
      ratio: item.aspectRatio,
      ...(item.resolution ? { resolution: item.resolution } : {}),
      assetIds,
      ...(seconds ? { duration: seconds } : {}),
    }
  })
  return { text: proposals.map((p) => "## " + p.title + "\n" + p.prompt).join("\n\n"), proposals }
}
export async function runAgent(plan, files, messages, chat, progress = () => {}, jobId) {
  if (plan.kind === "writing_chat") return askWritingAgent(plan, messages, chat)
  const trace = []
  // A reference supplied for a remake stays analysis-only even when the
  // model discovers the method during a tool call instead of at startup.
  const remake = /remake|复刻|复拍|仿拍|照着拍|参考片|复制.*视频/i
  let analysisOnly = !!plan.videoFirst || remake.test([plan.skillId, plan.skill, plan.prompt].join(" "))
  const maxCalls = plan.toolRounds || 1
  if (maxCalls > 1)
    messages[0] = {
      role: "system",
      content:
        plan.system +
        "\n" +
        toolsPolicy +
        "\n本次媒体清单：" +
        JSON.stringify(files.map(({ id, type, originalName }) => ({ id, type, originalName }))),
    }
  for (let step = 1; step <= maxCalls; step++) {
    const tools = plan.videoFirst
      ? videoFirstTools(plan, studioAgentTools)
      : step < maxCalls
        ? studioAgentTools
        : undefined
    const reply = await chat(messages, tools)
    if (plan.videoFirst) {
      const result = videoFirstResult(plan, reply, jobId)
      if (result) return { ...result, trace, turns: step }
      validate(
        tools?.some((t) => t.function.name === reply.tool_calls[0]?.function?.name),
        "视频模型没有返回本轮允许的结果，请核对调用方式。",
      )
    }
    const calls = reply?.tool_calls
    if (!calls?.length) {
      const value = plainResult(reply?.content)
      if (typeof value !== "string" || !value.trim())
        problem("模型没有返回可用的文本。请检查模型是否支持此输入。", 422)
      return { text: value.trim(), trace, turns: step }
    }
    validate(Array.isArray(calls) && calls.length <= 8 && tools, "模型请求的工具次数超过确认范围。")
    const safeCalls = calls.map((call) => {
      validate(
        typeof call.id === "string" &&
          call.id.length <= 200 &&
          typeof call.function?.arguments === "string" &&
          call.function.arguments.length <= 150000,
      )
      return {
        id: call.id,
        type: "function",
        function: { name: call.function.name, arguments: call.function.arguments },
      }
    })
    messages.push({ role: "assistant", content: null, tool_calls: safeCalls })
    for (const call of safeCalls) {
      const name = call.function.name
      let value
      try {
        value = perform(call, plan, files, analysisOnly)
        if (name === "load_skill" && remake.test(value.title)) analysisOnly = true
        if (value.text && safeCalls.length !== 1) problem("交付类工具应单独调用。")
      } catch (error) {
        value = {
          observation: {
            error:
              error.name === "StudioError" || error.code === "VALIDATION_ERROR"
                ? error.message
                : "工具参数无效，请检查输入。",
          },
        }
      }
      const label = definitions.has(name) ? name : "unknown"
      trace.push({ step, tool: label, title: value.title ?? "", ok: !value.observation?.error })
      progress(trace)
      if (value.text) return { ...value, trace, turns: step }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(value.observation) })
    }
  }
  problem("本轮调用次数已用完。", 409)
}
