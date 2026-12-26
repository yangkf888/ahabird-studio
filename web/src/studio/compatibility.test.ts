import { execFileSync } from "node:child_process"
import { describe, it, expect } from "vitest"
import { readV2CanvasAudioCatalog } from "../features/canvas/v2-canvas-audio"
import { readV2CanvasTextCatalog } from "../features/canvas/v2-canvas-text"
import { readV2CanvasSeedanceCatalog } from "../features/canvas/v2-canvas-seedance"
import { readV2CanvasImageCatalog } from "../features/canvas/v2-canvas-image"
import { readV2CanvasNodeGenerationItem } from "../features/canvas/v2-canvas-node-generation-client"
import { buildV2CanvasSafeSnapshot } from "../features/canvas/v2-canvas-document-adapter"
import type { CanvasSnapshot } from "../features/canvas/types"

const program = `
import {boot} from "../server/test/helpers/studio-fixture.js"
let close
const f=await boot({after(fn){close=fn}})
try {
  await f.setup({audio:["qwen-audio-3.1-tts-flash","voice"],vision:["demo-vision"],understanding:["demo-understanding"]})
  const project=await f.create()
  const models=await f.api("/models")
  const types=["image","text","video","audio"]
  const operations={version:1,commands:types.map(type=>({type:"createNode",node:{
    id:type,type,position:{x:15,y:10},data:{title:type,kind:type,prompt:"test prompt"}}}))}
  await f.api("/projects/"+project.id,{idempotencyKey:"initial",expectedStateVersion:0,operations},"PATCH")
  for (const kind of types) {
    await f.generate({kind,nodeId:kind,documentId:project.id,duration:7,outputSettings:{imageCount:2}})
  }
  const generations=await f.api("/generations?documentId="+project.id)
  const work=await f.api("/work/"+project.id)
  const selection=await f.generate({kind:"agent",documentId:project.id,prompt:"测试套图：一张主图一张详情图"})
  await f.api("/work/"+project.id+"/proposals",{jobId:selection.id,idempotencyKey:"proposal"})
  const refreshed=(await f.api("/projects/"+project.id)).item
  console.log(JSON.stringify({models,generations,work,snapshot:refreshed.snapshot}))
}finally{await close()}
`
const data = JSON.parse(
  execFileSync(process.execPath, ["--input-type=module", "-e", program], { encoding: "utf8", timeout: 45000 }),
)
describe("local service and original canvas contracts", () => {
  it("accepts exact model capabilities and distinct text and understanding lanes", () => {
    expect(readV2CanvasImageCatalog(data.models).capabilityProfile).toMatchObject({
      maxOutputs: 8,
      supportsTransparentBackground: true,
      qualityOptions: ["auto", "low", "medium", "high"],
    })
    expect(readV2CanvasSeedanceCatalog(data.models).choices[0].label).toBe("demo-video")
    expect(readV2CanvasAudioCatalog(data.models).choices).toHaveLength(2)
    expect(readV2CanvasTextCatalog(data.models).sceneKey).toBe("agent.text")
    expect(readV2CanvasTextCatalog(data.models, { referenceImageCount: 1 }).sceneKey).toBe("agent.vision")
    expect(readV2CanvasTextCatalog(data.models, { referenceVideoCount: 1 }).sceneKey).toBe("agent.video")
  })
  it("reads all four generated node types, including additional images", () => {
    const items = (data.generations as unknown[]).map(readV2CanvasNodeGenerationItem)
    expect(items.map((i) => i.kind).sort()).toEqual(["audio", "image", "text", "video"])
    expect(items.find((i) => i.kind === "image")?.result?.additionalImages).toHaveLength(1)
  })
  it("round-trips a multi-output proposal through exactly the saved canvas schema", () => {
    const input = { ...data.snapshot, updatedAt: "2026-01-01T12:00:00.000Z" } as CanvasSnapshot
    expect(input.nodes).toHaveLength(6)
    expect(buildV2CanvasSafeSnapshot(input)).toEqual(data.snapshot)
  })
})
