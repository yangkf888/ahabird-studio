export class StudioError extends Error {
  readonly code: string
  readonly status: number
  readonly retryable: boolean
  constructor({
    message,
    code,
    status,
    retryable = false,
  }: {
    message: string
    code: string
    status: number
    retryable?: boolean
  }) {
    super(message)
    this.name = "StudioError"
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}
export const getRequestErrorCode = (error: unknown) =>
  error && typeof error === "object" && "code" in error ? String(error.code) : ""
export const normalizeRequestErrorMessage = (error: unknown, fallback = "操作未完成，请稍后重试。") =>
  error instanceof Error && error.message ? error.message : fallback
export const buildAuthenticatedRequestHeaders = (_scope?: string) => ({ "X-Studio-Client": "local" })
export const localScope = "studio"
export async function apiRequest<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    signal?: AbortSignal
    headers?: Record<string, string>
    token?: string
  } = {},
): Promise<T> {
  const raw = options.body instanceof Blob
  const headers = new Headers(options.headers)
  headers.set("X-Studio-Client", "local")
  if (!raw && options.body !== undefined) headers.set("Content-Type", "application/json")
  const response = await fetch("/api" + path, {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers,
    body: raw ? (options.body as Blob) : JSON.stringify(options.body),
    signal: options.signal ?? AbortSignal.timeout(120000),
  })
  const value = await response.json()
  if (!response.ok)
    throw new StudioError({
      message: value.message ?? "本地服务处理失败。",
      code: value.code ?? "STUDIO_ERROR",
      status: response.status,
      retryable: response.status >= 500,
    })
  return value
}
