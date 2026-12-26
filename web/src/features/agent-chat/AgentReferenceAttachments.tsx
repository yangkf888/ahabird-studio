import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GenerationReferenceSlot } from "../generation-composer/GenerationReferenceSlots";
import { ReferenceAttachments } from "../generation-composer/ReferenceAttachments";
import type { V2AssetWorkspaceAdapter } from "../assets/v2-asset-workspace-adapter";
import "../generation-composer/generation-composer.css";

const AssetSelector = lazy(() =>
  import("../../components/ui/asset-selector").then(({ AssetSelector }) => ({ default: AssetSelector }))
);

type Adapter = Pick<V2AssetWorkspaceAdapter, "list" | "upload" | "view">;
type ReferenceAsset = { id: string; label: string };
export type AgentReferences = { images: readonly ReferenceAsset[]; videos: readonly ReferenceAsset[]; audios: readonly ReferenceAsset[] };
type Props = { value: AgentReferences; onChange: (value: AgentReferences) => void; adapter: Adapter | null;
  token: string | null; scopeKey: string; disabled: boolean; maxImages?: number; maxVideos?: number; maxAudios?: number; maxTotal?: number };
type MediaKind = "image" | "video" | "audio";
type Selection = { kind: MediaKind | "all"; replaceId?: string; adapter: Adapter | null };
type PreviewState = { scopeKey: string; token: string | null; adapter: Adapter | null; assetKey: string; urls: Record<string, string>; failed: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export function AgentReferenceAttachments(props: Props) {
  return <ScopedAttachments key={props.scopeKey} {...props} />;
}

function ScopedAttachments({ value, onChange, adapter, token, scopeKey, disabled,
  maxImages = 30, maxVideos = 10, maxAudios = 10, maxTotal = maxImages + maxVideos + maxAudios }: Props) {
  const [selector, setSelector] = useState<Selection | null>(null), [error, setError] = useState("");
  const [previews, setPreviews] = useState<PreviewState | null>(null), [retry, setRetry] = useState(0);
  const alive = useRef(true), latest = useRef({ value, disabled, adapter, token });
  useLayoutEffect(() => { latest.current = { value, disabled, adapter, token }; }, [value, disabled, adapter, token]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const assetKey = JSON.stringify([...value.images, ...value.videos, ...value.audios].map(a => a.id).sort());
  useEffect(() => {
    if (!token || !adapter?.view) return;
    let current = true;
    const ids = JSON.parse(assetKey) as string[];
    void Promise.allSettled(ids.map(async id => [id, await adapter.view!(token, id)] as const)).then(results => {
      if (!current) return;
      setPreviews({ scopeKey, token, adapter, assetKey,
        urls: Object.fromEntries(results.flatMap(result => result.status === "fulfilled" ? [result.value] : [])),
        failed: results.some(result => result.status === "rejected") });
    });
    return () => { current = false; };
  }, [adapter, token, scopeKey, assetKey, retry]);
  const visiblePreviews = previews?.scopeKey === scopeKey && previews.token === token && previews.adapter === adapter ? previews : null;
  const commit = (next: AgentReferences) => {
    if (!alive.current || latest.current.disabled) return;
    latest.current.value = next; onChange(next);
  };
  const openSelector = (kind: Selection["kind"], replaceId?: string) => {
    if (disabled || !adapter || !token) return;
    setError(""); setSelector({ kind, replaceId, adapter });
  };
  const mediaLabel = (kind: MediaKind) => kind === "image" ? "图片" : kind === "video" ? "视频" : "音频";
  const field = (kind: MediaKind) => kind === "image" ? "images" : kind === "video" ? "videos" : "audios";
  const limits = { image: maxImages, video: maxVideos, audio: maxAudios };
  const remainingByType = {
    image: Math.max(0, maxImages - value.images.length),
    video: Math.max(0, maxVideos - value.videos.length),
    audio: Math.max(0, maxAudios - value.audios.length)
  };
  const remaining = Math.min(remainingByType.image + remainingByType.video + remainingByType.audio,
    Math.max(0, maxTotal - value.images.length - value.videos.length - value.audios.length));
  const slots: GenerationReferenceSlot[] = (["image", "video", "audio"] as const).filter(kind => value[field(kind)].length > 0).map(kind => ({
    kind, label: mediaLabel(kind), limit: limits[kind],
    disabled: disabled || !adapter || !token,
    assets: value[field(kind)].map((asset, index) => ({
      id: asset.id, label: `${mediaLabel(kind)} ${index + 1}`, previewUrl: visiblePreviews?.urls[asset.id],
      onReplace: () => openSelector(kind, asset.id),
      onRemove: disabled ? undefined : () => {
        const current = latest.current.value;
        const key = field(kind);
        commit({ ...current, [key]: current[key].filter(a => a.id !== asset.id) });
      }
    })),
    onReorder: (from, to) => {
      const current = latest.current.value, key = field(kind), items = [...current[key]];
      if (from < 0 || to < 0 || from >= items.length || to >= items.length) return;
      items.splice(to, 0, items.splice(from, 1)[0]); commit({ ...current, [key]: items });
    }
  }));
  return <div className="creative-reference-attachments" aria-label="创作参考素材">
    <ReferenceAttachments slots={slots} onAdd={() => openSelector("all")}
      title={remaining > 0 ? "添加图片、视频或音频" : "参考素材已达到上限"}
      disabled={disabled || !adapter || !token || remaining === 0} />
    {visiblePreviews?.assetKey === assetKey && visiblePreviews.failed && <p className="creative-hint" role="status">部分素材缩略图暂时无法加载。<button type="button" onClick={() => setRetry(n => n + 1)}>重新加载预览</button></p>}
    {error && <p className="agent-chat-error" role="alert">{error}</p>}
    {selector && adapter && token && <Suspense fallback={<p className="creative-hint" role="status">正在打开素材库…</p>}>
      <AssetSelector open={!disabled} token={token} type={selector.kind} initialTab="assets" enableSubjects
      onClose={() => setSelector(null)} taskFeedEnabled={false} assetCacheKey={`agent-references:${scopeKey}`}
      fetchAssetListWithToken={adapter.list} uploadAssetWithToken={adapter.upload} touchAssetWithToken={async () => ({ success: true })}
      allowMultiUpload={!selector.replaceId}
      maxUploadCount={selector.replaceId ? 1 : remaining}
      maxSelectionCountByType={selector.replaceId ? undefined : remainingByType}
      maxVideoDurationSeconds={7200}
      onSelect={asset => {
        if (!alive.current || latest.current.disabled || !latest.current.token || latest.current.adapter !== selector.adapter) return;
        const kind = asset.type;
        if (!asset.assetId || !UUID.test(asset.assetId) || (kind !== "image" && kind !== "video" && kind !== "audio") ||
          (selector.kind !== "all" && kind !== selector.kind)) { setError("请选择当前空间中可用的参考素材。"); return; }
        const current = latest.current.value, key = field(kind), items = [...current[key]],
          item = { id: asset.assetId, label: asset.title || `参考${mediaLabel(kind)}` },
          index = selector.replaceId ? items.findIndex(a => a.id === selector.replaceId) : -1;
        if (selector.replaceId && index < 0) { setError("原素材已变化，请重新选择。"); return; }
        if (items.some((a, i) => a.id === item.id && i !== index)) { setError("这份素材已添加，请选择其他素材。"); return; }
        if (index >= 0) items[index] = item;
        else if (current.images.length + current.videos.length + current.audios.length >= maxTotal) {
          setError("参考素材已达到上限。"); return;
        }
        else if (items.length < limits[kind]) items.push(item);
        else { setError("该类参考素材已达到 Agent 输入上限。"); return; }
        commit({ ...current, [key]: items });
        setError(""); setSelector(null);
      }} /></Suspense>}
  </div>;
}
