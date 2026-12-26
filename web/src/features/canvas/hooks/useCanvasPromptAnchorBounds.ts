import { useLayoutEffect, useRef } from "react";
import { resolveCanvasPromptAnchorBounds, resolveCanvasPromptExpansionBounds,
  resolveCanvasPromptFootprint } from "../canvasPromptAnchorBounds";
import { createCanvasLayoutReader, scheduleCanvasLayout, type CanvasLayoutReader } from "../canvasLayoutScheduler";

const shiftProperty = "--canvas-node-prompt-anchor-shift";
const shiftYProperty = "--canvas-node-prompt-anchor-shift-y";
const widthProperty = "--canvas-node-prompt-anchor-available-width";
const visibilityProperty = "--canvas-node-prompt-anchor-visibility";
const expandedPromptHeightProperty = "--canvas-composer-expanded-prompt-height";

export function useCanvasPromptAnchorBounds(enabled: boolean, viewportZoom: number) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const collapsedComposerHeight = useRef<number | null>(null);
  const zoom = useRef(viewportZoom);
  const scheduleCurrent = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { zoom.current = viewportZoom; scheduleCurrent.current?.(); }, [viewportZoom]);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!enabled || !anchor?.closest(".canvas-studio")) return;
    const stage = anchor.closest<HTMLElement>(".canvas-stage");
    const node = anchor.closest<HTMLElement>(".canvas-node-stack");
    const flowNode = anchor.closest<HTMLElement>(".react-flow__node");
    const viewport = anchor.closest<HTMLElement>(".react-flow__viewport");
    if (!stage || !node) return;
    const workspace = stage.closest(".canvas-workspace");
    const dock = workspace?.querySelector(".canvas-bottom-dock") ?? workspace?.querySelector(".canvas-tool-rail");
    const viewportControls = stage.querySelector(".canvas-viewport-controls");
    const promptField = anchor.querySelector<HTMLElement>(".generation-composer__prompt-field");
    const prompt = anchor.querySelector<HTMLElement>(".generation-composer__textarea");

    let cancelFrame: (() => void) | null = null;
    const writeVariable = (target: HTMLElement, property: string, value: string) => {
      if (target.style.getPropertyValue(property) !== value) target.style.setProperty(property, value);
    };
    const measure = (read: CanvasLayoutReader) => {
      cancelFrame = null;
      const stageBounds = read(stage);
      const nodeBounds = read(node);
      const composerBounds = read(anchor);
      const composerWidth = composerBounds.width;
      if (!stageBounds.width || !composerWidth) return;
      const viewportZoom = zoom.current;
      const bounds = resolveCanvasPromptAnchorBounds(stageBounds, nodeBounds, composerWidth, viewportZoom);
      const footprint = resolveCanvasPromptFootprint(stageBounds, nodeBounds, composerBounds, viewportZoom, bounds);
      const overDock = footprint.overlaps(dock ? read(dock) : null);
      const overControls = footprint.overlaps(viewportControls ? read(viewportControls) : null);
      const variables: [string, string][] = [];
      if (prompt && promptField) {
        const promptHeight = read(prompt).height;
        if (promptHeight > 0) {
          if (!promptField.classList.contains("prompt-field--inline-expanded") || collapsedComposerHeight.current === null) {
            collapsedComposerHeight.current = composerBounds.height;
          }
          const chromeHeight = Math.max(0, composerBounds.height - promptHeight);
          const expansion = resolveCanvasPromptExpansionBounds({
            stageBottom: stageBounds.bottom, nodeBottom: nodeBounds.bottom,
            collapsedHeight: collapsedComposerHeight.current, chromeHeight
          });
          variables.push([expandedPromptHeightProperty, `${expansion.promptHeight}px`]);
        }
      }
      variables.push([shiftProperty, `${Math.round(bounds.shift * 100) / 100}px`],
        [shiftYProperty, `${Math.round(footprint.shiftY * 100) / 100}px`],
        [widthProperty, `${bounds.availableWidth}px`], [visibilityProperty, bounds.visible ? "visible" : "hidden"]);
      return () => {
        for (const [property, value] of variables) writeVariable(anchor, property, value);
        anchor.toggleAttribute("data-over-dock", overDock);
        anchor.toggleAttribute("data-over-controls", overControls);
      };
    };
    const schedule = () => {
      if (!cancelFrame) cancelFrame = scheduleCanvasLayout(measure);
    };
    scheduleCurrent.current = schedule;

    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(stage);
    resize?.observe(node);
    resize?.observe(anchor);
    if (dock) resize?.observe(dock);
    if (viewportControls) resize?.observe(viewportControls);
    if (prompt) resize?.observe(prompt);
    const transforms = new MutationObserver(schedule);
    if (flowNode) transforms.observe(flowNode, { attributes: true, attributeFilter: ["style"] });
    if (viewport) transforms.observe(viewport, { attributes: true, attributeFilter: ["style"] });
    if (promptField) transforms.observe(promptField, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    measure(createCanvasLayoutReader())?.();

    return () => {
      resize?.disconnect();
      transforms.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      cancelFrame?.();
      if (scheduleCurrent.current === schedule) scheduleCurrent.current = null;
      anchor.style.removeProperty(shiftProperty);
      anchor.style.removeProperty(shiftYProperty);
      anchor.removeAttribute("data-over-dock");
      anchor.removeAttribute("data-over-controls");
      anchor.style.removeProperty(widthProperty);
      anchor.style.removeProperty(visibilityProperty);
      anchor.style.removeProperty(expandedPromptHeightProperty);
    };
  }, [enabled]);

  return anchorRef;
}
