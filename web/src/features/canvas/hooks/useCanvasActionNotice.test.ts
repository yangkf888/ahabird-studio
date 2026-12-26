// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCanvasActionNotice } from "./useCanvasActionNotice";

afterEach(() => { cleanup(); vi.useRealTimers(); });
it("restarts expiry for repeated identical actions and lets users dismiss notices", () => {
  vi.useFakeTimers();
  const hook = renderHook(() => useCanvasActionNotice("board"));
  act(() => hook.result.current.showTransientNotice("已粘贴 1 个节点。"));
  act(() => vi.advanceTimersByTime(3000));
  act(() => hook.result.current.showTransientNotice("已粘贴 1 个节点。"));
  act(() => vi.advanceTimersByTime(3999));
  expect(hook.result.current.actionNotice).toBe("已粘贴 1 个节点。");
  act(() => vi.advanceTimersByTime(1));
  expect(hook.result.current.actionNotice).toBe("");
  act(() => hook.result.current.setActionNotice("需要处理的问题"));
  act(() => hook.result.current.dismissActionNotice());
  expect(hook.result.current.actionNotice).toBe("");
});
it("does not let an earlier success timeout erase progress or an actionable failure", () => {
  vi.useFakeTimers();
  const hook = renderHook(() => useCanvasActionNotice("board"));
  act(() => hook.result.current.showTransientNotice("已复制"));
  act(() => vi.advanceTimersByTime(3000));
  let progress: ReturnType<typeof hook.result.current.setActionNotice>;
  act(() => { progress = hook.result.current.setActionNotice("正在上传"); });
  act(() => vi.advanceTimersByTime(30000));
  expect(hook.result.current.actionNotice).toBe("正在上传");
  act(() => hook.result.current.setActionNotice("上传失败，请重试"));
  act(() => hook.result.current.dismissActionNotice(progress));
  expect(hook.result.current.actionNotice).toBe("上传失败，请重试");
});
it("clears old-project feedback and ignores a departed project's late callbacks", () => {
  vi.useFakeTimers();
  const hook = renderHook(({ scope }) => useCanvasActionNotice(scope), { initialProps: { scope: "A" } });
  const old = hook.result.current;
  act(() => old.showTransientNotice("A 已复制"));
  hook.rerender({ scope: "B" });
  expect(hook.result.current.actionNotice).toBe("");
  act(() => hook.result.current.setActionNotice("B 正在上传"));
  act(() => old.showTransientNotice("A 上传完成"));
  act(() => old.dismissActionNotice());
  act(() => vi.advanceTimersByTime(4000));
  expect(hook.result.current.actionNotice).toBe("B 正在上传");
});
