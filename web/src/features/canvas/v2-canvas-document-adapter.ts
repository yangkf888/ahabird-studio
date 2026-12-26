import { createEmptyCanvasSnapshot } from "./canvasState";
import type { CanvasDocumentListResponse, CanvasDocumentRecord, CanvasSnapshot } from "./types";
import { createV2CanvasDocumentClient, type V2CanvasDocument, type V2CanvasDocumentClient, type V2CanvasSafeSnapshot, type V2CanvasDocumentPatch } from "./v2-canvas-document-client";
import { assertDownloadCurrent, triggerBrowserDownload, type DownloadActionOptions } from "../media/browserDownload";
import { buildV2CanvasSafeSnapshot, getCanvasDocumentProjection, projectV2CanvasContentSnapshot } from "./canvasDocumentProjection";
import { assertCanvasDocumentOperations, type CanvasDocumentOperations } from "./canvasDocumentOperations";
export { buildV2CanvasSafeSnapshot, projectV2CanvasContentSnapshot } from "./canvasDocumentProjection";

// These errors reject the write before commit. A timeout, a malformed response,
// or a generic non-retryable error does not prove what happened to a PATCH.
export function isCanvasContentRejection(code: unknown): boolean {
  return code === "CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE" || code === "CANVAS_DOCUMENT_VALIDATION_ERROR";
}

const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable) :
  value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, stable(item)])) : value;

const toCanvasSnapshot = (value: V2CanvasSafeSnapshot): CanvasSnapshot => {
  const candidate = { ...value, updatedAt: new Date().toISOString() } as unknown as CanvasSnapshot;
  const canonical = buildV2CanvasSafeSnapshot(candidate);
  if (JSON.stringify(stable(canonical)) !== JSON.stringify(stable(value))) throw new TypeError("Canvas Document snapshot is invalid");
  return candidate;
};
const empty = () => createEmptyCanvasSnapshot();

export type V2CanvasDocumentAdapter = ReturnType<typeof createV2CanvasDocumentAdapter>;
export type V2CanvasDocumentUpdate = {
  title?: string;
  snapshot?: CanvasSnapshot;
  operations?: CanvasDocumentOperations;
  clientMutationId?: string;
  coverAssetId?: string | null;
  expectedStateVersion?: number;
  // Local evidence only, never part of the wire request. A title-only conflict
  // cannot acknowledge the editor's journal if the remote graph has changed.
  expectedContentSnapshot?: CanvasSnapshot;
};
export type BoundV2CanvasDocumentAdapter = Readonly<{
  supportsOperations?: boolean;
  list: () => Promise<CanvasDocumentListResponse>;
  get: (documentId: string) => Promise<CanvasDocumentRecord>;
  create: (input: { title: string; snapshot: CanvasSnapshot }) => Promise<CanvasDocumentRecord>;
  update: (documentId: string, input: V2CanvasDocumentUpdate) => Promise<CanvasDocumentRecord>;
  delete: (documentId: string) => Promise<Readonly<{ id: string }>>;
  downloadBundle: (documentId: string, nodeIds: readonly string[], options?: DownloadActionOptions) => Promise<number>;
}>;

