export function problem(message, status = 400, code = "STUDIO_INVALID_INPUT") {
  throw Object.assign(new Error(message), { name: "StudioError", code, status })
}
export function validate(value, message = "无法识别这项操作。") {
  if (!value) problem(message)
}
export function text(value, max = 200) {
  validate(typeof value === "string" && value.trim() && Array.from(value).length <= max, "请检查输入内容和长度。")
  return value.trim()
}
export function pageNumber(value, fallback, max = 200) {
  const n = Number(value ?? fallback)
  validate(Number.isSafeInteger(n) && n >= 1 && n <= max, "分页参数有误。")
  return n
}
export function transaction(db, work) {
  db.exec("BEGIN IMMEDIATE")
  try {
    const result = work()
    db.exec("COMMIT")
    return result
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}
export const iso = () => new Date().toISOString()
