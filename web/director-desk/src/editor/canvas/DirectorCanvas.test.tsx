import { forwardRef } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { clearViewportCaptureHandler, requestViewportCapture } from "../io/captureBridge";
import { getViewportAspectFrameRect } from "./viewportAspectFrame";

const mockCameraPositionSet = vi.hoisted(() => vi.fn());
const mockCameraLookAt = vi.hoisted(() => vi.fn());
const mockCameraUpdateMatrixWorld = vi.hoisted(() => vi.fn());
const mockCameraUpdateProjectionMatrix = vi.hoisted(() => vi.fn());
const mockCaptureExcludedObjects = vi.hoisted(() => [
  { name: "viewport-grid", userData: { hideFromViewportCapture: true }, visible: true },
  { name: "viewport-camera-wireframe", userData: { hideFromViewportCapture: true }, visible: true },
]);
const mockCaptureVisibleObject = vi.hoisted(() => ({
  name: "role-model",
  userData: {},
  visible: true,
}));
const mockRenderVisibilitySnapshots = vi.hoisted(() => [] as boolean[][]);
const mockCaptureReadVisibilitySnapshots = vi.hoisted(() => [] as boolean[][]);
const mockInvalidateVisibilitySnapshots = vi.hoisted(() => [] as boolean[][]);
const mockCaptureShouldFail = vi.hoisted(() => ({ current: false }));
const mockPreviewPixelRatio = vi.hoisted(() => ({ current: 1 }));
const mockCaptureTimeline = vi.hoisted(() => [] as Array<{
  kind: string;
  dpr: number;
  width: number;
  height: number;
  position?: number[];
}>);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
  mockCameraPositionSet.mockClear();
  mockCameraLookAt.mockClear();
  mockCameraUpdateMatrixWorld.mockClear();
  mockCameraUpdateProjectionMatrix.mockClear();
  mockRenderVisibilitySnapshots.length = 0;
  mockCaptureReadVisibilitySnapshots.length = 0;
  mockInvalidateVisibilitySnapshots.length = 0;
  mockCaptureShouldFail.current = false;
  mockPreviewPixelRatio.current = 1;
  mockCaptureTimeline.length = 0;
  mockCaptureExcludedObjects.forEach((object) => {
    object.visible = true;
  });
  mockCaptureVisibleObject.visible = true;
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    ...createInitialDirectorState(),
  });
});

