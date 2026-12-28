// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useState } from "react"
import GitHubIcon from "@lobehub/icons/es/Github/components/Mono"
import {
  BookOpenText,
  CircleHelp,
  Cloud,
  Compass,
  Database,
  FileClock,
  FolderOpen,
  Images,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Shapes,
  Sparkles,
  SquarePlus,
  Sun,
} from "lucide-react"
import { AboutStudio } from "./AboutStudio"
import { BrandWordmark } from "../components/brand/BrandWordmark"
import { BRAND_LOGO_PATH } from "../lib/brand"
import { publicAsset } from "../lib/assets"
import { useUiPreferences } from "../app/ui/UiPreferencesProvider"
import { Dialog, type Go } from "./common"
import { editSettings } from "./Runner"
import { editObjectStorage } from "./ObjectStorage"

const core = [
  ["/", "创作 Agent", Sparkles, "创作"],
  ["new", "新建画布", SquarePlus, "画布"],
  ["/projects", "项目", FolderOpen, "项目"],
] as const
const resources = [
  ["/skills", "Skill 库", BookOpenText, "技能"],
  ["/assets", "资产", Images, "资产"],
  ["/subjects", "主体", Shapes, "主体"],
  ["/tasks", "任务中心", FileClock, "任务"],
] as const

export function Navigation({
  path,
  go,
  project,
  create,
}: {
  path: string
  go: Go
  project: boolean
  create: () => void
}) {
  const prefs = useUiPreferences()
  const home = path === "/"
  const toggleLabel = prefs.isSidebarCollapsed ? "展开侧栏" : "收起侧栏"
  const entry = ([href, title, Icon, shortTitle]: (typeof core)[number] | (typeof resources)[number]) => (
    <button
      key={href}
      aria-label={title}
      title={title}
      aria-current={path === href || (project && href === "/projects") ? "page" : undefined}
      onClick={href === "new" ? create : () => go(href)}
    >
      <Icon size={18} strokeWidth={1.75} />
      <span>{title}</span>
      {home && (
        <span aria-hidden="true" className="home-nav-short">
          {shortTitle}
        </span>
      )}
    </button>
  )
  return (
    <aside className={home ? "st-nav home-nav" : "st-nav"} aria-label="工作台">
      <button className="st-logo" onClick={() => go("/")} aria-label="灵光鸟首页">
        <img src={publicAsset(BRAND_LOGO_PATH)} alt="" />
        <BrandWordmark />
      </button>
      <nav aria-label="主导航">
        {core.map(entry)}
        <div className="st-nav-rule" />
        {resources.map(entry)}
        {!home && (
          <>
            <button
              onClick={() => go("/inspiration")}
              title="灵感库"
              aria-label="灵感库"
              aria-current={path === "/inspiration" ? "page" : undefined}
            >
              <Compass size={18} />
              <span>灵感库</span>
            </button>
            <a
              className="st-nav-external"
              href="https://ahabird.com/create"
              target="_blank"
              rel="noopener noreferrer"
              title="AhaBird 在线版"
              aria-label="在线版"
            >
              <Cloud size={18} />
              <span>在线版</span>
            </a>
          </>
        )}
      </nav>
      <div className="st-nav-bottom">
        <button onClick={editSettings} title="模型设置" aria-label="模型设置">
          <Settings2 size={18} />
          <span>模型设置</span>
        </button>
        <button onClick={editObjectStorage} title="上传通道与对象存储" aria-label="对象存储">
          <Database size={18} />
          <span>对象存储</span>
        </button>
        <AboutStudio />
        <button onClick={prefs.toggleTheme} title="切换主题" aria-label="切换主题">
          {prefs.theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          <span>{prefs.theme === "dark" ? "浅色" : "深色"}模式</span>
        </button>
        {!project && (
          <button
            onClick={prefs.toggleSidebar}
            title={toggleLabel}
            aria-label="切换侧栏"
            aria-expanded={!prefs.isSidebarCollapsed}
          >
            {prefs.isSidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span>{toggleLabel}</span>
          </button>
        )}
      </div>
    </aside>
  )
}

export function HomeHeader({ go }: { go: Go }) {
  const [help, setHelp] = useState(false)
  return (
    <header className="home-header">
      <div className="home-utilities">
        <a
          className="home-github"
          href="https://github.com/yangkf888/ahabird-studio"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub 开源仓库"
          title="在新标签页打开 GitHub 开源仓库"
        >
          <GitHubIcon size={18} aria-hidden />
        </a>
        <a href="https://ahabird.com/create" target="_blank" rel="noopener noreferrer" className="home-online">
          <Cloud size={15} />
          在线版
        </a>
        <button onClick={() => go("/inspiration")} title="灵感库" aria-label="灵感库">
          <Compass size={16} />
          <span>灵感库</span>
        </button>
        <button onClick={() => setHelp(true)} title="帮助" aria-label="帮助">
          <CircleHelp size={16} />
          <span>帮助</span>
        </button>
      </div>
      {help && (
        <Dialog title="灵光鸟个人版使用帮助" onClose={() => setHelp(false)}>
          <div className="home-help">
            <p>选择创作或电商，发送需求后会新建画布。小说和漫剧会进入各自的工作区。按 Shift + Enter 可以换行。</p>
            <p>点击加号上传参考素材，点击 @ 从资产中选择。可先选热门 Skill，也可以打开「技能」查找更多方法。</p>
            <p>
              作品保存在本机。「模型设置」可以配置接口并备份本机数据。「对象存储」可通过中转站或 S3
              为参考素材生成外链。确认外部调用前请核对发送内容和服务费用。
            </p>
            <div className="st-row st-end">
              <button
                className="st-soft"
                onClick={() => {
                  setHelp(false)
                  editObjectStorage()
                }}
              >
                对象存储
              </button>
              <button
                className="st-primary"
                onClick={() => {
                  setHelp(false)
                  editSettings()
                }}
              >
                模型设置
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </header>
  )
}
