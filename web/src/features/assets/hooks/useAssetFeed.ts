import type { AssetUsage } from "../types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteAsset, fetchAssetList, markAssetUsed, uploadAssetFile } from "../api";
import type {
  AssetFavoriteFilter,
  AssetItem,
  AssetListResponse,
  AssetSourceFilter,
  AssetUploadOptions,
  AssetUploadResponse,
  LibraryTypeFilter
} from "../types";
import { ASSET_PAGE_SIZE } from "../utils";

type UseAssetFeedOptions = {
  enabled?: boolean;
  initialType?: LibraryTypeFilter;
  initialSource?: AssetSourceFilter;
  initialFavorite?: AssetFavoriteFilter;
  pageSize?: number;
  accumulatePages?: boolean;
  cacheKey?: string;
  cacheTtlMs?: number;
  uploadAssetWithToken?: (
    token: string,
    file: File,
    options: AssetUploadOptions
  ) => Promise<AssetUploadResponse>;
  fetchAssetListWithToken?: typeof fetchAssetList;
  deleteAssetWithToken?: typeof deleteAsset;
  touchAssetWithToken?: typeof markAssetUsed;
};

type AssetFeedSnapshot = {
  assets: AssetItem[];
  assetPage: number;
  assetTotalPages: number;
  assetUsage: AssetUsage;
  assetType: LibraryTypeFilter;
  assetSource: AssetSourceFilter;
  assetFavorite: AssetFavoriteFilter;
  assetKeywordInput: string;
  assetKeyword: string;
  savedAt: number;
};

const DEFAULT_ASSET_FEED_CACHE_TTL_MS = 5 * 60 * 1000;
const assetFeedCache = new Map<string, AssetFeedSnapshot>();

function getAssetId(asset: AssetItem): string {
  return String(asset.id || "").trim();
}

function refreshedAssetUrl(previousValue: unknown, nextValue: unknown): string | null {
  // The adapter reuses grants while valid. A changed grant is fresh authority;
  // retaining an older query string here would keep expired media broken forever.
  return String(nextValue || "").trim() || String(previousValue || "").trim() || null;
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      String((error as { name?: unknown }).name) === "AbortError"
  );
}

export function mergeAssetFeedItems(nextItems: AssetItem[], previousItems: AssetItem[]): AssetItem[] {
  const previousById = new Map(previousItems.map((asset) => [getAssetId(asset), asset] as const).filter(([id]) => id));
  return nextItems.map((asset) => {
    const assetId = getAssetId(asset);
    const previousAsset = assetId ? previousById.get(assetId) : null;
    if (!previousAsset) {
      return asset;
    }
    return {
      ...previousAsset,
      ...asset,
      publicUrl: asset.previewUnavailable ? null : refreshedAssetUrl(previousAsset.publicUrl, asset.publicUrl),
      thumbnailUrl: asset.previewUnavailable ? null : refreshedAssetUrl(previousAsset.thumbnailUrl, asset.thumbnailUrl)
    };
  });
}

// An interrupted page has no live timer. Keep its successful previews and
// make any unfinished cards retryable when paginating or restoring the feed.
function releaseInterruptedPreviews(assets: AssetItem[]): AssetItem[] {
  return assets.map(asset => {
    if (!asset.previewWaiting && (asset.publicUrl || asset.previewUnavailable)) return asset;
    return { ...asset, previewWaiting: undefined, previewUnavailable: !asset.publicUrl };
  });
}

function buildAssetFeedCacheKey(
  token: string | null,
  scope: string | undefined,
  pageSize: number,
  accumulatePages: boolean
): string {
  const normalizedScope = String(scope || "").trim();
  if (!token || !normalizedScope) {
    return "";
  }
  return `${normalizedScope}::${pageSize}::${accumulatePages ? "accumulate" : "page"}::${token}`;
}

