import { slotId } from "./delivery.js"
import { createHash, randomUUID } from "node:crypto"
import { validate, text, problem } from "./errors.js"
import { comicCards } from "./comic-cards.js"

const uuid = () => randomUUID()
// Personal projects keep their own canvas. Bind a group to the adopted
// episode versions so reopening it cannot create a second set of tasks.
export function episodeCanvas(groups, chapter, rows, settings) {
  if (!settings) return { status: "not_started" }
  const prefix = "comic-" + chapter + "-"
  const ids = ["source", "script", "subjects", "shots"].map(
    (stage) => rows.find((r) => r.adopted && r.chapter === chapter && r.stage === stage)?.id,
  )
  const binding = prefix + createHash("sha256").update(JSON.stringify(ids)).digest("hex").slice(0, 24) + "-"
  const applied = groups.filter((g) => g.id.startsWith(prefix))
  const same = applied.find(
    (g) => g.id.startsWith(binding) && Number(g.id.slice(binding.length).split("-")[0]) === g.nodeIds.length,
  )
  return { binding, status: same ? "canvas_ready" : applied.length ? "stale" : "not_started" }
}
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
  let title, episodeBinding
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
    const source = active.find((r) => r.stage === "source")
    const settings = source && work.writingData(id, source.id)?.episode
    if (settings && (settings.plan.shotDurationSeconds !== body.duration || settings.ratio !== body.ratio))
      problem("分镜画幅或时长与确认的制作计划不一致，请重新读取本集。", 409)
    const canvas = episodeCanvas(item.snapshot.groups, ref.chapter, active, settings)
    if (canvas.status === "canvas_ready") return { nodeCount: 0, existing: true }
    episodeBinding = canvas.binding
    const subjectDoc = work.revision(id, subjects.id)
    const subjectCards = comicCards(subjectDoc),
      shotCards = comicCards(ref, body.duration)
    const subjectSections = subjectCards.length
      ? subjectCards.map((card) => card.prompt || card.description)
      : splitSections(subjectDoc.body, /^#{2,3}\s+\S/u)
    const shots = splitSections(
      ref.body,
      /^(?:#{1,4}\s*)?(?:镜头\s*\d+|分镜\s*\d+|第\s*\d+\s*镜|shot\s*\d+)/iu,
    )
    const byName = new Map()
    for (const [i, s] of subjectSections.entries()) {
      nodes.push(
        node("image", subjectCards[i]?.name || titleFor(s, "主体 " + (i + 1)), s, 90 + i * 465, y, {
          aspectRatio: "16:9",
          source: "narrative-subject",
        }),
      )
      byName.set(nodes.at(-1).data.title, nodes.at(-1).id)
    }
    for (const [i, s] of shots.entries()) {
      const left = 90 + 530 * (i % 5),
        top = y + 460 + Math.floor(i / 5) * 900
      const title = titleFor(s, "镜头 " + (i + 1))
      const script = node("text", title, s, left, top)
      const links = [
        ...new Set((shotCards[i]?.subjects ?? []).map((name) => byName.get(name)).filter(Boolean)),
      ]
      const video = node("video", "视频 · " + title, shotCards[i]?.prompt || s, left, top + 410, {
        aspectRatio: body.ratio,
        duration: String(body.duration),
        source: "narrative-shot",
        contextNodeIds: [script.id],
        ...(links.length ? { referenceNodeIds: links } : {}),
      })
      nodes.push(script, video)
      for (const source of links)
        edges.push({
          id: uuid(),
          source,
          target: video.id,
          data: { canvasConnection: true, active: true, sourceKind: "image", targetKind: "video" },
        })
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
        id: episodeBinding
          ? episodeBinding + nodes.length + "-" + uuid()
          : action === "proposals" && !item.snapshot.groups.some((g) => g.id === "batch-" + body.jobId)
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
