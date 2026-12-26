import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent
} from "react";
import type { ConfirmFn } from "../../../components/ui/confirm-dialog";
import { normalizeRequestErrorMessage } from "../../../lib/api";
import type { AssetCenterCatalog } from "../../../localization/catalogs/assetCenter";
import fallbackAssetCenterCatalog from "../../../localization/catalogs/assetCenterFallback";
import {
  downloadAssetBundle,
  downloadAssetFile,
  updateAssetProtection
} from "../api";
import type { AssetItem } from "../types";
import type { V2AssetWorkspaceAdapter } from "../v2-asset-workspace-adapter";
import { V2_ASSET_BATCH_LIMIT, type V2AssetDeletionPreviewItem } from "../v2-asset-client";
import { ASSET_WORKSPACE_CAPABILITIES } from "../workspaceCapabilities";
import { resolveTaskPreviewMessage } from "../task-preview-localization";
import { useAssetFeed } from "./useAssetFeed";
import { useUploadAccess } from "../useUploadAccess";

type UseAssetLibraryOptions = {
  pageSize?: number;
  cacheKey?: string;
  copy?: AssetCenterCatalog["feedback"];
  adapter?: V2AssetWorkspaceAdapter;
  deletionScopeKey?: string;
  canDelete?: boolean;
};

