// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { useState } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { Controls, requestFromDraft } from "../Controls"
import { JobResult } from "../Runner"
import type { Draft } from "../common"
import {
  blankNodeDefaults,
  CreationContext,
  defaultCreation,
  type AppliedPreferences,
} from "../../app/ui/creation-defaults"

const prefs: AppliedPreferences = {
  ...defaultCreation,
  imageRatio: "3:4",
  videoRatio: "9:16",
  imageResolution: "2K",
  videoResolution: "1080p",
  defaultSeconds: 12,
  speechRate: "1.5",
  instrumental: false,
  prefillDuration: true,
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
function Composer() {
  const [draft, change] = useState<Draft>({ message: "一朵花", assets: [] })
  return (
    <CreationContext.Provider value={prefs}>
      <Controls draft={draft} change={change} />
    </CreationContext.Provider>
  )
}
it("uses the same settings for composer display and job requests, without overwriting per-task choices", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ scenes: {} })),
  )
  render(<Composer />)
  const select = (name: string, label: string) => {
    fireEvent.click(screen.getByRole("combobox", { name }))
    fireEvent.click(screen.getByRole("option", { name: label }))
  }
  select("创作方式", "图片")
  expect(screen.getByRole("combobox", { name: "画幅" }).textContent).toBe("3:4")
  expect(screen.getByRole("combobox", { name: "分辨率" }).textContent).toBe("2K")
  select("画幅", "1:1")
  expect(screen.getByRole("combobox", { name: "画幅" }).textContent).toBe("1:1")
  select("创作方式", "视频")
  expect(screen.getByRole("combobox", { name: "画幅" }).textContent).toBe("9:16")
  const seconds = screen.getByLabelText("视频秒数") as HTMLInputElement
  expect(seconds.value).toBe("12")
  fireEvent.change(seconds, { target: { value: "" } })
  await waitFor(() => expect(seconds.value).toBe(""))
  select("创作方式", "音乐")
  expect((screen.getByRole("checkbox", { name: "纯音乐" }) as HTMLInputElement).checked).toBe(false)
  const draft: Draft = { assets: [], message: "一朵花", mode: "image" }
  expect(requestFromDraft("id", draft, prefs)).toMatchObject({ ratio: "3:4", resolution: "2K" })
  expect(
    requestFromDraft("id", { ...draft, mode: "video", output: { duration: 6, ratio: "16:9" } }, prefs),
  ).toMatchObject({ ratio: "16:9", resolution: "1080p", duration: 6 })
  expect(requestFromDraft("id", { ...draft, mode: "video" }, prefs)).not.toHaveProperty("duration")
  expect(requestFromDraft("id", { ...draft, mode: "audio" }, prefs)).toMatchObject({ rate: "1.5" })
  expect(requestFromDraft("id", { ...draft, mode: "music", output: { instrumental: true } }, prefs)).toMatchObject({
    instrumental: true,
  })
  expect(requestFromDraft("id", { ...draft, mode: "agent" }, prefs)).not.toHaveProperty("ratio")
})
it("distinguishes a legacy scene default from explicitly adaptive framing on new nodes and job requests", () => {
  const adaptive = {
    ...defaultCreation,
    imageRatio: "adaptive",
    imageResolution: "3K",
    videoRatio: "adaptive",
    videoResolution: "2K",
  } as const
  for (const mode of ["image", "video"] as const) {
    const draft = { message: "湖边的风车", assets: [], mode }
    const resolution = mode === "image" ? "3K" : "2K"
    expect(blankNodeDefaults(mode, defaultCreation).aspectRatio).toBe("16:9")
    expect(requestFromDraft("id", draft).ratio).toBe("16:9")
    expect(blankNodeDefaults(mode, adaptive)).toEqual({ aspectRatio: "auto", resolution })
    expect(requestFromDraft("id", draft, adaptive)).toMatchObject({ ratio: "auto", resolution })
    expect(requestFromDraft("id", { ...draft, output: { ratio: "auto" } }, prefs).ratio).toBe("auto")
    expect(requestFromDraft("id", { ...draft, output: { ratio: "9:16" } }, adaptive).ratio).toBe("9:16")
  }
})

it("shows each local file check with results and keeps the original available", () => {
  render(
    <JobResult
      job={{
        kind: "image",
        result: {
          assetId: "a",
          inspection: [
            { status: "ok", message: "128 × 128" },
            { status: "warning", message: "目标比例 9:16" },
          ],
        },
      }}
    />,
  )
  expect(screen.getByText(/第 1 张.*规格符合.*128/)).toBeTruthy()
  expect(screen.getByText(/第 2 张.*请核对规格.*9:16/)).toBeTruthy()
  expect(screen.getByRole("link", { name: "保存到本机" })).toBeTruthy()
})
