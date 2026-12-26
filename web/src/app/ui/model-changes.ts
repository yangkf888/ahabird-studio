// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
const eventName = "studio:models"

export function signalModelChange() {
  window.dispatchEvent(new Event(eventName))
  try {
    // Other tabs reload their own catalog and defaults. Never share a form,
    // draft, or channel configuration via browser storage.
    localStorage.setItem(eventName, crypto.getRandomValues(new Uint32Array(2)).join("-"))
  } catch {
    // Private browsing may only allow updates within this page.
  }
}

export function onModelChange(refresh: (external: boolean) => void) {
  const local = () => refresh(false)
  const remote = (event: StorageEvent) => {
    if (event.key === eventName && event.newValue) refresh(true)
  }
  window.addEventListener(eventName, local)
  window.addEventListener("storage", remote)
  return () => {
    window.removeEventListener(eventName, local)
    window.removeEventListener("storage", remote)
  }
}
