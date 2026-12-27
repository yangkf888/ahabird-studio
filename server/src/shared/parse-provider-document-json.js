import { jsonrepair } from "jsonrepair"

const plain = value => value && Object.getPrototypeOf(value) === Object.prototype
const object = value => { if (!plain(value)) throw new TypeError("Expected one JSON object"); return value }

// Only complete document responses may use syntax repair. Business result
// validation still runs afterwards; executable tool decisions stay strict.
export const parseProviderDocumentJson = (text, { repair = false } = {}) => {
  if (typeof text !== "string" || text.length > 1_000_000) throw new TypeError("Invalid document response size")
  try { return object(JSON.parse(text)) }
  catch (error) { if (!repair || !(error instanceof SyntaxError)) throw error }
  const source = text.trim()
  if (!source.startsWith("{") || !source.endsWith("}")) throw new TypeError("Incomplete document response")
  const repaired = jsonrepair(source)
  if (repaired.length > 1_000_000) throw new TypeError("Repaired document is too large")
  const value = JSON.parse(repaired)
  if (plain(value)) return value
  // One premature root brace can leave a root object followed by complete
  // key/colon/array-or-object triples. Reject all other fragment shapes.
  if (Array.isArray(value) && value.length >= 4 && (value.length - 1) % 3 === 0 && plain(value[0])) {
    const restored = { ...value[0] }
    for (let index = 1; index < value.length; index += 3) {
      const key = value[index], field = value[index + 2]
      if (typeof key !== "string" || !key.length || key.length > 128 || value[index + 1] !== ":" ||
        !plain(field) && !Array.isArray(field) || ["__proto__", "constructor", "prototype"].includes(key) || Object.hasOwn(restored, key)) {
        throw new TypeError("Ambiguous document JSON response")
      }
      restored[key] = field
    }
    return restored
  }
  throw new TypeError("Ambiguous document JSON response")
}
