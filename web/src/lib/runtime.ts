export const resolveRuntimeUrl = (path: string) => path
export const buildRuntimeFetchUrl = (path: string, options?: { download?: boolean }) => {
  const url = new URL(path, window.location.origin)
  if (url.origin !== location.origin && url.protocol !== "data:") throw new Error("请先将媒体保存到本地素材库。")
  if (options?.download && url.origin === location.origin) url.searchParams.set("download", "1")
  return url.href
}
