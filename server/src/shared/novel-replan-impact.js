import { createHash } from "node:crypto"
export const novelReplanInstructionDigest = instruction => createHash("sha256").update(instruction, "utf8").digest("hex")
