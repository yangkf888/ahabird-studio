// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ChoiceSelect } from "./choice-select"

const trigger = () => screen.getByRole("combobox", { name: "选择章节" })
const chapters = Array.from({ length: 30 }, (_, index) => ({
  value: index + 1,
  label: "第 " + (index + 1) + " 章",
}))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("personal workspace choices", () => {
  it("keeps the list inside the active dialog, handles escape, and does not submit the surrounding form", async () => {
    const submit = vi.fn(),
      change = vi.fn()
    const user = userEvent.setup()
    render(
      <dialog open aria-label="本轮自动完成">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label>
            选择章节
            <ChoiceSelect label="选择章节" value={1} options={chapters.slice(0, 4)} onChange={change} />
          </label>
        </form>
      </dialog>,
    )
    const button = trigger()
    await user.click(button)
    const list = within(screen.getByRole("dialog")).getByRole("listbox", { name: "选择章节" })
    expect(button.getAttribute("aria-controls")).toBe(list.id)
    expect(list.closest("form")).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "第 1 章" }))
    await user.keyboard("{ArrowDown}{Escape}")
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(document.activeElement).toBe(button)
    expect(change).not.toHaveBeenCalled()
    await user.keyboard("{End}{Enter}")
    expect(change).toHaveBeenCalledExactlyOnceWith("4")
    expect(submit).not.toHaveBeenCalled()
  })
  it("filters long lists, handles no results and clears the query when reopened", async () => {
    const user = userEvent.setup()
    function Chapter() {
      const [value, choose] = useState("1")
      return <ChoiceSelect label="选择章节" value={value} options={chapters} onChange={choose} />
    }
    render(<Chapter />)
    await user.click(trigger())
    const search = screen.getByRole("searchbox")
    await user.type(search, "未知")
    expect(screen.getByRole("status").textContent).toContain("没有匹配")
    await user.keyboard("{Enter}")
    expect(trigger().textContent).toBe("第 1 章")
    await user.clear(search)
    await user.type(search, "27")
    expect(screen.getAllByRole("option")).toHaveLength(1)
    await user.keyboard("{Enter}")
    expect(trigger().textContent).toBe("第 27 章")
    await user.click(trigger())
    expect(screen.getAllByRole("option")).toHaveLength(30)
    expect(screen.getByRole("option", { name: "第 27 章" }).getAttribute("aria-selected")).toBe("true")
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole("listbox")).toBeNull()
  })
  it("supports zero, a valid empty value and disabled entries without falling back to the wrong option", async () => {
    const user = userEvent.setup(),
      change = vi.fn()
    const options = [
      { value: "", label: "新项目" },
      { value: "x", label: "暂不可用", disabled: true },
      { value: 0, label: "初稿" },
    ]
    const picker = (disabled: boolean) => (
      <ChoiceSelect label="选择章节" value="" onChange={change} options={options} disabled={disabled} />
    )
    const { rerender } = render(picker(true))
    await user.click(trigger())
    expect(screen.queryByRole("listbox")).toBeNull()
    rerender(picker(false))
    expect(trigger().textContent).toBe("新项目")
    await user.click(trigger())
    await user.keyboard("{ArrowDown}{Enter}")
    expect(change).toHaveBeenCalledExactlyOnceWith("0")
  })
  it("scrolls the options without measuring the dialog again, but follows its own scrolling anchor", () => {
    const models = Array.from({ length: 73 }, (_, i) => "模型 " + (i + 1))
    const change = vi.fn()
    render(
      <dialog open className="st-dialog">
        <div data-testid="fields">
          <ChoiceSelect label="视频理解" value={models[0]} options={models} onChange={change} />
        </div>
        <div data-testid="unrelated" />
      </dialog>,
    )
    const button = screen.getByRole("combobox", { name: "视频理解" })
    let top = 175
    const measure = vi.spyOn(button.parentElement!, "getBoundingClientRect")
      .mockImplementation(() => new DOMRect(120, top, 310, 36))
    fireEvent.click(button)
    const list = screen.getByRole("listbox", { name: "视频理解" })
    const menu = list.parentElement!
    expect(menu.style.top).toBe("219px")
    measure.mockClear()
    for (let i = 1; i <= 20; i++) {
      list.scrollTop = i * 40
      fireEvent.scroll(list)
    }
    fireEvent.scroll(screen.getByTestId("unrelated"))
    expect(measure).not.toHaveBeenCalled()
    expect(menu.style.top).toBe("219px")
    expect(document.activeElement).toBe(screen.getByRole("searchbox"))
    expect(change).not.toHaveBeenCalled()
    top = 130
    fireEvent.scroll(screen.getByTestId("fields"))
    expect(menu.style.top).toBe("174px")
    top = 105
    fireEvent.resize(window)
    expect(menu.style.top).toBe("149px")
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" })
    expect(document.activeElement).toBe(button)
    measure.mockClear()
    fireEvent.scroll(window)
    expect(measure).not.toHaveBeenCalled()
  })
  it("keeps an expanded menu out of the dialog scrollbar hit area", () => {
    render(
      <dialog open>
        <ChoiceSelect
          label="选择章节"
          value={1}
          options={chapters.slice(0, 3)}
          onChange={vi.fn()}
          menuWidth={320}
        />
      </dialog>,
    )
    const dialog = screen.getByRole("dialog")
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(new DOMRect(150, 40, 550, 640))
    vi.spyOn(dialog, "clientWidth", "get").mockReturnValue(537)
    vi.spyOn(trigger().parentElement!, "getBoundingClientRect").mockReturnValue(new DOMRect(535, 320, 78, 36))
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(320)
    fireEvent.click(trigger())
    const list = screen.getByRole("listbox")
    expect(parseFloat(list.style.left) + parseFloat(list.style.width)).toBeLessThanOrEqual(150 + 537 - 12)
    expect(parseFloat(list.style.left)).toBeGreaterThanOrEqual(150 + 12)
  })
  it("aligns to the button and clamps a wide menu at the bottom-right edge", () => {
    render(
      <ChoiceSelect
        label="选择章节"
        value={1}
        options={chapters.slice(0, 3)}
        onChange={vi.fn()}
        menuWidth={1600}
      />,
    )
    const anchor = trigger().parentElement!
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(
      new DOMRect(window.innerWidth - 122, window.innerHeight - 32, 110, 32),
    )
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => 130)
    fireEvent.click(trigger())
    const list = screen.getByRole("listbox")
    expect(parseFloat(list.style.top)).toBeLessThan(window.innerHeight - 32)
    expect(parseFloat(list.style.left)).toBeGreaterThanOrEqual(12)
    expect(list.style.width).toBe(window.innerWidth - 24 + "px")
  })
})
