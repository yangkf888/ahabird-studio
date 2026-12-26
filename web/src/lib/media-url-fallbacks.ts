type MediaUrlFallback = {
  primaryUrl: string;
  fallbackUrl: string;
};

type ResolveMediaUrlFallbackOptions = {
  primaryBaseUrl?: string;
  fallbackBaseUrl?: string;
};

function normalizeOrigin(value: string): string {
  try {
    const parsed = new URL(value);
    return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function rewriteOrigin(value: string, targetOrigin: string): string {
  const raw = String(value || "").trim();
  if (!raw || !targetOrigin) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    const target = new URL(targetOrigin);
    parsed.protocol = target.protocol;
    parsed.host = target.host;
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function resolveMediaUrlFallback(
  value: string,
  options: ResolveMediaUrlFallbackOptions = {}
): MediaUrlFallback {
  const raw = String(value || "").trim();
  if (!raw) {
    return { primaryUrl: "", fallbackUrl: "" };
  }

  const directOrigin = normalizeOrigin(String(options.primaryBaseUrl || ""));
  const fallbackOrigin = normalizeOrigin(String(options.fallbackBaseUrl || ""));
  const hasDistinctFallbackOrigin = Boolean(directOrigin && fallbackOrigin && directOrigin !== fallbackOrigin);

  let origin = "";
  try {
    const parsed = new URL(raw);
    origin = `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, "");
  } catch {
    return { primaryUrl: raw, fallbackUrl: "" };
  }

  if (hasDistinctFallbackOrigin && origin === directOrigin) {
    return {
      primaryUrl: raw,
      fallbackUrl: rewriteOrigin(raw, fallbackOrigin)
    };
  }

  if (hasDistinctFallbackOrigin && origin === fallbackOrigin) {
    return {
      primaryUrl: rewriteOrigin(raw, directOrigin),
      fallbackUrl: raw
    };
  }

  return { primaryUrl: raw, fallbackUrl: "" };
}
