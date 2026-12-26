import { AudioLines, ImageIcon, Loader2, Video, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  createSubjectLibraryClient,
  getDefaultSubjectName,
  getSubjectCategoriesForMediaKind,
  isSubjectAssetEligible,
  SUBJECT_CATEGORIES,
  SUBJECT_LIBRARY_CHANGED_EVENT,
  type SubjectAssetSource,
  type SubjectCategory,
  type SubjectLibraryItem
} from "./subject-library-client";
import "./add-subject-dialog.css";

export type AddSubjectDialogProps = {
  asset: SubjectAssetSource;
  onClose: () => void;
  onAdded?: (item: SubjectLibraryItem) => void;
};

export function AddSubjectDialog({ asset, onClose, onAdded }: AddSubjectDialogProps) {
  const client = useMemo(() => createSubjectLibraryClient(), []);
  const initialScope = useRef({ assetId: asset.assetId });
  const scope = { assetId: asset.assetId };
  const sameScope = initialScope.current.assetId === scope.assetId;
  const liveScope = useRef(scope);
  liveScope.current = scope;
  const mounted = useRef(true);
  const submittingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const nameId = useId();
  const allowedCategories = getSubjectCategoriesForMediaKind(asset.mediaKind);
  const [category, setCategory] = useState<SubjectCategory>(allowedCategories[0] ?? "other");
  const [name, setName] = useState(() => getDefaultSubjectName(asset.name));
  const [submitting, setSubmitting] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState("");
  const pendingIntent = useRef<{ signature: string; key: string } | null>(null);
  const unavailable = !sameScope ? "素材已切换，请重新打开" : !isSubjectAssetEligible(asset) ? "当前资产暂不支持添加"
    : "";

  useEffect(() => {
    mounted.current = true;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameRef.current?.focus();
    return () => {
      mounted.current = false;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const current = () => mounted.current && liveScope.current.assetId === initialScope.current.assetId;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (unavailable || submittingRef.current || !name.trim() || !current()) return;
    const signature = JSON.stringify([asset.assetId, category, name.trim()]);
    if (pendingIntent.current?.signature !== signature) pendingIntent.current = { signature, key: crypto.randomUUID() };
    const key = pendingIntent.current.key;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const item = await client.add(key, asset, category, name);
      if (!current()) return;
      window.dispatchEvent(new Event(SUBJECT_LIBRARY_CHANGED_EVENT));
      onAdded?.(item);
      onClose();
    } catch (submitError) {
      if (current()) setError(submitError instanceof Error ? submitError.message : "添加失败，请重试");
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const PreviewIcon = asset.mediaKind === "audio" ? AudioLines : asset.mediaKind === "video" ? Video : ImageIcon;
  return createPortal(
    <div className="subject-add-overlay" onClick={(event) => {
      event.stopPropagation();
      if (event.target === event.currentTarget) onClose();
    }}>
      <form ref={formRef} className="subject-add-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}
        onSubmit={(event) => { void submit(event); }} onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") { event.preventDefault(); onClose(); }
          if (event.key !== "Tab") return;
          const focusable = formRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)");
          if (!focusable?.length) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }}>
        <header className="subject-add-dialog__header">
          <h2 id={titleId}>{"添加到主体库"}</h2>
          <button className="subject-add-dialog__close" type="button" aria-label={"关闭"} onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="subject-add-dialog__body">
          <div className="subject-add-dialog__preview">
            {asset.previewUrl && !previewFailed && asset.mediaKind === "image" ? <img src={asset.previewUrl} alt={asset.name} onError={() => setPreviewFailed(true)} />
              : asset.previewUrl && !previewFailed && asset.mediaKind === "video" ? <video src={asset.previewUrl} preload="metadata" muted playsInline onError={() => setPreviewFailed(true)} />
              : <PreviewIcon size={34} strokeWidth={1.4} />}
            {asset.previewUrl && !previewFailed && asset.mediaKind === "audio" ? <audio src={asset.previewUrl} controls preload="metadata" onError={() => setPreviewFailed(true)} /> : null}
          </div>
          <label className="subject-add-dialog__label" htmlFor={nameId}>{"名称"}</label>
          <input ref={nameRef} id={nameId} className="subject-add-dialog__input" value={name} maxLength={200}
            autoComplete="off" disabled={submitting} onChange={(event) => setName(event.target.value)} required />
          <span className="subject-add-dialog__label" id={`${titleId}-category`}>{"分类"}</span>
          <div className="subject-add-dialog__categories" role="group" aria-labelledby={`${titleId}-category`}>
            {SUBJECT_CATEGORIES.map((value) => <button type="button" key={value.id}
              className="subject-add-dialog__category" aria-pressed={category === value.id}
              disabled={submitting || !allowedCategories.includes(value.id)} onClick={() => setCategory(value.id)}>
              {value.label}
            </button>)}
          </div>
          {unavailable || error ? <p className="subject-add-dialog__error" role="alert">{unavailable || error}</p> : null}
        </div>
        <footer className="subject-add-dialog__footer">
          <button type="button" className="subject-add-dialog__cancel" onClick={onClose}>{"取消"}</button>
          <button type="submit" className="subject-add-dialog__submit" disabled={Boolean(unavailable) || submitting || !name.trim()}>
            {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
            {submitting ? "添加中" : "添加"}
          </button>
        </footer>
      </form>
    </div>, document.body
  );
}
