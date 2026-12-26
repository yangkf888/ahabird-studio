import { useMemo, useRef, useState } from "react"
import type { Draft } from "./common"
import type { Conversation } from "./ProjectAgent"

type LocalIndex = { selected?: string; drafts: Conversation[] }
function readIndex(key: string): LocalIndex {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null")
    if (saved && Array.isArray(saved.drafts) && typeof saved.selected === "string") return saved
  } catch {
    /* Session storage is optional. */
  }
  return { drafts: [] }
}
function readDraft(key: string): Draft | undefined {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || "null")
    return draft && typeof draft.message === "string" && Array.isArray(draft.assets) ? draft : undefined
  } catch {
    return undefined
  }
}
// Keep drafts in the existing tab-local storage. Only sent conversations
// get a job and a durable message history in the workspace.
export function useConversationDrafts(scope: string, projectId: string, latest?: string) {
  const base = scope + ":" + projectId + ":input"
  const indexKey = base + ":threads"
  const memory = useRef(new Map<string, Draft>())
  const [index, setIndex] = useState(() => readIndex(indexKey))
  const current = useRef(index)
  const conversationId = index.selected ?? latest ?? "main"
  const draftKey = conversationId === "main" ? base : base + ":" + conversationId
  const draft = useMemo(
    () => memory.current.get(conversationId) ?? readDraft(draftKey),
    [conversationId, draftKey, index],
  )
  const currentDraft = useRef<Draft | undefined>(undefined)
  const store = (next: LocalIndex) => {
    try {
      sessionStorage.setItem(indexKey, JSON.stringify(next))
    } catch {
      /* Retained in the component instead. */
    }
    current.current = next
    setIndex(next)
  }
  const chooseThread = (selected: string) => {
    if (current.current.selected === selected) return
    currentDraft.current = undefined
    store({ ...current.current, selected })
  }
  function edit(next: Draft) {
    currentDraft.current = next
    memory.current.set(conversationId, next)
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(next))
    } catch {
      /* Keep in memory during this visit. */
    }
    const drafts = current.current.drafts.filter((d) => d.id !== conversationId)
    if (next.message.trim() || next.skillId || next.assets.length)
      drafts.unshift({
        id: conversationId,
        messages: 0,
        draft: true,
        updated: new Date().toISOString(),
        title: next.message.trim().slice(0, 72) || next.assets[0]?.originalName || "新对话",
      })
    store({ selected: conversationId, drafts })
  }
  const history = (saved: Conversation[]) => {
    const sent = new Map(saved.map((s) => [s.id, s]))
    const local = index.drafts.map((d) => {
      const item = sent.get(d.id)
      sent.delete(d.id)
      return item ? { ...item, draft: true, updated: d.updated } : d
    })
    return [...local, ...sent.values()]
  }
  return { conversationId, chooseThread, edit, currentDraft, draft, history }
}
