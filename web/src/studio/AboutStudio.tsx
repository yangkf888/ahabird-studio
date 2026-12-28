// SPDX-License-Identifier: AGPL-3.0-only
// Attribution, origin and trademark terms under AGPLv3 §7 are in NOTICE.
import { useState } from "react"
import { ArrowUpRight, Download, FileCode2 } from "lucide-react"
import { version } from "../../package.json"
import { BRAND_LOGO_PATH } from "../lib/brand"
import { publicAsset } from "../lib/assets"
import { Dialog } from "./common"
import "./about-studio.css"

const source = "/legal/AhaBird-Studio-source.zip"

export function AboutStudio() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button title="关于与源码" aria-label="关于与源码" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <FileCode2 size={18} />
        <span>关于与源码</span>
      </button>
      {open && (
        <Dialog title="关于与源码" onClose={() => setOpen(false)}>
          <section className="st-about">
            <div className="st-about-brand">
              <img src={publicAsset(BRAND_LOGO_PATH)} width={52} height={52} alt="" />
              <div>
                <a href="https://ahabird.com/" target="_blank" rel="noopener noreferrer" title="打开原项目官网">
                  AhaBird Studio · 灵光鸟 <ArrowUpRight size={15} />
                </a>
                <p>个人版 · v{version}</p>
              </div>
            </div>
            <div className="st-about-links">
              <a href="https://ahabird.com/studio" target="_blank" rel="noopener noreferrer">
                个人版使用指南 <ArrowUpRight size={14} aria-hidden />
              </a>
              <a href="https://ahabird.com/about" target="_blank" rel="noopener noreferrer">
                产品与版本 <ArrowUpRight size={14} aria-hidden />
              </a>
            </div>
            <div className="st-about-license">
              <strong>GNU AGPL v3.0</strong>
              <p>
                你可以按许可条款使用、修改和再分发本软件。修改后提供网络服务时，请向远程用户免费提供所运行版本的对应源码。
              </p>
              <div className="st-about-links">
                <a href="/legal/LICENSE.txt" target="_blank" rel="noopener noreferrer">
                  许可原文
                </a>
                <a href="/legal/NOTICE.txt" target="_blank" rel="noopener noreferrer">
                  署名与附加条款
                </a>
                <a href="/legal/THIRD-PARTY.txt" target="_blank" rel="noopener noreferrer">
                  第三方声明
                </a>
              </div>
            </div>
            <div className="st-about-links">
              <a className="st-primary" href={source} download>
                <Download size={16} /> 下载当前版本源码
              </a>
              <a href={source + ".sha256"} target="_blank" rel="noopener noreferrer">
                SHA-256 校验值
              </a>
            </div>
            <footer>
              <p>© 2026 AhaBird Studio contributors</p>
              <p>在适用法律允许的范围内，本软件不提供担保。</p>
            </footer>
          </section>
        </Dialog>
      )}
    </>
  )
}
