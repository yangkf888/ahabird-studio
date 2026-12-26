import { useEffect, useState } from "react"
import type { RuntimeModelSceneCatalogResponse } from "./catalog"
import { apiRequest } from "../../lib/api"
import { onModelChange } from "../../app/ui/model-changes"
export type ModelSceneCatalogStatus = "idle" | "loading" | "ready" | "error"
export function useModelSceneCatalog(
  _scope: string | null,
  _scenes: string[],
  { enabled, onStatusChange }: { enabled: boolean; onStatusChange: (s: ModelSceneCatalogStatus) => void },
) {
  const [catalog, setCatalog] = useState<RuntimeModelSceneCatalogResponse | null>(null)
  useEffect(() => {
    if (!enabled) {
      onStatusChange("idle")
      return
    }
    let request: AbortController | undefined
    const load = () => {
      request?.abort()
      request = new AbortController()
      const { signal } = request
      onStatusChange("loading")
      apiRequest<RuntimeModelSceneCatalogResponse>("/models", { signal })
        .then((c) => {
          if (!signal.aborted) {
            setCatalog(c)
            onStatusChange("ready")
          }
        })
        .catch(() => {
          if (!signal.aborted) onStatusChange("error")
        })
    }
    load()
    const unsubscribe = onModelChange(load)
    return () => {
      request?.abort()
      unsubscribe()
    }
  }, [enabled, onStatusChange])
  return catalog
}
