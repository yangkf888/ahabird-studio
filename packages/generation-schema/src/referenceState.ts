type ReferencePayload = Record<string, unknown>;

const readStringList = (payload: ReferencePayload, key: string) =>
  Array.isArray(payload[key])
    ? payload[key].map((value) => (typeof value === "string" ? value.trim() : "")).filter(Boolean)
    : [];

export function addReferenceUrl({
  payload,
  key,
  url,
  limit
}: {
  payload: ReferencePayload;
  key: string;
  url: string;
  limit?: number | null;
}): ReferencePayload {
  const normalizedUrl = String(url || "").trim();
  if (!normalizedUrl) {
    return { ...payload };
  }

  const current = readStringList(payload, key);
  if (current.includes(normalizedUrl)) {
    return {
      ...payload,
      [key]: current
    };
  }

  const parsedLimit = Number(limit);
  const finiteLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : null;
  if (finiteLimit !== null && current.length >= finiteLimit) {
    return {
      ...payload,
      [key]: current
    };
  }

  return {
    ...payload,
    [key]: finiteLimit !== null ? [...current, normalizedUrl].slice(0, finiteLimit) : [...current, normalizedUrl]
  };
}
