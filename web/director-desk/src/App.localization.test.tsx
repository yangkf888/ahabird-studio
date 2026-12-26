// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createInitialDirectorState, useDirectorStore } from "./editor/store/directorStore";

vi.mock("./editor/canvas/DirectorCanvas", () => ({
  DirectorCanvas: () => <div data-testid="mock-director-canvas" />,
}));

import App from "./App";

beforeEach(() => {
  window.history.replaceState({}, "", "/director-desk/index.html?theme=dark&locale=en");
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    ...createInitialDirectorState(),
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/director-desk/index.html?theme=dark");
});

it("keeps the standalone director desk Chinese when an old locale URL is opened", async () => {
  render(<App />);

  expect(screen.getByText("3D导演台")).toBeTruthy();
  expect(screen.getByRole("button", { name: "导演视角" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "机位视角" })).toBeTruthy();
  expect(screen.getByLabelText("3D视口")).toBeTruthy();
  expect(await screen.findByText("3D场景")).toBeTruthy();
  expect(screen.getByText("角色01")).toBeTruthy();
  expect(screen.getByText("机位01")).toBeTruthy();
  expect(document.documentElement.lang).toBe("zh-CN");
});
