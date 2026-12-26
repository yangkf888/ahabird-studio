import { BookOpenText, Clapperboard, Layers2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMediaVisibility } from "../media/useMediaVisibility";
import "./project-cover.css";

const types = {
  novel: { label: "小说", Icon: BookOpenText },
  comic: { label: "漫剧", Icon: Clapperboard },
  other: { label: "创作", Icon: Layers2 },
} as const;

function projectIdentity(id: string) {
  let hash = 2166136261;
  for (const character of id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function coverTitle(title: string) {
  // Remove only common request prefixes, leaving the exact project title in the caption below.
  const text = title.trim().replace(/^(?:请)?(?:帮我|给我|我想|我要|我需要)?(?:生成|制作|创建|做)(?:一个|一张|一条|一份|一部)?\s*/u, "")
    .split(/[，,。\n]/u)[0].trim();
  return text || title.trim() || "未命名项目";
}

/** Built-in identity is stable; only an explicitly chosen cover requests scoped media. */
export function ProjectThumbnail({ projectId, projectType, title, showTitle = true, coverAssetId, scope = "", resolveCover }:
  { projectId: string; projectType?: string; title: string; showTitle?: boolean; coverAssetId?: string | null;
    scope?: string; resolveCover?: (assetId: string) => Promise<string> }) {
  const coverIdentity = `${scope}:${coverAssetId || "default"}`;
  const { ref, visible } = useMediaVisibility<HTMLSpanElement>(coverIdentity, Boolean(coverAssetId && resolveCover));
  const request = useMemo(() => ({ identity: coverIdentity, resolveCover }), [coverIdentity, resolveCover]);
  const [cover, setCover] = useState<{ request: typeof request; url: string; loaded?: boolean; failed?: boolean } | null>(null);
  useEffect(() => {
    if (!visible || !coverAssetId || !resolveCover) return;
    let current = true;
    void resolveCover(coverAssetId).then(url => { if (current) setCover({ request, url }); }).catch(() => {});
    return () => { current = false; };
  }, [coverAssetId, request, resolveCover, visible]);
  const coverUrl = resolveCover && cover?.request === request && !cover.failed ? cover.url : null;
  const imageReady = Boolean(coverUrl && cover?.loaded);
  const type = projectType === "novel" || projectType === "comic" ? projectType : "other";
  const { Icon, label } = types[type];
  const identity = projectIdentity(projectId);
  return <span ref={ref} className="studio-project-thumbnail project-cover" aria-hidden="true"
    data-project-cover={type} data-tone={identity % 8} data-motif={(identity >>> 8) % 4} data-custom-cover={imageReady}>
    {coverUrl && <img className="project-cover__image" src={coverUrl} alt="" loading="lazy" decoding="async" style={{ opacity: imageReady ? 1 : 0 }}
      onLoad={() => setCover(current => current?.request === request && current.url === coverUrl ? { ...current, loaded: true } : current)}
      onError={() => setCover(current => current?.request === request && current.url === coverUrl ? { ...current, failed: true } : current)} />}
    {!imageReady && <>
      <span className="project-cover__grid" />
      <span className="project-cover__art"><i /><i /><i /></span>
      <span className="project-cover__type"><Icon size={13} strokeWidth={1.6} /><span>{label}</span></span>
      {showTitle && <span className="project-cover__title">{coverTitle(title)}</span>}
      <span className="project-cover__rule" />
    </>}
  </span>;
}
