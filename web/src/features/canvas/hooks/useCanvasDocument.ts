import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { CanvasNavigationContext } from "../canvasNavigation";
import { useSyncExternalStoreWithSelector } from "use-sync-external-store/with-selector";
import { createCanvasDocumentSession, type CanvasDocumentController, type UseCanvasDocumentOptions, type UseCanvasDocumentResult } from "../canvasDocumentSession";
export type { CanvasDocumentController, CanvasDocumentSaveState, UseCanvasDocumentOptions, UseCanvasDocumentResult } from "../canvasDocumentSession";

/** React only subscribes to the document controller; persistence and merge work survive renders. */
export function useCanvasDocumentController(options: UseCanvasDocumentOptions): CanvasDocumentController {
  const { recovery, adapter = null, localKey = "draft", documentId = null, initialTitle = "未命名" } = options;
  const identity = useMemo(() => ({ adapter, localKey, documentId, initialTitle, recovery }), [adapter, localKey, documentId, initialTitle, recovery]);
  const canFinishNavigation = useContext(CanvasNavigationContext)?.canFinishNavigation;
  const latest = useRef({ identity, canFinishNavigation });
  useLayoutEffect(() => { latest.current = { identity, canFinishNavigation }; }, [identity, canFinishNavigation]);
  const mounted = useRef(true);
  const controller = useMemo(() => createCanvasDocumentSession(identity), [identity]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useLayoutEffect(() => { controller.configure(options); });
  useEffect(() => {
    controller.start();
    return () => {
      const current = latest.current;
      const sameScope = current.identity.adapter === identity.adapter && current.identity.localKey === identity.localKey;
      controller.stop({ allowBackgroundSave: sameScope && (mounted.current || current.canFinishNavigation?.() === true) });
    };
  }, [controller, identity]);
  return controller;
}

/** The React selector adapter owns render-local memoization. Pair selections with
 * controller identity so a permissive equality cannot reuse another account's value. */
export function useCanvasDocumentSelector<Selection>(controller: CanvasDocumentController,
  selector: (state: UseCanvasDocumentResult) => Selection,
  equality: (left: Selection, right: Selection) => boolean = Object.is): Selection {
  const select = useMemo(() => (state: UseCanvasDocumentResult) => ({ controller, value: selector(state) }), [controller, selector]);
  const equal = useMemo(() => (left: { controller: CanvasDocumentController; value: Selection },
    right: { controller: CanvasDocumentController; value: Selection }) =>
    left.controller === right.controller && equality(left.value, right.value), [equality]);
  return useSyncExternalStoreWithSelector(controller.subscribe, controller.getSnapshot, controller.getSnapshot, select, equal).value;
}

export function useCanvasDocument(options: UseCanvasDocumentOptions): UseCanvasDocumentResult {
  const controller = useCanvasDocumentController(options);
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}
