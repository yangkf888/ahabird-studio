import type { ReactNode } from "react";
import { Image as ImageIcon, Video as VideoIcon } from "lucide-react";
import AlibabaColor from "@lobehub/icons/es/Alibaba/components/Color";
import BilibiliIndexMono from "@lobehub/icons/es/BilibiliIndex/components/Mono";
import ByteDanceColor from "@lobehub/icons/es/ByteDance/components/Color";
import DoubaoColor from "@lobehub/icons/es/Doubao/components/Color";
import GeminiColor from "@lobehub/icons/es/Gemini/components/Color";
import GoogleColor from "@lobehub/icons/es/Google/components/Color";
import GrokMono from "@lobehub/icons/es/Grok/components/Mono";
import HailuoColor from "@lobehub/icons/es/Hailuo/components/Color";
import JimengColor from "@lobehub/icons/es/Jimeng/components/Color";
import KlingColor from "@lobehub/icons/es/Kling/components/Color";
import NanoBananaColor from "@lobehub/icons/es/NanoBanana/components/Color";
import OpenAIMono from "@lobehub/icons/es/OpenAI/components/Mono";
import QwenColor from "@lobehub/icons/es/Qwen/components/Color";
import SoraColor from "@lobehub/icons/es/Sora/components/Color";
import SunoMono from "@lobehub/icons/es/Suno/components/Mono";
import type { IconType } from "@lobehub/icons/es/types";
import { cn } from "../../lib/cn";

type ModelIconComponent = IconType;

export type ModelFamilyIconItem = {
  description?: string | null;
  label?: string | null;
  model?: string | null;
  providerId?: string | null;
  providerLabel?: string | null;
  tool?: string | null;
  value?: string | null;
  generationLabel?: string | null;
  generationTool?: string | null;
};

type IconMatcher = {
  icon?: ModelIconComponent;
  keywords: (string | RegExp)[];
  renderIcon?: (size: number) => ReactNode;
  title: string;
};

function renderHappyHorseIcon(size: number) {
  return (
    <svg
      aria-hidden
      height={size}
      viewBox="0 0 24 24"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect fill="#9fb0c7" height="20" rx="4.2" width="20" x="2" y="2" />
      <path
        d="M7.2 14.8c.6-2.7 1.8-4.6 3.7-5.8L9.7 6.3c-.2-.4.2-.8.6-.6 1.4.6 2.5 1.6 3.1 2.8l2.4.9c1 .4 1.7 1.3 1.7 2.4 0 .6-.5 1.1-1.1 1.1h-2.2c-.7 0-1.3-.3-1.7-.8l-.5-.7-.4 1.8 1.3 2.4h-2.2l-.8-1.3-1.1 1.3H6.4l.8-.8Z"
        fill="#172235"
      />
      <path
        d="M5.4 17.2c2.9 1.8 9.2 1.8 13.2-.2M8.4 14.1l-1 3.1M12.6 14l1.5 3"
        fill="none"
        stroke="#172235"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.45"
      />
    </svg>
  );
}

const modelIconMatchers: IconMatcher[] = [
  { title: "HappyHorse", renderIcon: renderHappyHorseIcon, keywords: ["happyhorse", "happy horse"] },
  { title: "Grok", icon: GrokMono, keywords: ["grok", "xai"] },
  { title: "Sora", icon: SoraColor, keywords: ["sora"] },
  { title: "OpenAI", icon: OpenAIMono, keywords: ["openai", "gpt-image", "gpt image", "dall", "codex"] },
  { title: "Nano Banana", icon: NanoBananaColor, keywords: ["nano-banana", "nano_banana"] },
  { title: "Gemini", icon: GeminiColor, keywords: ["gemini"] },
  { title: "Google", icon: GoogleColor, keywords: ["google", "veo"] },
  { title: "Seedance", icon: ByteDanceColor, keywords: ["seedance"] },
  { title: "Doubao", icon: DoubaoColor, keywords: ["doubao", "seedream"] },
  { title: "Jimeng", icon: JimengColor, keywords: ["jimeng"] },
  { title: "Kling", icon: KlingColor, keywords: ["kling", "kolors", "kwai"] },
  { title: "Hailuo", icon: HailuoColor, keywords: ["hailuo"] },
  { title: "Wan", icon: AlibabaColor, keywords: ["wan/", "wan2", "wan 2", /(?:^|[^a-z0-9])wan[ _-]?3(?=[.\s/_-]|$)/u] },
  { title: "Qwen", icon: QwenColor, keywords: ["qwen", "tongyi"] },
  { title: "ByteDance", icon: ByteDanceColor, keywords: ["bytedance"] },
  { title: "Index", icon: BilibiliIndexMono, keywords: ["indextts", "indexteam", "bilibili"] },
  { title: "Suno", icon: SunoMono, keywords: ["suno", "v5_5"] }
];

const normalizeSearchText = (parts: Array<string | null | undefined>) =>
  parts
    .filter(Boolean)
    .join(" ")
    .trim()
    .toLowerCase();

const findIconMatch = (text: string) =>
  text
    ? modelIconMatchers.find((matcher) =>
        matcher.keywords.some((keyword) => typeof keyword === "string" ? text.includes(keyword) : keyword.test(text))
      ) || null
    : null;

/** A bare model ID such as GPT-Image-2 keeps the part that identifies its family. */
export function splitModelChannel(label: string) {
  const parts = /^([A-Z][A-Z0-9]{1,4})(-|\s*·\s*)(\S.*)$/u.exec(label.trim());
  if (!parts) return null;
  const [, code, separator, modelLabel] = parts;
  if (separator === "-" && (!/\p{L}/u.test(modelLabel) ||
    (findIconMatch(label.toLowerCase()) && !findIconMatch(modelLabel.toLowerCase())))) return null;
  return { code, modelLabel };
}

export function resolveModelFamilyIcon(item: ModelFamilyIconItem | null | undefined) {
  if (!item) {
    return null;
  }

  const searchBuckets = [
    [splitModelChannel(item.label || "")?.modelLabel ?? item.label],
    [item.generationLabel],
    [item.model, item.value],
    [item.tool, item.generationTool],
    [item.description, item.providerId, item.providerLabel]
  ];

  for (const bucket of searchBuckets) {
    const match = findIconMatch(normalizeSearchText(bucket));
    if (match) {
      return match;
    }
  }

  return null;
}

export function ModelFamilyIcon({
  item,
  size = 18,
  className,
  fallbackKind
}: {
  className?: string;
  fallbackKind?: "image" | "video";
  item: ModelFamilyIconItem | null | undefined;
  size?: number;
}) {
  const match = resolveModelFamilyIcon(item);
  if (!match && !fallbackKind) return null;

  const title = match?.title ?? (fallbackKind === "image" ? "图片模型" : "视频模型");
  const Icon = match ? match.icon : fallbackKind === "image" ? ImageIcon : VideoIcon;
  return (
    <span
      aria-label={title}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--text)_8%,transparent)] text-[var(--text)]",
        className
      )}
      style={{ height: size + 4, width: size + 4 }}
      title={title}
    >
      {Icon ? (
        <Icon aria-hidden size={size} />
      ) : match?.renderIcon?.(size)}
    </span>
  );
}
