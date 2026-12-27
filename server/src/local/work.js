import { randomUUID } from "node:crypto"
import { iso, problem, validate, text, transaction } from "./errors.js"
import { currentBuiltinAgentSkillIds } from "../modules/agents/agent-skill-spec.js"
import { novelIntake, novelTarget } from "./novel-input.js"
import { episodeSettings } from "./comic-progress.js"

export const novelStages = [
  ["brief", "创作简报"],
  ["bible", "小说设定"],
  ["macro", "全书大纲"],
  ["outline", "分章细纲"],
  ["plan", "制作卡"],
  ["draft", "章节正文"],
  ["review", "审稿"],
  ["revision", "修订稿"],
  ["memory", "章节记忆"],
  ["verification", "修订核验"],
]
export const comicStages = [
  ["source", "改编原文"],
  ["script", "一提剧本"],
  ["subjects", "二提主体"],
  ["shots", "三提分镜"],
  ["memory", "承接记忆"],
]
export const chapters = new Set([
  "plan",
  "draft",
  "review",
  "revision",
  "memory",
  "verification",
  "source",
  "script",
  "subjects",
  "shots",
  "outline",
])
export function createWorkspace(db, library, personalSkills) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_briefs (document_id TEXT PRIMARY KEY REFERENCES projects(id), value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS studio_revisions(
      id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES projects(id), stage TEXT NOT NULL, chapter INTEGER NOT NULL,
      title TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL, origin TEXT NOT NULL,
      parent_id TEXT, sources TEXT NOT NULL, adopted INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS revision_search ON studio_revisions(document_id,stage,chapter);
    CREATE TABLE IF NOT EXISTS studio_novel_targets (
      revision_id TEXT PRIMARY KEY REFERENCES studio_revisions(id) ON DELETE CASCADE,
      chapters INTEGER NOT NULL, words INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_novel_extensions (
      revision_id TEXT NOT NULL REFERENCES studio_revisions(id) ON DELETE CASCADE,
      job_id TEXT PRIMARY KEY, previous_chapters INTEGER NOT NULL, chapters INTEGER NOT NULL,
      words INTEGER NOT NULL, created TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_novel_extension_by_input ON studio_novel_extensions(revision_id);
    CREATE TABLE IF NOT EXISTS studio_writing_outputs (
      revision_id TEXT PRIMARY KEY REFERENCES studio_revisions(id) ON DELETE CASCADE, value TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_conversation (
      id TEXT PRIMARY KEY,document_id TEXT NOT NULL REFERENCES projects(id),role TEXT NOT NULL,body TEXT NOT NULL,
      created TEXT NOT NULL,skill_id TEXT,assets TEXT NOT NULL,revision_id TEXT,job_id TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS conversation_search ON studio_conversation(document_id);
    CREATE TABLE IF NOT EXISTS studio_inputs (
      document_id TEXT NOT NULL REFERENCES projects(id), asset_id TEXT NOT NULL REFERENCES assets(id),
      PRIMARY KEY(document_id,asset_id)
    ) STRICT;
  `)
  function project(id) {
    const item = db
      .prepare(
        "SELECT id,title,project_type AS projectType,state_version AS stateVersion FROM projects WHERE id=? AND deleted_at IS NULL",
      )
      .get(id)
    if (!item) problem("项目不存在或已移除。", 404, "CANVAS_DOCUMENT_NOT_FOUND")
    return item
  }
  function validateDraft(data) {
    validate(
      data && typeof data === "object" && typeof data.message === "string" && data.message.length <= 500000,
      "输入请控制在 50 万字以内。",
    )
    validate(
      !data.skillId || currentBuiltinAgentSkillIds.has(data.skillId) || personalSkills.has(data.skillId),
      "请选择有效的 Skill。",
    )
    const assetIds = data.assetIds ?? []
    validate(Array.isArray(assetIds) && assetIds.length <= 50, "一次最多引用 50 份素材。")
    for (const assetId of assetIds) library.file(assetId)
    return {
      message: data.message,
      assetIds: [...new Set(assetIds)],
      skillId: data.skillId || undefined,
      mode: ["agent", "text", "image", "video", "audio", "music"].includes(data.mode) ? data.mode : undefined,
      output: Object.fromEntries(
        ["routeKey", "ratio", "resolution", "voice", "rate", "duration", "instrumental", "imageCount"]
          .filter((k) => ["string", "number", "boolean"].includes(typeof data.output?.[k]))
          .map((k) => [k, data.output[k]]),
      ),
    }
  }
  function remember(id, assets) {
    const keep = db.prepare("INSERT OR IGNORE INTO studio_inputs VALUES(?,?)")
    for (const asset of assets) keep.run(id, asset)
  }
  function saveBrief(id, input) {
    const draft = validateDraft(input)
    db.prepare(
      "INSERT INTO studio_briefs VALUES(?,?) ON CONFLICT(document_id) DO UPDATE SET value=excluded.value",
    ).run(id, JSON.stringify(draft))
    remember(id, draft.assetIds)
    return draft
  }
  function readBrief(id) {
    const entry = db.prepare("SELECT value FROM studio_briefs WHERE document_id=?").get(id)
    return entry ? JSON.parse(entry.value) : { message: "", assetIds: [] }
  }
  function stageInfo(id, stage, chapter = 0) {
    const p = project(id)
    const stages = p.projectType === "novel" ? novelStages : p.projectType === "comic" ? comicStages : []
    const label = stages.find(([key]) => stage === key)?.[1]
    if (!label && !/^(note|prompt|document)-[a-zA-Z0-9_-]{1,80}$/.test(stage)) problem("项目中不存在该创作阶段。")
    validate(
      Number.isSafeInteger(chapter) &&
        chapter >= 0 &&
        chapter <= 10000 &&
        (chapters.has(stage) ? chapter > 0 : chapter === 0),
    )
    return { label, p }
  }
  function revision(id, revisionId) {
    const found = db.prepare("SELECT * FROM studio_revisions WHERE document_id=? AND id=?").get(id, revisionId)
    if (!found) problem("找不到对应的文稿版本。", 404)
    return { ...found, sources: JSON.parse(found.sources) }
  }
  function latest(id, stage, chapter) {
    return (
      db
        .prepare(
          "SELECT id FROM studio_revisions WHERE document_id=? AND stage=? AND chapter=? ORDER BY rowid DESC LIMIT 1",
        )
        .get(id, stage, chapter)?.id ?? null
    )
  }
  function list(id) {
    return db
      .prepare(
        `SELECT id,stage,title,chapter,created,adopted,origin,parent_id AS parentId,sources,length(body) AS characters,
          (SELECT json_extract(value,'$.assessment') FROM studio_writing_outputs WHERE revision_id=studio_revisions.id) AS assessment
        FROM studio_revisions WHERE document_id=? ORDER BY rowid DESC`,
      )
      .all(id)
      .map(({ assessment, ...item }) => ({
        ...item,
        sources: JSON.parse(item.sources),
        adopted: !!item.adopted,
        ...(assessment ? { assessment: JSON.parse(assessment) } : {}),
      }))
  }
  function novelInput(id, rows) {
    const confirmed = rows.find((r) => r.stage === "brief" && r.adopted)
    const draft = confirmed ?? rows.find((r) => r.stage === "brief")
    const message = draft ? revision(id, draft.id).body : readBrief(id).message
    const stored =
      draft &&
      db
        .prepare(
          "SELECT chapters AS targetChapters, words AS targetWordsPerChapter FROM studio_novel_targets WHERE revision_id=?",
        )
        .get(draft.id)
    const extension =
      confirmed &&
      db
        .prepare(
          "SELECT chapters AS targetChapters, words AS targetWordsPerChapter, job_id AS extensionId FROM studio_novel_extensions WHERE revision_id=? ORDER BY rowid DESC LIMIT 1",
        )
        .get(confirmed.id)
    // Numeric suggestions are only for an unconfirmed form or an older brief
    // without saved targets. Never derive a chat command from the old brief.
    return { ...(extension ?? stored ?? novelIntake(message)), inputRevisionId: confirmed?.id ?? null }
  }
  // Appending chapters changes the writing budget only. Replacing the brief
  // itself would invalidate the entire adopted chain that the sequel needs.
  function extendNovelTarget(id, jobId, extension) {
    const current = novelInput(id, list(id))
    const { inputRevisionId, previous, targetChapters, targetWordsPerChapter } = extension
    novelTarget(extension)
    if (
      !inputRevisionId ||
      current.inputRevisionId !== inputRevisionId ||
      previous !== current.targetChapters ||
      current.targetWordsPerChapter !== targetWordsPerChapter ||
      targetChapters <= previous
    )
      problem("创作目标已变化，请重新核对续写范围。", 409, "STUDIO_REVISION_CONFLICT")
    db.prepare("INSERT INTO studio_novel_extensions VALUES (?, ?, ?, ?, ?, ?)").run(
      inputRevisionId,
      jobId,
      previous,
      targetChapters,
      targetWordsPerChapter,
      iso(),
    )
  }
  function saveNovelInput(id, input) {
    validate(project(id).projectType === "novel", "仅小说项目可保存创作目标。")
    const target = novelTarget(input)
    const body = text(input.body, 500000)
    const row = save(id, { stage: "brief", body, parentId: input.parentId })
    db.prepare("INSERT INTO studio_novel_targets VALUES(?, ?, ?)").run(
      row.id,
      target.targetChapters,
      target.targetWordsPerChapter,
    )
    adopt(id, row.id, input.expected)
    return { id: row.id, ...target }
  }
  function saveComicInput(id, input) {
    validate(project(id).projectType === "comic", "仅漫剧项目可确认剧集来源。")
    const episode = episodeSettings(input)
    const chapter = input.chapter,
      rows = list(id)
    const prior = rows.find((r) => r.chapter === chapter - 1 && r.stage === "memory" && r.adopted)
    if (chapter > 1 && !prior) problem("请先核对并采用上一集的承接记忆。", 409)
    const body = text(input.body, 500000)
    const row = save(id, {
      stage: "source",
      chapter,
      body,
      parentId: input.parentId,
      title: "第 " + chapter + " 集 · 改编原文",
    })
    db.prepare("INSERT INTO studio_writing_outputs VALUES(?,?)").run(row.id, JSON.stringify({ episode }))
    adopt(id, row.id, input.expected)
    if (episode.sourceMode === "script") {
      const previous = rows.find((r) => r.chapter === chapter && r.stage === "script")
      if ((input.scriptParentId ?? null) !== (previous?.id ?? null))
        problem("原剧本已更新，请核对后再导入。", 409)
      const script = save(id, {
        stage: "script",
        chapter,
        body,
        title: "第 " + chapter + " 集 · 正式剧本",
        parentId: previous?.id,
        sources: [row.id, ...(prior ? [prior.id] : [])],
      })
      const confirmed = list(id).find((r) => r.chapter === chapter && r.stage === "script" && r.adopted)
      adopt(id, script.id, confirmed?.id)
    }
    return { id: row.id, episode }
  }
  function writingData(id, revisionId) {
    const entry = db
      .prepare(
        "SELECT value FROM studio_writing_outputs JOIN studio_revisions ON revision_id=id WHERE document_id=? AND id=?",
      )
      .get(id, revisionId)
    return entry ? JSON.parse(entry.value) : null
  }
  function save(id, input, origin = "manual") {
    const { stage, chapter = 0, sources = [] } = input
    const { label } = stageInfo(id, stage, chapter)
    validate(Array.isArray(sources) && sources.length <= 500)
    for (const r of sources) revision(id, r)
    const parent = latest(id, stage, chapter)
    if ((input.parentId ?? null) !== parent)
      problem("这份文稿有更新，请保留修改并重新读取。", 409, "STUDIO_REVISION_CONFLICT")
    const body = input.body
    validate(
      typeof body === "string" && body.trim().length && Array.from(body).length <= 500000,
      "文稿不能为空，单份最多 50 万字。",
    )
    const ref = randomUUID()
    db.prepare(
      "INSERT INTO studio_revisions(id,document_id,stage,chapter,title,body,created,origin,parent_id,sources) VALUES(?,?,?,?,?,?,?,?,?,?)",
    ).run(
      ref,
      id,
      stage,
      chapter,
      text(input.title || label || "文稿"),
      body,
      iso(),
      origin,
      parent,
      JSON.stringify(sources),
    )
    if (origin === "agent" && input.writingData)
      db.prepare("INSERT INTO studio_writing_outputs VALUES(?,?)").run(ref, JSON.stringify(input.writingData))
    return revision(id, ref)
  }
  function adopt(id, ref, expected) {
    const target = revision(id, ref)
    const current = db
      .prepare("SELECT id FROM studio_revisions WHERE document_id=? AND stage=? AND chapter=? AND adopted=1")
      .get(id, target.stage, target.chapter)
    if ((current?.id ?? null) !== (expected ?? null)) problem("采用版本已变化，请重新核对。", 409)
    const items = list(id)
    const active = new Set(items.filter((r) => r.adopted).map((r) => r.id))
    if (target.stage === "memory" && target.sources.length) {
      const revised = items.find((r) => r.adopted && r.chapter === target.chapter && r.stage === "revision")
      if (revised && !target.sources.includes(revised.id))
        problem("正文已修订，请按当前正文重新整理承接记忆。", 409)
    }
    const displaced = new Set(current && current.id !== ref ? [current.id] : [])
    if (target.stage === "revision" && current?.id !== ref) {
      const memory = items.find((r) => r.stage === "memory" && r.chapter === target.chapter && r.adopted)
      if (memory) displaced.add(memory.id)
    }
    for (const item of items.slice().reverse())
      if (item.sources.some((source) => displaced.has(source))) displaced.add(item.id)
    if (target.sources.some((source) => !active.has(source))) problem("所依赖的上游文稿已变化，请先核对内容。", 409)
    const clear = db.prepare("UPDATE studio_revisions SET adopted=0 WHERE id=?")
    for (const key of displaced) clear.run(key)
    db.prepare("UPDATE studio_revisions SET adopted=1 WHERE id=?").run(ref)
    return { id: ref, affected: displaced.size }
  }
  function addMessage(id, { role, body, skillId, assetIds = [], revisionId, jobId }) {
    const ref = randomUUID()
    db.prepare("INSERT INTO studio_conversation VALUES(?,?,?,?,?,?,?,?,?)").run(
      ref,
      id,
      role,
      body,
      iso(),
      skillId ?? null,
      JSON.stringify(assetIds),
      revisionId ?? null,
      jobId ?? null,
    )
    remember(id, assetIds)
    return ref
  }
  // Existing messages have no conversation field. Treat them as the first
  // thread, and use the immutable job plan for both halves of later turns.
  const conversation = "coalesce(json_extract(j.plan,'$.conversationId'),'main')"
  function conversationId(value = "main") {
    validate(
      typeof value === "string" &&
        (value === "main" || /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)),
      "对话编号无效。",
    )
    return value
  }
  function conversations(id) {
    return db
      .prepare(
        `WITH summary AS (
      SELECT ${conversation} AS thread, min(c.rowid) AS first_row, max(c.rowid) AS last_row, count(*) AS messages
      FROM studio_conversation c LEFT JOIN studio_jobs j ON j.id=c.job_id AND j.document_id=c.document_id
      WHERE c.document_id=? GROUP BY thread
    ) SELECT s.thread AS id, substr(first.body,1,72) AS title, last.created AS updated, s.messages
      FROM summary s JOIN studio_conversation first ON first.rowid=s.first_row
      JOIN studio_conversation last ON last.rowid=s.last_row ORDER BY s.last_row DESC`,
      )
      .all(id)
  }
  function messages(id, limit = 200, thread) {
    return db
      .prepare(
        `SELECT c.id,c.role,c.body,c.created,c.skill_id AS skillId,c.assets,c.revision_id AS revisionId,c.job_id AS jobId,
              json_extract(j.plan,'$.skill') AS skillTitle, json_extract(j.plan,'$.kind') AS outputKind,
              CASE WHEN c.role='assistant' AND json_extract(j.plan,'$.kind') IN ('agent','text')
                    AND json_type(j.result,'$.activity') IS NULL AND json_type(j.result,'$.trace')='array'
                  THEN json_set(json_remove(j.result,'$.text'),'$.previousModel',
                    json_object('model',json_extract(j.plan,'$.model'),'lane',json_extract(j.plan,'$.lane'),
                                'method',json_extract(j.plan,'$.methodName')))
                  WHEN c.role='assistant' THEN json_remove(j.result,'$.text') END AS outputResult
           FROM studio_conversation c LEFT JOIN studio_jobs j ON j.id=c.job_id AND j.document_id=c.document_id
          WHERE c.document_id=? AND (? IS NULL OR ${conversation}=?) ORDER BY c.rowid DESC LIMIT ?`,
      )
      .all(id, thread ?? null, thread ?? null, limit)
      .reverse()
      .map(({ assets, outputResult, outputKind, ...row }) => ({
        ...row,
        assetIds: JSON.parse(assets),
        ...(outputResult ? { output: { kind: outputKind, result: JSON.parse(outputResult) } } : {}),
      }))
  }
  function load(id) {
    const p = project(id)
    const draft = readBrief(id)
    const threads = conversations(id)
    const active = threads[0]?.id ?? "main"
    return {
      project: p,
      draft: {
        ...draft,
        assets: draft.assetIds.map((assetId) => {
          const { id, type, originalName, publicUrl } = library.file(assetId)
          return { id, type, originalName, publicUrl }
        }),
      },
      revisions: list(id),
      conversations: threads,
      conversationId: active,
      messages: messages(id, 200, active),
    }
  }
  function handle({ area, id, action, read, body, method, query }) {
    if (area !== "work" || !id) return
    project(id)
    if (read && action === "messages") return messages(id, 200, conversationId(query?.conversationId))
    if (read) return action ? revision(id, action) : load(id)
    if (method !== "POST") return
    return transaction(db, () => {
      if (action === "novel-input") return saveNovelInput(id, body)
      if (action === "comic-input") return saveComicInput(id, body)
      if (action === "brief") return saveBrief(id, body)
      if (action === "save") return save(id, body)
      if (action === "adopt") return adopt(id, body.id, body.expected)
    })
  }
  return {
    personalSkills,
    project,
    saveBrief,
    readBrief,
    novelInput,
    extendNovelTarget,
    writingData,
    saveNovelInput,
    validateDraft,
    stageInfo,
    revision,
    latest,
    list,
    save,
    adopt,
    addMessage,
    conversationId,
    messages,
    load,
    handle,
  }
}
