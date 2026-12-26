import { ImagePromptShortcutControls, type ImagePromptShortcutControlsProps } from "./ImagePromptShortcutControls";
import { VideoCameraMotionControls } from "./VideoCameraMotionControls";
import { ExpressionPresetControls } from "./ExpressionPresetControls";

type GenerationPromptToolsProps = {
  locale?: "zh-CN";
} & ({ kind: "image"; imageControls: ImagePromptShortcutControlsProps } | { kind: "video" });

/** The same prompt tools are used by Canvas and direct generation. */
export function GenerationPromptTools(props: GenerationPromptToolsProps) {
  const locale = props.locale ?? "zh-CN";
  return <>
    {props.kind === "image"
      ? <ImagePromptShortcutControls {...props.imageControls} />
      : <VideoCameraMotionControls locale={locale} />}
    <ExpressionPresetControls locale={locale} />
  </>;
}
