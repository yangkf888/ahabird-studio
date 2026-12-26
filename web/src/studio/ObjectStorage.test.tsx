// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { StorageDialogs, editObjectStorage, linkReference, storageChanged } from "./ObjectStorage"

const config = {
  version: "version-1",
  configured: true,
  hasCredentials: true,
  endpoint: "https://storage.example.com",
  region: "auto",
  bucket: "studio-demo",
  prefix: "media",
  forcePathStyle: true,
  strategy: "auto",
  linkType: "signed",
  expiresIn: 3600,
  publicBaseUrl: "",
}
const reply = (value: unknown) => new Response(JSON.stringify(value), { status: 200 })
const request = vi.fn<typeof fetch>()
const initialForms: boolean[] = []
beforeEach(() => {
  vi.stubGlobal("fetch", request)
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      initialForms.push(!!this.querySelector("form"))
      this.setAttribute("open", "")
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open")
    },
  })
  render(<StorageDialogs />)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  request.mockReset()
  initialForms.length = 0
})
describe("object storage dialogs", () => {
  it("opens on fresh settings each time and notifies the current confirmation after save", async () => {
    request.mockResolvedValueOnce(reply(config))
    act(() => {
      editObjectStorage()
    })
    const select = await screen.findByLabelText("链接有效期")
    fireEvent.click(select)
    const list = screen.getByRole("listbox", { name: "链接有效期" })
    expect(list.closest("dialog")).toBe(screen.getByRole("dialog"))
    fireEvent.click(screen.getByRole("option", { name: "6 小时" }))
    expect(select.textContent).toBe("6 小时")
    const updated = { ...config, expiresIn: 21600, version: "version-2" }
    request.mockResolvedValueOnce(reply(updated))
    const event = vi.fn()
    window.addEventListener(storageChanged, event, { once: true })
    fireEvent.click(screen.getByRole("button", { name: "保存配置" }))
    await waitFor(() => expect(event).toHaveBeenCalledTimes(1))
    expect(request.mock.calls[1][1]?.method).toBe("PUT")
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({
      expiresIn: 21600,
      version: "version-1",
    })
    request.mockResolvedValueOnce(reply({ ...updated, expiresIn: 900 }))
    act(() => {
      editObjectStorage()
    })
    expect((await screen.findByLabelText("链接有效期")).textContent).toBe("15 分钟")
    // A previous form mounted even for the first frame could accept input and then overwrite it.
    expect(initialForms).toEqual([false, false])
  })
  it("displays the destination without uploading and submits only the approved file and configuration version", async () => {
    request.mockResolvedValueOnce(reply(config))
    act(() => {
      linkReference("asset-1", "参考照片.png")
    })
    const action = await screen.findByRole("button", { name: "上传并生成外链" })
    expect(screen.getByText("studio-demo")).toBeTruthy()
    expect(request).toHaveBeenCalledTimes(1)
    const url = "https://storage.example.com/studio-demo/media/photo.png"
    request.mockResolvedValueOnce(reply({ url, expiresAt: null }))
    fireEvent.click(action)
    expect(((await screen.findByLabelText("素材外链")) as HTMLInputElement).value).toBe(url)
    expect(request.mock.calls[1][0]).toBe("/api/object-storage/link")
    expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ assetId: "asset-1", version: "version-1" })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "复制外链" }))
  })
  it("requires credentials on restart and never guesses them or sends a model request", async () => {
    request.mockResolvedValueOnce(reply({ ...config, hasCredentials: false }))
    act(() => {
      linkReference("asset-1", "素材.mp4")
    })
    const settings = await screen.findByRole("button", { name: "对象存储设置" })
    expect(screen.queryByRole("button", { name: "上传并生成外链" })).toBeNull()
    fireEvent.click(settings)
    fireEvent.click(screen.getByRole("button", { name: "保存配置" }))
    expect((await screen.findByRole("alert")).textContent).toContain("Access Key ID")
    expect(request).toHaveBeenCalledTimes(1)
  })
})
