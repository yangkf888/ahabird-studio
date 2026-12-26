const plain = value => value && typeof value === "object" &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value))

const ordered = (value, trailingKeys = []) => {
  if (Array.isArray(value)) return value.map(item => ordered(item))
  if (!plain(value)) return value
  const keys = Object.keys(value).sort()
  const tail = trailingKeys.filter(key => Object.hasOwn(value, key))
  return Object.fromEntries([...keys.filter(key => !tail.includes(key)), ...tail]
    .map(key => [key, ordered(value[key])]))
}

// Serialize already-validated platform data independently of JSONB object-key
// order. Strings stay opaque and arrays retain order; JSON.stringify still owns
// escaping and undefined-field omission. A changing root field may follow the
// stable prefix so prompt-cache behavior does not depend on its key spelling.
export const stringifyStableJson = (value, { trailingRootKeys = [] } = {}) =>
  JSON.stringify(ordered(value, trailingRootKeys))
