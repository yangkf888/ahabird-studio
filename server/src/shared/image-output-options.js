// The generic media response contract can deliver up to eight assets per request.
export const MAX_IMAGE_OUTPUTS = 8
export const IMAGE_OUTPUT_FIELDS = Object.freeze(["quality", "background", "outputCount"])
export const imageOutputOptions = input => Object.fromEntries(IMAGE_OUTPUT_FIELDS
  .filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]]))
export const validImageQuality = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/u.test(value)
export const validImageOutputOptions = input =>
  (!Object.hasOwn(input, "quality") || validImageQuality(input.quality)) &&
  (!Object.hasOwn(input, "background") || ["opaque", "transparent"].includes(input.background)) &&
  (input.background !== "transparent" || ["png", "webp"].includes(String(input.outputFormat).toLowerCase())) &&
  (!Object.hasOwn(input, "outputCount") || Number.isSafeInteger(input.outputCount) && input.outputCount >= 1 && input.outputCount <= MAX_IMAGE_OUTPUTS)
