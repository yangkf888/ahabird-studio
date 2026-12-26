/** Match the existing Canvas document contract; this is admission, not truncation. */
export const CANVAS_NODE_LIMIT = 500;
export const CANVAS_CAPACITY_MESSAGE = "每个画布最多容纳 500 个节点。请删除部分节点，或新建画布后继续添加。已有内容和生成任务会保留。";

/** In-flight batches reserve only future local slots. Each admitted placeholder
 * consumes one reservation, so concurrent additions use the latest graph size. */
export function createCanvasCapacityBudget() {
  const reservations = new Map<string, number>();
  const reserved = () => [...reservations.values()].reduce((total, count) => total + count, 0);
  const canAdd = (nodeCount: number, count: number) => Number.isSafeInteger(count) && count >= 0 && nodeCount + count + reserved() <= CANVAS_NODE_LIMIT;
  return {
    canAdd,
    accepts: (previousCount: number, nextCount: number) => nextCount <= previousCount || canAdd(previousCount, nextCount - previousCount),
    reserve: (id: string, nodeCount: number, count: number) => {
      if (reservations.has(id) || !canAdd(nodeCount, count)) return false;
      reservations.set(id, count); return true;
    },
    consume: (id: string) => {
      const count = reservations.get(id) ?? 0;
      if (!count) return false;
      if (count === 1) reservations.delete(id); else reservations.set(id, count - 1);
      return true;
    },
    release: (id: string) => { reservations.delete(id); }
  };
}
