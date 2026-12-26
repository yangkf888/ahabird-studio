// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { CreationContext, defaultCreation } from "./app/ui/creation-defaults"
import { onModelChange } from "./app/ui/model-changes"
import { ChannelLaunch } from "./studio/config/ChannelLaunch"
import { AgentReview } from "./studio/config/AgentReview"
import { StorageDialogs } from "./studio/ObjectStorage"
import { Ideas } from "./studio/Ideas"
import { createRoot } from "react-dom/client"
import { useCallback, useState, useEffect, useMemo } from "react"
import { Navigation } from "./studio/Navigation"
import "./index.css"
import { UiPreferencesProvider, useUiPreferences } from "./app/ui/UiPreferencesProvider"
import { applyTheme, readStoredTheme, resolveThemeForPath } from "./app/ui/theme"
import { CanvasNavigationContext, useCanvasNavigation } from "./features/canvas/canvasNavigation"
import { Welcome, Projects, Skills } from "./studio/Welcome"
import { MediaLibrary } from "./studio/MediaLibrary"
import { Runner, Tasks } from "./studio/Runner"
import { ProjectPage } from "./studio/Project"
import { type Draft, type Info, type Kind, kinds, newProject, Notice, projectPath, useRead } from "./studio/common"
import "./studio/studio.css"
import "./studio/home.css"

function Studio({ info }: { info: Info }) {
  const [path, route] = useState(location.pathname)
  const [draft, prefill] = useState<Draft>()
  const [error, report] = useState("")
  const prefs = useUiPreferences()
  const session = useMemo(() => ({ id: info.workspaceId }), [info.workspaceId])
  const nav = useCanvasNavigation({ pathname: path, session })
  const [kind, id, subpath] = path.slice(1).split("/")
  const project = kinds.includes(kind as Kind) && Boolean(id)
  const collapsed = project || prefs.isSidebarCollapsed
  const go = useCallback(
    (next: string) => {
      if (next === path) return
      const proceed = () => {
        if (path === "/") prefill(undefined)
        history.pushState(null, "", next)
        route(next)
      }
      if (!nav.defer({ action: "离开当前画布", proceed })) proceed()
    },
    [path, nav],
  )
  useEffect(() => {
    const pop = () => {
      const next = location.pathname
      if (
        nav.defer({
          action: "返回上一页",
          proceed: () => {
            history.replaceState(null, "", next)
            route(next)
          },
        })
      )
        history.pushState(null, "", path)
      else route(next)
    }
    window.addEventListener("popstate", pop)
    return () => window.removeEventListener("popstate", pop)
  }, [nav, path])
  const toDraft = (value: Draft) => {
    prefill(value)
    go("/")
  }
  const create = async () => {
    try {
      go(projectPath((await newProject("canvas", "")).item))
    } catch (e) {
      report(e instanceof Error ? e.message : "无法新建画布。")
    }
  }
  return (
    <CanvasNavigationContext.Provider value={nav}>
      <div className={"st-shell" + (collapsed ? " is-compact" : "") + (project ? " is-project" : "")}>
        <Navigation go={go} path={path} project={project} create={() => void create()} />
        <main className="st-main" key={path}>
          <Notice text={error} />
          {project ? (
            <ProjectPage
              scope={info.workspaceId}
              id={id}
              kind={kind as Kind}
              go={go}
              canvas={subpath === "canvas"}
            />
          ) : path === "/projects" ? (
            <Projects go={go} />
          ) : path === "/assets" || path === "/subjects" ? (
            <MediaLibrary
              subjectMode={path === "/subjects"}
              go={go}
              scope={info.workspaceId}
              choose={(assets) => toDraft({ message: "", assets })}
            />
          ) : path === "/skills" ? (
            <Skills
              scope={info.workspaceId}
              choose={(s, message) => toDraft({ message: message || "", skillId: s.id, assets: [] })}
            />
          ) : path === "/inspiration" ? (
            <Ideas choose={toDraft} />
          ) : path === "/tasks" ? (
            <Tasks go={go} />
          ) : (
            <Welcome scope={info.workspaceId} go={go} initial={draft} />
          )}
        </main>
      </div>
      <Runner />
      <StorageDialogs />
      <AgentReview />
    </CanvasNavigationContext.Provider>
  )
}
function App() {
  const [revision, refresh] = useState(0)
  useEffect(() => onModelChange(() => refresh((r) => r + 1)), [])
  const { value, error } = useRead<Info>("/info", revision)
  if (!value) return <div className="st-center">{error || "正在打开本地工作空间…"}</div>
  document.documentElement.dataset.localRig = String(value.localRig)
  document.documentElement.dataset.voicePreviews = String(value.voicePreviews)
  return (
    <CreationContext.Provider value={value.creation ?? defaultCreation}>
      <Studio info={value} />
    </CreationContext.Provider>
  )
}
applyTheme(resolveThemeForPath(location.pathname, readStoredTheme()))
createRoot(document.getElementById("root")!).render(
  <UiPreferencesProvider>
    <ChannelLaunch />
    <App />
  </UiPreferencesProvider>,
)