afterEach(() => {
  clearViewportCaptureHandler();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

vi.mock("@react-three/fiber", async () => {
  const actual = await vi.importActual<typeof import("@react-three/fiber")>("@react-three/fiber");

  return {
    ...actual,
    Canvas: ({
      children,
      className,
      onPointerMissed,
      gl,
      dpr,
    }: {
      children: React.ReactNode;
      className?: string;
      onPointerMissed?: () => void;
      gl?: { preserveDrawingBuffer?: boolean };
      dpr?: number | [number, number];
    }) => (
      <div className={className} data-testid="mock-r3f-canvas" data-preserve-drawing-buffer={String(gl?.preserveDrawingBuffer)} data-dpr={JSON.stringify(dpr)} onClick={() => onPointerMissed?.()}>
        {children}
      </div>
    ),
    useFrame: () => undefined,
    useThree: () => {
      const testCamera = new PerspectiveCamera(50, 1000 / 700, 0.1, 1000);
      testCamera.position.set(0, 2.2, 9);
      testCamera.lookAt(0, 1.2, 0);
      testCamera.updateProjectionMatrix();
      testCamera.updateMatrixWorld();
      const position = testCamera.position;
      const originalLookAt = testCamera.lookAt.bind(testCamera);
      const originalUpdateMatrixWorld = testCamera.updateMatrixWorld.bind(testCamera);
      const originalUpdateProjectionMatrix = testCamera.updateProjectionMatrix.bind(testCamera);
      const originalPositionSet = position.set.bind(position);
      const originalPositionCopy = position.copy.bind(position);
      position.set = ((x: number, y: number, z: number) => {
        mockCameraPositionSet(x, y, z);
        const result = originalPositionSet(x, y, z);
        testCamera.updateMatrixWorld();
        return result;
      }) as typeof position.set;
      position.copy = ((vector: Vector3) => {
        const result = originalPositionCopy(vector);
        testCamera.updateMatrixWorld();
        return result;
      }) as typeof position.copy;

      const lookAt = (...args: Parameters<PerspectiveCamera["lookAt"]>) => {
        mockCameraLookAt(...args);
        const result = originalLookAt(...args);
        originalUpdateMatrixWorld();
        return result;
      };
      const updateMatrixWorld = (...args: Parameters<PerspectiveCamera["updateMatrixWorld"]>) => {
        mockCameraUpdateMatrixWorld(...args);
        return originalUpdateMatrixWorld(...args);
      };
      const updateProjectionMatrix = () => {
        mockCameraUpdateProjectionMatrix();
        return originalUpdateProjectionMatrix();
      };

      testCamera.lookAt = lookAt as PerspectiveCamera["lookAt"];
      testCamera.updateMatrixWorld = updateMatrixWorld as PerspectiveCamera["updateMatrixWorld"];
      testCamera.updateProjectionMatrix = updateProjectionMatrix as PerspectiveCamera["updateProjectionMatrix"];

      let pixelRatio = mockPreviewPixelRatio.current;
      const domElement = {
        width: 1000 * pixelRatio,
        height: 700 * pixelRatio,
        clientWidth: 1000,
        clientHeight: 700,
        toDataURL: () => {
          mockCaptureReadVisibilitySnapshots.push(mockCaptureExcludedObjects.map((object) => object.visible));
          mockCaptureTimeline.push({ kind: "copy", dpr: pixelRatio, width: domElement.width, height: domElement.height });
          if (mockCaptureShouldFail.current) throw new Error("Capture failed");
          return "data:image/png;base64,mock";
        },
      };

      return {
        invalidate: () => {
          mockInvalidateVisibilitySnapshots.push(mockCaptureExcludedObjects.map((object) => object.visible));
          mockCaptureTimeline.push({ kind: "invalidate", dpr: pixelRatio, width: domElement.width, height: domElement.height });
        },
        camera: testCamera,
        gl: {
          render: () => {
            mockRenderVisibilitySnapshots.push([
              ...mockCaptureExcludedObjects.map((object) => object.visible),
              mockCaptureVisibleObject.visible,
            ]);
            mockCaptureTimeline.push({ kind: "render", dpr: pixelRatio, width: domElement.width, height: domElement.height,
              position: testCamera.position.toArray() });
          },
          getPixelRatio: () => pixelRatio,
          setPixelRatio: (next: number) => {
            pixelRatio = next;
            domElement.width = 1000 * next;
            domElement.height = 700 * next;
            mockCaptureTimeline.push({ kind: "resize", dpr: pixelRatio, width: domElement.width, height: domElement.height });
          },
          setClearColor: () => undefined,
          domElement,
        },
        scene: {
          background: null,
          backgroundRotation: {
            clone: () => ({
              copy: () => undefined,
            }),
            copy: () => undefined,
            set: () => undefined,
          },
          backgroundBlurriness: 0,
          backgroundIntensity: 1,
          traverse: (callback: (object: { userData?: Record<string, unknown>; visible: boolean }) => void) => {
            [...mockCaptureExcludedObjects, mockCaptureVisibleObject].forEach(callback);
          },
        },
      };
    },
  };
});

vi.mock("@react-three/drei", async () => {
  const actual = await vi.importActual<typeof import("@react-three/drei")>("@react-three/drei");

  return {
    ...actual,
    Grid: ({
      cellColor,
      cellThickness,
      fadeDistance,
      infiniteGrid,
      position,
      sectionColor,
    }: {
      cellColor?: string;
      cellThickness?: number;
      fadeDistance?: number;
      infiniteGrid?: boolean;
      position?: [number, number, number];
      sectionColor?: string;
    }) => (
      <div
        data-cell-color={cellColor}
        data-cell-thickness={String(cellThickness)}
        data-fade-distance={String(fadeDistance)}
        data-infinite-grid={String(infiniteGrid)}
        data-position={JSON.stringify(position)}
        data-section-color={sectionColor}
        data-testid="viewport-grid"
      />
    ),
    GizmoHelper: ({
      alignment,
      children,
      margin,
    }: {
      alignment?: string;
      children?: React.ReactNode;
      margin?: [number, number];
    }) => (
      <div data-alignment={alignment} data-margin={JSON.stringify(margin)} data-testid="native-gizmo-helper">
        {children}
      </div>
    ),
    GizmoViewport: ({
      axisColors,
      disabled,
      scale,
    }: {
      axisColors?: [string, string, string];
      disabled?: boolean;
      scale?: number;
    }) => (
      <button
        data-axis-colors={JSON.stringify(axisColors)}
        data-disabled={String(disabled)}
        data-scale={String(scale)}
        data-testid="native-gizmo-viewport"
        type="button"
      />
    ),
    OrbitControls: forwardRef(({ enabled }: { enabled?: boolean }) => (
      <div data-enabled={String(enabled)} data-testid="orbit-controls" />
    )),
    PerspectiveCamera: () => null,
    Html: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    Line: () => null,
    useTexture: () => ({ isTexture: true }),
  };
});

vi.mock("./SceneRoot", () => ({
  SceneRoot: () => null,
}));

import App from "../../App";
import { createInitialDirectorState, useDirectorStore } from "../store/directorStore";

it("renders a live R3F viewport and director scene controls", () => {
  render(<App />);

  expect(screen.getByTestId("director-canvas")).toBeInTheDocument();
  expect(screen.getByLabelText("场景缩放")).toBeInTheDocument();
  expect(screen.getByText("全景背景")).toBeInTheDocument();
  expect(screen.getByText("全景球")).toBeInTheDocument();
  expect(screen.getByTestId("orbit-controls")).toHaveAttribute("data-enabled", "true");
});

it("keeps orbit controls available when a transformable object is selected but no handle is being dragged", () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    selectedObjectId: "char_default_a",
  });

  render(<App />);

  expect(screen.getByTestId("orbit-controls")).toHaveAttribute("data-enabled", "true");
});