export function useAssetLibrary(
  token: string | null,
  confirm: ConfirmFn,
  options: UseAssetLibraryOptions = {}
) {
  const copy = options.copy || fallbackAssetCenterCatalog.feedback;
  const uploadAccess = useUploadAccess(token, copy.uploadAccess);
  const getUploadDeniedMessage = uploadAccess.getDeniedMessage;
  const adapter = options.adapter;
  const deletionEnabled = Boolean(token) && options.canDelete !== false;
  const deletionScopeKey = options.deletionScopeKey ?? options.cacheKey ?? "asset-workspace";
  // Deletion uses the active workspace and the latest
  // token and adapter after each awaited preview or confirmation.
  const deletionAuthority = useMemo(() => ({ scopeKey: deletionScopeKey, adapter, enabled: deletionEnabled }),
    [deletionScopeKey, adapter, deletionEnabled]);
  const deletionAuthorityRef = useRef(deletionAuthority);
  deletionAuthorityRef.current = deletionAuthority;
  const mountedRef = useRef(true);
  const downloadEnabled = Boolean(token);
  const downloadAuthority = useMemo(() => ({ scopeKey: deletionScopeKey, adapter, enabled: downloadEnabled }),
    [deletionScopeKey, adapter, downloadEnabled]);
  const downloadAuthorityRef = useRef(downloadAuthority);
  downloadAuthorityRef.current = downloadAuthority;
  const downloadLockRef = useRef<typeof downloadAuthority | null>(null);
  const deletionLockRef = useRef<{ authority: typeof deletionAuthority; controller: AbortController } | null>(null);
  const [deletionActivity, setDeletionActivity] = useState<{ authority: typeof deletionAuthority; batch: boolean } | null>(null);
  const [deletionError, setDeletionError] = useState<{ authority: typeof deletionAuthority; message: string } | null>(null);
  const capabilities = ASSET_WORKSPACE_CAPABILITIES;
  const [assetNotice, setAssetNotice] = useState("");
  const [assetActionError, setAssetActionError] = useState("");
  const [batchMode, setBatchMode] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const batchDeleting = Boolean(deletionActivity?.authority === deletionAuthority && deletionActivity.batch);
  const deletionBusy = deletionActivity?.authority === deletionAuthority;
  const [downloadActivity, setDownloadActivity] = useState<typeof downloadAuthority | null>(null);
  const batchDownloading = downloadActivity === downloadAuthority;
  const [downloadingAssetId, setDownloadingAssetId] = useState("");
  const [protectingAssetId, setProtectingAssetId] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const assetNoticeTimerRef = useRef<number | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const assetFeed = useAssetFeed(token, {
    cacheKey: options.cacheKey || "asset-workspace",
    pageSize: options.pageSize,
    accumulatePages: true,
    ...(adapter
      ? {
          fetchAssetListWithToken: adapter.list,
          uploadAssetWithToken: adapter.upload,
          deleteAssetWithToken: adapter.remove
        }
      : {})
  });
  const {
    assets,
    assetPage,
    assetTotalPages,
    assetLoading,
    assetLoadingMore,
    assetError: feedAssetError,
    assetUsage,
    assetType,
    setAssetType,
    assetSource,
    setAssetSource,
    assetFavorite,
    setAssetFavorite,
    assetKeywordInput,
    assetKeyword,
    setAssetKeywordInput,
    setAssetKeyword,
    applyAssetSearch,
    refreshAssets: refreshAssetFeed,
    hasMoreAssets,
    loadMoreAssets,
    setAssetPage,
    uploading,
    uploadAsset
  } = assetFeed;
  const deletionOperationsRef = useRef({ token, adapter, assetPage, setAssetPage, refreshAssetFeed });
  deletionOperationsRef.current = { token, adapter, assetPage, setAssetPage, refreshAssetFeed };

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => () => {
    const request = deletionLockRef.current;
    if (request?.authority === deletionAuthority) request.controller.abort();
  }, [deletionAuthority]);

  const showAssetNotice = useCallback((message: string) => {
    if (assetNoticeTimerRef.current !== null) {
      window.clearTimeout(assetNoticeTimerRef.current);
    }
    setAssetNotice(message);
    assetNoticeTimerRef.current = window.setTimeout(() => {
      assetNoticeTimerRef.current = null;
      setAssetNotice((previous) => (previous === message ? "" : previous));
    }, 2000);
  }, []);

  useEffect(() => () => {
    if (assetNoticeTimerRef.current !== null) {
      window.clearTimeout(assetNoticeTimerRef.current);
    }
  }, []);

  useEffect(() => {
    setSelectedAssetIds([]);
  }, [assetFavorite, assetKeyword, assetPage, assetSource, assetType, deletionAuthority]);

  const loadedAssetIds = useMemo(
    () => assets.map((asset) => String(asset.id || "")).filter(Boolean),
    [assets]
  );

  const selectedAssets = useMemo(() => {
    if (selectedAssetIds.length === 0) {
      return [];
    }
    const selectedSet = new Set(selectedAssetIds);
    return assets.filter((asset) => selectedSet.has(String(asset.id || "")));
  }, [assets, selectedAssetIds]);

  const enableBatchMode = useCallback(() => {
    setBatchMode(true);
  }, []);

  const disableBatchMode = useCallback(() => {
    setBatchMode(false);
    setSelectedAssetIds([]);
  }, []);

  const toggleAssetSelection = useCallback((assetId: string) => {
    if (!assetId) {
      return;
    }
    setSelectedAssetIds((previous) =>
      previous.includes(assetId)
        ? previous.filter((id) => id !== assetId)
        : [...previous, assetId]
    );
  }, []);

  const selectCurrentAssetPage = useCallback(() => {
    setSelectedAssetIds((previous) => Array.from(new Set([...previous, ...loadedAssetIds])));
  }, [loadedAssetIds]);

  const clearSelectedAssets = useCallback(() => {
    setSelectedAssetIds([]);
  }, []);

  const confirmAssetDeletion = useCallback(async (ids: readonly string[], title: string, description: string, live: () => boolean, signal: AbortSignal) => {
    if (!live()) return null;
    let linkedDescription = "";
    const batches: { assetIds: string[]; subjectReferencesFingerprint: string }[] = [];
    try {
      const affected: V2AssetDeletionPreviewItem[] = [];
      // Each fingerprint belongs to exactly one bounded request. Review every
      // batch before asking for consent or deleting any of the selection.
      for (let offset = 0; offset < ids.length; offset += V2_ASSET_BATCH_LIMIT) {
        if (!live()) return null;
        const operations = deletionOperationsRef.current;
        if (!operations.token || !operations.adapter?.previewDeletion) throw new Error(copy.deletePreviewFailed);
        const assetIds = ids.slice(offset, offset + V2_ASSET_BATCH_LIMIT);
        const preview = await operations.adapter.previewDeletion(operations.token, assetIds, { isCurrent: live });
        if (!live()) return null;
        const returnedIds = new Set(preview.items.map(item => item.assetId));
        if (returnedIds.size !== assetIds.length || assetIds.some(id => !returnedIds.has(id))) throw new Error(copy.deletePreviewFailed);
        if (!/^[0-9a-f]{64}$/u.test(preview.subjectReferencesFingerprint)) throw new Error(copy.deletePreviewFailed);
        batches.push({ assetIds, subjectReferencesFingerprint: preview.subjectReferencesFingerprint });
        affected.push(...preview.items.filter(item => item.subjectCount > 0));
      }
      if (affected.length) {
        const names = [...new Set(affected.flatMap(item => item.subjects.map(subject => subject.name)))];
        linkedDescription = copy.subjectDeleteDescription(names,
          affected.reduce((total, item) => total + item.subjectCount, 0), affected.some(item => item.truncated));
      }
    } catch {
      if (live()) setDeletionError({ authority: deletionAuthority, message: copy.deletePreviewFailed });
      return null;
    }
    if (!live()) return null;
    const confirmed = await confirm({ title,
      description: linkedDescription ? `${description}\n\n${linkedDescription}` : description,
      confirmText: linkedDescription ? copy.confirmDeleteLinked : copy.confirmDelete,
      cancelText: copy.cancel, variant: "danger", signal });
    return confirmed && live() ? batches : null;
  }, [confirm, copy, deletionAuthority]);

  const deleteAssets = useCallback(async (ids: readonly string[], batch: boolean, name = "") => {
    if (!mountedRef.current || deletionAuthorityRef.current !== deletionAuthority) return;
    if (!deletionEnabled || !ids.length || deletionLockRef.current?.authority === deletionAuthority) return;
    const request = { authority: deletionAuthority, controller: new AbortController() };
    deletionLockRef.current = request;
    const scopeCurrent = () => mountedRef.current && deletionAuthorityRef.current === deletionAuthority;
    const live = () => scopeCurrent() && deletionLockRef.current === request && !request.controller.signal.aborted;
    setDeletionActivity({ authority: deletionAuthority, batch });
    setDeletionError(null);
    setAssetNotice("");
    setAssetActionError("");
    const completedIds = new Set<string>();
    let deletedCount = 0;
    try {
      let remainingIds = [...ids];
      let referenceChanges = 0;
      while (remainingIds.length) {
        const confirmedBatches = await confirmAssetDeletion(remainingIds, batch ? copy.batchDeleteTitle : copy.deleteTitle,
          batch ? copy.batchDeleteDescription(remainingIds.length) : copy.deleteDescription(name), live, request.controller.signal);
        if (!confirmedBatches || !live()) return;
        for (const confirmedBatch of confirmedBatches) {
          if (!live()) return;
          const operations = deletionOperationsRef.current;
          if (!operations.token || !operations.adapter) return;
          try {
            const deletionOptions = { subjectReferencesFingerprint: confirmedBatch.subjectReferencesFingerprint, isCurrent: live };
            if (batch) {
              const result = await operations.adapter.removeMany(operations.token, confirmedBatch.assetIds, deletionOptions);
              deletedCount += result.deletedCount ?? confirmedBatch.assetIds.length;
            } else {
              await operations.adapter.remove(operations.token, confirmedBatch.assetIds[0], deletionOptions);
              deletedCount += 1;
            }
            confirmedBatch.assetIds.forEach(id => completedIds.add(id));
            remainingIds = remainingIds.filter(id => !completedIds.has(id));
            if (!live()) return;
            setSelectedAssetIds(previous => previous.filter(id => !completedIds.has(id)));
            // A successful batch can itself change later Subject references.
            // Bound repeated changes of the same pending batch independently.
            referenceChanges = 0;
          } catch (error) {
            if (!live()) return;
            const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
            if (code === "ASSET_DELETE_REFERENCES_CHANGED" && referenceChanges === 0) {
              referenceChanges += 1;
              break;
            }
            if (code === "ASSET_DELETE_REFERENCES_CHANGED") throw new Error(copy.deleteReferencesChanged);
            throw error;
          }
        }
      }
    } catch (error) {
      if (live()) setDeletionError({ authority: deletionAuthority,
        message: error instanceof Error ? error.message : batch ? copy.batchDeleteFailed : copy.errorFallback });
    } finally {
      // Earlier batches remain committed if a later preview, confirmation or
      // delete fails. Refresh and report those results even on an early return.
      if (live() && completedIds.size) {
        window.dispatchEvent(new Event("ahabird:personal-assets-changed"));
        try {
          const latest = deletionOperationsRef.current;
          if (latest.assetPage !== 1) latest.setAssetPage(1);
          else await latest.refreshAssetFeed();
        } catch (error) {
          if (live()) setDeletionError(previous => previous?.authority === deletionAuthority ? previous : {
            authority: deletionAuthority, message: error instanceof Error ? error.message : copy.errorFallback
          });
        }
        if (live()) showAssetNotice(batch ? copy.batchDeleted(deletedCount) : copy.deleted);
      }
      if (deletionLockRef.current === request) deletionLockRef.current = null;
      if (scopeCurrent()) setDeletionActivity(null);
    }
  }, [confirmAssetDeletion, copy, deletionAuthority, deletionEnabled, showAssetNotice]);

  const handleAssetDelete = useCallback(async (asset: AssetItem) => {
    const assetId = String(asset.id || "").trim();
    if (assetId) await deleteAssets([assetId], false, asset.originalName || "");
  }, [deleteAssets]);

  const handleBatchDeleteAssets = useCallback(async () => {
    await deleteAssets([...new Set(selectedAssetIds)], true);
  }, [deleteAssets, selectedAssetIds]);

  const handleBatchDownloadAssets = useCallback(async () => {
    if (!capabilities.batchDownload || !token || selectedAssetIds.length === 0 || downloadLockRef.current === downloadAuthority) {
      return;
    }
    const isCurrent = () => mountedRef.current && downloadAuthorityRef.current === downloadAuthority;
    downloadLockRef.current = downloadAuthority;
    try {
      setDownloadActivity(downloadAuthority);
      setAssetNotice("");
      setAssetActionError("");
      if (adapter) {
        await adapter.downloadMany(token, selectedAssetIds, { isCurrent });
      } else {
        await downloadAssetBundle(token, selectedAssetIds, { isCurrent });
      }
      if (!isCurrent()) return;
      showAssetNotice(copy.batchDownloaded(selectedAssetIds.length));
    } catch (error) {
      if (!isCurrent()) return;
      setAssetActionError(
        error instanceof Error ? error.message : copy.batchDownloadFailed
      );
    } finally {
      if (downloadLockRef.current === downloadAuthority) downloadLockRef.current = null;
      if (isCurrent()) setDownloadActivity(null);
    }
  }, [adapter, capabilities.batchDownload, copy, downloadAuthority, selectedAssetIds, showAssetNotice, token]);

  const handleUpload = useCallback(
    async (files: File[]) => {
      if (files.length === 0 || !token) {
        return;
      }

      setAssetNotice("");
      setAssetActionError("");
      try {
        for (const file of files) {
          const denied = getUploadDeniedMessage();
          if (denied) { setAssetActionError(denied); return; }
          await uploadAsset(file);
        }
        showAssetNotice(copy.uploadSucceeded(files.length));
      } finally {
        if (uploadInputRef.current) {
          uploadInputRef.current.value = "";
        }
      }
    },
    [copy, getUploadDeniedMessage, showAssetNotice, token, uploadAsset]
  );

  const handleUploadChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      void handleUpload(files);
    },
    [handleUpload]
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      setDragActive(false);
      const files = Array.from(event.dataTransfer?.files || []);
      void handleUpload(files);
    },
    [handleUpload]
  );

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragActive(false);
  }, []);

  const handleAssetDownload = useCallback(
    async (asset: AssetItem) => {
      if (!token) {
        setAssetActionError(copy.workspaceDownloadUnavailable);
        return;
      }

      try {
        setAssetNotice("");
        setAssetActionError("");
        setDownloadingAssetId(String(asset.id || ""));
        if (adapter) {
          await adapter.download(token, asset);
        } else {
          await downloadAssetFile(asset, token);
        }
      } catch (error) {
        setAssetActionError(
          error instanceof Error ? error.message : copy.downloadFailed
        );
      } finally {
        setDownloadingAssetId("");
      }
    },
    [adapter, copy, token]
  );

  const handleAssetToggleProtection = useCallback(
    async (asset: AssetItem) => {
      if (
        !capabilities.protect ||
        !token ||
        !asset.id ||
        String(asset.sourceCategory || "") !== "generated"
      ) {
        return;
      }

      const nextPinned = !asset.storagePinned;
      try {
        setAssetNotice("");
        setAssetActionError("");
        setProtectingAssetId(String(asset.id));
        if (adapter) {
          await adapter.setFavorite(token, asset.id, nextPinned);
        } else {
          await updateAssetProtection(token, asset.id, nextPinned);
        }
        await refreshAssetFeed();
        showAssetNotice(
          nextPinned
            ? copy.saved
            : copy.unsaved
        );
      } catch (error) {
        setAssetActionError(
          normalizeRequestErrorMessage(error, copy.saveFailed)
        );
      } finally {
        setProtectingAssetId("");
      }
    },
    [adapter, capabilities.protect, copy, refreshAssetFeed, showAssetNotice, token]
  );

  const refreshAssets = useCallback(async () => {
    setDeletionError(null);
    setSelectedAssetIds([]);
    if (assetPage !== 1) {
      setAssetPage(1);
      return;
    }
    await refreshAssetFeed();
  }, [assetPage, refreshAssetFeed, setAssetPage]);

  return {
    capabilities,
    assets,
    assetSource,
    assetType,
    assetFavorite,
    setAssetSource,
    setAssetType,
    setAssetFavorite,
    assetKeywordInput,
    assetKeyword,
    setAssetKeywordInput,
    assetPage,
    assetTotalPages,
    assetLoading,
    assetLoadingMore,
    retryAssetPreview: assetLoading || assetFeed.assetRetryingId ? undefined : assetFeed.retryAssetPreview,
    assetError: resolveTaskPreviewMessage((deletionError?.authority === deletionAuthority ? deletionError.message : "") || assetActionError || feedAssetError),
    assetUsage,
    assetNotice,
    hasMoreAssets,
    batchMode,
    selectedAssetIds,
    selectedAssets,
    selectedAssetCount: selectedAssetIds.length,
    assetBatchBusy: deletionBusy || batchDownloading,
    batchDeleting,
    batchDownloading,
    downloadingAssetId,
    protectingAssetId,
    uploadInputRef,
    canUpload: uploadAccess.canUpload,
    uploadAccessMessage: uploadAccess.message,
    uploading,
    dragActive,
    refreshAssets,
    loadMoreAssets,
    setAssetPage,
    setAssetKeyword,
    applyAssetSearch,
    enableBatchMode,
    disableBatchMode,
    toggleAssetSelection,
    selectCurrentAssetPage,
    clearSelectedAssets,
    handleAssetDelete,
    handleBatchDeleteAssets,
    handleBatchDownloadAssets,
    handleUploadChange,
    handleDrop,
    handleDragOver,
    handleDragLeave,
    handleAssetDownload,
    handleAssetToggleProtection
  };
}
