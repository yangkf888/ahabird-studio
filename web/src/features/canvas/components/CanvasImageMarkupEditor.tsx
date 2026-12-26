import { useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import { Brush, Square, Type, Undo2, X } from "lucide-react";
import type {
  CanvasImageMarkupImageDimensions,
  CanvasImageMarkupPoint,
  CanvasImageMarkupRect,
  CanvasImageMarkupStroke,
  CanvasImageMarkupText
} from "../canvasImageShortcuts";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";
import { useCanvasImageSource } from "../canvasImageSource";

export interface CanvasImageMarkupEditorProps {
  imageUrl: string;
  token?: string | null;
  title: string;
  onSave: (
    strokes: CanvasImageMarkupStroke[],
    annotatedImageUrl?: string,
    imageDimensions?: CanvasImageMarkupImageDimensions,
    rects?: CanvasImageMarkupRect[],
    texts?: CanvasImageMarkupText[]
  ) => void;
  onCancel: () => void;
  onImageLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
}

type CanvasMarkupTool = "brush" | "rect" | "text";

type CanvasMarkupHistoryItem = {
  kind: "stroke" | "rect" | "text";
  id: string;
};

type PendingMarkupText = CanvasImageMarkupPoint & {
  id: string;
  value: string;
};

const markupViewBoxSize = 1000;

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function roundMarkupCoordinate(value: number) {
  return Math.round(clamp01(value) * 10000) / 10000;
}

function getMarkupPoint(element: SVGSVGElement, clientX: number, clientY: number): CanvasImageMarkupPoint {
  const rect = element.getBoundingClientRect();
  const width = rect.width || 1;
  const height = rect.height || 1;

  return {
    x: roundMarkupCoordinate((clientX - rect.left) / width),
    y: roundMarkupCoordinate((clientY - rect.top) / height)
  };
}

function createMarkupId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getStrokePath(points: CanvasImageMarkupPoint[]) {
  return points
    .map((point, index) => {
      const x = Math.round(clamp01(point.x) * markupViewBoxSize);
      const y = Math.round(clamp01(point.y) * markupViewBoxSize);
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

function getRectFromPoints(
  startPoint: CanvasImageMarkupPoint,
  endPoint: CanvasImageMarkupPoint
): Pick<CanvasImageMarkupRect, "x" | "y" | "width" | "height"> {
  const x = Math.min(startPoint.x, endPoint.x);
  const y = Math.min(startPoint.y, endPoint.y);
  const width = Math.abs(endPoint.x - startPoint.x);
  const height = Math.abs(endPoint.y - startPoint.y);

  return {
    x: roundMarkupCoordinate(x),
    y: roundMarkupCoordinate(y),
    width: roundMarkupCoordinate(width),
    height: roundMarkupCoordinate(height)
  };
}

function getImageDimensions(image: HTMLImageElement | null): CanvasImageMarkupImageDimensions | null {
  const width = Number(image?.naturalWidth || 0);
  const height = Number(image?.naturalHeight || 0);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

async function renderAnnotatedImageDataUrl(
  image: HTMLImageElement | null,
  strokes: CanvasImageMarkupStroke[],
  rects: CanvasImageMarkupRect[],
  texts: CanvasImageMarkupText[]
): Promise<string | null> {
  if (!image) {
    return null;
  }

  try {
    if (!image.complete && typeof image.decode === "function") {
      await image.decode();
    }
  } catch {
    // A decode failure should not prevent saving the markup metadata.
  }

  const dimensions = getImageDimensions(image);
  if (!dimensions) {
    return null;
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext("2d");
    if (!context) {
      return null;
    }

    context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.globalAlpha = 0.9;

    strokes
      .filter((stroke) => stroke.points.length > 0)
      .forEach((stroke) => {
        context.beginPath();
        stroke.points.forEach((point, index) => {
          const x = clamp01(point.x) * dimensions.width;
          const y = clamp01(point.y) * dimensions.height;
          if (index === 0) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        });
        context.strokeStyle = stroke.color || "#ff2d2d";
        context.lineWidth = Math.max(
          1,
          (Math.max(dimensions.width, dimensions.height) / markupViewBoxSize) * (Number(stroke.size) || 18)
        );
        context.stroke();
      });

    rects
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .forEach((rect) => {
        context.strokeStyle = rect.color || "#ff2d2d";
        context.lineWidth = Math.max(
          1,
          (Math.max(dimensions.width, dimensions.height) / markupViewBoxSize) * (Number(rect.size) || 18)
        );
        context.strokeRect(
          clamp01(rect.x) * dimensions.width,
          clamp01(rect.y) * dimensions.height,
          clamp01(rect.width) * dimensions.width,
          clamp01(rect.height) * dimensions.height
        );
      });

    texts
      .filter((item) => item.text.trim())
      .forEach((item) => {
        const fontSize = Math.max(
          12,
          (Math.max(dimensions.width, dimensions.height) / markupViewBoxSize) * (Number(item.size) || 18) * 2
        );
        context.fillStyle = item.color || "#ff2d2d";
        context.font = `700 ${fontSize}px sans-serif`;
        context.fillText(item.text, clamp01(item.x) * dimensions.width, clamp01(item.y) * dimensions.height);
      });

    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function stopMarkupPointerEvent(event: PointerEvent) {
  event.stopPropagation();
}

function safelySetPointerCapture(element: SVGSVGElement, pointerId: number) {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
    // Browser pointer capture state can be lost without invalidating the markup.
  }
}

function safelyReleasePointerCapture(element: SVGSVGElement, pointerId: number) {
  try {
    element.releasePointerCapture?.(pointerId);
  } catch {
    // Missing capture should not break drawing or saving.
  }
}

function getToolButtonClassName(active: boolean) {
  return [
    "canvas-image-markup-editor__tool",
    active ? "canvas-image-markup-editor__tool--active" : ""
  ].filter(Boolean).join(" ");
}

export function CanvasImageMarkupEditor({
  imageUrl,
  token,
  title,
  onSave,
  onCancel,
  onImageLoad
}: CanvasImageMarkupEditorProps) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const copy = catalog.mediaEditors.markup;
  const imageRef = useRef<HTMLImageElement | null>(null);
  const editableImageSource = useCanvasImageSource(imageUrl, token);
  const activeStrokeIdRef = useRef<string | null>(null);
  const activeRectIdRef = useRef<string | null>(null);
  const activeRectStartRef = useRef<CanvasImageMarkupPoint | null>(null);
  const [activeTool, setActiveTool] = useState<CanvasMarkupTool>("brush");
  const [strokes, setStrokes] = useState<CanvasImageMarkupStroke[]>([]);
  const [rects, setRects] = useState<CanvasImageMarkupRect[]>([]);
  const [texts, setTexts] = useState<CanvasImageMarkupText[]>([]);
  const [history, setHistory] = useState<CanvasMarkupHistoryItem[]>([]);
  const [pendingText, setPendingText] = useState<PendingMarkupText | null>(null);
  const [brushColor, setBrushColor] = useState("#ff2d2d");
  const [brushSize, setBrushSize] = useState(18);
  const [saving, setSaving] = useState(false);

  const appendHistory = (item: CanvasMarkupHistoryItem) => {
    setHistory((current) => [...current, item]);
  };

  const appendPoint = (strokeId: string, point: CanvasImageMarkupPoint) => {
    setStrokes((current) =>
      current.map((stroke) =>
        stroke.id === strokeId
          ? {
              ...stroke,
              points: [...stroke.points, point]
            }
          : stroke
      )
    );
  };

  const updateRect = (rectId: string, endPoint: CanvasImageMarkupPoint) => {
    const startPoint = activeRectStartRef.current;
    if (!startPoint) {
      return;
    }

    const rectPatch = getRectFromPoints(startPoint, endPoint);
    setRects((current) =>
      current.map((rect) =>
        rect.id === rectId
          ? {
              ...rect,
              ...rectPatch
            }
          : rect
      )
    );
  };

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const surface = event.currentTarget;
    const initialPoint = getMarkupPoint(surface, event.clientX, event.clientY);

    if (activeTool === "text") {
      setPendingText({
        id: createMarkupId("text"),
        value: "",
        ...initialPoint
      });
      return;
    }

    safelySetPointerCapture(surface, event.pointerId);
    if (activeTool === "rect") {
      const rectId = createMarkupId("rect");
      activeRectIdRef.current = rectId;
      activeRectStartRef.current = initialPoint;
      appendHistory({ kind: "rect", id: rectId });
      setRects((current) => [
        ...current,
        {
          id: rectId,
          color: brushColor,
          size: brushSize,
          ...initialPoint,
          width: 0,
          height: 0
        }
      ]);
      return;
    }

    const strokeId = createMarkupId("stroke");
    activeStrokeIdRef.current = strokeId;
    appendHistory({ kind: "stroke", id: strokeId });
    setStrokes((current) => [
      ...current,
      {
        id: strokeId,
        color: brushColor,
        size: brushSize,
        points: [initialPoint]
      }
    ]);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const strokeId = activeStrokeIdRef.current;
    const rectId = activeRectIdRef.current;
    if (strokeId) {
      appendPoint(strokeId, getMarkupPoint(event.currentTarget, event.clientX, event.clientY));
      return;
    }
    if (rectId) {
      updateRect(rectId, getMarkupPoint(event.currentTarget, event.clientX, event.clientY));
    }
  };

  const stopDrawing = (event: PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rectId = activeRectIdRef.current;
    if (rectId) {
      updateRect(rectId, getMarkupPoint(event.currentTarget, event.clientX, event.clientY));
    }
    if (activeStrokeIdRef.current || activeRectIdRef.current) {
      safelyReleasePointerCapture(event.currentTarget, event.pointerId);
    }
    activeStrokeIdRef.current = null;
    activeRectIdRef.current = null;
    activeRectStartRef.current = null;
  };

  const commitPendingText = () => {
    if (!pendingText) {
      return;
    }

    const text = pendingText.value.trim();
    if (text) {
      setTexts((current) => [
        ...current,
        {
          id: pendingText.id,
          color: brushColor,
          size: brushSize,
          x: pendingText.x,
          y: pendingText.y,
          text
        }
      ]);
      appendHistory({ kind: "text", id: pendingText.id });
    }
    setPendingText(null);
  };

  const handlePendingTextKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      commitPendingText();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setPendingText(null);
    }
  };

  const undoLastMarkup = () => {
    setPendingText(null);
    setHistory((current) => {
      const next = [...current];
      const last = next.pop();
      if (!last) {
        return current;
      }
      if (last.kind === "stroke") {
        setStrokes((items) => items.filter((item) => item.id !== last.id));
      }
      if (last.kind === "rect") {
        setRects((items) => items.filter((item) => item.id !== last.id));
      }
      if (last.kind === "text") {
        setTexts((items) => items.filter((item) => item.id !== last.id));
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (saving || !editableImageSource.url || !imageRef.current) {
      return;
    }

    setSaving(true);
    const annotatedImageUrl = await renderAnnotatedImageDataUrl(imageRef.current, strokes, rects, texts);
    const imageDimensions = getImageDimensions(imageRef.current) || undefined;
    onSave(strokes, annotatedImageUrl || undefined, imageDimensions, rects, texts);
  };

  return (
    <section
      className="canvas-image-markup-editor nodrag nopan"
      aria-label={copy.editorAria(title)}
      onPointerDown={stopMarkupPointerEvent}
      onPointerMove={stopMarkupPointerEvent}
      onPointerUp={stopMarkupPointerEvent}
      onPointerCancel={stopMarkupPointerEvent}
    >
      <div className="canvas-image-markup-editor__toolbar" role="toolbar" aria-label={copy.toolbar}>
        <span className="canvas-image-markup-editor__label">{copy.label}</span>
        <button
          type="button"
          className={getToolButtonClassName(activeTool === "brush")}
          aria-label={copy.brush}
          aria-pressed={activeTool === "brush"}
          data-canvas-tooltip={copy.brush}
          onClick={() => setActiveTool("brush")}
        >
          <Brush size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={getToolButtonClassName(activeTool === "rect")}
          aria-label={copy.rectangle}
          aria-pressed={activeTool === "rect"}
          data-canvas-tooltip={copy.rectangle}
          onClick={() => setActiveTool("rect")}
        >
          <Square size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={getToolButtonClassName(activeTool === "text")}
          aria-label={copy.text}
          aria-pressed={activeTool === "text"}
          data-canvas-tooltip={copy.text}
          onClick={() => setActiveTool("text")}
        >
          <Type size={15} aria-hidden="true" />
        </button>
        <label className="canvas-image-markup-editor__color">
          <span className="sr-only">{copy.color}</span>
          <input
            aria-label={copy.color}
            type="color"
            value={brushColor}
            onChange={(event) => setBrushColor(event.target.value)}
          />
        </label>
        <label className="canvas-image-markup-editor__size">
          <span className="sr-only">{copy.brushSize}</span>
          <input
            aria-label={copy.brushSize}
            type="range"
            min="4"
            max="48"
            value={brushSize}
            onChange={(event) => setBrushSize(Number(event.target.value))}
          />
        </label>
        <button
          type="button"
          className="canvas-image-markup-editor__tool"
          aria-label={copy.undo}
          data-canvas-tooltip={copy.undo}
          onClick={undoLastMarkup}
          disabled={history.length === 0}
        >
          <Undo2 size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="canvas-image-markup-editor__save"
          onClick={() => void handleSave()}
          disabled={saving || !editableImageSource.url}
        >
          {saving ? copy.saving : copy.save}
        </button>
        <button type="button" className="canvas-image-markup-editor__close" aria-label={copy.cancel} onClick={onCancel}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="canvas-image-markup-editor__surface">
        {editableImageSource.url ? (
          <img ref={imageRef} src={editableImageSource.url} alt="" draggable={false} onLoad={onImageLoad} />
        ) : (
          <div className="canvas-node__editor-loading" role="status">
            <span>{editableImageSource.error}</span>
          </div>
        )}
        <svg
          className={`canvas-image-markup-editor__draw-layer canvas-image-markup-editor__draw-layer--${activeTool}`}
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-label={copy.surface}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
        >
          {strokes.map((stroke) => (
            <path
              key={stroke.id}
              d={getStrokePath(stroke.points)}
              fill="none"
              stroke={stroke.color}
              strokeWidth={stroke.size}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.88"
            />
          ))}
          {rects.filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => (
            <rect
              key={rect.id}
              x={Math.round(clamp01(rect.x) * markupViewBoxSize)}
              y={Math.round(clamp01(rect.y) * markupViewBoxSize)}
              width={Math.round(clamp01(rect.width) * markupViewBoxSize)}
              height={Math.round(clamp01(rect.height) * markupViewBoxSize)}
              fill="none"
              stroke={rect.color}
              strokeWidth={rect.size}
              opacity="0.9"
            />
          ))}
          {texts.map((item) => (
            <text
              key={item.id}
              x={Math.round(clamp01(item.x) * markupViewBoxSize)}
              y={Math.round(clamp01(item.y) * markupViewBoxSize)}
              fill={item.color}
              fontSize={Math.max(12, item.size * 2)}
              fontWeight="700"
              dominantBaseline="middle"
            >
              {item.text}
            </text>
          ))}
        </svg>
        {pendingText ? (
          <input
            className="canvas-image-markup-editor__text-input"
            aria-label={copy.textInput}
            autoFocus
            value={pendingText.value}
            style={{
              left: `${pendingText.x * 100}%`,
              top: `${pendingText.y * 100}%`
            }}
            onChange={(event) => setPendingText((current) =>
              current ? { ...current, value: event.target.value } : current
            )}
            onKeyDown={handlePendingTextKeyDown}
            onBlur={commitPendingText}
            onPointerDown={(event) => event.stopPropagation()}
          />
        ) : null}
      </div>
    </section>
  );
}
