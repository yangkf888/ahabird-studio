const SAFE_KEY = /^[a-z0-9][a-z0-9._-]{0,127}$/u
const DIGEST = /^[0-9a-f]{64}$/u
const COMPILER_REVISION = "instruction-compiler-v1"

export const readInstructionProfileExecutionSnapshot = (value, expected = {}) => {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    !SAFE_KEY.test(value.profileKey || "") || !SAFE_KEY.test(value.revision || "") ||
    !DIGEST.test(value.contentDigest || "") || value.compilerRevision !== COMPILER_REVISION ||
    value.profileKey !== expected.profileKey || value.revision !== expected.revision) {
    throw new TypeError("Instruction Profile execution snapshot is unavailable")
  }
  return Object.freeze({ profileKey: value.profileKey, revision: value.revision,
    contentDigest: value.contentDigest, compilerRevision: value.compilerRevision })
}
