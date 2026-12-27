import { randomUUID } from "node:crypto"
import { readCanvasDocumentSnapshot } from "../modules/canvas/canvas-document.js"
import { composeOnePassRemakeGraph } from "../modules/agents/creative-agent-remake-delivery.js"
import { iso } from "./errors.js"

export const slotId = (jobId, index) => "slot-" + jobId + "-" + index

// Called inside completion's transaction. A pending card is filled only if it
// still carries the same submitted prompt and ordered references. Existing edits
// and previous takes survive as separate nodes.
export function deliverMedia(db, job, media) {
  const p = job.plan,
    id = job.document_id
  if (!media.length || p.nodeId || p.deliver === false) return []
  const row = db
    .prepare("SELECT snapshot,project_type,cover_id FROM projects WHERE id=? AND deleted_at IS NULL")
    .get(id)
  if (!row || !["canvas", "commerce"].includes(row.project_type)) return []
  const snapshot = JSON.parse(row.snapshot)
  const landing = p.proposalJobId ? slotId(p.proposalJobId, p.proposalIndex) : null
  const target = landing ? snapshot.nodes.find((n) => n.id === landing) : null
  const reuse =
    target &&
    !target.data.assetId &&
    !target.data.taskId &&
    target.type === p.kind &&
    target.data.prompt === p.prompt &&
    target.data.aspectRatio === p.ratio &&
    (!target.data.resolution || target.data.resolution === p.resolution) &&
    JSON.stringify(target.data.referenceAssetIds ?? []) === JSON.stringify(p.assetIds) &&
    !snapshot.edges.some((edge) => edge.target === landing) &&
    !target.data.referenceNodeIds?.length &&
    (!p.duration || Number(target.data.duration) === p.duration)
  if (snapshot.nodes.length + media.length - (reuse ? 1 : 0) > 500) return []
  const occupied = new Set(snapshot.nodes.map((n) => n.id))
  const ids = []
  const group = snapshot.groups.find((g) => g.id === "batch-" + p.proposalJobId)
  const sibling = group && snapshot.nodes.find((n) => group.nodeIds.includes(n.id))
  const layout = sibling && landing && !target && p.proposalIndex !== undefined
  const siblingIndex = Number(sibling?.id.match(/-(\d+)$/)?.[1] ?? 0)
  const top = layout
    ? sibling.position.y - Math.floor(siblingIndex / 4) * 640
    : snapshot.nodes.reduce((y, n) => Math.max(y, n.position.y + (n.height ?? 450) + 100), 150)
  for (const [index, asset] of media.entries()) {
    const delivered = {
      assetId: asset.id,
      mediaId: asset.id,
      mediaType: asset.type,
      taskId: job.id,
      source: "generated",
    }
    if (!index && reuse) {
      Object.assign(target.data, delivered, { resolution: p.resolution })
      ids.push(target.id)
    } else {
      const nodeId = !index && landing && !occupied.has(landing) ? landing : randomUUID()
      const title =
        Array.from(p.proposalTitle || p.prompt.split("\n")[0] || "作品")
          .slice(0, 60)
          .join("")
          .trim() || "生成结果"
      const data = {
        kind: asset.type,
        title,
        titleEdited: true,
        canvasRole: "task",
        prompt: p.prompt,
        routeKey: p.routeKey,
        referenceAssetIds: p.assetIds,
        ...(p.ratio ? { aspectRatio: p.ratio } : {}),
        ...(p.resolution ? { resolution: p.resolution } : {}),
        ...(p.duration ? { duration: String(p.duration) } : {}),
        ...(p.voice ? { voice: p.voice, rate: String(p.rate), instruction: p.instruction || "" } : {}),
        ...delivered,
      }
      const slot = landing && !target ? p.proposalIndex + index : index
      const x = 100 + 530 * (slot % 4)
      let y = top + Math.floor(slot / 4) * 640
      while (snapshot.nodes.some((n) => Math.abs(n.position.x - x) < 410 && Math.abs(n.position.y - y) < 410))
        y += 640
      snapshot.nodes.push({ id: nodeId, type: asset.type, data, position: { x, y } })
      ids.push(nodeId)
    }
  }
  if (p.proposalJobId && !reuse) {
    const groupId = "batch-" + p.proposalJobId
    let group = snapshot.groups.find((g) => g.id === groupId)
    if (!group && snapshot.groups.length < 100) {
      group = { id: groupId, title: "制作方案", nodeIds: [], edgeIds: [] }
      snapshot.groups.push(group)
    }
    if (group) group.nodeIds.push(...ids)
  }
  updateCanvas(db, job, row, snapshot, media)
  return ids
}

// Re-read the current snapshot inside the completion transaction. Existing
// nodes, positions and edits win; a new delivery adds only missing graph items.
export function deliverRemake(db, job, files, versions) {
  const row = db
    .prepare("SELECT snapshot,project_type,cover_id FROM projects WHERE id=? AND deleted_at IS NULL")
    .get(job.document_id)
  if (!row || !["canvas", "commerce"].includes(row.project_type)) return []
  const snapshot = JSON.parse(row.snapshot)
  const graph = composeOnePassRemakeGraph({
    snapshot,
    stepId: job.id,
    versions,
    analysisAssets: files.map((f) => ({ id: f.id, mediaType: f.type, originalName: f.originalName })),
    title: "复刻提示词",
  })
  const known = new Set(snapshot.nodes.map((n) => n.id))
  const nodes = graph.nodes.filter((n) => !known.has(n.id))
  snapshot.nodes.push(...nodes)
  for (const edge of graph.edges)
    if (
      !snapshot.edges.some((e) => e.id === edge.id || (e.source === edge.source && e.target === edge.target))
    )
      snapshot.edges.push({ ...edge, data: { ...edge.data, active: true } })
  updateCanvas(db, job, row, snapshot, [])
  return graph.nodes.filter((n) => n.type === "text").map((n) => n.id)
}

function updateCanvas(db, job, row, snapshot, media) {
  const id = job.document_id,
    p = job.plan
  const safe = readCanvasDocumentSnapshot(snapshot).snapshot
  const sequence = db
    .prepare("INSERT INTO project_commands(request_id,fingerprint,document_id) VALUES(?,?,?)")
    .run("delivery-" + job.id, job.id, id).lastInsertRowid
  const cover = row.cover_id ?? media.find((m) => m.type === "image")?.id ?? null
  db.prepare(
    "UPDATE projects SET snapshot=?,cover_id=?,state_version=state_version+1,updated_at=?,sequence=? WHERE id=?",
  ).run(JSON.stringify(safe), cover, iso(), sequence, id)
  const insert = db.prepare("INSERT OR IGNORE INTO project_assets(project_id,asset_id) VALUES (?,?)")
  for (const asset of media) insert.run(id, asset.id)
  for (const assetId of p.assetIds) insert.run(id, assetId)
}
