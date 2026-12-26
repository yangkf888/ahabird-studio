import { Camera, Grid2X2, Maximize2, Minus, Plus, RotateCcw } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent
} from "react";
import type { CanvasCatalog } from "../../../localization/catalogs/canvas";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { createCanvasPanoramaCaptureDataUrl } from "../canvasPanoramaCapture";

export interface CanvasPanoramaViewerProps {
  url: string;
  title: string;
  variant?: "dialog" | "node";
  captureIntent?: "current" | "cardinal";
  captureRequest?: { id: number; mode: "current" | "cardinal" } | null;
  onCapture?: (captures: CanvasPanoramaCapture[]) => void;
}

export type CanvasPanoramaCapture = {
  dataUrl: string;
  yaw: number;
  pitch: number;
  fov: number;
  label: string;
};

type PanoramaView = {
  yaw: number;
  pitch: number;
  fov: number;
};

type CanvasPanoramaCopy = CanvasCatalog["mediaEditors"]["panorama"];

const initialView: PanoramaView = { yaw: 0, pitch: 0, fov: 72 };
const vertexShaderSource = `
  attribute vec2 aPosition;
  varying vec2 vPosition;
  void main() {
    vPosition = aPosition;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;
const fragmentShaderSource = `
  precision highp float;
  varying vec2 vPosition;
  uniform sampler2D uTexture;
  uniform float uAspect;
  uniform float uYaw;
  uniform float uPitch;
  uniform float uTanHalfFov;

  void main() {
    vec3 ray = normalize(vec3(vPosition.x * uAspect * uTanHalfFov, vPosition.y * uTanHalfFov, -1.0));
    float pitchCos = cos(uPitch);
    float pitchSin = sin(uPitch);
    ray = vec3(ray.x, ray.y * pitchCos + ray.z * pitchSin, -ray.y * pitchSin + ray.z * pitchCos);
    float yawCos = cos(uYaw);
    float yawSin = sin(uYaw);
    ray = vec3(ray.x * yawCos - ray.z * yawSin, ray.y, ray.x * yawSin + ray.z * yawCos);
    float longitude = atan(ray.x, -ray.z);
    float latitude = asin(clamp(ray.y, -1.0, 1.0));
    vec2 uv = vec2(0.5 + longitude / 6.28318530718, 0.5 - latitude / 3.14159265359);
    gl_FragColor = texture2D(uTexture, uv);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string, copy: CanvasPanoramaCopy) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(copy.errors.shaderCreate);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || copy.errors.shaderCompile;
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext, copy: CanvasPanoramaCopy) {
  const program = gl.createProgram();
  if (!program) {
    throw new Error(copy.errors.programCreate);
  }
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource, copy);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource, copy);
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || copy.errors.programLink;
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function clampView(view: PanoramaView): PanoramaView {
  return {
    yaw: view.yaw,
    pitch: Math.min(85, Math.max(-85, view.pitch)),
    fov: Math.min(100, Math.max(32, view.fov))
  };
}