function readAssetFeedSnapshot(cacheKey: string, cacheTtlMs: number): AssetFeedSnapshot | null {
  if (!cacheKey) {
    return null;
  }
  const snapshot = assetFeedCache.get(cacheKey) || null;
  if (!snapshot) {
    return null;
  }
  if (cacheTtlMs > 0 && Date.now() - snapshot.savedAt > cacheTtlMs) {
    assetFeedCache.delete(cacheKey);
    return null;
  }
  return snapshot;
}

function writeAssetFeedSnapshot(cacheKey: string, snapshot: Omit<AssetFeedSnapshot, "savedAt">): void {
  if (!cacheKey) {
    return;
  }
  assetFeedCache.set(cacheKey, {
    ...snapshot,
    savedAt: Date.now()
  });
}

export function useAssetFeed(token: string | null, options: UseAssetFeedOptions = {}) {
  const enabled = options.enabled ?? true;
  const pageSize = options.pageSize || ASSET_PAGE_SIZE;
  const accumulatePages = options.accumulatePages === true;
  const uploadAssetWithToken = options.uploadAssetWithToken;
  const fetchAssetListWithToken = options.fetchAssetListWithToken;
  const deleteAssetWithToken = options.deleteAssetWithToken;
  const touchAssetWithToken = options.touchAssetWithToken;
  const cacheTtlMs = Math.max(0, Number(options.cacheTtlMs) || DEFAULT_ASSET_FEED_CACHE_TTL_MS);
  const feedCacheKey = buildAssetFeedCacheKey(token, options.cacheKey, pageSize, accumulatePages);
  const initialSnapshot = readAssetFeedSnapshot(feedCacheKey, cacheTtlMs);
  const didStartWithCachedAssetsRef = useRef(Boolean(initialSnapshot?.assets.length));

  const [assets, setAssets] = useState<AssetItem[]>(() => releaseInterruptedPreviews(initialSnapshot?.assets || []));
  const assetsRef = useRef(assets);
  assetsRef.current = assets;
  const [assetRetryingId, setAssetRetryingId] = useState<string | null>(null);
  const [assetPage, setAssetPage] = useState(() => initialSnapshot?.assetPage || 1);
  const [assetTotalPages, setAssetTotalPages] = useState(() => initialSnapshot?.assetTotalPages || 1);
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetError, setAssetError] = useState("");
  const [assetUsage, setAssetUsage] = useState<AssetUsage>(() => initialSnapshot?.assetUsage || {});
  const [assetType, setAssetType] = useState<LibraryTypeFilter>(
    () => initialSnapshot?.assetType || options.initialType || "all"
  );
  const [assetSource, setAssetSource] = useState<AssetSourceFilter>(
    () => initialSnapshot?.assetSource || options.initialSource || "all"
  );
  const [assetFavorite, setAssetFavorite] = useState<AssetFavoriteFilter>(
    () => initialSnapshot?.assetFavorite || options.initialFavorite || "all"
  );
  const [assetKeywordInput, setAssetKeywordInput] = useState(() => initialSnapshot?.assetKeywordInput || "");
  const [assetKeyword, setAssetKeyword] = useState(() => initialSnapshot?.assetKeyword || "");
  const [uploading, setUploading] = useState(false);
  const [assetPageTransitioning, setAssetPageTransitioning] = useState(false);
  const didRunPageResetRef = useRef(false);
  const didRunAssetClearRef = useRef(false);
  // cacheKey identifies the workspace; callback allocation is not authority.
  // AssetSelector can receive inline callbacks as its parent rerenders.
  const identity = useMemo(() => ({ token, cacheKey: options.cacheKey, enabled }), [token, options.cacheKey, enabled]);
  const assetPageContext = useMemo(() => ({ identity, assetType, assetSource, assetFavorite, assetKeyword, pageSize,
    pages: new Map<string, number>() }), [identity, assetType, assetSource, assetFavorite, assetKeyword, pageSize]);
  const currentPageContextRef = useRef(assetPageContext);
  currentPageContextRef.current = assetPageContext;
  const adaptersRef = useRef({ fetchAssetListWithToken, uploadAssetWithToken, deleteAssetWithToken, touchAssetWithToken });
  adaptersRef.current = { fetchAssetListWithToken, uploadAssetWithToken, deleteAssetWithToken, touchAssetWithToken };
  const currentIdentityRef = useRef(identity);
  currentIdentityRef.current = identity;
  const mountedRef = useRef(true);
  const [assetStateIdentity, setAssetStateIdentity] = useState(identity);
  const isCurrent = useCallback(() => mountedRef.current && currentIdentityRef.current === identity, [identity]);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const loadMoreRequestedRef = useRef(false);

  const buildAssetKey = useCallback((asset: AssetItem, index: number) => {
    return String(asset.id || "").trim() || `${String(asset.publicUrl || "").trim()}::${index}`;
  }, []);

  const refreshAssets = useCallback(async (refreshOptions: { silent?: boolean; previewAssetId?: string } = {}) => {
    const previewAssetId = refreshOptions.previewAssetId;
    const silent = refreshOptions.silent === true || Boolean(previewAssetId);
    // A completed upload/delete may still hold a callback from the previous space.
    const current = () => isCurrent() && currentPageContextRef.current === assetPageContext;
    if (!current()) return;
    // Retry only a current row after its list request has settled. Sharing the
    // refresh controller fences retries against filter/workspace/page changes.
    const previewIndex = previewAssetId ? assetsRef.current.findIndex(asset => asset.id === previewAssetId) : -1;
    if (previewAssetId && (previewIndex < 0 || refreshAbortRef.current)) return;
    if (!enabled) {
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
      loadMoreRequestedRef.current = false;
      setAssetLoading(false);
      setAssetPageTransitioning(false);
      return;
    }

    if (!token) {
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
      loadMoreRequestedRef.current = false;
      setAssetLoading(false);
      setAssetPageTransitioning(false);
      setAssets([]);
      setAssetTotalPages(1);
      setAssetUsage({});
      return;
    }

    if (refreshAbortRef.current) {
      refreshAbortRef.current.abort();
      setAssets(releaseInterruptedPreviews);
    }
    const controller = new AbortController();
    refreshAbortRef.current = controller;
    const requestedPage = previewAssetId
      ? assetPageContext.pages.get(previewAssetId) ?? (accumulatePages ? Math.floor(previewIndex / pageSize) + 1 : assetPage)
      : assetPage;
    setAssetRetryingId(previewAssetId ?? null);
    if (previewAssetId) setAssets(previous => previous.map(asset => asset.id === previewAssetId
      ? { ...asset, previewWaiting: undefined, previewUnavailable: false } : asset));

    try {
      if (!silent) {
        setAssetLoading(true);
      }
      setAssetError("");

      const applyPage = (response: AssetListResponse) => {
        if (!current() || controller.signal.aborted || refreshAbortRef.current !== controller) return;
        const nextItems = Array.isArray(response.items) ? response.items : [];
        nextItems.forEach(asset => assetPageContext.pages.set(asset.id, requestedPage));
        if (previewAssetId) {
          const refreshed = nextItems.find(asset => asset.id === previewAssetId);
          if (refreshed) setAssets(previous => previous.map(asset => asset.id === previewAssetId
            ? mergeAssetFeedItems([refreshed], [asset])[0] : asset));
          return;
        }
        const nextTotalPages = Math.max(1, Number(response.totalPages) || 1);
        if (assetPage > nextTotalPages) {
          setAssetTotalPages(nextTotalPages);
          setAssetPage(nextTotalPages);
          return;
        }
        setAssetStateIdentity(identity);
        setAssets(previous => {
          const stableNextItems = mergeAssetFeedItems(nextItems, previous);
          if (!accumulatePages || assetPage <= 1) return stableNextItems;
          const merged = [...previous];
          const positions = new Map(previous.map((asset, index) => [buildAssetKey(asset, index), index]));
          stableNextItems.forEach((asset, index) => {
            const key = buildAssetKey(asset, index), position = positions.get(key);
            if (position !== undefined) merged[position] = asset;
            else { positions.set(key, merged.length); merged.push(asset); }
          });
          return merged;
        });
        setAssetTotalPages(nextTotalPages);
        setAssetUsage(response.usage || {});
      };
      const response = await (adaptersRef.current.fetchAssetListWithToken || fetchAssetList)(token, {
        page: requestedPage, limit: pageSize, type: assetType, source: assetSource,
        favorite: assetFavorite, search: assetKeyword, onProgress: applyPage,
        ...(previewAssetId ? { previewAssetId } : {})
      }, controller.signal);
      applyPage(response);
      if (previewAssetId && current() && !controller.signal.aborted && refreshAbortRef.current === controller &&
        !response.items?.find(asset => asset.id === previewAssetId)?.publicUrl) {
        setAssets(previous => previous.map(asset => asset.id === previewAssetId
          ? { ...asset, publicUrl: null, thumbnailUrl: null, previewWaiting: undefined, previewUnavailable: true } : asset));
      }

    } catch (error) {
      if (!current() || controller.signal.aborted || isAbortError(error)) {
        return;
      }
      if (previewAssetId) setAssets(previous => previous.map(asset => asset.id === previewAssetId
        ? { ...asset, previewWaiting: undefined, previewUnavailable: true } : asset));
      if (!silent) {
        setAssetError(error instanceof Error ? error.message : "资产加载失败");
        setAssets([]);
        setAssetTotalPages(1);
        setAssetUsage({});
      }
    } finally {
      if (current() && refreshAbortRef.current === controller) {
        refreshAbortRef.current = null;
        setAssetRetryingId(null);
        loadMoreRequestedRef.current = false;
        setAssetPageTransitioning(false);
        if (!silent) {
          setAssetLoading(false);
        }
      }
    }
  }, [accumulatePages, assetFavorite, assetKeyword, assetPage, assetPageContext, assetSource, assetType, buildAssetKey, enabled, identity, isCurrent, pageSize, token]);

  const retryAssetPreview = useCallback((assetId: string) => refreshAssets({ previewAssetId: assetId }), [refreshAssets]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
      loadMoreRequestedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!didRunPageResetRef.current) {
      didRunPageResetRef.current = true;
      return;
    }
    setAssetPage(1);
  }, [assetFavorite, assetSource, assetType, assetKeyword]);

  useEffect(() => {
    if (!didRunAssetClearRef.current) {
      didRunAssetClearRef.current = true;
      return;
    }
    setAssets([]);
  }, [assetFavorite, assetKeyword, assetSource, assetType, enabled, token]);

  useEffect(() => {
    setAssetStateIdentity(identity);
    setAssetError("");
    setAssetRetryingId(null);
    setUploading(false);
    if (!feedCacheKey) {
      setAssets([]);
      setAssetUsage({});
      return;
    }
    const snapshot = readAssetFeedSnapshot(feedCacheKey, cacheTtlMs);
    if (!snapshot) {
      setAssets((previous) => (previous.length ? [] : previous));
      setAssetPage((previous) => (previous === 1 ? previous : 1));
      setAssetTotalPages((previous) => (previous === 1 ? previous : 1));
      setAssetUsage((previous) => (Object.keys(previous).length === 0 ? previous : {}));
      return;
    }
    setAssets(releaseInterruptedPreviews(snapshot.assets));
    setAssetPage(snapshot.assetPage);
    setAssetTotalPages(snapshot.assetTotalPages);
    setAssetUsage(snapshot.assetUsage);
    setAssetType(snapshot.assetType);
    setAssetSource(snapshot.assetSource);
    setAssetFavorite(snapshot.assetFavorite);
    setAssetKeywordInput(snapshot.assetKeywordInput);
    setAssetKeyword(snapshot.assetKeyword);
  }, [cacheTtlMs, feedCacheKey, identity]);

  useEffect(() => {
    if (assetStateIdentity !== identity) return;
    writeAssetFeedSnapshot(feedCacheKey, {
      assets,
      assetPage,
      assetTotalPages,
      assetUsage,
      assetType,
      assetSource,
      assetFavorite,
      assetKeywordInput,
      assetKeyword
    });
  }, [
    assetFavorite,
    assetKeyword,
    assetKeywordInput,
    assetPage,
    assetSource,
    assetTotalPages,
    assetType,
    assetUsage,
    assets,
    feedCacheKey,
    identity,
    assetStateIdentity
  ]);

  useEffect(() => {
    void refreshAssets({ silent: didStartWithCachedAssetsRef.current });
    didStartWithCachedAssetsRef.current = false;
  }, [refreshAssets]);

  const applyAssetSearch = useCallback(() => {
    setAssetKeyword(assetKeywordInput.trim());
    setAssetPage(1);
  }, [assetKeywordInput]);

  const uploadAsset = useCallback(
    async (file: File, options: AssetUploadOptions = {}) => {
      if (!isCurrent()) throw new DOMException("Asset workspace changed", "AbortError");
      if (!token) {
        throw new Error("工作空间未连接，无法上传资产");
      }

      const persistToLibrary = options.persistToLibrary !== false;
      setUploading(true);
      setAssetError("");

      try {
        const result = await (adaptersRef.current.uploadAssetWithToken || uploadAssetFile)(token, file, { ...options, persistToLibrary });

        if (isCurrent() && persistToLibrary && !options.deferPreview) {
          if (assetPage !== 1) {
            setAssetPage(1);
          } else {
            await refreshAssets();
          }
        }

        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : "上传失败";
        if (isCurrent()) setAssetError(message);
        throw error;
      } finally {
        if (isCurrent()) setUploading(false);
      }
    },
    [assetPage, isCurrent, refreshAssets, token]
  );

  const removeAsset = useCallback(
    async (assetId: string) => {
      if (!isCurrent()) return;
      if (!token) {
        throw new Error("工作空间未连接，无法删除资产");
      }

      await (adaptersRef.current.deleteAssetWithToken || deleteAsset)(token, assetId);
      if (!isCurrent()) return;
      if (accumulatePages && assetPage !== 1) {
        setAssetPage(1);
        return;
      }
      await refreshAssets();
    },
    [accumulatePages, assetPage, isCurrent, refreshAssets, token]
  );

  const touchAsset = useCallback(
    async (assetId: string) => {
      if (!isCurrent() || !token || !assetId) {
        return;
      }

      await (adaptersRef.current.touchAssetWithToken || markAssetUsed)(token, assetId);
    },
    [isCurrent, token]
  );

  const hasMoreAssets = assetPage < assetTotalPages;
  const assetLoadingMore = accumulatePages && (assetLoading || assetPageTransitioning) && assetPage > 1 && assets.length > 0;

  const loadMoreAssets = useCallback(() => {
    if (
      !enabled ||
      !token ||
      !accumulatePages ||
      assetLoading ||
      assetPageTransitioning ||
      loadMoreRequestedRef.current ||
      assetPage >= assetTotalPages
    ) {
      return;
    }
    loadMoreRequestedRef.current = true;
    setAssetPageTransitioning(true);
    setAssetPage((previous) => Math.min(assetTotalPages, previous + 1));
  }, [accumulatePages, assetLoading, assetPage, assetPageTransitioning, assetTotalPages, enabled, token]);

  return {
    assets: assetStateIdentity === identity ? assets : [],
    assetPage,
    assetTotalPages,
    assetLoading,
    assetLoadingMore,
    assetError,
    assetUsage: assetStateIdentity === identity ? assetUsage : {},
    assetType,
    setAssetType,
    assetSource,
    setAssetSource,
    assetFavorite,
    setAssetFavorite,
    assetKeywordInput,
    setAssetKeywordInput,
    assetKeyword,
    setAssetKeyword,
    applyAssetSearch,
    refreshAssets,
    retryAssetPreview,
    assetRetryingId: assetStateIdentity === identity ? assetRetryingId : null,
    hasMoreAssets,
    loadMoreAssets,
    setAssetPage,
    uploading,
    uploadAsset,
    removeAsset,
    touchAsset
  };
}
