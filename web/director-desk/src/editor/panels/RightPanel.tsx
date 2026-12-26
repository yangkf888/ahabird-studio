import { lazy, Suspense } from "react";
import { useDirectorStore } from "../store/directorStore";
import { selectRightPanelKind } from "../store/directorSelectors";
import { ScenePanel } from "./ScenePanel";

const CameraPanel = lazy(() => import("./CameraPanel").then((module) => ({ default: module.CameraPanel })));
const CharacterPanel = lazy(() => import("./CharacterPanel").then((module) => ({ default: module.CharacterPanel })));
const PropPanel = lazy(() => import("./PropPanel").then((module) => ({ default: module.PropPanel })));

export function RightPanel() {
  const panelKind = useDirectorStore(selectRightPanelKind);

  if (panelKind === "character") return <Suspense fallback={null}><CharacterPanel /></Suspense>;
  if (panelKind === "prop") return <Suspense fallback={null}><PropPanel /></Suspense>;
  if (panelKind === "camera") return <Suspense fallback={null}><CameraPanel /></Suspense>;
  return <ScenePanel />;
}
