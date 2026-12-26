const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const ACTIVE_ASSET_LIMIT = 50
const EXCLUDED_ASSET_LIMIT = 100
const invalid = message => Object.assign(new Error(message), { code: "VALIDATION_ERROR" })
const plain = value => value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
const idSchema = { type: "string", format: "uuid", pattern: UUID.source }
const idListSchema = maximum => ({ type: "array", maxItems: maximum, uniqueItems: true, items: idSchema })

export const ARTIFACT_REFERENCE_USAGE_SCHEMA = Object.freeze({ type: "object", additionalProperties: false,
  properties: {
    activeAssetIds: { ...idListSchema(ACTIVE_ASSET_LIMIT), description: "本版本实际用于生成的完整参考素材列表；显式空数组表示本版本不使用参考。" },
    excludedAssetIds: { ...idListSchema(EXCLUDED_ASSET_LIMIT), description: "明确从来源中移除的素材；原本有效的参考必须保留或逐个列为排除，不能靠正文漏写删除。" },
    reason: { type: "string", minLength: 1, maxLength: 500, description: "排除参考的具体原因；保存声明不代替后续生成方案与人工确认。" }
  }, required: ["activeAssetIds", "excludedAssetIds"] })

export const readArtifactReferenceUsage = value => {
  if (value === undefined) return undefined
  const validIds = (values, maximum) => Array.isArray(values) && values.length <= maximum &&
    new Set(values).size === values.length && Array.from(values).every(id => typeof id === "string" && UUID.test(id))
  if (!plain(value) || Object.keys(value).some(key => !["activeAssetIds", "excludedAssetIds", "reason"].includes(key)) ||
    !Object.hasOwn(value, "activeAssetIds") || !Object.hasOwn(value, "excludedAssetIds") ||
    !validIds(value.activeAssetIds, ACTIVE_ASSET_LIMIT) || !validIds(value.excludedAssetIds, EXCLUDED_ASSET_LIMIT) ||
    value.activeAssetIds.some(id => value.excludedAssetIds.includes(id)) ||
    value.reason !== undefined && (typeof value.reason !== "string" || !value.reason.trim() || value.reason !== value.reason.trim() ||
      Array.from(value.reason).length > 500 || Array.from(value.reason).some(character => {
        const point = character.codePointAt(0)
        return point < 32 && ![9, 10, 13].includes(point) || point === 127 || point >= 0xD800 && point <= 0xDFFF
      }))) throw invalid("文稿参考声明格式不正确，请分别列出本版本使用与排除的素材 ID。")
  if (value.excludedAssetIds.length && !value.reason) throw invalid("排除文稿参考须填写 referenceUsage.reason，最多 500 字。")
  return { activeAssetIds: [...value.activeAssetIds], excludedAssetIds: [...value.excludedAssetIds],
    ...(value.reason !== undefined ? { reason: value.reason } : {}) }
}

export const mergeArtifactReferenceUsage = (previous, requested) => {
  const value = readArtifactReferenceUsage(requested)
  if (!value) return readArtifactReferenceUsage(previous)
  const active = new Set(value.activeAssetIds)
  const excludedAssetIds = [...new Set([...(previous?.excludedAssetIds ?? []), ...value.excludedAssetIds])]
    .filter(id => !active.has(id))
  return readArtifactReferenceUsage({ ...value, excludedAssetIds,
    ...(excludedAssetIds.length ? { reason: value.reason ?? previous?.reason } : {}) })
}

// The caller supplies currently authorized identities and separately checks that
// exclusions belong to the exact source's provenance. This declaration changes
// a manuscript version's usage; it never authorizes an Asset read or generation.
export const reconcileArtifactReferenceUsage = ({ usage, previousActiveAssetIds = [], knownAssetIds = [] }) => {
  const value = readArtifactReferenceUsage(usage)
  if (!value) return undefined
  const known = new Set(knownAssetIds), active = new Set(value.activeAssetIds), excluded = new Set(value.excludedAssetIds)
  const unknownAssetIds = value.activeAssetIds.filter(id => !known.has(id))
  if (unknownAssetIds.length) throw Object.assign(invalid("referenceUsage.activeAssetIds 只能使用当前已授权的参考素材。"), { unknownAssetIds })
  const missingAssetIds = [...new Set(previousActiveAssetIds)].filter(id => !active.has(id) && !excluded.has(id))
  if (missingAssetIds.length) throw Object.assign(invalid("文稿参考声明遗漏原有效素材；请保留到 activeAssetIds 或在 excludedAssetIds 中明确排除并说明原因。"), { missingAssetIds })
  return value
}
export const assertArtifactReferenceUsage = reconcileArtifactReferenceUsage