it("does not render a full-viewport transform drag layer over the 3D viewport", () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    selectedObjectId: "char_default_a",
  });

  render(<App />);

  expect(screen.queryByRole("application", { name: "3D视口移动拖拽层" })).not.toBeInTheDocument();
  expect(screen.queryByRole("application", { name: "3D视口旋转拖拽层" })).not.toBeInTheDocument();
  expect(screen.queryByRole("application", { name: "3D视口缩放拖拽层" })).not.toBeInTheDocument();
});

it("renders only the dark major viewport grid lines", () => {
  render(<App />);

  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-cell-thickness", "0");
  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-position", "[0,0.002,0]");
  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-section-color", "#2A4065");
  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-fade-distance", "80");
  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-infinite-grid", "true");
});

it("keeps the viewport grid slightly above the configured ground plane", () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    project: {
      ...useDirectorStore.getState().project,
      scene: {
        ...useDirectorStore.getState().project.scene,
        groundHeight: 1.5,
      },
    },
  });

  render(<App />);

  expect(screen.getByTestId("viewport-grid")).toHaveAttribute("data-position", "[0,1.502,0]");
});

it("opens the scene inspector when users click empty 3D viewport space", async () => {
  useDirectorStore.getState().selectObject("char_default_a");

  render(<App />);

  expect(await screen.findByLabelText("角色名称")).toBeInTheDocument();

  fireEvent.click(within(screen.getByTestId("director-canvas")).getByTestId("mock-r3f-canvas"));

  expect(useDirectorStore.getState().selectedObjectId).toBeNull();
  expect(useDirectorStore.getState().selectedObjectIds).toEqual([]);
  expect(useDirectorStore.getState().directorInspectorMode).toBe("scene");
  expect(screen.queryByLabelText("角色名称")).not.toBeInTheDocument();
  expect(screen.getByLabelText("3D场景右侧属性面板")).toBeInTheDocument();
  expect(screen.getByLabelText("场景缩放")).toBeInTheDocument();
});

it("aligns the viewport mask opening with the selected aspect frame inside the panel safe area", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("viewport-aspect-overlay") ? 1000 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("viewport-aspect-overlay") ? 700 : 0;
  });
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "9:16",
  });

  render(<App />);

  const frame = screen.getByLabelText("视口画幅框");
  const mask = screen.getByLabelText("视口画幅遮罩");
  expect(frame).toHaveAttribute("data-aspect-ratio", "9:16");
  expect(frame).toHaveStyle({ left: "309.25px", top: "40px", width: "301.5px", height: "536px" });
  expect(Number.parseFloat(frame.style.width) / Number.parseFloat(frame.style.height)).toBeCloseTo(9 / 16, 6);
  for (const dimension of ["left", "top", "width", "height"] as const) {
    expect(mask.style.getPropertyValue(`--viewport-aspect-frame-${dimension}`)).toBe(frame.style[dimension]);
  }
  expect(mask).toHaveAttribute("aria-hidden", "true");
});

