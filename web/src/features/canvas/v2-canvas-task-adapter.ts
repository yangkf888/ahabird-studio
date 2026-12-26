import type { WorkspaceFeedResponse } from "../assets/types"
import type { WorkspaceTask } from "../tasks/types"
import type { CanvasPreviewScope } from "./canvasPreviewBudget"
import type { CanvasSnapshot } from "./types"
import { apiRequest } from "../../lib/api"
import { triggerBrowserDownload } from "../media/browserDownload"
import { mediaPath } from "../assets/api"

type CanvasTaskClient = { get: (workspaceId: string, taskId: string) => Promise<WorkspaceTask> }
type V2TaskPage = { tasks: WorkspaceTask[]; hasMore: boolean; nextCursor: string | null }
type CanvasMediaAdapter = Readonly<{
  hydratePage: (scopeKey: string, page: V2TaskPage) => Promise<WorkspaceFeedResponse>
  download: (scopeKey: string, task: WorkspaceTask) => Promise<void>
}>
const TASK_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const MAX_CONCURRENT_TASK_READS = 6

const readCanvasTaskIds = (snapshot: CanvasSnapshot) =>
  new Set(
    snapshot.nodes
      .filter((node) => node.data.kind !== "text")
      .map((node) => String(node.data.taskId || "").trim())
      .filter((taskId) => TASK_ID.test(taskId)),
  )

export function createV2CanvasTaskAdapter({
  client,
  mediaAdapter,
}: {
  client: CanvasTaskClient
  mediaAdapter: CanvasMediaAdapter
}) {
  const resolvedClient = client
  const resolvedMediaAdapter = mediaAdapter
  const taskCache = new Map<string, Map<string, WorkspaceTask>>()
  const pending = new Map<
    string,
    { scopeKey: string; scope?: CanvasPreviewScope; promise: Promise<WorkspaceTask | undefined> }
  >()
  const readTask = (scopeKey: string, taskId: string, scope?: CanvasPreviewScope) => {
    const current = pending.get(taskId)
    if (current?.scopeKey === scopeKey && current.scope === scope) return current.promise
    const promise = (async () => {
      const task = await resolvedClient.get(scopeKey, taskId)
      scope?.signal.throwIfAborted()
      const hydrated = await resolvedMediaAdapter.hydratePage(scopeKey, {
        tasks: [task],
        hasMore: false,
        nextCursor: null,
      })
      if (!Array.isArray(hydrated.tasks)) throw new TypeError("Canvas Task hydration is invalid")
      return hydrated.tasks.find((item) => String(item.taskId || item.id || "").trim() === taskId)
    })()
    pending.set(taskId, { scopeKey, scope, promise })
    void promise
      .finally(() => {
        if (pending.get(taskId)?.promise === promise) pending.delete(taskId)
      })
      .catch(() => undefined)
    return promise
  }

  const refresh = async (
    scopeKey: string,
    snapshot: CanvasSnapshot,
    scope?: CanvasPreviewScope,
  ): Promise<readonly WorkspaceTask[]> => {
    const wanted = readCanvasTaskIds(snapshot)
    // A node-level preview retry must not discard the other nodes' download identities.
    if (wanted.size === 0) return Object.freeze([])
    const scopedTasks = taskCache.get(scopeKey) ?? new Map<string, WorkspaceTask>()
    taskCache.set(scopeKey, scopedTasks)
    const tasks = new Map<string, WorkspaceTask>()
    const remaining = wanted.values()
    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENT_TASK_READS, wanted.size) }, async () => {
        for (const taskId of remaining) {
          if (scope?.signal.aborted) return
          try {
            const task = await readTask(scopeKey, taskId, scope)
            if (task && !scope?.signal.aborted) {
              tasks.set(taskId, task)
              scopedTasks.set(taskId, task)
            }
          } catch {
            // A deleted or unavailable Task must not hide the other Canvas results.
          }
        }
      }),
    )

    return Object.freeze([...wanted].flatMap((taskId) => (tasks.has(taskId) ? [tasks.get(taskId)!] : [])))
  }
  const download = async (scopeKey: string, taskId: string): Promise<void> => {
    if (!TASK_ID.test(taskId)) throw new TypeError("Canvas Task download identity is invalid")
    const task = taskCache.get(scopeKey)?.get(taskId)
    if (!task) throw new RangeError("Canvas Task download is unavailable before refresh")
    await resolvedMediaAdapter.download(scopeKey, task)
  }

  return Object.freeze({ refresh, download })
}

export type V2CanvasTaskAdapter = ReturnType<typeof createV2CanvasTaskAdapter>

// Coalesce reads from the same tick into a single local SQLite lookup.
function localTaskClient(): CanvasTaskClient {
  let batch = new Map<string, { resolve: (task: WorkspaceTask) => void; reject: (cause: unknown) => void }>()
  async function flush() {
    const current = batch
    batch = new Map()
    try {
      const { tasks } = await apiRequest<{ tasks: WorkspaceTask[] }>("/tasks/read", {
        body: { ids: [...current.keys()] },
      })
      const byId = new Map(tasks.map((t) => [t.id, t]))
      for (const [id, request] of current) {
        const item = byId.get(id)
        if (item) request.resolve(item)
        else request.reject(new Error("找不到画布任务"))
      }
    } catch (e) {
      for (const entry of current.values()) entry.reject(e)
    }
  }
  return {
    get: (_scope, id) =>
      new Promise((resolve, reject) => {
        if (batch.has(id)) void flush()
        if (!batch.size)
          queueMicrotask(() => {
            if (batch.size) void flush()
          })
        batch.set(id, { resolve, reject })
      }),
  }
}

export const taskAdapter = createV2CanvasTaskAdapter({
  client: localTaskClient(),
  mediaAdapter: {
    hydratePage: async (_scope, page) => page,
    download: async (_scope, task) => {
      const { assetId, originalName } = await apiRequest<{ assetId: string; originalName: string }>(
        "/tasks/" + task.id + "/asset",
      )
      triggerBrowserDownload(mediaPath(assetId) + "?download=1", originalName)
    },
  },
})
