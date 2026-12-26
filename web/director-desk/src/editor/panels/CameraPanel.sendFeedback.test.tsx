import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createInitialDirectorState, useDirectorStore } from "../store/directorStore";
import { CameraPanel } from "./CameraPanel";

function seedCaptures() {
  const initialState = createInitialDirectorState();
  const camera = initialState.project.cameras[0]!;

  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    ...initialState,
    selectedObjectId: "cam_object_1",
    project: {
      ...initialState.project,
      cameras: [
        {
          ...camera,
          captures: [
            {
              id: "cam_1-capture-01",
              index: 1,
              name: "机位01-截图01",
              dataUrl: "data:image/png;base64,camera-1-a",
            },
            {
              id: "cam_1-capture-02",
              index: 2,
              name: "机位01-截图02",
              dataUrl: "data:image/png;base64,camera-1-b",
            },
          ],
        },
      ],
    },
  });
}

beforeEach(seedCaptures);

afterEach(() => {
  vi.restoreAllMocks();
});

it("confirms a thumbnail capture was sent to the canvas", () => {
  vi.spyOn(window.parent, "postMessage").mockImplementation(() => undefined);
  render(<CameraPanel />);

  fireEvent.click(screen.getByRole("button", { name: "发送到画布 机位01-截图01" }));

  expect(screen.queryByRole("status", { name: "截图发送成功" })?.textContent).toBe("已发送 1 张截图到画布");
});

it("confirms every capture was sent from the footer", () => {
  vi.spyOn(window.parent, "postMessage").mockImplementation(() => undefined);
  render(<CameraPanel />);

  fireEvent.click(screen.getByRole("button", { name: "摄像机截图" }));
  fireEvent.click(screen.getByRole("button", { name: "发送到画布" }));

  expect(screen.queryByRole("status", { name: "截图发送成功" })?.textContent).toBe("已发送 2 张截图到画布");
});
