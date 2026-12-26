import { describe, expect, it, vi } from "vitest";
import { createV2CanvasTaskAdapter } from "./v2-canvas-task-adapter";
import type { CanvasSnapshot } from "./types";

const TASK_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TASK_ID = "22222222-2222-4222-8222-222222222222";

const snapshot: CanvasSnapshot = {
  version: 1,
  nodes: [{
    id: "canvas-task-node",
    type: "image",
    position: { x: 120, y: 120 },
    data: { kind: "image", title: "Canvas task", taskId: TASK_ID, status: "queued" }
  }],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  updatedAt: ""
};

describe("V2 Canvas Task adapter", () => {
  it("loads an old Canvas Task by identity without scanning the account history", async () => {
    const target = { taskId: TASK_ID, media: [] };
    const client = {
      get: vi.fn().mockResolvedValue(target),
      list: vi.fn().mockResolvedValue({ tasks: [], hasMore: false, nextCursor: null })
    };
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const adapter = createV2CanvasTaskAdapter({ client: client as never,
      mediaAdapter: { hydratePage, download: vi.fn() } as never });

    await expect(adapter.refresh("access-one", snapshot)).resolves.toEqual([target]);
    expect(client.get).toHaveBeenCalledWith("access-one", TASK_ID);
    expect(client.list).not.toHaveBeenCalled();
  });

  it("hydrates only Task identities referenced by the current Canvas", async () => {
    const target = { taskId: TASK_ID, media: [] };
    const client = {
      get: vi.fn().mockResolvedValue(target)
    };
    const hydratePage = vi.fn(async (_accessToken: string, page: { tasks: unknown[] }) => ({
      tasks: page.tasks.map((task) => ({
        taskId: (task as { taskId: string }).taskId,
        status: "success",
        statusNormalized: "success"
      }))
    }));
    const adapter = createV2CanvasTaskAdapter({
      client: client as never,
      mediaAdapter: { hydratePage, download: vi.fn() } as never
    });

    await expect(adapter.refresh("access-one", snapshot)).resolves.toEqual([{
      taskId: TASK_ID,
      status: "success",
      statusNormalized: "success"
    }]);
    expect(client.get).toHaveBeenCalledWith("access-one", TASK_ID);
    expect(hydratePage).toHaveBeenCalledWith("access-one", {
      tasks: [target],
      hasMore: false,
      nextCursor: null
    });
  });

  it("downloads one refreshed Canvas Task through the fresh V2 Media command", async () => {
    const task = { taskId: TASK_ID, status: "success", statusNormalized: "success", mediaItems: [] };
    const download = vi.fn().mockResolvedValue(undefined);
    const adapter = createV2CanvasTaskAdapter({
      client: {
        get: vi.fn().mockResolvedValue({ taskId: TASK_ID, media: [] })
      } as never,
      mediaAdapter: {
        hydratePage: vi.fn().mockResolvedValue({ tasks: [task] }),
        download
      } as never
    });

    await adapter.refresh("access-one", snapshot);
    await adapter.download("access-one", TASK_ID);

    expect(download).toHaveBeenCalledWith("access-one", task);
  });

  it("shares overlapping refreshes but lets an unavailable Task fail independently", async () => {
    let resolveTarget!: (value: unknown) => void;
    const target = { taskId: TASK_ID, media: [] };
    const get = vi.fn((_token: string, id: string) => id === TASK_ID
      ? new Promise((resolve) => { resolveTarget = resolve; }) : Promise.reject(new Error("Task removed")));
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const adapter = createV2CanvasTaskAdapter({ client: { get } as never,
      mediaAdapter: { hydratePage, download: vi.fn() } as never });
    const fullSnapshot = { ...snapshot, nodes: [snapshot.nodes[0], { ...snapshot.nodes[0], id: "duplicate" },
      { ...snapshot.nodes[0], id: "missing", data: { ...snapshot.nodes[0].data, taskId: OTHER_TASK_ID } }] };
    const first = adapter.refresh("access-one", fullSnapshot);
    const second = adapter.refresh("access-one", fullSnapshot);
    expect(get).toHaveBeenCalledTimes(2);
    resolveTarget(target);
    await expect(first).resolves.toEqual([target]);
    await expect(second).resolves.toEqual([target]);
    expect(hydratePage).toHaveBeenCalledTimes(1);
  });

  it("bounds simultaneous Task reads for a large Canvas", async () => {
    const nodes = Array.from({ length: 20 }, (_, index) => ({ ...snapshot.nodes[0], id: `node-${index}`,
      data: { ...snapshot.nodes[0].data, taskId: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}` } }));
    let active = 0, peak = 0;
    const get = vi.fn(async (_token: string, taskId: string) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 0));
      active -= 1;
      return { taskId, media: [] };
    });
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const adapter = createV2CanvasTaskAdapter({ client: { get } as never,
      mediaAdapter: { hydratePage, download: vi.fn() } as never });
    const result = await adapter.refresh("access", { ...snapshot, nodes });
    expect(result).toHaveLength(20);
    expect(get).toHaveBeenCalledTimes(20);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(6);
  });

  it("does not share a pending Task response between access tokens", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    const get = vi.fn(() => new Promise(resolve => { resolvers.push(resolve); }));
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const adapter = createV2CanvasTaskAdapter({ client: { get } as never,
      mediaAdapter: { hydratePage, download: vi.fn() } as never });
    const first = adapter.refresh("account-a", snapshot);
    const second = adapter.refresh("account-b", snapshot);
    expect(get).toHaveBeenCalledTimes(2);
    resolvers[0]({ taskId: TASK_ID, title: "account-a" });
    resolvers[1]({ taskId: TASK_ID, title: "account-b" });
    await expect(first).resolves.toEqual([{ taskId: TASK_ID, title: "account-a" }]);
    await expect(second).resolves.toEqual([{ taskId: TASK_ID, title: "account-b" }]);
  });

  it("keeps other Task downloads available when retrying one node preview", async () => {
    const get = vi.fn(async (_token: string, taskId: string) => ({ taskId, media: [] }));
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const download = vi.fn();
    const adapter = createV2CanvasTaskAdapter({ client: { get } as never,
      mediaAdapter: { hydratePage, download } as never });
    await adapter.refresh("access", snapshot);
    await adapter.refresh("access", { ...snapshot, nodes: [{ ...snapshot.nodes[0],
      data: { ...snapshot.nodes[0].data, taskId: OTHER_TASK_ID } }] });
    await adapter.download("access", TASK_ID);
    expect(download).toHaveBeenCalledWith("access", { taskId: TASK_ID, media: [] });
  });

  it("keeps the new token's download metadata when the previous token refresh completes late", async () => {
    const resolvers = new Map<string, (value: unknown) => void>();
    const get = vi.fn((token: string) => new Promise(resolve => { resolvers.set(token, resolve); }));
    const hydratePage = vi.fn(async (_token: string, page: { tasks: unknown[] }) => ({ tasks: page.tasks }));
    const download = vi.fn();
    const adapter = createV2CanvasTaskAdapter({ client: { get } as never,
      mediaAdapter: { hydratePage, download } as never });
    const first = adapter.refresh("account-a", snapshot);
    const second = adapter.refresh("account-b", snapshot);
    const currentTask = { taskId: TASK_ID, title: "Account B result", media: [] };
    resolvers.get("account-b")!(currentTask);
    await second;
    resolvers.get("account-a")!({ taskId: TASK_ID, title: "Account A result", media: [] });
    await first;

    await adapter.download("account-b", TASK_ID);
    expect(download).toHaveBeenCalledWith("account-b", currentTask);
  });
});
