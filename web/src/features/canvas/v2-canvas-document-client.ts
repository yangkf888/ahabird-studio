import type { CanvasDocumentOperations } from "./canvasDocumentOperations"
import { apiRequest } from "../../lib/api"
export type V2CanvasSafeSnapshot = Readonly<Record<string, unknown>>
export type V2CanvasProjectType = "canvas" | "novel" | "comic" | "commerce"
export type V2CanvasDocumentSummary = Readonly<{
  id: string
  title: string
  projectType: V2CanvasProjectType
  coverAssetId: string | null
  stateVersion: number
  createdAt: string
  updatedAt: string
}>
export type V2CanvasDocument = Readonly<
  Omit<V2CanvasDocumentSummary, "projectType"> & { snapshot: V2CanvasSafeSnapshot }
>
export type V2CanvasDocumentPage = Readonly<{
  items: readonly V2CanvasDocumentSummary[]
  nextCursor: string | null
}>
export type V2CanvasDocumentPatch = Readonly<{
  expectedStateVersion: number
  title?: string
  snapshot?: V2CanvasSafeSnapshot
  operations?: CanvasDocumentOperations
  coverAssetId?: string | null
}>

export type V2CanvasDocumentClient = ReturnType<typeof createV2CanvasDocumentClient>
export function createV2CanvasDocumentClient() {
  const result = async (path: string, body?: unknown, method?: string) =>
    (await apiRequest<{ item: V2CanvasDocument }>(path, { method, body })).item
  return {
    supportsOperations: true,
    list: ({ limit, cursor }: { limit: number; cursor?: string }) =>
      apiRequest<V2CanvasDocumentPage>(
        `/projects?limit=${limit}${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`,
      ),
    get: (id: string) => result("/projects/" + id),
    create: (idempotencyKey: string, input: { title: string; snapshot: V2CanvasSafeSnapshot }) =>
      result("/projects", { ...input, idempotencyKey }),
    update: (id: string, idempotencyKey: string, input: V2CanvasDocumentPatch) =>
      result("/projects/" + id, { ...input, idempotencyKey }, "PATCH"),
    delete: (id: string, idempotencyKey: string, expectedStateVersion: number) =>
      apiRequest<{ id: string }>("/projects/" + id, {
        method: "DELETE",
        body: { expectedStateVersion, idempotencyKey },
      }),
    downloadBundle: (id: string, input: { nodeIds: readonly string[]; expectedStateVersion: number }) =>
      apiRequest<{ url: string; fileName: string; includedCount: number }>("/projects/" + id + "/bundle", {
        body: input,
      }),
  }
}
