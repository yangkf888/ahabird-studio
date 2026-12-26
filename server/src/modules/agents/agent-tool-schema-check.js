// Checks tool arguments against the JSON Schema subset the Agent publishes to
// models. Issues name only the location and rule, never the submitted value, so
// they are safe to persist in diagnostics and to return to the model as feedback.
export const SUPPORTED_TOOL_SCHEMA_KEYWORDS = Object.freeze(["type", "description", "properties", "required",
  "additionalProperties", "items", "minLength", "maxLength", "minItems", "maxItems", "uniqueItems", "minimum",
  "maximum", "enum", "const", "pattern", "format", "anyOf", "oneOf"])

const plain = value => Boolean(value && typeof value === "object" && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype)
const typeOf = value => value === null ? "null" : Array.isArray(value) ? "array"
  : Number.isInteger(value) ? "integer" : typeof value
const matchesType = (expected, value) => {
  const actual = typeOf(value)
  return expected === actual || expected === "number" && actual === "integer"
}
const pathKey = (path, key) => /^[A-Za-z_][A-Za-z0-9_]*$/u.test(key) ? path ? `${path}.${key}` : key : `${path}[?]`
const literalMatches = (schema, value) => schema.const !== undefined ? JSON.stringify(schema.const) === JSON.stringify(value)
  : Array.isArray(schema.enum) && schema.enum.some(item => JSON.stringify(item) === JSON.stringify(value))