export function createV2CanvasDocumentAdapter({ client, idGenerator = () => crypto.randomUUID(),
  triggerDownload = triggerBrowserDownload }:
  { client?: V2CanvasDocumentClient; idGenerator?: () => string;
    triggerDownload?: (url: string, fileName: string) => void } = {}) {
  const resolved = client ?? createV2CanvasDocumentClient();
  const versions = new Map<string, number>();
  const pendingKeys = new Map<string, string>();
  // Keep an uncertain mutation's exact request until an authoritative response.
  // A token refresh or newer cached version must not silently change its body.
  const pendingMutations = new Map<string, { intent: string; body: V2CanvasDocumentPatch; expectedContent?: CanvasSnapshot }>();
  const keyFor = (fingerprint: string) => {
    const existing = pendingKeys.get(fingerprint);
    if (existing) return existing;
    const key = `canvas-${idGenerator()}`;
    pendingKeys.set(fingerprint, key);
    return key;
  };
  const read = (value: V2CanvasDocument): CanvasDocumentRecord => {
    const record = Object.freeze({ id: value.id, title: value.title, snapshot: toCanvasSnapshot(value.snapshot),
      stateVersion: value.stateVersion, createdAt: value.createdAt, updatedAt: value.updatedAt });
    // An idempotent replay can return an older receipt after another read has
    // observed newer work. Return that receipt honestly without regressing CAS.
    versions.set(value.id, Math.max(versions.get(value.id) ?? value.stateVersion, value.stateVersion));
    return record;
  };
  return Object.freeze({
    supportsOperations: resolved.supportsOperations === true,
    list: async (): Promise<CanvasDocumentListResponse> => {
      let page = await resolved.list({ limit: 100 });
      const cursors = new Set<string>();
      let items = page.items.filter(item => item.projectType !== "novel" && item.projectType !== "comic");
      // Pages are newest-first. An all-narrative page is not evidence that no
      // canvas exists; only create a new board once eligible pages are exhausted.
      while (page.nextCursor) {
        if (cursors.has(page.nextCursor)) throw new TypeError("Canvas document cursor did not advance");
        cursors.add(page.nextCursor);
        page = await resolved.list({ limit: 100, cursor: page.nextCursor });
        items.push(...page.items.filter(item => item.projectType !== "novel" && item.projectType !== "comic"));
      }
      // List metadata does not load a document snapshot. Advancing an already
      // loaded version here would let stale editor content overwrite new work.
      for (const item of items) if (!versions.has(item.id)) versions.set(item.id, item.stateVersion);
      return Object.freeze({ items: items.map((item) => Object.freeze({ id: item.id, title: item.title, projectType: item.projectType,
        snapshot: empty(), createdAt: item.createdAt, updatedAt: item.updatedAt })) });
    },
    get: async (documentId: string) => read(await resolved.get(documentId)),
    create: async (input: { title: string; snapshot: CanvasSnapshot }) => {
      const safeSnapshot = getCanvasDocumentProjection(input.snapshot).safeSnapshot;
      const intent = JSON.stringify({ operation: "create", title: input.title, snapshot: safeSnapshot });
      const value = await resolved.create(keyFor(intent), { title: input.title, snapshot: safeSnapshot });
      pendingKeys.delete(intent);
      return read(value);
    },
    update: async (documentId: string, input: V2CanvasDocumentUpdate) => {
      if (input.snapshot !== undefined && input.operations !== undefined) throw new TypeError("Canvas snapshot and operations are mutually exclusive");
      if (input.operations !== undefined) assertCanvasDocumentOperations(input.operations);
      if (input.clientMutationId !== undefined && (typeof input.clientMutationId !== "string" || !input.clientMutationId.trim() ||
        input.clientMutationId !== input.clientMutationId.trim() || input.clientMutationId.length > 255 ||
        Array.from(input.clientMutationId).some(character => character.charCodeAt(0) <= 31 || character.charCodeAt(0) === 127))) {
        throw new TypeError("Canvas mutation identity is invalid");
      }
      const mutationKey = input.clientMutationId === undefined ? undefined : JSON.stringify([documentId, input.clientMutationId]);
      const pendingMutation = mutationKey === undefined ? undefined : pendingMutations.get(mutationKey);
      let version = input.expectedStateVersion ?? pendingMutation?.body.expectedStateVersion ?? versions.get(documentId);
      if (version === undefined) { const current = await resolved.get(documentId); versions.set(documentId, current.stateVersion); version = current.stateVersion; }
      const safeInput = { ...(input.title === undefined ? {} : { title: input.title }),
        ...(input.coverAssetId === undefined ? {} : { coverAssetId: input.coverAssetId }),
        ...(input.operations === undefined ? {} : { operations: input.operations }),
        ...(input.snapshot === undefined ? {} : { snapshot: getCanvasDocumentProjection(input.snapshot).safeSnapshot }) };
      const expectedContent = pendingMutation ? pendingMutation.expectedContent : input.snapshot ?? input.expectedContentSnapshot;
      const intent = JSON.stringify({ operation: "update", documentId, expectedStateVersion: version, ...safeInput });
      if (pendingMutation && pendingMutation.intent !== intent) throw new TypeError("Canvas mutation identity cannot be reused for a different request");
      const body: V2CanvasDocumentPatch = pendingMutation?.body ?? JSON.parse(JSON.stringify({ expectedStateVersion: version, ...safeInput }));
      if (mutationKey !== undefined && !pendingMutation) pendingMutations.set(mutationKey, { intent, body, expectedContent });
      let value: V2CanvasDocument;
      try {
        value = await resolved.update(documentId, input.clientMutationId ?? keyFor(intent), body);
      } catch (cause) {
        if (cause && typeof cause === "object" && "code" in cause && isCanvasContentRejection(cause.code)) {
          if (mutationKey !== undefined) pendingMutations.delete(mutationKey);
          else pendingKeys.delete(intent);
          throw cause;
        }
        if (!cause || typeof cause !== "object" || !("code" in cause) || cause.code !== "CANVAS_DOCUMENT_CONFLICT") throw cause;
        // A delta describes an edit, not its final graph; absent final evidence
        // cannot prove that an unknown earlier attempt committed successfully.
        if (input.operations !== undefined && expectedContent === undefined) throw cause;
        let remote: V2CanvasDocument;
        try { remote = await resolved.get(documentId); } catch { throw cause; }
        // A previous save may have committed while this client retained its old
        // version. Only matching content at a newer version can acknowledge it;
        // a stale read must not create a receipt or move the cached version back.
        if (remote.id !== documentId || !(remote.stateVersion > version) ||
          (safeInput.title !== undefined && safeInput.title !== remote.title) ||
          (safeInput.coverAssetId !== undefined && safeInput.coverAssetId !== remote.coverAssetId) ||
          (expectedContent !== undefined && JSON.stringify(stable(getCanvasDocumentProjection(expectedContent).contentSnapshot)) !==
            JSON.stringify(stable(projectV2CanvasContentSnapshot(remote.snapshot))))) throw cause;
        value = remote;
      }
      const record = read(value);
      pendingKeys.delete(intent);
      if (mutationKey !== undefined) pendingMutations.delete(mutationKey);
      return record;
    },
    delete: async (documentId: string): Promise<Readonly<{ id: string }>> => {
      let version = versions.get(documentId);
      if (version === undefined) {
        const current = await resolved.get(documentId);
        versions.set(documentId, current.stateVersion);
        version = current.stateVersion;
      }
      const intent = JSON.stringify({ operation: "delete", documentId, expectedStateVersion: version });
      const value = await resolved.delete(documentId, keyFor(intent), version);
      pendingKeys.delete(intent);
      versions.delete(documentId);
      return Object.freeze({ id: value.id });
    },
    downloadBundle: async (documentId: string, nodeIds: readonly string[], options?: DownloadActionOptions) => {
      assertDownloadCurrent(options);
      let currentVersion = versions.get(documentId);
      if (currentVersion === undefined) {
        const current = await resolved.get(documentId);
        versions.set(documentId, current.stateVersion);
        currentVersion = current.stateVersion;
      }
      assertDownloadCurrent(options);
      const result = await resolved.downloadBundle(documentId, {
        expectedStateVersion: currentVersion,
        nodeIds
      });
      assertDownloadCurrent(options);
      triggerDownload(result.url, result.fileName);
      return result.includedCount;
    }
  });
}