it("toggles the viewport rule-of-thirds guide from the aspect frame button", () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "16:9",
    viewportRuleOfThirdsEnabled: false,
  });

  render(<App />);

  const guideToggle = screen.getByRole("button", { name: "开启九宫格辅助线" });
  fireEvent.click(guideToggle);

  expect(useDirectorStore.getState().viewportRuleOfThirdsEnabled).toBe(true);
  expect(screen.getByLabelText("九宫格辅助线")).toBeInTheDocument();
});

it("renders the native 3D viewport gizmo in an overlay canvas above the aspect mask", () => {
  render(<App />);

  expect(screen.getAllByTestId("mock-r3f-canvas")).toHaveLength(2);
  expect(screen.getByLabelText("3D视口原生坐标控件")).toContainElement(screen.getByTestId("native-gizmo-helper"));
  expect(screen.getByTestId("native-gizmo-helper")).toHaveAttribute("data-alignment", "center-center");
  expect(screen.getByTestId("native-gizmo-helper")).toHaveAttribute("data-margin", "[0,0]");
  expect(screen.getByTestId("native-gizmo-viewport")).toHaveAttribute(
    "data-axis-colors",
    "[\"#E56C5B\",\"#6CDB7A\",\"#7AA7FF\"]"
  );
  expect(screen.getByTestId("native-gizmo-viewport")).toHaveAttribute("data-disabled", "true");
  expect(screen.getByTestId("native-gizmo-viewport")).toHaveAttribute("data-scale", "25");
  expect(screen.getByTestId("native-gizmo-viewport").closest(".director-canvas")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("3D视口坐标指示")).not.toBeInTheDocument();
});

it("offsets the native viewport gizmo inward when overlay side panels are open", () => {
  render(<App />);

  const gizmo = screen.getByLabelText("3D视口原生坐标控件");

  expect(gizmo).toHaveStyle({
    right: "320px",
  });
});

it("syncs native viewport gizmo axis clicks back to the main director view", () => {
  render(<App />);
  mockCameraPositionSet.mockClear();

  const xAxisHitTarget = screen.getByRole("button", { name: "切换到 X 正向视图" });
  expect(xAxisHitTarget).toHaveClass("viewport-gizmo-hit-button");

  fireEvent.click(xAxisHitTarget);

  expect(mockCameraPositionSet).toHaveBeenCalledWith(expect.closeTo(5.423099, 5), 1.05, 0);
});

it("captures screenshots using the selected viewport aspect ratio crop", async () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "9:16",
  });

  const originalCreateElement = document.createElement.bind(document);
  const drawImage = vi.fn();
  const cropCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      drawImage,
    })),
    toDataURL: vi.fn(() => "data:image/png;base64,cropped"),
  };

  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    if (tagName === "canvas") {
      return cropCanvas as unknown as HTMLCanvasElement;
    }

    return originalCreateElement(tagName);
  }) as typeof document.createElement);

  render(<App />);

  const results = await requestViewportCapture({
    preset: "current",
    source: "capture-panel",
  });

  expect(results[0]?.dataUrl).toBe("data:image/png;base64,cropped");
  expect(drawImage).toHaveBeenCalledTimes(1);
  expect(cropCanvas.width / cropCanvas.height).toBeCloseTo(9 / 16, 2);
});

it("draws visible character name labels into viewport screenshots", async () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "16:9",
  });

  const originalCreateElement = document.createElement.bind(document);
  const fillText = vi.fn();
  const cropCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      beginPath: vi.fn(),
      closePath: vi.fn(),
      drawImage: vi.fn(),
      fill: vi.fn(),
      fillText,
      measureText: vi.fn(() => ({ width: 32 })),
      quadraticCurveTo: vi.fn(),
      lineTo: vi.fn(),
      moveTo: vi.fn(),
    })),
    toDataURL: vi.fn(() => "data:image/png;base64,labelled"),
  };

  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    if (tagName === "canvas") {
      return cropCanvas as unknown as HTMLCanvasElement;
    }

    return originalCreateElement(tagName);
  }) as typeof document.createElement);

  render(<App />);

  await requestViewportCapture({
    preset: "current",
    source: "capture-panel",
  });

  expect(fillText).toHaveBeenCalledWith("角色01", expect.any(Number), expect.any(Number));
});

