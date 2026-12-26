import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Video, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { useGenerationPromptInsertion } from "./GenerationComposer";
import { VideoCameraMotionDiagram } from "./VideoCameraMotionDiagram";
import {
  VIDEO_CAMERA_MOTIONS,
  type VideoCameraMotion,
  type VideoCameraMotionCategory,
  type VideoCameraMotionLocale
} from "../prompt-shortcuts/video-camera-motions";

export type VideoCameraMotionControlsCopy = {
  triggerLabel: string;
  triggerTitle: string;
  dialogTitle: string;
  dialogDescription: string;
  closeLabel: string;
  categories: Record<VideoCameraMotionCategory, string>;
  insertedLabel: (label: string) => string;
};

const MOTION_CATEGORIES: readonly VideoCameraMotionCategory[] = ["common", "direction", "dynamic"];

const DEFAULT_COPY: Record<VideoCameraMotionLocale, VideoCameraMotionControlsCopy> = {
  "zh-CN": {
    triggerLabel: "运镜",
    triggerTitle: "插入运镜快捷",
    dialogTitle: "选择运镜",
    dialogDescription: "选择镜头运动方式，直观控制画面的移动方向和节奏。",
    closeLabel: "关闭运镜选择",
    categories: { common: "常用镜头", direction: "方向控制", dynamic: "动态视角" },
    insertedLabel: (label) => `插入运镜：${label}`
  },
};

export function VideoCameraMotionControls({
  onSelect,
  locale = "zh-CN",
  copy = DEFAULT_COPY[locale],
  className
}: {
  onSelect?: (token: string, motion: VideoCameraMotion) => void;
  locale?: VideoCameraMotionLocale;
  copy?: VideoCameraMotionControlsCopy;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const insertPromptText = useGenerationPromptInsertion();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || typeof document === "undefined") {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    const returnFocusElement = triggerRef.current;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLButtonElement>(".video-camera-motion-picker__card")?.focus();
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      returnFocusElement?.focus();
    };
  }, [open]);

  const dialog = open && typeof document !== "undefined" ? createPortal(
    <div className="video-camera-motion-picker" role="presentation" onMouseDown={() => setOpen(false)}>
      <div
        ref={dialogRef}
        className="video-camera-motion-picker__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-camera-motion-picker-title"
        aria-describedby="video-camera-motion-picker-description"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="video-camera-motion-picker__header">
          <div>
            <h2 id="video-camera-motion-picker-title">{copy.dialogTitle}</h2>
            <p id="video-camera-motion-picker-description">{copy.dialogDescription}</p>
          </div>
          <button
            type="button"
            className="video-camera-motion-picker__close"
            aria-label={copy.closeLabel}
            onClick={() => setOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="video-camera-motion-picker__body">
          {MOTION_CATEGORIES.map((category) => (
            <section className="video-camera-motion-picker__section" key={category}>
              <h3>{copy.categories[category]}</h3>
              <div className="video-camera-motion-picker__grid">
                {VIDEO_CAMERA_MOTIONS.filter((motion) => motion.category === category).map((motion) => (
                  <button
                    type="button"
                    className="video-camera-motion-picker__card"
                    key={motion.id}
                    aria-label={copy.insertedLabel(motion.label[locale])}
                    onClick={() => {
                      if (onSelect) {
                        onSelect(motion.token[locale], motion);
                      } else {
                        insertPromptText(motion.token[locale]);
                      }
                      setOpen(false);
                    }}
                  >
                    <VideoCameraMotionDiagram id={motion.id} />
                    <span className="video-camera-motion-picker__card-copy">
                      <strong>{motion.label[locale]}</strong>
                      <small>{motion.description[locale]}</small>
                    </span>
                    <span className="video-camera-motion-picker__insert" aria-hidden="true">
                      <Check size={13} />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <>
      <div className={cn("generation-composer-shortcuts", "generation-composer-shortcuts--single", className)}>
        <button
          ref={triggerRef}
          type="button"
          className="generation-composer-shortcuts__button"
          title={copy.triggerTitle}
          aria-label={copy.triggerTitle}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Video size={15} aria-hidden="true" />
          <span>{copy.triggerLabel}</span>
        </button>
      </div>
      {dialog}
    </>
  );
}
