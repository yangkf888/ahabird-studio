// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useState } from "react"
import { ChevronRight, RotateCcw } from "lucide-react"
import { useCreationPreferences } from "../app/ui/creation-defaults"
import { Dialog, type Draft } from "./common"
import { Controls, initialOutput, modeLabel, ModeSelect, withDraftAssets } from "./Controls"
import { SettingsDialog } from "./Settings"

type Props = { draft: Draft; change: (next: Draft) => void; close: () => void }

export function DraftOptions({ draft, change, close }: Props) {
  const prefs = useCreationPreferences()
  const [editing, edit] = useState(draft)
  // Uploads may finish while the dialog is open. Only commit the mode and
  // its options, keeping the latest message and media lane.
  const current = withDraftAssets(editing, draft.assets)
  function apply() {
    change({
      ...draft,
      mode: current.mode,
      output: current.output,
      skillId: !current.mode || current.mode === "agent" ? draft.skillId : undefined,
    })
    close()
  }
  return (
    <Dialog title="本次参数" onClose={close}>
      <div className="home-model-options">
        <div className="st-row">
          <ModeSelect draft={current} change={edit} home />
          <span>仅用于当前草稿，不修改默认偏好。</span>
        </div>
        <Controls draft={current} change={edit} showMode={false} />
        <div className="st-row">
          <button
            className="st-link"
            onClick={() => edit({ ...current, output: initialOutput(current.mode, prefs) })}
          >
            <RotateCcw size={14} />
            沿用默认
          </button>
          <button className="st-soft" onClick={close}>
            取消
          </button>
          <button className="st-primary" onClick={apply}>
            应用到本次
          </button>
        </div>
      </div>
    </Dialog>
  )
}

function DraftAction({ draft, change, close, dirty }: Props & { dirty: boolean }) {
  const [open, show] = useState(false)
  const pinned = Boolean(draft.output?.routeKey)
  return (
    <>
      <button
        type="button"
        className="cfg-link pref-draft"
        aria-haspopup="dialog"
        aria-label="本次参数"
        title={pinned ? "本次已指定模型，可点「沿用默认」恢复" : "仅调整当前草稿的创作方式、模型和参数"}
        onClick={() => show(true)}
      >
        本次参数 · {pinned ? "已指定模型" : modeLabel(draft.mode)}
        <ChevronRight size={15} />
      </button>
      {open && (
        <DraftOptions
          draft={draft}
          change={(next) => {
            change(next)
            // Never discard pending workspace edits when applying an override.
            if (!dirty) close()
          }}
          close={() => show(false)}
        />
      )}
    </>
  )
}

export function ComposerPreferences({ direct = true, ...props }: Props & { direct?: boolean }) {
  return (
    <SettingsDialog
      close={props.close}
      initialTab="preferences"
      composer={
        direct
          ? {
              media: props.draft.mode === "video" ? "video" : "image",
              action: (dirty) => <DraftAction {...props} dirty={dirty} />,
            }
          : undefined
      }
    />
  )
}