it("does not draw character name labels into screenshots when scene labels are hidden", async () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    project: {
      ...useDirectorStore.getState().project,
      scene: {
        ...useDirectorStore.getState().project.scene,
        showLabels: false,
      },
    },
    viewportAspectRatio: "16:9",
  });

  const originalCreateElement = document.createElement.bind(document);
  const fillText = vi.fn();
  const cropCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      beginPath: vi.fn(),
      closePath: vi.fn(),
      drawImage: vi.fn(),
      fill: vi.fn(),
      fillText,
      measureText: vi.fn(() => ({ width: 32 })),
      quadraticCurveTo: vi.fn(),
      lineTo: vi.fn(),
      moveTo: vi.fn(),
    })),
    toDataURL: vi.fn(() => "data:image/png;base64-unlabelled"),
  };

  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    if (tagName === "canvas") {
      return cropCanvas as unknown as HTMLCanvasElement;
    }

    return originalCreateElement(tagName);
  }) as typeof document.createElement);

  render(<App />);

  await requestViewportCapture({
    preset: "current",
    source: "capture-panel",
  });

  expect(fillText).not.toHaveBeenCalled();
});

it("hides viewport grid and camera helper models only while rendering screenshots", async () => {
  render(<App />);

  await requestViewportCapture({
    preset: "current",
    source: "capture-panel",
  });

  expect(mockRenderVisibilitySnapshots).toContainEqual([false, false, true]);
  expect(mockCaptureExcludedObjects.map((object) => object.visible)).toEqual([true, true]);
  expect(mockCaptureVisibleObject.visible).toBe(true);
});

it("copies the freshly rendered screenshot before restoring helpers and requests a normal demand frame", async () => {
  render(<App />);
  mockInvalidateVisibilitySnapshots.length = 0;

  const results = await requestViewportCapture({ preset: "current", source: "capture-panel" });

  expect(results[0].dataUrl).toBe("data:image/png;base64,mock");
  expect(mockCaptureReadVisibilitySnapshots).toEqual([[false, false]]);
  expect(mockCaptureExcludedObjects.map((object) => object.visible)).toEqual([true, true]);
  expect(mockInvalidateVisibilitySnapshots).toEqual([[true, true]]);
});

it("restores helpers and requests a normal demand frame when reading screenshot pixels fails", async () => {
  render(<App />);
  mockInvalidateVisibilitySnapshots.length = 0;
  mockCaptureShouldFail.current = true;

  await expect(requestViewportCapture({ preset: "current", source: "capture-panel" })).rejects.toThrow("Capture failed");

  expect(mockCaptureReadVisibilitySnapshots).toEqual([[false, false]]);
  expect(mockCaptureExcludedObjects.map((object) => object.visible)).toEqual([true, true]);
  expect(mockInvalidateVisibilitySnapshots).toEqual([[true, true]]);
});

it("uses a transient drawing buffer for the main viewport's synchronous screenshot path", () => {
  render(<App />);

  expect(within(screen.getByTestId("director-canvas")).getByTestId("mock-r3f-canvas"))
    .toHaveAttribute("data-preserve-drawing-buffer", "false");
});

it("limits preview pixels while synchronously capturing at the original device resolution and restoring preview", async () => {
  vi.stubGlobal("devicePixelRatio", 2);
  mockPreviewPixelRatio.current = 1.5;
  render(<App />);
  expect(within(screen.getByTestId("director-canvas")).getByTestId("mock-r3f-canvas"))
    .toHaveAttribute("data-dpr", "[1,1.5]");
  mockCaptureTimeline.length = 0;

  const capture = requestViewportCapture({ preset: "current", source: "capture-panel" });

  expect(mockCaptureTimeline.map((event) => `${event.kind}:${event.dpr}`)).toEqual([
    "resize:2", "render:2", "copy:2", "resize:1.5", "render:1.5", "invalidate:1.5"
  ]);
  expect(mockCaptureTimeline.find((event) => event.kind === "copy")).toMatchObject({ width: 2000, height: 1400 });
  expect(mockCaptureTimeline[mockCaptureTimeline.length - 2]).toMatchObject({ width: 1500, height: 1050, position: [0, 2.2, 9] });
  const results = await capture;
  expect(results[0].meta).toEqual({ mode: "director", cameraId: null, fov: 50, position: [0, 2.2, 9], target: [0, 1.2, 0] });
});

