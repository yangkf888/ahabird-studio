import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { Group, PerspectiveCamera as ThreeCamera, Scene, Vector3 } from "three";
import { Line2, LineGeometry, OrbitControls as ThreeOrbitControls } from "three-stdlib";
import { DirectorCanvas } from "./DirectorCanvas";
import { createInitialDirectorState, useDirectorStore } from "../store/directorStore";
import { clearViewportCaptureHandler } from "../io/captureBridge";

type OrbitChange = { target: { object: ThreeCamera; target: Vector3 } };
type CanvasState = {
  camera: ThreeCamera;
  scene: Scene;
  size: { width: number; height: number };
  invalidate: ReturnType<typeof vi.fn>;
  gl: { domElement: HTMLCanvasElement; render: ReturnType<typeof vi.fn>; setClearColor: ReturnType<typeof vi.fn> };
  className?: string;
  frameloop?: string;
  controls?: ThreeOrbitControls;
  onOrbitChange?: (event: OrbitChange) => void;
};

const roots = vi.hoisted(() => [] as CanvasState[]);

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const Three = await import("three");
  const context = React.createContext<CanvasState | null>(null);
  return {
    Canvas: ({ children, camera, className, frameloop, onCreated }: {
      children: React.ReactNode;
      camera: { fov: number; position: [number, number, number] };
      className?: string;
      frameloop?: string;
      onCreated?: (state: CanvasState) => void;
    }) => {
      const state = React.useMemo(() => {
        const result: CanvasState = {
          camera: new Three.PerspectiveCamera(camera.fov, 1000 / 700),
          scene: new Three.Scene(),
          size: { width: 1000, height: 700 },
          invalidate: vi.fn(),
          gl: { domElement: document.createElement("canvas"), render: vi.fn(), setClearColor: vi.fn() }
        };
        result.camera.position.fromArray(camera.position);
        roots.push(result);
        return result;
        // A Canvas keeps its live camera when its parent's JSX changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      state.className = className;
      state.frameloop = frameloop;
      const createdRef = React.useRef(onCreated);
      React.useLayoutEffect(() => { createdRef.current?.(state); }, [state]);
      return <context.Provider value={state}><div>{children}</div></context.Provider>;
    },
    useThree: (selector?: (state: CanvasState) => unknown) => {
      const state = React.useContext(context)!;
      return selector ? selector(state) : state;
    },
    useFrame: () => undefined,
    useLoader: () => ({ scene: new Group(), animations: [] })
  };
});

vi.mock("@react-three/drei", async () => {
  const { Line } = await import("@react-three/drei/core/Line.js");
  const React = await import("react");
  const { useThree } = await import("@react-three/fiber");
  return {
    Line,
    Grid: () => null,
    Html: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
    GizmoHelper: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    GizmoViewport: () => null,
    OrbitControls: React.forwardRef(({ enableDamping = true, onChange, target }: {
      enableDamping?: boolean;
      target: [number, number, number];
      onChange: (event: OrbitChange) => void;
    }, ref) => {
      const state = useThree() as unknown as CanvasState;
      const controls = React.useMemo(() => {
        const next = new ThreeOrbitControls(state.camera);
        next.enableDamping = enableDamping;
        next.target.fromArray(target);
        return next;
      }, [enableDamping, state, target]);
      const root = roots.find((item) => item.camera === state.camera)!;
      root.controls = controls;
      root.onOrbitChange = onChange;
      React.useImperativeHandle(ref, () => controls, [controls]);
      return null;
    }),
    PerspectiveCamera: () => null,
    TransformControls: () => null
  };
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  // React DOM cannot attach Three primitive geometry; keep the real Line
  // allocation/disposal lifecycle and skip only this renderer attachment step.
  vi.spyOn(Line2.prototype, "computeLineDistances").mockImplementation(function (this: Line2) { return this; });
  useDirectorStore.setState({ ...useDirectorStore.getState(), ...createInitialDirectorState() });
});

afterEach(() => {
  cleanup();
  roots.length = 0;
  clearViewportCaptureHandler();
  vi.restoreAllMocks();
});

function mainViewport() {
  return roots.find((root) => !root.className)!;
}

it("stops the camera after a rotation input instead of continuing on following frame updates", () => {
  render(<DirectorCanvas />);
  const { camera, controls } = mainViewport();
  controls!.setAzimuthalAngle(Math.PI / 3);
  const positionAtRelease = camera.position.clone();
  const quaternionAtRelease = camera.quaternion.clone();

  controls!.update();
  controls!.update();

  expect(camera.position.distanceTo(positionAtRelease)).toBeLessThan(0.000001);
  expect(camera.quaternion.angleTo(quaternionAtRelease)).toBeLessThan(0.000001);
});

it("schedules both viewports on demand and invalidates programmatic axis changes", () => {
  render(<DirectorCanvas />);
  expect(roots).toHaveLength(2);
  expect(roots.map((root) => root.frameloop)).toEqual(["demand", "demand"]);
  roots.forEach((root) => root.invalidate.mockClear());

  fireEvent.click(screen.getByRole("button", { name: "切换到 X 正向视图" }));

  const main = mainViewport();
  expect(main.camera.position.x).toBeCloseTo(5.423099, 5);
  expect(main.camera.position.z).toBeCloseTo(0, 5);
  expect(roots.every((root) => root.invalidate.mock.calls.length > 0)).toBe(true);
});

it("keeps an OrbitControls camera change as the source without updating those controls again", () => {
  render(<DirectorCanvas />);
  const main = mainViewport();
  main.camera.position.set(6, 3, 2);
  main.camera.lookAt(main.controls!.target);
  const update = vi.spyOn(main.controls!, "update");

  act(() => main.onOrbitChange!({ target: { object: main.camera, target: main.controls!.target } }));

  expect(update).not.toHaveBeenCalled();
  expect(main.camera.position.toArray()).toEqual([6, 3, 2]);
});

it("does not replace Three line geometry when only the orbit camera changes", () => {
  render(<DirectorCanvas />);
  const dispose = vi.spyOn(LineGeometry.prototype, "dispose");
  const main = mainViewport();
  main.camera.position.set(6, 3, 2);
  main.camera.lookAt(main.controls!.target);

  act(() => main.onOrbitChange!({ target: { object: main.camera, target: main.controls!.target } }));

  expect(dispose).not.toHaveBeenCalled();
  expect(screen.getByText("角色01")).toBeInTheDocument();
});

it("does not replay an observed camera snapshot over newer input before React commits", () => {
  render(<DirectorCanvas />);
  const main = mainViewport();
  const update = vi.spyOn(main.controls!, "update");

  act(() => {
    main.camera.position.set(6, 3, 2);
    main.camera.lookAt(main.controls!.target);
    main.onOrbitChange!({ target: { object: main.camera, target: main.controls!.target } });
    // The Three camera can advance again while its separate React root still
    // has the earlier observation queued for the gizmo display.
    main.camera.position.set(5, 3, 4);
    main.camera.lookAt(main.controls!.target);
  });

  expect(main.camera.position.toArray()).toEqual([5, 3, 4]);
  expect(update).not.toHaveBeenCalled();
});
