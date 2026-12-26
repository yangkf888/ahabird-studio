import { inspectOutputs } from "./output-inspection.js"
import { channelMethod } from "./methods/catalog.js"
import { deliverMedia } from "./delivery.js"
import { planSequence, executeSequence, writingOptions } from "./sequence.js"
import { randomUUID, createHash } from "node:crypto"
import { iso, problem, validate, transaction, pageNumber, text } from "./errors.js"
import { canvasInput, createPlanCompiler } from "./plans.js"
import { createProvider } from "./provider.js"
import { stringifyStableJson } from "../shared/stable-json-stringify.js"

const running = new Set(["queued", "running"])
const digest = (value) => createHash("sha256").update(stringifyStableJson(value)).digest("hex")
const safeStatus = (status) => (running.has(status) || status === "success" ? status : "failed")
const resultMedia = (id) => ({ assetId: id, mediaId: id })
function generation(job) {
  const { plan, result } = job
  return {
    id: job.id,
    documentId: job.document_id,
    nodeId: job.node_id,
    taskId: job.id,
    kind: plan.kind,
    sourceStateVersion: plan.sourceStateVersion,
    routeKey: plan.routeKey,
    status: safeStatus(job.status),
    disposition: "current",
    createdAt: job.created,
    updatedAt: job.updated,
    ...(["image", "video"].includes(plan.kind) ? { ratio: plan.ratio, resolution: plan.resolution } : {}),
    ...(plan.kind === "video"
      ? { duration: plan.duration, generateAudio: !!plan.generateAudio, watermark: !!plan.watermark }
      : {}),
    ...(job.error ? { failure: { code: "GENERATION_FAILED", message: "生成未完成，请在任务中心核对详情。" } } : {}),
    result: result?.assetId
      ? {
          ...resultMedia(result.assetId),
          ...(result.additionalImages ? { additionalImages: result.additionalImages } : {}),
        }
      : result?.text
        ? { text: result.text, nodeId: "text-" + job.id }
        : null,
  }
}
function task(job) {
  const { plan, result } = job
  const mediaKind = plan.kind === "music" ? "audio" : plan.kind
  const mediaItems = (result?.assetId ? [result, ...(result.additionalImages ?? [])] : []).map(({ assetId }) => ({
    ...resultMedia(assetId),
    id: assetId,
    status: "available",
    type: mediaKind,
    viewUrl: "/api/media/" + assetId,
    downloadUrl: "/api/media/" + assetId + "?download=1",
    originUrl: "/api/media/" + assetId,
  }))
  return {
    taskId: job.id,
    id: job.id,
    type: mediaKind,
    canvasNodeId: job.node_id,
    canvasDocumentId: job.document_id,
    status: safeStatus(job.status),
    model: plan.model,
    routeKey: plan.routeKey,
    createdAt: job.created,
    updatedAt: job.updated,
    mediaItems,
    media: mediaItems[0],
    assetId: result?.assetId,
    mediaId: result?.assetId,
    error: job.error,
    errorMessage: job.error,
    prompt: plan.prompt,
  }
}
function summary(job) {
  return {
    id: job.id,
    skill: job.plan.skill,
    skillId: job.plan.skillId,
    ratio: job.plan.ratio,
    resolution: job.plan.resolution,
    duration: job.plan.duration,
    batchIds: job.plan.batchIds,
    kind: job.plan.kind,
    documentId: job.document_id,
    nodeId: job.node_id,
    model: job.plan.model,
    methodName: job.plan.methodName,
    channelName: job.plan.channelName,
    groupName: job.plan.groupName,
    prompt: job.plan.prompt,
    assetIds: job.plan.assetIds,
    status: job.status,
    created: job.created,
    updated: job.updated,
    error: job.error,
    result: job.result,
    resumable: Boolean(job.remote_id && job.status !== "success" && !running.has(job.status)),
  }
}
const parse = (row) => ({ ...row, plan: JSON.parse(row.plan), result: row.result ? JSON.parse(row.result) : null })
export function createJobs(db, library, models, work, provider = createProvider(), voices, objectStorage) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_jobs(
      id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES projects(id), node_id TEXT, plan TEXT NOT NULL,
      creation_key TEXT NOT NULL UNIQUE, status TEXT NOT NULL, result TEXT, remote_id TEXT, error TEXT,
      created TEXT NOT NULL, updated TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_node_jobs ON studio_jobs(document_id,node_id);
  `)
  db.prepare(
    "UPDATE studio_jobs SET status='interrupted',error=?,updated=? WHERE status IN ('queued','running')",
  ).run("服务重启中断了本地任务，请核对上游记录。", iso())
  const approvals = new Map(),
    inflight = new Map()
  const readSnapshot = (id) =>
    JSON.parse(db.prepare("SELECT snapshot FROM projects WHERE id=? AND deleted_at IS NULL").get(id).snapshot)
  const compile = createPlanCompiler({ work, library, models, readSnapshot, objectStorage })
  function get(id) {
    const row = db.prepare("SELECT * FROM studio_jobs WHERE id=?").get(id)
    if (!row) problem("任务不存在。", 404)
    return parse(row)
  }
  function proposalList(id, documentId) {
    const job = get(id)
    validate(
      job.document_id === documentId && job.status === "success" && job.result?.proposals?.length,
      "制作方案不存在，或与当前项目不匹配。",
    )
    return job.result.proposals.map((item) => ({ ...item, conversationId: job.plan.conversationId ?? "main" }))
  }
  function compileRequest(input) {
    if (input.kind === "sequence") return planSequence(work, input, compile)
    if (input.kind !== "proposal") {
      const { plan, confirmation } = compile(input)
      return { plans: [plan], confirmation }
    }
    const items = proposalList(input.jobId, input.documentId)
    const group = input.index === undefined ? items : [items[input.index]]
    validate(group.length && group.every(Boolean), "请选择完整的制作方案。")
    const batch = group.map((item) => {
      const compiled = compile({ ...item, documentId: input.documentId })
      Object.assign(compiled.plan, {
        proposalJobId: input.jobId,
        proposalIndex: items.indexOf(item),
        proposalTitle: item.title,
      })
      return compiled
    })
    const first = batch[0].confirmation
    if (batch.length === 1) return { plans: [batch[0].plan], confirmation: first }
    const uploads = batch.flatMap((item) =>
      item.confirmation.referenceUpload ? [item.confirmation.referenceUpload] : [],
    )
    validate(group.every((item) => item.kind === "image"))
    return {
      plans: batch.map((item) => item.plan),
      confirmation: {
        ...first,
        ...(uploads.length
          ? {
              referenceUpload: {
                ...uploads[0],
                files: [...new Set(uploads.flatMap((item) => item.files))],
                assetIds: [...new Set(uploads.flatMap((item) => item.assetIds))],
              },
            }
          : {}),
        label: "商品套图",
        details: [group.length + " 张图片", "最多 " + group.length + " 次图片生成"],
        files: [...new Set(batch.flatMap(({ confirmation }) => confirmation.files))],
        prompt: batch
          .map(({ confirmation: c }, i) =>
            [
              group[i].title + " · " + c.details.join(" · "),
              c.files.length ? "参考图：" + c.files.join("、") : "",
              c.prompt,
            ]
              .filter(Boolean)
              .join("\n"),
          )
          .join("\n\n"),
      },
    }
  }
  function prepare(input, { external = false } = {}) {
    const { plans, confirmation } = compileRequest(input)
    const key = randomUUID()
    for (const [id, entry] of approvals) if (entry.expires < Date.now()) approvals.delete(id)
    if (approvals.size >= 64) approvals.delete(approvals.keys().next().value)
    approvals.set(key, { input, external, digest: digest(plans), expires: Date.now() + 10 * 60 * 1000 })
    return { ...confirmation, key }
  }

  function complete(job, response, inspection) {
    const p = job.plan,
      id = job.document_id
    const media = (response.media ?? []).map(({ buffer, mime }, i) =>
      library.add(buffer, p.model + "-" + job.id.slice(0, 6) + "-" + (i + 1), mime, {
        source: "generated",
        taskId: job.id,
        documentId: id,
      }),
    )
    const result = media[0]
      ? {
          ...resultMedia(media[0].id),
          ...(media.length > 1 ? { additionalImages: media.slice(1).map((m) => resultMedia(m.id)) } : {}),
        }
      : { text: response.text }
    if (inspection?.length) result.inspection = inspection
    if (response.trace) result.trace = response.trace
    if (response.turns) result.turns = response.turns
    if (response.proposals) result.proposals = response.proposals
    if (response.question) result.question = true
    transaction(db, () => {
      if (p.kind === "stage") {
        // Preserve a late answer as a new candidate. It never adopts or replaces the writer's edits.
        const current = work.latest(id, p.stage, p.chapter)
        const entry = work.save(
          id,
          {
            stage: p.stage,
            chapter: p.chapter,
            title: p.title,
            body: response.text,
            sources: p.sourceIds,
            parentId: current,
          },
          current === p.parentId ? "agent" : "agent-previous-source",
        )
        result.revisionId = entry.id
      } else if (!p.nodeId) {
        if (media.length) {
          db.exec("SAVEPOINT place_media")
          try {
            result.nodeIds = deliverMedia(db, job, media)
            db.exec("RELEASE place_media")
          } catch {
            db.exec("ROLLBACK TO place_media")
            db.exec("RELEASE place_media")
            result.nodeIds = []
          }
        }
        if (response.text && !response.question) {
          const item = work.save(
            id,
            {
              stage: "note-" + job.id,
              chapter: 0,
              title: response.title || Array.from(p.prompt.split("\n")[0]).slice(0, 70).join("") || "创作草稿",
              body: response.text,
            },
            "agent",
          )
          result.revisionId = item.id
        }
        work.addMessage(id, {
          role: "assistant",
          body: response.text || (result.nodeIds?.length ? "已生成并放到画布。" : "已保存至素材库。"),
          assetIds: media.map((m) => m.id),
          revisionId: result.revisionId,
          jobId: job.id,
        })
      }
      db.prepare("UPDATE studio_jobs SET status='success',updated=?,result=?,error=NULL WHERE id=?").run(
        iso(),
        JSON.stringify(result),
        job.id,
      )
    })
  }
  let closed = false
  const queue = []
  function drain() {
    while (!closed && inflight.size < 3 && queue.length) {
      const next = queue.shift()
      const current = get(next.id)
      if (current.status !== "queued") continue
      start(current, next.connection)
    }
  }
  function enqueue(id, connection) {
    queue.push({ id, connection })
    drain()
  }
  function start(job, connection) {
    const controller = new AbortController()
    inflight.set(job.id, controller)
    db.prepare("UPDATE studio_jobs SET status='running',updated=?,error=NULL WHERE id=?").run(iso(), job.id)
    void Promise.resolve().then(async () => {
      try {
        if (closed || controller.signal.aborted) return
        if (job.plan.kind === "sequence") {
          const result = await executeSequence({
            plan: job.plan,
            work,
            provider,
            compile,
            connection,
            files: job.plan.assetIds.map((id) => library.file(id)),
            db,
            jobId: job.id,
            signal: controller.signal,
            models,
          })
          if (!closed && !controller.signal.aborted)
            db.prepare("UPDATE studio_jobs SET status='success',updated=?,result=?,error=NULL WHERE id=?").run(
              iso(),
              JSON.stringify(result),
              job.id,
            )
          return
        }
        if (!models.isCurrent(connection.version)) problem("服务配置已变更，请核对后重新提交。", 409)
        const boundVoice = job.plan.voice?.startsWith("cloned:")
          ? voices.resolve(job.plan.voice, connection)
          : undefined
        const output = await provider.execute(
          job.plan,
          connection,
          job.plan.assetIds.map((id) => library.file(id)),
          {
            signal: controller.signal,
            remoteId: job.remote_id,
            boundVoice,
            onProgress: (trace) => {
              if (!closed && !controller.signal.aborted)
                db.prepare("UPDATE studio_jobs SET result=?,updated=? WHERE id=?").run(
                  JSON.stringify({ trace }),
                  iso(),
                  job.id,
                )
            },
            onSubmitted: (remoteId) => {
              if (!closed)
                db.prepare("UPDATE studio_jobs SET remote_id=?,updated=? WHERE id=?").run(remoteId, iso(), job.id)
            },
          },
        )
        const inspection = job.plan.inspectMedia
          ? await inspectOutputs(job.plan, output.media, controller.signal)
          : undefined
        if (!closed && !controller.signal.aborted) complete(job, output, inspection)
      } catch (error) {
        if (!closed && !controller.signal.aborted) {
          const message =
            error.name === "StudioError" ? error.message : "保存或处理生成结果失败，请在服务商处核对记录。"
          db.prepare("UPDATE studio_jobs SET status='failed',error=?,updated=? WHERE id=?").run(
            message,
            iso(),
            job.id,
          )
        }
      } finally {
        inflight.delete(job.id)
        drain()
      }
    })
  }

  function submit(key) {
    text(key)
    const previous = db.prepare("SELECT * FROM studio_jobs WHERE creation_key=?").get(key)
    if (previous) return summary(parse(previous))
    const saved = approvals.get(key)
    if (!saved || saved.expires < Date.now()) problem("确认已过期，请重新检查生成方案。", 409)
    const { plans } = compileRequest(saved.input)
    if (digest(plans) !== saved.digest)
      problem("模型、上传通道、原稿或参考素材有变化，请重新核对后确认。", 409, "STUDIO_STALE_PLAN")
    const connections = plans.map((plan) => models.resolve(plan.lane, plan.routeKey))
    const ids = plans.map(() => randomUUID()),
      now = iso()
    transaction(db, () => {
      plans.forEach((plan, index) => {
        const id = ids[index]
        if (index === 0 && plans.length > 1) plan.batchIds = ids
        work.project(plan.documentId)
        if (
          ["stage", "sequence"].includes(plan.kind) &&
          db
            .prepare(
              "SELECT 1 FROM studio_jobs WHERE document_id=? AND status IN ('running','queued') AND json_extract(plan,'$.kind') IN ('stage','sequence')",
            )
            .get(plan.documentId)
        )
          problem("这个项目已有写作任务，请等待完成或先停止。", 409)
        if (
          plan.nodeId &&
          db
            .prepare(
              "SELECT 1 FROM studio_jobs WHERE document_id=? AND node_id=? AND status IN ('running','queued')",
            )
            .get(plan.documentId, plan.nodeId)
        )
          problem("此节点正在运行，暂时不能重复提交。", 409)
        db.prepare(
          "INSERT INTO studio_jobs(id,document_id,node_id,plan,creation_key,status,created,updated) VALUES(?,?,?,?,?,'queued',?,?)",
        ).run(
          id,
          plan.documentId,
          plan.nodeId,
          JSON.stringify(plan),
          index === 0 ? key : key + "-" + index,
          now,
          now,
        )
        if (!plan.nodeId && !["stage", "sequence"].includes(plan.kind)) {
          work.addMessage(plan.documentId, {
            role: "user",
            body: plan.prompt,
            assetIds: plan.assetIds,
            skillId: plan.skillId,
            jobId: id,
          })
          if (
            !saved.external &&
            saved.input.kind !== "proposal" &&
            ["canvas", "commerce"].includes(plan.projectType)
          )
            work.saveBrief(plan.documentId, { message: "", assetIds: [] })
        }
      })
    })
    approvals.delete(key)
    ids.forEach((id, index) => enqueue(id, connections[index]))
    return summary(get(ids[0]))
  }
  function stop(id) {
    const job = get(id)
    if (running.has(job.status)) {
      inflight.get(id)?.abort()
      db.prepare("UPDATE studio_jobs SET status='cancelled',error=?,updated=? WHERE id=?").run(
        "已停止本地处理，上游可能仍在运行。",
        iso(),
        id,
      )
    }
    return summary(get(id))
  }
  function resume(id) {
    const job = get(id)
    if (
      !job.remote_id ||
      job.plan.kind !== "video" ||
      job.status === "success" ||
      running.has(job.status) ||
      inflight.has(id)
    )
      problem("该任务无法继续查询。", 409)
    const connection = models.resolve("video", job.plan.routeKey)
    validate(
      connection.model === job.plan.model &&
        (!job.plan.modelBinding || job.plan.modelBinding === connection.binding),
      "请恢复提交时的渠道、分组和模型配置。",
    )
    db.prepare("UPDATE studio_jobs SET status='queued',updated=?,error=NULL WHERE id=?").run(iso(), id)
    // Older jobs predate per-model overrides, and used the channel protocol.
    enqueue(id, { ...connection, callMethod: job.plan.videoMethod ?? channelMethod(connection.protocol, "video") })
    return summary(get(id))
  }
  function current(id) {
    work.project(id)
    const snapshot = readSnapshot(id)
    const nodes = new Map(snapshot.nodes.map((node) => [node.id, node]))
    const latest = db
      .prepare(
        `SELECT * FROM studio_jobs WHERE rowid IN
      (SELECT max(rowid) FROM studio_jobs WHERE document_id=? AND node_id IS NOT NULL GROUP BY node_id)`,
      )
      .all(id)
    return latest
      .map(parse)
      .filter((job) => {
        const node = nodes.get(job.node_id)
        if (!node || node.type !== job.plan.kind) return false
        if (node.data.taskId === job.id) return true
        if (node.data.taskId || node.data.assetId || !node.data.prompt || node.data.prompt !== job.plan.nodePrompt)
          return false
        try {
          const current = canvasInput(snapshot, node.id, node.type)
          return (
            current.prompt === job.plan.prompt &&
            JSON.stringify(current.assetIds) === JSON.stringify(job.plan.assetIds)
          )
        } catch {
          return false
        }
      })
      .map(generation)
  }
  function page(query) {
    const size = pageNumber(query.limit, 40, 100)
    const offset = (pageNumber(query.page, 1, 10000000) - 1) * size
    const conditions = [],
      values = []
    if (query.status && query.status !== "all") {
      const active =
        query.status === "running"
          ? ["running", "queued"]
          : query.status === "failed"
            ? ["failed", "interrupted"]
            : [query.status]
      conditions.push("j.status IN (" + active.map(() => "?").join(",") + ")")
      values.push(...active)
    }
    if (query.kind && query.kind !== "all") {
      conditions.push("json_extract(j.plan,'$.kind')=?")
      values.push(query.kind)
    }
    if (query.q?.trim()) {
      conditions.push(
        "(instr(lower(json_extract(j.plan,'$.prompt')),lower(?))>0 OR instr(lower(p.title),lower(?))>0 OR instr(lower(json_extract(j.plan,'$.model')),lower(?))>0)",
      )
      values.push(...Array(3).fill(text(query.q, 200)))
    }
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : ""
    const rows = db
      .prepare(
        `SELECT j.id,j.status,j.created,j.document_id AS documentId,
        p.title AS projectTitle,p.project_type AS projectType,p.deleted_at IS NOT NULL AS archived,
        json_extract(j.plan,'$.kind') AS kind,json_extract(j.plan,'$.model') AS model,json_extract(j.plan,'$.channelName') AS channelName,json_extract(j.plan,'$.groupName') AS groupName,
        substr(json_extract(j.plan,'$.prompt'),1,180) AS prompt,json_extract(j.result,'$.assetId') AS preview
      FROM studio_jobs j JOIN projects p ON p.id=j.document_id${where}
      ORDER BY j.rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(...values, size + 1, offset)
    return { items: rows.slice(0, size), hasMore: rows.length > size }
  }
  function handle({ area, id, action, method, read, query, body }) {
    if (area === "jobs") {
      if (read && id === "history") return page(query)
      if (read && id === "writing-options") return writingOptions()
      if (read && id) return summary(get(id))
      if (read) return page(query).items
      if (method === "POST") {
        if (id === "prepare") return prepare(body)
        if (id === "submit") return submit(body.key)
        if (action === "stop") return stop(id)
        if (action === "resume") return resume(id)
      }
    }
    if (area === "generations" && read) return id ? generation(get(id)) : current(query.documentId)
    if (area === "tasks") {
      if (id === "read" && method === "POST") {
        validate(Array.isArray(body.ids) && body.ids.length <= 500)
        return {
          tasks: body.ids.flatMap((id) => {
            const row = db.prepare("SELECT * FROM studio_jobs WHERE id=?").get(id)
            return row ? [task(parse(row))] : []
          }),
        }
      }
      if (id && action === "asset" && read) {
        const assetId = get(id).result?.assetId
        if (!assetId) problem("任务暂时没有可下载的素材。", 404)
        return { assetId, originalName: library.file(assetId).originalName }
      }
      if (!id && read) {
        const limit = pageNumber(query.limit, 40),
          offset = Number(query.cursor || 0)
        validate(Number.isSafeInteger(offset) && offset >= 0)
        const results = db
          .prepare(
            "SELECT * FROM studio_jobs WHERE status='success' AND json_extract(plan,'$.kind') IN ('image','video','audio','music') ORDER BY rowid DESC LIMIT ? OFFSET ?",
          )
          .all(limit + 1, offset)
        return {
          tasks: results.slice(0, limit).map(parse).map(task),
          hasMore: results.length > limit,
          nextCursor: results.length > limit ? String(offset + limit) : null,
        }
      }
    }
  }
  function active(documentId) {
    return db
      .prepare(
        "SELECT id,status,json_extract(plan,'$.kind') AS kind,json_extract(plan,'$.conversationId') AS conversationId,updated FROM studio_jobs WHERE document_id=? AND status IN ('queued','running') ORDER BY rowid DESC",
      )
      .all(documentId)
  }
  return {
    get,
    active,
    proposalList,
    handle,
    prepare,
    submit,
    stop,
    resume,
    close() {
      closed = true
      for (const controller of inflight.values()) controller.abort()
      inflight.clear()
      queue.length = 0
      approvals.clear()
    },
  }
}
