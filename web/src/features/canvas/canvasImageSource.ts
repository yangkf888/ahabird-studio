import { useEffect, useMemo, useState } from "react";
import { resolveRuntimeUrl } from "../../lib/runtime";

type CanvasImageSourceOptions = {
  token?: string | null;
  signal?: AbortSignal;
};

export type CanvasImageSource = {
  url: string;
  revoke: () => void;
};

function normalizeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isRemoteCanvasImageSource(sourceUrl: string): boolean {
  const normalizedUrl = normalizeString(sourceUrl);
  if (!normalizedUrl || normalizedUrl.startsWith("data:") || normalizedUrl.startsWith("blob:")) {
    return false;
  }

  const browserOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  if (!browserOrigin) {
    return false;
  }

  try {
    return new URL(normalizedUrl, browserOrigin).origin !== browserOrigin;
  } catch {
    return false;
  }
}

export async function loadCanvasImageSource(
  sourceUrl: string,
  options: CanvasImageSourceOptions = {}
): Promise<CanvasImageSource> {
  const normalizedUrl = normalizeString(sourceUrl);
  if (!normalizedUrl) {
    throw new Error("画布图片地址无效");
  }

  const runtimeUrl = normalizedUrl.startsWith("/") ? normalizedUrl : resolveRuntimeUrl(normalizedUrl);
  if (!isRemoteCanvasImageSource(runtimeUrl)) {
    return {
      url: runtimeUrl,
      revoke: () => undefined
    };
  }

  // Fetch only the provided URL. Do not forward local credentials to storage.
  const response = await fetch(runtimeUrl, {
    mode: "cors",
    credentials: "omit",
    // The node may have cached this URL via a plain <img> without an Origin
    // header. Editing needs a fresh CORS response, not that display-only cache.
    cache: "no-store",
    signal: options.signal
  });
  if (!response.ok) {
    throw new Error(`读取画布图片失败（${response.status}）`);
  }

  const blob = await response.blob();
  if (!blob.size) {
    throw new Error("读取到的画布图片为空");
  }

  const objectUrl = URL.createObjectURL(blob);
  let revoked = false;
  return {
    url: objectUrl,
    revoke: () => {
      if (!revoked) {
        revoked = true;
        URL.revokeObjectURL(objectUrl);
      }
    }
  };
}

export function useCanvasImageSource(sourceUrl: string, token?: string | null) {
  const normalizedUrl = normalizeString(sourceUrl);
  const directUrl = useMemo(
    () => (
      normalizedUrl && !isRemoteCanvasImageSource(normalizedUrl)
        ? (normalizedUrl.startsWith("/") ? normalizedUrl : resolveRuntimeUrl(normalizedUrl))
        : ""
    ),
    [normalizedUrl]
  );
  const [remoteState, setRemoteState] = useState<{
    sourceUrl: string;
    url: string;
    error: string;
  }>({ sourceUrl: "", url: "", error: "" });

  useEffect(() => {
    if (!normalizedUrl || directUrl) {
      return;
    }

    const abortController = new AbortController();
    let source: CanvasImageSource | null = null;
    let cancelled = false;

    void loadCanvasImageSource(normalizedUrl, {
      token,
      signal: abortController.signal
    })
      .then((loadedSource) => {
        source = loadedSource;
        if (cancelled) {
          loadedSource.revoke();
          return;
        }
        setRemoteState({ sourceUrl: normalizedUrl, url: loadedSource.url, error: "" });
      })
      .catch((error) => {
        if (!cancelled && !(error instanceof DOMException && error.name === "AbortError")) {
          setRemoteState({
            sourceUrl: normalizedUrl,
            url: "",
            error: error instanceof Error ? error.message : "读取画布图片失败"
          });
        }
      });

    return () => {
      cancelled = true;
      abortController.abort();
      source?.revoke();
    };
  }, [directUrl, normalizedUrl, token]);

  if (directUrl) {
    return { url: directUrl, loading: false, error: "" };
  }
  if (remoteState.sourceUrl !== normalizedUrl) {
    return { url: "", loading: Boolean(normalizedUrl), error: "" };
  }
  return {
    url: remoteState.url,
    loading: Boolean(normalizedUrl && !remoteState.url && !remoteState.error),
    error: remoteState.error
  };
}