// A required literal tag identifies the intended union branch even when that
// branch has more errors than another alternative. This selects diagnostics,
// never whether the submitted value is valid.
const discriminatedBranch = (alternatives, value) => {
  if (!plain(value) || !alternatives.length || alternatives.some(option => !plain(option) || !plain(option.properties))) return -1
  for (const key of Object.keys(value)) {
    // A required tag can be optional or explicitly excluded in another branch.
    if (!alternatives.some(option => option.required?.includes(key)) ||
      !alternatives.every(option => !Object.hasOwn(option.properties, key) ? option.additionalProperties === false
      : plain(option.properties[key]) && (option.properties[key].const !== undefined || Array.isArray(option.properties[key].enum)))) continue
    const matching = alternatives.flatMap((option, index) => Object.hasOwn(option.properties, key) &&
      literalMatches(option.properties[key], value[key]) ? [index] : [])
    if (matching.length === 1) return matching[0]
  }
  return -1
}
const check = (schema, value, path, issues, preciseUnknownFields = false, declaredProperties = {}) => {
  if (!plain(schema) || issues.length >= 8) return
  const add = (rule, issuePath = path) => {
    const normalizedPath = issuePath || "$"
    if (issues.length < 8 && !issues.some(issue => issue.path === normalizedPath && issue.rule === rule)) issues.push({ path: normalizedPath, rule })
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    if (!types.some(type => matchesType(type, value))) return add(`type:${types.join("|")}`)
  }
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(value)) add("const")
  if (Array.isArray(schema.enum) && !schema.enum.some(item => JSON.stringify(item) === JSON.stringify(value))) add("enum")
  if (typeof value === "string") {
    const length = Array.from(value).length
    if (Number.isSafeInteger(schema.minLength) && length < schema.minLength) add(`minLength:${schema.minLength}`)
    if (Number.isSafeInteger(schema.maxLength) && length > schema.maxLength) add(`maxLength:${schema.maxLength}`)
    if (typeof schema.pattern === "string") {
      try { if (!new RegExp(schema.pattern, "u").test(value)) add("pattern") } catch { /* unsupported pattern */ }
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) add(`minimum:${schema.minimum}`)
    if (typeof schema.maximum === "number" && value > schema.maximum) add(`maximum:${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (Number.isSafeInteger(schema.minItems) && value.length < schema.minItems) add(`minItems:${schema.minItems}`)
    if (Number.isSafeInteger(schema.maxItems) && value.length > schema.maxItems) add(`maxItems:${schema.maxItems}`)
    if (schema.uniqueItems === true && new Set(value.map(item => JSON.stringify(item))).size !== value.length) add("uniqueItems")
    if (plain(schema.items)) value.forEach((item, index) => check(schema.items, item, `${path || "$"}[${index}]`, issues, preciseUnknownFields))
  }
  if (plain(value)) {
    const properties = plain(schema.properties) ? schema.properties : {}
    for (const key of Array.isArray(schema.required) ? schema.required : []) {
      if (!Object.hasOwn(value, key)) add(`required:${key}`)
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) check(properties[key], item, pathKey(path, key), issues, preciseUnknownFields)
      else if (schema.additionalProperties === false) {
        if (Object.hasOwn(declaredProperties, key)) add("forbiddenField", pathKey(path, key))
        else add(`unknownField:${/^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(key) ? key : "?"}`, preciseUnknownFields ? pathKey(path, key) : path)
      }
      else if (plain(schema.additionalProperties)) check(schema.additionalProperties, item, pathKey(path, key), issues, preciseUnknownFields)
    }
  }
  for (const [keyword, needed] of [["anyOf", count => count >= 1], ["oneOf", count => count === 1]]) {
    if (!Array.isArray(schema[keyword])) continue
    const selected = keyword === "oneOf" ? discriminatedBranch(schema[keyword], value) : -1
    const results = schema[keyword].map((option, index) => {
      const nested = []
      check(option, value, path, nested, preciseUnknownFields || index === selected,
        { ...declaredProperties, ...schema.properties })
      return nested
    })
    if (!needed(results.filter(nested => !nested.length).length)) {
      // Prefer the uniquely tagged branch; without a discriminator retain the
      // historical closest-alternative behavior and its value-free vocabulary.
      const closest = selected >= 0 ? results[selected] : results.toSorted((left, right) => left.length - right.length)[0]
      if (closest?.length) closest.forEach(issue => add(issue.rule, issue.path))
      else add(keyword)
    }
  }
}

export const checkToolArguments = (schema, value) => {
  const issues = []
  check(schema, value, "", issues)
  return issues
}

// Reader rules that are stricter than the published schema. They let a
// schema-valid rejection still name a concrete, value-free cause.
export const readerTextHints = (value, path = "", hints = []) => {
  if (hints.length >= 8) return hints
  if (typeof value === "string") {
    if (value !== value.trim()) hints.push({ path: path || "$", rule: "noLeadingOrTrailingWhitespace" })
    else if (!value.trim()) hints.push({ path: path || "$", rule: "nonEmpty" })
    if (Array.from(value).some(character => { const code = character.codePointAt(0)
      return code < 32 && ![9, 10, 13].includes(code) || code === 127 })) hints.push({ path: path || "$", rule: "noControlCharacters" })
  } else if (Array.isArray(value)) value.forEach((item, index) => readerTextHints(item, `${path || "$"}[${index}]`, hints))
  else if (plain(value)) Object.entries(value).forEach(([key, item]) => readerTextHints(item, pathKey(path, key), hints))
  return hints
}

export const unsupportedSchemaKeywords = (schema, path = "$", found = []) => {
  if (!plain(schema)) return found
  for (const key of Object.keys(schema)) if (!SUPPORTED_TOOL_SCHEMA_KEYWORDS.includes(key)) found.push(`${path}.${key}`)
  if (plain(schema.properties)) Object.entries(schema.properties).forEach(([key, item]) => unsupportedSchemaKeywords(item, `${path}.${key}`, found))
  if (plain(schema.items)) unsupportedSchemaKeywords(schema.items, `${path}[]`, found)
  if (plain(schema.additionalProperties)) unsupportedSchemaKeywords(schema.additionalProperties, `${path}.*`, found)
  for (const keyword of ["anyOf", "oneOf"]) if (Array.isArray(schema[keyword])) schema[keyword].forEach((item, index) => unsupportedSchemaKeywords(item, `${path}.${keyword}[${index}]`, found))
  return found
}