it("restores preview resolution and camera after a full-resolution screenshot copy fails", async () => {
  vi.stubGlobal("devicePixelRatio", 2);
  mockPreviewPixelRatio.current = 1.5;
  render(<App />);
  mockCaptureTimeline.length = 0;
  mockCaptureShouldFail.current = true;

  await expect(requestViewportCapture({ preset: "current", source: "capture-panel" })).rejects.toThrow("Capture failed");

  expect(mockCaptureTimeline.map((event) => `${event.kind}:${event.dpr}`)).toEqual([
    "resize:2", "render:2", "copy:2", "resize:1.5", "render:1.5", "invalidate:1.5"
  ]);
  expect(mockCaptureTimeline[mockCaptureTimeline.length - 2]).toMatchObject({ width: 1500, height: 1050, position: [0, 2.2, 9] });
  expect(mockCaptureExcludedObjects.map((object) => object.visible)).toEqual([true, true]);
});

it.each(["four", "twelve"] as const)("keeps every %s-view screenshot at full resolution with its original camera metadata", async (preset) => {
  vi.stubGlobal("devicePixelRatio", 2);
  mockPreviewPixelRatio.current = 1.5;
  render(<App />);
  mockCaptureTimeline.length = 0;

  const results = await requestViewportCapture({ preset, source: "camera-panel", cameraId: "cam_1" });

  const count = preset === "four" ? 4 : 12;
  const copies = mockCaptureTimeline.filter((event) => event.kind === "copy");
  expect(results).toHaveLength(count);
  expect(copies).toHaveLength(count);
  copies.forEach((copy) => expect(copy).toMatchObject({ dpr: 2, width: 2000, height: 1400 }));
  results.forEach((result) => expect(result.meta).toMatchObject({ mode: "director", cameraId: "cam_1", fov: 50, target: [0, 1.2, 0] }));
  expect(results[0].meta.position).toEqual([0, expect.closeTo(2.2, 5), expect.closeTo(9, 5)]);
  expect(results[count / 4].meta.position).toEqual([expect.closeTo(9, 5), expect.closeTo(2.2, 5), expect.closeTo(0, 5)]);
  expect(mockCaptureTimeline[mockCaptureTimeline.length - 2]).toMatchObject({ dpr: 1.5, width: 1500, height: 1050, position: [0, 2.2, 9] });
  expect(mockCaptureTimeline[mockCaptureTimeline.length - 1]).toMatchObject({ kind: "invalidate", dpr: 1.5 });
});

it("captures screenshots from the same safe-area frame shown by the aspect overlay", async () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "16:9",
    viewportPanelsCollapsed: false,
  });

  const originalCreateElement = document.createElement.bind(document);
  const drawImage = vi.fn();
  const cropCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      drawImage,
    })),
    toDataURL: vi.fn(() => "data:image/png;base64,cropped-safe-area"),
  };

  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    if (tagName === "canvas") {
      return cropCanvas as unknown as HTMLCanvasElement;
    }

    return originalCreateElement(tagName);
  }) as typeof document.createElement);

  render(<App />);

  await requestViewportCapture({
    preset: "current",
    source: "capture-panel",
  });

  const expectedFrame = getViewportAspectFrameRect("16:9", 1000, 700, 124, {
    left: 220,
    right: 300,
    top: 0,
    bottom: 0,
  });

  expect(expectedFrame).not.toBeNull();
  expect(drawImage).toHaveBeenCalledWith(
    expect.anything(),
    Math.round(expectedFrame!.left),
    Math.round(expectedFrame!.top),
    Math.round(expectedFrame!.width),
    Math.round(expectedFrame!.height),
    0,
    0,
    Math.round(expectedFrame!.width),
    Math.round(expectedFrame!.height)
  );
});

it("captures every four-view screenshot using the selected viewport aspect ratio crop", async () => {
  useDirectorStore.setState({
    ...useDirectorStore.getState(),
    viewportAspectRatio: "4:3",
  });

  const originalCreateElement = document.createElement.bind(document);
  const drawImage = vi.fn();
  const cropCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      drawImage,
    })),
    toDataURL: vi.fn(() => "data:image/png;base64,cropped-four"),
  };

  vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
    if (tagName === "canvas") {
      return cropCanvas as unknown as HTMLCanvasElement;
    }

    return originalCreateElement(tagName);
  }) as typeof document.createElement);

  render(<App />);

  const results = await requestViewportCapture({
    preset: "four",
    source: "capture-panel",
  });

  expect(results).toHaveLength(4);
  results.forEach((result) => {
    expect(result.dataUrl).toBe("data:image/png;base64,cropped-four");
  });
  expect(drawImage).toHaveBeenCalledTimes(4);
  expect(cropCanvas.width / cropCanvas.height).toBeCloseTo(4 / 3, 2);
});
