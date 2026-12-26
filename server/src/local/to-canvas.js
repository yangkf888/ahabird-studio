import { slotId } from "./delivery.js"
import { randomUUID } from "node:crypto"
import { validate, text, problem } from "./errors.js"

const uuid = () => randomUUID()
function splitSections(value, pattern) {
  const body = value.trim()
  const lines = body.split(/\r?\n/u)
  const starts = lines.flatMap((line, i) => (pattern.test(line.trim()) ? [i] : []))
  return starts.length
    ? starts.map((start, i) =>
        lines
          .slice(start, starts[i + 1])
          .join("\n")
          .trim(),
      )
    : [body]
}
const short = (value) => Array.from(value).slice(0, 105).join("").trim()
const titleFor = (body, fallback) => short(body.split("\n")[0].replace(/^#+\s*/, "")) || fallback
const node = (type, title, content, x, y, extras = {}) => ({
  id: uuid(),
  type,
  position: { x, y },
  data: {
    kind: type,
    title: short(title),
    titleEdited: true,
    ...(type === "text"
      ? { outputText: content }
      : { canvasRole: "task", mediaType: type, prompt: content.trim() }),
    ...extras,
  },
})

export async function sendToCanvas({ id, body, action, studio }) {
  const { work, library, jobs } = studio
  const { item } = await studio.get({ documentId: id })
  const plan = body.idempotencyKey
  validate(typeof plan === "string" && plan.length <= 160)
  const y = item.snapshot.nodes.reduce((last, n) => Math.max(last, n.position.y + (n.height ?? 360) + 120), 120)
  const nodes = [],
    edges = []
  let title
  if (action === "deploy") {
    const ref = work.revision(id, body.id)
    validate(ref.stage === "shots" && ref.adopted && item.projectType === "comic", "请先采用本集分镜。")
    const active = work.list(id).filter((r) => r.adopted && r.chapter === ref.chapter)
    const subjects = active.find((r) => r.stage === "subjects")
    validate(subjects && active.some((r) => r.stage === "script"), "请先确认剧本和主体。")
    validate(
      Number.isInteger(body.duration) &&
        body.duration > 0 &&
        body.duration <= 60 &&
        ["1:1", "9:16", "16:9", "3:4", "4:3"].includes(body.ratio),
      "请确认分镜时长和比例。",
    )
    title = "第 " + ref.chapter + " 集 · 主体与分镜"
    const subjectSections = splitSections(work.revision(id, subjects.id).body, /^#{2,3}\s+\S/u)
    const shots = splitSections(ref.body, /^(?:#{1,4}\s*)?(?:镜头\s*\d+|分镜\s*\d+|第\s*\d+\s*镜|shot\s*\d+)/iu)
    for (const [i, s] of subjectSections.entries()) {
      nodes.push(
        node("image", titleFor(s, "主体 " + (i + 1)), s, 90 + i * 465, y, {
          aspectRatio: "16:9",
          source: "narrative-subject",
        }),
      )
    }
    for (const [i, s] of shots.entries()) {
      const left = 90 + 530 * (i % 5),
        top = y + 460 + Math.floor(i / 5) * 900
      const title = titleFor(s, "镜头 " + (i + 1))
      const script = node("text", title, s, left, top)
      const video = node("video", "视频 · " + title, s, left, top + 410, {
        aspectRatio: body.ratio,
        duration: String(body.duration),
        source: "narrative-shot",
        contextNodeIds: [script.id],
      })
      nodes.push(script, video)
      edges.push({
        id: uuid(),
        source: script.id,
        target: video.id,
        data: { canvasConnection: true, active: true, sourceKind: "text", targetKind: "video" },
      })
    }
  } else if (action === "proposals") {
    const items = jobs.proposalList(body.jobId, id)
    if (items.length > 1) title = "商品套图"
    for (const [i, proposal] of items.entries()) {
      const left = 90 + (i % 4) * 530,
        top = y + Math.floor(i / 4) * 600
      const nodeId = slotId(body.jobId, i)
      if (item.snapshot.nodes.some((n) => n.id === nodeId)) continue
      const proposalNode = node(proposal.kind, proposal.title, proposal.prompt, left, top, {
        aspectRatio: proposal.ratio,
        ...(proposal.resolution ? { resolution: proposal.resolution } : {}),
        referenceAssetIds: proposal.assetIds,
        ...(proposal.duration ? { duration: String(proposal.duration) } : {}),
      })
      proposalNode.id = nodeId
      nodes.push(proposalNode)
    }
    if (!nodes.length) return { nodeCount: 0 }
  } else if (body.kind === "asset") {
    const job = jobs.get(body.jobId)
    validate(job.document_id === id && job.result?.assetId, "生成结果不属于当前项目。")
    const asset = library.file(job.result.assetId)
    nodes.push(
      node(asset.type, asset.originalName, "", 90, y, {
        assetId: asset.id,
        canvasRole: "reference",
        source: "generated",
        originalName: asset.originalName,
      }),
    )
  } else {
    validate(["text", "image", "video", "audio"].includes(body.kind))
    const revision = work.revision(id, body.revisionId)
    if (body.kind === "text" && revision.body.length > 500000) problem("文稿过长，请先分段。")
    if (body.kind !== "text" && revision.body.length > 100000) problem("提示词过长，请保留需要生成的部分。")
    nodes.push(node(body.kind, revision.title, revision.body, 90, y))
  }
  validate(nodes.length + item.snapshot.nodes.length <= 500, "画布剩余节点不足，请减少分镜数量。")
  const commands = nodes.map((node) => ({ type: "createNode", node }))
  commands.push(...edges.map((edge) => ({ type: "upsertEdge", edge })))
  if (title)
    commands.push({
      type: "upsertGroup",
      group: {
        id:
          action === "proposals" && !item.snapshot.groups.some((g) => g.id === "batch-" + body.jobId)
            ? "batch-" + body.jobId
            : uuid(),
        title,
        nodeIds: nodes.map((n) => n.id),
        edgeIds: edges.map((e) => e.id),
      },
    })
  await studio.update({
    documentId: id,
    expectedStateVersion: item.stateVersion,
    idempotencyKey: text(plan),
    operations: { version: 1, commands },
  })
  return { nodeCount: nodes.length }
}
