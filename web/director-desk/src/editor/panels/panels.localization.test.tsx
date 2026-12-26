// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createInitialDirectorState, useDirectorStore } from "../store/directorStore";
import { CameraPanel } from "./CameraPanel";
import { CharacterPanel } from "./CharacterPanel";
import { PropPanel } from "./PropPanel";
import { ScenePanel } from "./ScenePanel";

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

it("preserves Chinese scene and character names while opening pose controls", () => {
  const sceneView = render(<ScenePanel />);
  expect(screen.getByText("全景背景")).toBeTruthy();

  sceneView.unmount();

  const character = useDirectorStore.getState().project.objects.find((item) => item.kind === "character");
  useDirectorStore.getState().selectObject(character?.id ?? null);
  render(<CharacterPanel />);
  expect(screen.getByDisplayValue("角色01")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "姿势" }));
  expect(screen.getByRole("button", { name: "站立" })).toBeTruthy();

});

it("preserves model and camera names while opening captures", () => {
  useDirectorStore.getState().addImportedAsset({
    kind: "prop",
    assetSource: "library",
    fileName: "ATM_low.fbx",
    name: "自动取款机",
    url: "/models/ATM_low.fbx",
  });
  const propView = render(<PropPanel />);
  expect(screen.getByText("模型")).toBeTruthy();
  expect(screen.getByDisplayValue("自动取款机")).toBeTruthy();

  propView.unmount();

  render(<CameraPanel />);
  expect(screen.getByDisplayValue("机位01")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "摄像机截图" }));
  expect(screen.getByText("暂无摄像机截图")).toBeTruthy();

});
