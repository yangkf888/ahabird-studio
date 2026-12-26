import { useEffect, useRef, useState } from "react";
import { Box, ImageOff, Music2, Video } from "lucide-react";
import { useMediaVisibility } from "../media/useMediaVisibility";
import type { SubjectLibraryItem } from "./subject-library-client";

export type SubjectPreviewResolver = (item: SubjectLibraryItem, force?: boolean) => Promise<SubjectLibraryItem>;

/** Directory cards fetch only visible image/video previews; audio needs no download. */
export function SubjectLibraryMedia({ item, resolvePreview, scopeKey = "", className }: {
  item: SubjectLibraryItem;
  resolvePreview: SubjectPreviewResolver;
  scopeKey?: string;
  className: string;
}) {
  const identity = JSON.stringify([scopeKey, item.source, item.id, item.assetId]);
  const { ref, visible } = useMediaVisibility<HTMLSpanElement>(identity, item.mediaKind === "image" || item.mediaKind === "video");
  const [failedIdentity, setFailedIdentity] = useState("");
  const [failedUrl, setFailedUrl] = useState("");
  const retried = useRef("");
  const url = item.previewUrl || "";
  useEffect(() => {
    const expired = Boolean(item.previewExpiresAt && Date.parse(item.previewExpiresAt) <= Date.now() + 30000);
    if (!visible || !item.assetId || url && !expired || failedIdentity === identity) return;
    let current = true;
    void resolvePreview(item).catch(() => { if (current) setFailedIdentity(identity); });
    return () => { current = false; };
  }, [failedIdentity, identity, item, resolvePreview, url, visible]);
  const fail = () => {
    setFailedUrl(`${identity}:${url}`);
    if (retried.current === identity || !item.assetId) return;
    retried.current = identity;
    void resolvePreview(item, true).catch(() => {});
  };
  return <span ref={ref} className={className}>
    {item.mediaKind === "audio" ? <span className="subject-library-audio" aria-hidden="true"><Music2 size={30} strokeWidth={1.25} /><span className="subject-library-wave">{[12, 23, 34, 18, 42, 28, 48, 35, 21, 39, 26, 16].map((height, index) => <i key={index} style={{ height }} />)}</span></span>
      : visible && url && `${identity}:${url}` !== failedUrl ? item.mediaKind === "video"
        ? <><video src={url} preload="metadata" muted playsInline onError={fail} /><span className="subject-library-video-badge"><Video size={15} /></span></>
        : <img src={url} alt="" loading="lazy" decoding="async" onError={fail} />
      : <span className="subject-library-placeholder" aria-hidden="true">{failedIdentity === identity || failedUrl === `${identity}:${url}`
        ? <ImageOff size={30} strokeWidth={1.2} /> : <Box size={30} strokeWidth={1.2} />}</span>}
  </span>;
}
