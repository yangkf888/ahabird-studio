// Narrative groups become editable plan shots without changing their camera
// directions. Their contract is 20 single-line entries of 200 Unicode code points.
// A manual plan may have no directions. Legacy v1 model output has its own cap.
export function readStoryboardShotCamera(value, label = "shot.camera", { required = false } = {}) {
  const invalid = path => Object.assign(new TypeError(path + " is invalid"), { path })
  if (!Array.isArray(value) || value.length > 20 || (required && !value.length)) throw invalid(label)
  const result = []
  for (let index = 0; index < value.length; index++) {
    const entry = value[index]
    const path = label + "[" + index + "]"
    if (!Object.hasOwn(value, index) || typeof entry !== "string" || !entry || entry !== entry.trim() ||
      result.includes(entry)) throw invalid(path)
    let count = 0
    for (const char of entry) {
      const n = char.codePointAt(0)
      if (++count > 200 || n <= 31 || n === 127 || n >= 0xd800 && n <= 0xdfff) throw invalid(path)
    }
    result.push(entry)
  }
  return Object.freeze(result)
}

// Both adoption paths copy the whole note to storyboard_shots.context_summary.
// Enforce the editable plan's limit before writing, even for an older draft.
export function assertShotContinuityFits(note, path = "group.continuityNote") {
  if (typeof note === "string" && note.length > 5000) {
    throw Object.assign(new Error("单镜连续性提醒不能超过 5000 字符，请精简该镜的连续性提醒。"), {
      code: "STORYBOARD_CONFLICT", path
    })
  }
}