export function CanvasPanoramaViewer({
  url,
  title,
  variant = "dialog",
  captureIntent,
  captureRequest,
  onCapture
}: CanvasPanoramaViewerProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.mediaEditors.panorama;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderRef = useRef<((view: PanoramaView) => void) | null>(null);
  const viewRef = useRef(initialView);
  const pointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const lastCaptureRequestIdRef = useRef(0);
  const [view, setView] = useState(initialView);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const gl = canvas.getContext("webgl", { antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!gl) {
      setStatus("error");
      return;
    }

    let disposed = false;
    let animationFrame = 0;
    let resizeObserver: ResizeObserver | null = null;
    let removeResizeListener: () => void = () => undefined;
    let program: WebGLProgram | null = null;
    let texture: WebGLTexture | null = null;
    let positionBuffer: WebGLBuffer | null = null;

    try {
      program = createProgram(gl, copy);
      positionBuffer = gl.createBuffer();
      texture = gl.createTexture();
      if (!positionBuffer || !texture) {
        throw new Error(copy.errors.textureCreate);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      gl.useProgram(program);
      const positionLocation = gl.getAttribLocation(program, "aPosition");
      gl.enableVertexAttribArray(positionLocation);
      gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

      const aspectLocation = gl.getUniformLocation(program, "uAspect");
      const yawLocation = gl.getUniformLocation(program, "uYaw");
      const pitchLocation = gl.getUniformLocation(program, "uPitch");
      const fovLocation = gl.getUniformLocation(program, "uTanHalfFov");
      const draw = (nextView: PanoramaView) => {
        const width = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
        const height = Math.max(1, Math.round(canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 2)));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.uniform1f(aspectLocation, width / height);
        gl.uniform1f(yawLocation, nextView.yaw * Math.PI / 180);
        gl.uniform1f(pitchLocation, nextView.pitch * Math.PI / 180);
        gl.uniform1f(fovLocation, Math.tan(nextView.fov * Math.PI / 360));
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };
      renderRef.current = draw;

      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => {
        if (disposed || !texture) {
          return;
        }
        try {
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
          setStatus("ready");
          draw(initialView);
        } catch {
          setStatus("error");
        }
      };
      image.onerror = () => setStatus("error");
      image.src = url;
      const handleResize = () => {
        cancelAnimationFrame(animationFrame);
        animationFrame = requestAnimationFrame(() => renderRef.current?.(viewRef.current));
      };
      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(handleResize);
        resizeObserver.observe(canvas);
      } else {
        window.addEventListener("resize", handleResize);
        removeResizeListener = () => window.removeEventListener("resize", handleResize);
      }
    } catch {
      setStatus("error");
    }

    return () => {
      disposed = true;
      renderRef.current = null;
      resizeObserver?.disconnect();
      removeResizeListener();
      cancelAnimationFrame(animationFrame);
      if (texture) gl.deleteTexture(texture);
      if (positionBuffer) gl.deleteBuffer(positionBuffer);
      if (program) gl.deleteProgram(program);
    };
  }, [copy, url]);

  useEffect(() => {
    viewRef.current = view;
    if (status === "ready") {
      renderRef.current?.(view);
    }
  }, [status, view]);

  const updateView = useCallback((updater: (current: PanoramaView) => PanoramaView) => {
    setView((current) => clampView(updater(current)));
  }, []);
  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) {
      return;
    }
    const deltaX = event.clientX - pointer.x;
    const deltaY = event.clientY - pointer.y;
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    updateView((current) => ({ ...current, yaw: current.yaw - deltaX * 0.18, pitch: current.pitch + deltaY * 0.18 }));
  };
  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pointerRef.current?.id === event.pointerId) {
      pointerRef.current = null;
    }
  };
  const handleWheel = (event: WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    updateView((current) => ({ ...current, fov: current.fov + Math.sign(event.deltaY) * 5 }));
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const keyActions: Record<string, (current: PanoramaView) => PanoramaView> = {
      ArrowLeft: (current) => ({ ...current, yaw: current.yaw - 5 }),
      ArrowRight: (current) => ({ ...current, yaw: current.yaw + 5 }),
      ArrowUp: (current) => ({ ...current, pitch: current.pitch - 5 }),
      ArrowDown: (current) => ({ ...current, pitch: current.pitch + 5 }),
      "+": (current) => ({ ...current, fov: current.fov - 8 }),
      "=": (current) => ({ ...current, fov: current.fov - 8 }),
      "-": (current) => ({ ...current, fov: current.fov + 8 }),
      "0": () => initialView
    };
    const action = keyActions[event.key];
    if (!action) {
      return;
    }
    event.preventDefault();
    updateView(action);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void rootRef.current?.requestFullscreen();
    }
  };
  const captureViews = useCallback((mode: "current" | "cardinal") => {
    const canvas = canvasRef.current;
    if (!canvas || status !== "ready") {
      return;
    }
    const captureTargets = mode === "cardinal"
      ? [
          { ...view, yaw: 0, label: copy.captureLabels.front },
          { ...view, yaw: 90, label: copy.captureLabels.right },
          { ...view, yaw: 180, label: copy.captureLabels.back },
          { ...view, yaw: 270, label: copy.captureLabels.left }
        ]
      : [{ ...view, label: copy.captureLabels.current }];
    const captures = captureTargets.map((target) => {
      renderRef.current?.(target);
      return {
        dataUrl: createCanvasPanoramaCaptureDataUrl(canvas),
        yaw: target.yaw,
        pitch: target.pitch,
        fov: target.fov,
        label: target.label
      };
    });
    renderRef.current?.(view);
    onCapture?.(captures);
  }, [copy.captureLabels, onCapture, status, view]);

  useEffect(() => {
    if (
      !captureRequest ||
      status !== "ready" ||
      lastCaptureRequestIdRef.current === captureRequest.id
    ) {
      return;
    }
    lastCaptureRequestIdRef.current = captureRequest.id;
    captureViews(captureRequest.mode);
  }, [captureRequest, captureViews, status]);

  return (
    <div
      ref={rootRef}
      className={`canvas-panorama canvas-panorama--${variant}${variant === "node" ? " nodrag nopan nowheel" : ""}`}
      aria-label={copy.viewerAria(title)}
    >
      <canvas
        ref={canvasRef}
        className="canvas-panorama__surface"
        aria-label={copy.surface}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
      />
      {status === "loading" ? <div className="canvas-panorama__status">{copy.loading}</div> : null}
      {status === "error" ? <div className="canvas-panorama__status">{copy.error}</div> : null}
      {variant === "node" && status === "ready" ? (
        <div className="canvas-panorama__node-hint" aria-hidden="true">{copy.nodeHint}</div>
      ) : null}
      {variant === "dialog" ? <div className="canvas-panorama__hint" aria-hidden="true">
        {captureIntent === "cardinal"
          ? copy.hints.cardinal
          : captureIntent === "current"
            ? copy.hints.current
            : copy.hints.default}
      </div> : null}
      {variant === "dialog" ? <div className="canvas-panorama__controls" role="toolbar" aria-label={copy.controls}>
        <button type="button" aria-label={copy.zoomIn} onClick={() => updateView((current) => ({ ...current, fov: current.fov - 8 }))}>
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={copy.zoomOut} onClick={() => updateView((current) => ({ ...current, fov: current.fov + 8 }))}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={copy.reset} onClick={() => setView(initialView)}>
          <RotateCcw size={18} aria-hidden="true" />
        </button>
        <button type="button" className={captureIntent === "current" ? "is-emphasized" : ""} aria-label={copy.captureCurrent} onClick={() => captureViews("current")}>
          <Camera size={18} aria-hidden="true" />
        </button>
        <button type="button" className={captureIntent === "cardinal" ? "is-emphasized" : ""} aria-label={copy.captureCardinal} onClick={() => captureViews("cardinal")}>
          <Grid2X2 size={18} aria-hidden="true" />
        </button>
        <button type="button" aria-label={copy.fullscreen} onClick={toggleFullscreen}>
          <Maximize2 size={18} aria-hidden="true" />
        </button>
      </div> : null}
      {variant === "dialog" ? <output className="canvas-panorama__readout" aria-live="polite">
        {copy.readout(Math.round(view.yaw % 360), Math.round(view.pitch), Math.round(view.fov))}
      </output> : null}
    </div>
  );
}
