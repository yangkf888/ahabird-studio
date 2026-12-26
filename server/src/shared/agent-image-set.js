// One manifest owns a finite set of indexed image slots. Child identities
// distinguish the immutable prompt from successive explicitly requested Tasks.
import { createHash } from "node:crypto"
import { stringifyStableJson } from "./stable-json-stringify.js"

export const IMAGE_SET_TOOL = "prepare_image_set"
export const MAX_IMAGE_SET_ITEMS = 50
export const imageSetMember = step => typeof step?.runtimeKey === "string" && step.runtimeKey.startsWith("image-set:")
export const imageSetSourceKey = (id, index) => `image-set:${id}:${index}:source`
export const imageSetMediaKey = (id, index, attempt) => `image-set:${id}:${index}:image:${attempt}`
export const imageSetParent = execution => execution.steps?.findLast(step => step.name === IMAGE_SET_TOOL && step.status === "completed" &&
  step.result?.imageSet?.version === 1)

export function imageSetSlots(execution, parent) {
  const children = (execution.steps ?? []).filter(step => imageSetMember(step) && step.runtimeKey.startsWith(`image-set:${parent.id}:`))
  return parent.input.items.map((item, i) => {
    const index = i + 1
    const source = children.find(step => step.runtimeKey === imageSetSourceKey(parent.id, index))
    const attempts = children.filter(step => step.name === "generate_image" && step.runtimeKey.startsWith(`image-set:${parent.id}:${index}:image:`))
    return { index, item, source, attempts, media: attempts.at(-1), reused: parent.result.imageSet.reused.find(row => row.index === index) }
  })
}

export const imageSetSuccess = step => Boolean(step?.status === "completed" && step.taskId && step.result?.taskId === step.taskId && step.result?.assets?.length)

const unsubmitted = slot => !slot.reused && slot.media && !slot.media.taskId && slot.media.status !== "failed"
export const imageSetUnsubmitted = slots => slots.filter(unsubmitted).map(slot => slot.media)

export function imageSetConfirmationKey(parent, slots) {
  const pending = slots.filter(unsubmitted)
  if (!pending.length || slots.some(slot => !slot.reused && (!slot.media?.generationPlan || slot.media.result?.imageSetAttention ||
    slot.media.status === "failed" || slot.media.status === "waiting_task"))) return null
  return createHash("sha256").update(stringifyStableJson([parent.id, pending.map(({ index, media }) => [
    index, media.id, media.input.promptArtifactId, media.input.promptRevisionId, media.generationPlan
  ])])).digest("hex")
}

export function imageSetView(execution, parent) {
  const slots = imageSetSlots(execution, parent)
  const waiting = execution.status === "awaiting_confirmation"
  const items = slots.map(({ index, item, media, reused, source, attempts }) => {
    const plan = media?.generationPlan
    const status = reused ? "reused" : imageSetSuccess(media) ? "completed" : media?.status === "failed" || source?.status === "failed" ? "failed"
      : media?.result?.imageSetAttention ? "attention" : media?.taskId ? "generating"
      : media?.approved === true ? "queued" : plan ? "ready" : "preparing"
    return { index, role: item.role, title: reused?.title ?? item.title, status,
      ...(media ? { stepId: media.id, ...(plan ? { nodeId: `agent-generation:${attempts[0].id}` } : {}) } : {}),
      ...(reused?.nodeId ? { nodeId: reused.nodeId } : {}),
      ...(reused || media?.taskId ? { taskId: reused?.taskId ?? media?.taskId } : {}),
      ...(plan ? { modelLabel: plan.modelLabel,
        ...(plan.parameters?.aspectRatio ? { aspectRatio: plan.parameters.aspectRatio } : {}),
        ...(plan.parameters?.resolution ? { resolution: plan.parameters.resolution } : {}) } : {}) }
  })
  const allDone = items.every(item => ["completed", "reused"].includes(item.status))
  const status = execution.status === "cancelled" ? "cancelled" : allDone ? "completed" : execution.status === "needs_attention" ? "attention"
    : waiting ? "awaiting_confirmation" : ["waiting_input", "failed"].includes(execution.status) ? "partial"
    : items.some(item => ["queued", "generating", "failed", "attention"].includes(item.status)) ? "generating" : "preparing"
  const key = waiting ? imageSetConfirmationKey(parent, slots) : null
  return { stepId: parent.id, status, mainCount: parent.input.mainCount, detailCount: parent.input.detailCount, items,
    ...(key ? { confirmationKey: key } : {}), ...(execution.finalMessage ? { message: execution.finalMessage } : {}) }
}
