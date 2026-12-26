import { useCallback, useState } from "react";
import type { PreviewState } from "../types";

export function usePreviewModal() {
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const openPreview = useCallback((previewState: PreviewState) => {
    setPreview(previewState);
  }, []);

  const closePreview = useCallback(() => {
    setPreview(null);
  }, []);

  return {
    preview,
    openPreview,
    closePreview
  };
}
