import { randomUUID, createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { studioSkills } from "../modules/agents/studio-skills.js"
import { stringifyStableJson } from "../shared/stable-json-stringify.js"
import { parseTool } from "./agent-protocol.js"
import { problem, validate } from "./errors.js"

const denied = () => problem("本次连接没有该权限，请在 Agent 配置中检查授权范围。", 403, "AGENT_SCOPE")
const stale = () => problem("项目内容已更新，请重新读取画布后再操作。", 409, "AGENT_STALE")
const metadata = ({ id, title, projectType, stateVersion, updatedAt }) => ({
  projectId: id,
  title,
  projectType,
  stateVersion,
  updatedAt,
})
const assetInfo = ({ id, type, originalName, mimeType, size }) => ({
  assetId: id,
  type,
  originalName,
  mimeType,
  size,
})
const contains = (needle, ...values) =>
  !needle || values.some((value) => value?.toLocaleLowerCase().includes(needle.toLocaleLowerCase()))
const slice = (items, { offset = 0, limit = 40 }) => ({
  items: items.slice(offset, offset + limit),
  total: items.length,
  nextOffset: offset + limit < items.length ? offset + limit : null,
})
function nodeView({ id, type, position, width, height, data }, full = false) {
  const { title, canvasRole, assetId, taskId, aspectRatio, duration, resolution, routeKey } = data
  const text = data.outputText ?? "",
    prompt = data.prompt ?? ""
  const n = full ? 100000 : 260
  return {
    id,
    type,
    title,
    position,
    width,
    height,
    canvasRole,
    assetId,
    taskId,
    aspectRatio,
    duration,
    resolution,
    routeKey,
    text: text.slice(0, n),
    prompt: prompt.slice(0, n),
    truncated: text.length > n || prompt.length > n,
  }
}

function referenced(studio, project) {
  const ids = new Set()
  const add = (id) => {
    if (id) ids.add(id)
  }
  add(project.coverAssetId)
  for (const node of project.snapshot.nodes) {
    add(node.data.assetId)
    node.data.referenceAssetIds?.forEach(add)
    for (const list of Object.values(node.data.referenceMediaAssetIdsBySlot ?? {})) list.forEach(add)
  }
  for (const row of studio.work.messages(project.id, 200)) {
    row.assetIds.forEach(add)
    add(row.output?.result?.assetId)
    row.output?.result?.additionalImages?.forEach((item) => add(item.assetId))
  }
  studio.work.readBrief(project.id).assetIds?.forEach(add)
  return ids
}
function catalog(studio, args) {
  const rows = []
  const map = {
    "agent.text": "text",
    "agent.vision": "vision",
    "agent.video": "understanding",
    "agent.audio": "audioUnderstanding",
  }
  for (const [sceneKey, scene] of Object.entries(studio.models.catalog().scenes)) {
    const capability = map[sceneKey] ?? sceneKey.split(".")[1]
    if (args.capability && args.capability !== capability) continue
    for (const item of scene.options) {
      if (contains(args.keyword, item.label))
        rows.push({ routeKey: item.routeKey, label: item.label, capability, isDefault: item.isDefault })
    }
  }
  return slice(rows, args)
}
function operations(project, name, args, file) {
  let ops = args.ops
  if (name === "canvas_create_text_nodes")
    ops = args.items.map((item) => ({ ...item, type: "add_node", nodeType: "text" }))
  if (name === "canvas_insert_media")
    ops = [
      { type: "add_node", nodeType: file.type, title: args.title ?? file.originalName, position: args.position },
    ]
  if (name === "canvas_create_generation_flow") {
    const target = randomUUID()
    ops = [
      {
        type: "add_node",
        id: target,
        nodeType: args.mode,
        title: args.title,
        prompt: args.prompt,
        position: args.position,
      },
      ...(args.referenceNodeIds ?? []).map((source) => ({ type: "connect", source, target })),
    ]
  }
  const { nodes, edges, groups } = project.snapshot
  const byNode = new Map(nodes.map((node) => [node.id, node]))
  const links = new Map(edges.map((edge) => [edge.id, edge]))
  const collections = new Map(groups.map((group) => [group.id, group]))
  const startX = nodes.reduce((x, n) => Math.max(x, n.position.x + (n.width ?? 350) + 80), 80)
  const commands = [],
    createdNodeIds = [],
    deletedNodeIds = [],
    addedConnectionIds = [],
    removedConnectionIds = [],
    groupIds = []
  function dropLink(id) {
    validate(links.delete(id), "找不到指定连线。")
    commands.push({ type: "deleteEdge", edgeId: id })
    removedConnectionIds.push(id)
  }
  for (const op of ops) {
    const id = op.id ?? randomUUID()
    const prev = byNode.get(id)
    if (op.type === "add_node" || op.type === "update_node") {
      const create = op.type === "add_node"
      validate(create ? !prev : !!prev, "节点已存在或不再可用。")
      const type = create ? op.nodeType : prev.type
      validate(["text", "image", "video", "audio"].includes(type), "只能编辑文本、图片、视频或音频节点。")
      validate(!op.text || type === "text", "仅文本节点可写入正文。")
      const data = create
        ? {
            kind: type,
            title: op.title ?? { text: "文本", image: "图片", video: "视频", audio: "音频" }[type],
            ...(type !== "text" ? { canvasRole: "task", mediaType: type } : {}),
          }
        : { ...prev.data }
      if (op.title) Object.assign(data, { title: op.title, titleEdited: true })
      if (op.text !== undefined) {
        validate(!data.artifactReference, "关联文稿的正文必须在文稿编辑器中修改。")
        data.outputText = op.text
      }
      if (op.prompt !== undefined) data.prompt = op.prompt
      if (file)
        Object.assign(data, {
          canvasRole: "reference",
          assetId: file.id,
          source: "uploaded",
          originalName: file.originalName,
        })
      const node = {
        ...prev,
        id,
        type,
        position: op.position ??
          prev?.position ?? {
            x: startX + (createdNodeIds.length % 4) * 450,
            y: 100 + Math.floor(createdNodeIds.length / 4) * 400,
          },
        data,
      }
      byNode.set(id, node)
      if (create) createdNodeIds.push(id)
      commands.push({ type: create ? "createNode" : "updateNode", node })
    } else if (op.type === "delete_node") {
      validate(prev && prev.type !== "director", "找不到可删除的节点。")
      for (const edge of links.values()) if (edge.source === id || edge.target === id) dropLink(edge.id)
      byNode.delete(id)
      commands.push({ type: "deleteNode", nodeId: id })
      deletedNodeIds.push(id)
    } else if (op.type === "move_nodes") {
      const positions = op.positions.map(({ id, x, y }) => {
        const node = byNode.get(id)
        validate(node, "找不到待移动的节点。")
        byNode.set(id, { ...node, position: { x, y } })
        return { nodeId: id, x, y }
      })
      commands.push({ type: "moveNodes", positions })
    } else if (op.type === "connect") {
      validate(
        byNode.has(op.source) && byNode.has(op.target) && op.source !== op.target && !links.has(id),
        "请选择两个不同的已有节点。",
      )
      const edge = { id, source: op.source, target: op.target }
      links.set(id, edge)
      addedConnectionIds.push(id)
      commands.push({ type: "upsertEdge", edge })
    } else if (op.type === "disconnect") dropLink(id)
    else if (op.type === "group_nodes") {
      validate(
        !collections.has(id) && op.ids.length >= 2 && op.ids.every((n) => byNode.has(n)),
        "分组至少需要两个有效节点。",
      )
      const group = { id, title: op.title, nodeIds: op.ids, edgeIds: [] }
      collections.set(id, group)
      commands.push({ type: "upsertGroup", group })
      groupIds.push(id)
    } else if (op.type === "ungroup_nodes") {
      validate(collections.delete(id), "找不到该分组。")
      commands.push({ type: "deleteGroup", groupId: id })
    } else if (op.type === "set_viewport")
      commands.push({ type: "setViewport", viewport: { x: op.x, y: op.y, zoom: op.zoom } })
  }
  for (const group of collections.values()) {
    const nodeIds = group.nodeIds.filter((id) => byNode.has(id)),
      edgeIds = group.edgeIds.filter((id) => links.has(id))
    if (nodeIds.length === group.nodeIds.length && edgeIds.length === group.edgeIds.length) continue
    commands.push(
      nodeIds.length
        ? { type: "upsertGroup", group: { ...group, nodeIds, edgeIds } }
        : { type: "deleteGroup", groupId: group.id },
    )
  }
  return {
    operations: { version: 1, commands },
    changes: { createdNodeIds, deletedNodeIds, addedConnectionIds, removedConnectionIds, groupIds },
  }
}

export function createToolSession(studio, grant, assertActive, changed) {
  const receipts = new Map(),
    reviews = new Map()
  const scope = grant.projectId
  function pending() {
    const waiting = []
    for (const row of reviews.values()) {
      if (row.status !== "pending") continue
      if (row.expires <= Date.now()) {
        row.status = "expired"
        delete row.confirmation
        delete row.key
      } else waiting.push(row)
    }
    return waiting
  }
  function review(id, approve) {
    assertActive()
    const row = reviews.get(id)
    validate(row && row.status === "pending" && row.expires > Date.now(), "申请已处理或过期。")
    if (!approve) {
      row.status = "rejected"
      delete row.confirmation
      delete row.key
      return { status: row.status }
    }
    if (studio.work.project(row.projectId).stateVersion !== row.version) stale()
    const job = studio.jobs.submit(row.key)
    delete row.confirmation
    delete row.key
    row.jobId = job.id
    row.status = "submitted"
    changed(row.projectId)
    return { status: row.status, taskId: job.id }
  }
  function generationStatus(project, id) {
    const request = reviews.get(id)
    if (request && request.projectId !== project.id) denied()
    if (request && !request.jobId)
      return {
        taskId: id,
        status: request.status === "pending" && request.expires <= Date.now() ? "expired" : request.status,
      }
    const job = studio.jobs.get(request?.jobId ?? id)
    if (job.document_id !== project.id) denied()
    return {
      taskId: job.id,
      kind: job.plan.kind,
      status: job.status,
      assetId: job.result?.assetId,
      revisionId: job.result?.revisionId,
      ...(job.result?.text ? { text: job.result.text.slice(0, 16000) } : {}),
    }
  }
  async function perform(name, args) {
    assertActive()
    const projectId = scope ?? args.projectId
    if (scope && args.projectId && scope !== args.projectId) denied()
    if (name === "studio_status") return { connected: true, ...grant }
    if (name === "canvas_list_models") return catalog(studio, args)
    if (name === "prompts_search") {
      const templates = studioSkills.flatMap((s) =>
        s.examples.map((e) => ({ skillId: s.id, skill: s.title, title: e.title, prompt: e.message })),
      )
      return slice(
        templates.filter((s) => contains(args.keyword, s.skill, s.title, s.prompt)),
        args,
      )
    }
    if (name === "skills_search")
      return slice(
        studioSkills
          .filter((s) => contains(args.keyword, s.id, s.title, s.description))
          .map(({ id, title, description, categoryId, requiresImages }) => ({
            id,
            title,
            description,
            categoryId,
            requiresImages,
          })),
        args,
      )
    if (name === "projects_list" && !scope) {
      const result = await studio.list({ limit: args.limit ?? 40, cursor: args.cursor })
      return { items: result.items.map(metadata), nextCursor: result.nextCursor }
    }
    if (name === "project_create") {
      const result = await studio.create({
        title: args.title,
        projectType: args.projectType,
        idempotencyKey: "agent-" + args.requestId,
      })
      changed(result.item.id)
      return metadata(result.item)
    }
    if (name === "assets_list" && !scope) {
      const result = studio.library.list({
        type: args.kind,
        search: args.keyword,
        page: args.page,
        limit: args.limit,
      })
      return { items: result.items.map(assetInfo), total: result.total, page: result.page, hasMore: result.hasMore }
    }
    validate(projectId, "请使用 projects_list 确认目标项目并传入 projectId。")
    const { item: project } = await studio.get({ documentId: projectId })
    assertActive()
    if (name === "projects_list") return { items: [metadata(project)], nextCursor: null }
    const { snapshot } = project
    if (name === "canvas_get_state") {
      const filtered = snapshot.nodes.filter(
        (n) =>
          (!args.types || args.types.includes(n.type)) &&
          contains(args.keyword, n.data.title, n.data.prompt, n.data.outputText),
      )
      const rows = slice(filtered, args)
      return {
        ...metadata(project),
        nodes: rows.items.map((n) => nodeView(n)),
        total: rows.total,
        nextOffset: rows.nextOffset,
        groups: snapshot.groups,
        viewport: snapshot.viewport,
        ...(args.includeConnections === false
          ? {}
          : { edges: snapshot.edges.map(({ id, source, target }) => ({ id, source, target })) }),
      }
    }
    if (name === "canvas_get_nodes") {
      const nodes = snapshot.nodes.filter((node) => args.ids.includes(node.id))
      return {
        ...metadata(project),
        nodes: nodes.map((n) => nodeView(n, true)),
        missingIds: args.ids.filter((id) => !nodes.some((n) => n.id === id)),
      }
    }
    if (name === "writing_list") return slice(studio.work.list(project.id), args)
    if (name === "writing_read") {
      const r = studio.work.revision(projectId, args.revisionId),
        start = args.offset ?? 0,
        end = start + (args.length ?? 12000)
      return {
        id: r.id,
        title: r.title,
        body: r.body.slice(start, end),
        total: r.body.length,
        nextOffset: end < r.body.length ? end : null,
      }
    }
    if (name === "generation_get_status") return generationStatus(project, args.taskId)
    const references = referenced(studio, project)
    function asset(id) {
      if (scope && !references.has(id)) denied()
      return studio.library.file(id)
    }
    if (name === "assets_list" || name === "canvas_list_references") {
      const items = []
      for (const id of references) {
        let file
        try {
          file = asset(id)
        } catch {
          continue
        }
        if ((!args.kind || file.type === args.kind) && contains(args.keyword, file.originalName))
          items.push(assetInfo(file))
      }
      return slice(items, { offset: args.offset ?? ((args.page ?? 1) - 1) * (args.limit ?? 40), limit: args.limit })
    }
    if (name === "canvas_view_image") {
      const file = asset(args.assetId)
      validate(
        ["image/jpeg", "image/png", "image/webp"].includes(file.mimeType) && file.size <= 4194304,
        "请使用不超过 4 MiB 的 PNG、JPEG 或 WebP。",
      )
      return { data: readFileSync(file.path).toString("base64"), mimeType: file.mimeType }
    }
    if (project.stateVersion !== args.expectedStateVersion) stale()
    if (name === "generation_request") {
      validate(args.prompt || args.nodeId, "请提供提示词或指定画布节点。")
      validate(args.kind !== "video" || args.duration, "视频必须明确填写秒数。")
      validate(!args.nodeId || ["image", "video", "text", "audio"].includes(args.kind), "节点不支持该生成类型。")
      validate(pending().length < 8, "待确认请求过多，请先在个人版中处理。")
      args.assetIds?.forEach(asset)
      const { projectId: unused, requestId, expectedStateVersion, ...input } = args
      const { key, ...confirmation } = studio.jobs.prepare({ ...input, documentId: projectId }, { external: true })
      const taskId = randomUUID()
      reviews.set(taskId, {
        taskId,
        projectId,
        version: expectedStateVersion,
        projectTitle: project.title,
        status: "pending",
        key,
        confirmation,
        expires: Date.now() + 300000,
      })
      return { taskId, status: "pending", message: "请用户在个人版确认；此时没有提交到模型服务。" }
    }
    const { operations: ops, changes } = operations(
      project,
      name,
      args,
      name === "canvas_insert_media" ? asset(args.assetId) : null,
    )
    const { item } = await studio.update({
      documentId: project.id,
      expectedStateVersion: project.stateVersion,
      idempotencyKey: "agent-" + args.requestId,
      operations: ops,
    })
    changed(project.id)
    return { ...metadata(item), ...changes }
  }

  async function invoke(name, input, signal) {
    assertActive()
    signal?.throwIfAborted()
    const parsed = parseTool(name, input, grant)
    if (!parsed) denied()
    if (!parsed.success) problem("参数不正确，请检查工具说明及必填字段。")
    const args = parsed.data
    if (!args.requestId) return perform(name, args)
    const hash = createHash("sha256")
      .update(stringifyStableJson([name, args]))
      .digest("hex")
    const prior = receipts.get(args.requestId)
    if (prior) {
      if (hash !== prior.hash) problem("请求编号已用于其他操作。", 409)
      return prior.response
    }
    validate(receipts.size < 2000, "本次连接已达到操作上限，请重新连接。")
    const response = perform(name, args)
    receipts.set(args.requestId, { hash, response })
    try {
      return await response
    } catch (error) {
      receipts.delete(args.requestId)
      throw error
    }
  }
  return { invoke, review, pending: () => pending().map(({ key, ...row }) => row) }
}
