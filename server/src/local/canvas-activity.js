// Only operator-safe receipts, never raw tool arguments, media payloads or the
// model's private reasoning. Old jobs with a tool trace remain readable.
export const trackedConversation = (p) =>
  !p.nodeId && ["canvas", "commerce"].includes(p.projectType) && ["agent", "text"].includes(p.kind)
export function createCanvasActivity(plan, files, save) {
  if (!trackedConversation(plan)) return null
  const rows = []
  const counts = [
    ["image", "张图片"],
    ["video", "段视频"],
    ["audio", "段音频"],
  ]
    .map(([type, label]) => [files.filter((f) => f.type === type).length, label])
    .filter(([n]) => n)
    .map(([n, label]) => n + " " + label)
    .join("、")
  const lane = {
    text: "文本模型",
    understanding: "视频理解模型",
    vision: "图片理解模型",
    audioUnderstanding: "音频理解模型",
  }[plan.lane]
  const model = lane + " · " + plan.model + " · " + plan.methodName
  const channel = plan.referenceUpload ? "按确认的上传方式发送" : "随本轮请求内联发送"
  if (files.length)
    rows.push({ name: "读取参考素材", status: "done", detail: "已从本轮引用中取得 " + counts + "。" })
  rows.push({ name: "匹配生成模型", status: "done", detail: model })
  if (plan.videoFirst)
    rows.push({
      name: "加载复刻方法",
      status: "done",
      detail:
        plan.videoFirst.methods.map((m) => m.title).join("、") + "。由模型结合原片和用户要求选择是否复刻。",
    })
  else if (plan.skill) rows.push({ name: "加载创作技能", status: "done", detail: plan.skill })
  let trace = []
  function update() {
    save({ activity: rows, trace })
  }
  function step(index, status) {
    if (status === "preparing") {
      rows.push({
        name:
          plan.lane === "understanding"
            ? "视频理解"
            : plan.lane === "vision"
              ? "图片理解"
              : plan.lane === "audioUnderstanding"
                ? "音频理解"
                : "模型调用",
        round: index,
        status: "preparing",
        detail: model,
        startedAt: new Date().toISOString(),
      })
    } else {
      const current = rows.at(-1)
      current.status = status
      current.detail = model + (counts ? "\n" + counts + "，" + channel + "。" : "")
      if (status === "returned") current.endedAt = new Date().toISOString()
    }
    update()
  }
  function tool(value) {
    const call = value.at(-1)
    trace = value
    rows.push({
      tool: call.tool,
      title: call.title,
      round: call.step,
      status: call.ok ? (call.tool === "ask_user" ? "question" : "done") : "failed",
    })
    update()
  }
  return { step, tool, rows }
}

export function deliveredActivity(response, result) {
  if (!response.activity) return
  const rows = [...response.activity]
  if (result.remake) {
    rows.push({ name: "选择复刻方法", detail: result.remake.methodTitle, status: "done" })
    rows.push({ name: "核对候选版本", detail: "版本数量、顺序和独立正文已通过检查。", status: "done" })
    rows.push({
      name: "保存提示词候选",
      detail: "已分别保存 " + result.remake.candidates.length + " 份提示词，可在项目文稿查看。",
      status: "done",
    })
    rows.push({
      name: "更新画布",
      detail: result.nodeIds?.length ? "已关联参考素材与候选文稿。" : "画布未更新，文稿已保留。",
      status: result.nodeIds?.length ? "done" : "failed",
    })
  } else if (response.incompleteRemake) {
    rows.push({
      name: "核对复刻候选",
      status: "failed",
      detail: "候选不完整或引用了仅分析的素材。已保留原稿，未进入视频生成。",
    })
  } else if (response.question) {
    if (!rows.some((row) => row.status === "question"))
      rows.push({ name: "澄清需求", status: "question", detail: "请补充下方问题涉及的信息。" })
  } else if (result.revisionId)
    rows.push({ name: "交付文稿", status: "done", detail: "已保存本轮文稿，可在项目文稿查看。" })
  else rows.push({ name: "回复完成", status: "done", detail: "本轮仅回复对话，没有提交媒体生成。" })
  result.activity = rows
}
