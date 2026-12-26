// Hue order lets neighboring chips avoid both the same color and similar shades.
const swatches = ["coral", "amber", "teal", "sky", "violet", "rose"] as const;
const tagKey = (text: string) => text.normalize("NFKC").trim().toLowerCase();

function preferredSwatch(key: string) {
  let hash = 2_166_136_261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16_777_619);
  return (hash >>> 0) % swatches.length;
}

export function createCanvasTagColors(rows: readonly (readonly string[])[]) {
  const neighbors = new Map<string, Set<string>>();
  for (const row of rows) {
    const keys = new Set(row.map(tagKey));
    for (const key of keys) {
      const peers = neighbors.get(key) ?? new Set<string>();
      for (const other of keys) if (other !== key) peers.add(other);
      neighbors.set(key, peers);
    }
  }

  const assigned = new Map<string, number>();
  const usage = swatches.map(() => 0);
  // Place the most constrained labels first, with stable ties across catalog reorders.
  const keys = [...neighbors.keys()].sort();
  keys.sort((a, b) => neighbors.get(b)!.size - neighbors.get(a)!.size);
  for (const key of keys) {
    const shared = swatches.map(() => 0);
    for (const peer of neighbors.get(key)!) {
      const color = assigned.get(peer);
      if (color !== undefined) shared[color]++;
    }
    const start = preferredSwatch(key), count = swatches.length;
    const candidates = swatches.map((_, index) => ({
      index,
      same: shared[index],
      similar: shared[(index + count - 1) % count] + shared[(index + 1) % count],
      used: usage[index],
      offset: (index - start + count) % count
    }));
    candidates.sort((a, b) => a.same - b.same || a.similar - b.similar || a.used - b.used || a.offset - b.offset);
    const color = candidates[0].index;
    assigned.set(key, color);
    usage[color]++;
  }

  return (text: string) => {
    const key = tagKey(text);
    return swatches[assigned.get(key) ?? preferredSwatch(key)];
  };
}
