import { MAX_IMAGE_OUTPUTS } from "../../shared/image-output-options.js"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const PUBLIC_ROUTE = /^msr_[A-Za-z0-9_-]{24}$/u
const NODE_KINDS = new Set(["text", "image", "video", "audio", "director", "generation", "task", "output"])
const MEDIA_TYPES = new Set(["image", "video", "audio"])
const TEXT_BACKGROUNDS = new Set(["default", "teal", "indigo", "purple", "orange", "yellow"])
const DATA_FIELDS = new Set([
  "kind", "title", "titleEdited", "prompt", "outputText", "textBackground", "artifactReference", "assetId", "taskId", "mediaId", "mediaType",
  "canvasRole", "originalName", "size", "durationSeconds", "mediaWidth", "mediaHeight",
  "routeKey", "aspectRatio", "resolution", "duration", "generationMode", "source",
  "imageCount", "imageTransparentBackground", "imageResultsAppliedTaskId", "imageWidth", "imageHeight", "imageQuality", "imageOutputFormat", "imageGoogleSearch", "panorama720",
  "voice", "rate", "instruction", "voiceCloneName",
  "referenceAssetIds", "referenceNodeIds", "contextNodeIds", "createdFromNodeIds",
  "referenceMediaAssetIdsBySlot", "referenceMediaNodeIdsBySlot"
])
const NODE_FIELDS = new Set(["id", "type", "position", "data", "width", "height", "measured"])
const EDGE_FIELDS = new Set([
  "id", "source", "target", "sourceHandle", "targetHandle", "type", "className", "data"
])
const EDGE_DATA_FIELDS = new Set(["canvasConnection", "sourceKind", "targetKind", "sourceMediaType", "active"])
const ROOT_FIELDS = new Set(["version", "nodes", "edges", "groups", "viewport"])
export const CANVAS_GRAPH_LIMITS = Object.freeze({ nodes: 500, edges: 1000 })
const PUBLIC_ERRORS = Object.freeze({
  FORBIDDEN: "Canvas permission is required",
  CANVAS_DOCUMENT_NOT_FOUND: "Canvas document was not found",
  CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE: "Canvas document reference is unavailable",
  CANVAS_DOCUMENT_CONFLICT: "Canvas document changed",
  CANVAS_DOCUMENT_COVER_UNAVAILABLE: "Project cover must be an available image in the same workspace",
  CANVAS_DOCUMENT_VALIDATION_ERROR: "Canvas document input is invalid"
})

const canvasError = (code, message) =>
  Object.assign(new Error(message), { name: "CanvasDocumentError", code })
const validationError = () =>
  canvasError("CANVAS_DOCUMENT_VALIDATION_ERROR", PUBLIC_ERRORS.CANVAS_DOCUMENT_VALIDATION_ERROR)
const unavailable = (cause) =>
  Object.assign(
    canvasError("CANVAS_DOCUMENT_UNAVAILABLE", "Canvas documents are unavailable"),
    cause === undefined ? {} : { cause }
  )

const isPlainObject = (value) =>
  Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype)
const hasOnlyFields = (value, fields) =>
  isPlainObject(value) && Object.keys(value).every((field) => fields.has(field))
const hasExactFields = (value, fields) =>
  hasOnlyFields(value, fields) && Object.keys(value).length === fields.size

const readSafeText = (value, maximum, { empty = false, codepoints = false } = {}) => {
  if (
    typeof value !== "string" || value !== value.trim() || (codepoints ? Array.from(value).length : value.length) > maximum ||
    (!empty && value.length === 0) || Array.from(value).some((character) => {
      const point = character.codePointAt(0)
      return point <= 31 || point === 127 || codepoints && point >= 0xD800 && point <= 0xDFFF
    })
  ) throw validationError()
  return value
}
const readOptionalText = (value, maximum) =>
  value === undefined ? undefined : readSafeText(value, maximum, { empty: true })
const readCreativeText = (value, maximum, { preserveWhitespace = false } = {}) => {
  if (
    typeof value !== "string" || !preserveWhitespace && value !== value.trim() || value.length > maximum ||
    Array.from(value).some((character) => {
      const point = character.codePointAt(0)
      return (point <= 31 && ![9, 10, 13].includes(point)) || point === 127
    })
  ) throw validationError()
  return value
}
const readFiniteNumber = (value, { minimum = -1_000_000, maximum = 1_000_000 } = {}) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw validationError()
  }
  return Object.is(value, -0) ? 0 : value
}
const readOptionalNumber = (value, options) =>
  value === undefined ? undefined : readFiniteNumber(value, options)
const readUuid = (value) => {
  if (typeof value !== "string" || !UUID.test(value)) throw validationError()
  return value
}
const readOptionalUuid = (value) => value === undefined ? undefined : readUuid(value)

const readDenseUniqueArray = (value, reader, maximum) => {
  if (!Array.isArray(value) || value.length > maximum) throw validationError()
  const result = []
  const seen = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw validationError()
    const item = reader(value[index])
    if (seen.has(item)) throw validationError()
    seen.add(item)
    result.push(item)
  }
  return Object.freeze(result)
}
const readNodeId = (value) => readSafeText(value, 128)
const readNodeIds = (value) => readDenseUniqueArray(value, readNodeId, 500)
const readAssetIds = (value) => readDenseUniqueArray(value, readUuid, 128)

const readReferenceAssetSlots = (value) => {
  if (!isPlainObject(value) || Object.keys(value).length > 16) throw validationError()
  const result = {}
  for (const [slot, ids] of Object.entries(value)) {
    const key = readSafeText(slot, 64)
    result[key] = readAssetIds(ids)
  }
  return Object.freeze(result)
}

const readReferenceNodeSlots = (value) => {
  if (!isPlainObject(value) || Object.keys(value).length > 16) throw validationError()
  const result = {}
  for (const [slot, ids] of Object.entries(value)) {
    const key = readSafeText(slot, 64)
    result[key] = readNodeIds(ids)
  }
  return Object.freeze(result)
}

const addAssetRelation = (relations, nodeId, assetId) => {
  if (!assetId) return
  relations.assets.set(`${nodeId}:${assetId}`, Object.freeze({ nodeId, assetId }))
}

const readNodeData = (value, nodeId, nodeType, relations) => {
  if (!hasOnlyFields(value, DATA_FIELDS) || value.kind !== nodeType) throw validationError()
  const data = {
    kind: nodeType,
    title: readSafeText(value.title, 200, { codepoints: true })
  }
  if (Object.hasOwn(value, "titleEdited")) {
    if (typeof value.titleEdited !== "boolean") throw validationError()
    data.titleEdited = value.titleEdited
  }
  if (Object.hasOwn(value, "textBackground")) {
    if (nodeType !== "text" || !TEXT_BACKGROUNDS.has(value.textBackground)) throw validationError()
    data.textBackground = value.textBackground
  }
  if (Object.hasOwn(value, "panorama720")) {
    if (nodeType !== "image" || typeof value.panorama720 !== "boolean") throw validationError()
    data.panorama720 = value.panorama720
  }
  for (const field of ["voice", "rate", "instruction", "voiceCloneName"]) {
    if (!Object.hasOwn(value, field)) continue
    if (nodeType !== "audio") throw validationError()
    data[field] = field === "instruction" ? readCreativeText(value[field], 1000)
      : readSafeText(value[field], field === "voice" ? 255 : field === "voiceCloneName" ? 80 : 16, { empty: true })
  }
  for (const field of ["prompt", "outputText"]) {
    if (Object.hasOwn(value, field)) {
      data[field] = readCreativeText(value[field], field === "prompt" ? 100_000 : 500_000, { preserveWhitespace: field === "outputText" })
    }
  }
  if (Object.hasOwn(value, "artifactReference")) {
    const reference = value.artifactReference
    if (nodeType !== "text" || !hasExactFields(reference, new Set(["artifactId", "revisionId", "characterCount"])) ||
      typeof reference.artifactId !== "string" || !UUID.test(reference.artifactId) || typeof reference.revisionId !== "string" || !UUID.test(reference.revisionId) ||
      !Number.isSafeInteger(reference.characterCount) || reference.characterCount < 0 || reference.characterCount > 500000 ||
      typeof data.outputText !== "string" || Array.from(data.outputText).length > 2000 || /[\uD800-\uDFFF]/u.test(data.outputText) ||
      Object.hasOwn(value, "prompt") && value.prompt !== "") throw validationError()
    data.artifactReference = Object.freeze({ artifactId: reference.artifactId, revisionId: reference.revisionId, characterCount: reference.characterCount })
  }
  const assetId = readOptionalUuid(value.assetId)
  const taskId = readOptionalUuid(value.taskId)
  const mediaId = readOptionalUuid(value.mediaId)
  if (assetId) {
    data.assetId = assetId
    addAssetRelation(relations, nodeId, assetId)
  }
  if (taskId) {
    data.taskId = taskId
    relations.tasks.set(nodeId, Object.freeze({ nodeId, taskId }))
  }
  if (mediaId) {
    if (!taskId) throw validationError()
    data.mediaId = mediaId
    relations.media.set(nodeId, Object.freeze({ nodeId, taskId, mediaId }))
  }
  if (Object.hasOwn(value, "mediaType")) {
    if (!MEDIA_TYPES.has(value.mediaType)) throw validationError()
    data.mediaType = value.mediaType
  }
  if (Object.hasOwn(value, "canvasRole")) {
    if (!["reference", "task", "output"].includes(value.canvasRole)) throw validationError()
    data.canvasRole = value.canvasRole
  }
  for (const field of ["originalName", "aspectRatio", "resolution", "duration", "generationMode", "source"]) {
    const result = readOptionalText(value[field], field === "originalName" ? 255 : 128)
    if (result !== undefined) data[field] = result
  }
  for (const field of ["imageWidth", "imageHeight"]) if (Object.hasOwn(value, field)) {
    if (!Number.isInteger(value[field]) || value[field] < 16 || value[field] > 16384) throw validationError()
    data[field] = value[field]
  }
  for (const field of ["imageQuality", "imageOutputFormat"]) if (Object.hasOwn(value, field)) data[field] = readSafeText(value[field], 64)
  if (Object.hasOwn(value, "imageCount")) {
    if (nodeType !== "image" || !Number.isInteger(value.imageCount) || value.imageCount < 1 || value.imageCount > MAX_IMAGE_OUTPUTS) throw validationError()
    data.imageCount = value.imageCount
  }
  if (Object.hasOwn(value, "imageTransparentBackground")) {
    if (nodeType !== "image" || typeof value.imageTransparentBackground !== "boolean") throw validationError()
    data.imageTransparentBackground = value.imageTransparentBackground
  }
  if (Object.hasOwn(value, "imageResultsAppliedTaskId")) {
    if (nodeType !== "image" || !taskId || value.imageResultsAppliedTaskId !== taskId) throw validationError()
    data.imageResultsAppliedTaskId = taskId
  }
  if (Object.hasOwn(value, "imageGoogleSearch")) {
    if (typeof value.imageGoogleSearch !== "boolean") throw validationError()
    data.imageGoogleSearch = value.imageGoogleSearch
  }
  if (Object.hasOwn(value, "routeKey")) {
    if (typeof value.routeKey !== "string" || !PUBLIC_ROUTE.test(value.routeKey)) throw validationError()
    data.routeKey = value.routeKey
  }
  for (const field of ["size", "durationSeconds", "mediaWidth", "mediaHeight"]) {
    const result = readOptionalNumber(value[field], { minimum: 0, maximum: Number.MAX_SAFE_INTEGER })
    if (result !== undefined) data[field] = result
  }
  for (const field of ["referenceNodeIds", "contextNodeIds", "createdFromNodeIds"]) {
    if (Object.hasOwn(value, field)) data[field] = readNodeIds(value[field])
  }
  if (Object.hasOwn(value, "referenceAssetIds")) {
    data.referenceAssetIds = readAssetIds(value.referenceAssetIds)
    for (const id of data.referenceAssetIds) addAssetRelation(relations, nodeId, id)
  }
  if (Object.hasOwn(value, "referenceMediaAssetIdsBySlot")) {
    data.referenceMediaAssetIdsBySlot = readReferenceAssetSlots(value.referenceMediaAssetIdsBySlot)
    for (const ids of Object.values(data.referenceMediaAssetIdsBySlot)) {
      for (const id of ids) addAssetRelation(relations, nodeId, id)
    }
  }
  if (Object.hasOwn(value, "referenceMediaNodeIdsBySlot")) {
    data.referenceMediaNodeIdsBySlot = readReferenceNodeSlots(value.referenceMediaNodeIdsBySlot)
  }
  return Object.freeze(data)
}

const readPoint = (value) => {
  if (!hasExactFields(value, new Set(["x", "y"]))) throw validationError()
  return Object.freeze({ x: readFiniteNumber(value.x), y: readFiniteNumber(value.y) })
}
const readMeasured = (value) => {
  if (!hasOnlyFields(value, new Set(["width", "height"])) || Object.keys(value).length === 0) throw validationError()
  const result = {}
  if (Object.hasOwn(value, "width")) result.width = readFiniteNumber(value.width, { minimum: 0, maximum: 100_000 })
  if (Object.hasOwn(value, "height")) result.height = readFiniteNumber(value.height, { minimum: 0, maximum: 100_000 })
  return Object.freeze(result)
}

const readNodes = (value, relations) => {
  if (!Array.isArray(value) || value.length > CANVAS_GRAPH_LIMITS.nodes) throw validationError()
  const result = []
  const ids = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw validationError()
    const node = value[index]
    if (!hasOnlyFields(node, NODE_FIELDS) || !Object.hasOwn(node, "id") || !Object.hasOwn(node, "type") ||
      !Object.hasOwn(node, "position") || !Object.hasOwn(node, "data") || !NODE_KINDS.has(node.type)) {
      throw validationError()
    }
    const id = readNodeId(node.id)
    if (ids.has(id)) throw validationError()
    ids.add(id)
    const item = {
      id,
      type: node.type,
      position: readPoint(node.position),
      data: readNodeData(node.data, id, node.type, relations)
    }
    for (const field of ["width", "height"]) {
      const number = readOptionalNumber(node[field], { minimum: 0, maximum: 100_000 })
      if (number !== undefined) item[field] = number
    }
    if (Object.hasOwn(node, "measured")) item.measured = readMeasured(node.measured)
    result.push(Object.freeze(item))
  }
  return Object.freeze({ items: Object.freeze(result), ids })
}

const readNullableNodeHandle = (value) => value === null ? null : readSafeText(value, 128)
const readEdgeData = (value) => {
  if (!hasOnlyFields(value, EDGE_DATA_FIELDS)) throw validationError()
  const result = {}
  for (const field of ["canvasConnection", "active"]) {
    if (Object.hasOwn(value, field)) {
      if (typeof value[field] !== "boolean") throw validationError()
      result[field] = value[field]
    }
  }
  for (const field of ["sourceKind", "targetKind"]) {
    if (Object.hasOwn(value, field)) {
      if (!NODE_KINDS.has(value[field])) throw validationError()
      result[field] = value[field]
    }
  }
  if (Object.hasOwn(value, "sourceMediaType")) {
    if (!MEDIA_TYPES.has(value.sourceMediaType)) throw validationError()
    result.sourceMediaType = value.sourceMediaType
  }
  return Object.freeze(result)
}

const readEdges = (value, nodeIds) => {
  if (!Array.isArray(value) || value.length > CANVAS_GRAPH_LIMITS.edges) throw validationError()
  const result = []
  const ids = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw validationError()
    const edge = value[index]
    if (!hasOnlyFields(edge, EDGE_FIELDS) || !Object.hasOwn(edge, "id") ||
      !Object.hasOwn(edge, "source") || !Object.hasOwn(edge, "target")) throw validationError()
    const id = readNodeId(edge.id)
    const source = readNodeId(edge.source)
    const target = readNodeId(edge.target)
    if (ids.has(id) || !nodeIds.has(source) || !nodeIds.has(target)) throw validationError()
    ids.add(id)
    const item = { id, source, target }
    for (const field of ["sourceHandle", "targetHandle"]) {
      if (Object.hasOwn(edge, field)) item[field] = readNullableNodeHandle(edge[field])
    }
    for (const field of ["type", "className"]) {
      if (Object.hasOwn(edge, field)) item[field] = readSafeText(edge[field], 128, { empty: true })
    }
    if (Object.hasOwn(edge, "data")) item.data = readEdgeData(edge.data)
    result.push(Object.freeze(item))
  }
  return Object.freeze({ items: Object.freeze(result), ids })
}

const readGroups = (value, nodeIds, edgeIds) => {
  if (!Array.isArray(value) || value.length > 100) throw validationError()
  const result = []
  const ids = new Set()
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw validationError()
    const group = value[index]
    const hasBackground = Object.hasOwn(group ?? {}, "background")
    if (!hasExactFields(group, new Set(["id", "title", "nodeIds", "edgeIds", ...(hasBackground ? ["background"] : [])])) ||
      hasBackground && !TEXT_BACKGROUNDS.has(group.background)) throw validationError()
    const id = readNodeId(group.id)
    const groupNodeIds = readNodeIds(group.nodeIds)
    const groupEdgeIds = readNodeIds(group.edgeIds)
    if (ids.has(id) || groupNodeIds.some((item) => !nodeIds.has(item)) || groupEdgeIds.some((item) => !edgeIds.has(item))) {
      throw validationError()
    }
    ids.add(id)
    result.push(Object.freeze({
      id,
      title: readSafeText(group.title, 200),
      nodeIds: groupNodeIds,
      edgeIds: groupEdgeIds,
      ...(hasBackground ? { background: group.background } : {})
    }))
  }
  return Object.freeze(result)
}

export const readCanvasDocumentSnapshot = (value) => {
  if (!hasExactFields(value, ROOT_FIELDS) || value.version !== 1) throw validationError()
  const relations = { assets: new Map(), tasks: new Map(), media: new Map() }
  const nodes = readNodes(value.nodes, relations)
  const edges = readEdges(value.edges, nodes.ids)
  const groups = readGroups(value.groups, nodes.ids, edges.ids)
  if (!hasExactFields(value.viewport, new Set(["x", "y", "zoom"]))) throw validationError()
  const snapshot = Object.freeze({
    version: 1,
    nodes: nodes.items,
    edges: edges.items,
    groups,
    viewport: Object.freeze({
      x: readFiniteNumber(value.viewport.x),
      y: readFiniteNumber(value.viewport.y),
      zoom: readFiniteNumber(value.viewport.zoom, { minimum: 0.01, maximum: 8 })
    })
  })
  return Object.freeze({
    snapshot,
    relations: Object.freeze({
      assets: Object.freeze([...relations.assets.values()]),
      tasks: Object.freeze([...relations.tasks.values()]),
      media: Object.freeze([...relations.media.values()])
    })
  })
}

// Operation input is JSON-only. Reject prototype-bearing keys before any of the
// existing snapshot readers copy dynamic slot names into ordinary records.
const readOperationJson = (value, depth = 0, ancestors = new Set()) => {
  if (depth > 24 || value === undefined || typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") throw validationError()
  if (!value || typeof value !== "object") return
  if (ancestors.has(value) || !(isPlainObject(value) || Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype)) throw validationError()
  ancestors.add(value)
  for (const key of Reflect.ownKeys(value)) {
    if (Array.isArray(value) && key === "length") continue
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== "string" || ["__proto__", "prototype", "constructor"].includes(key) ||
      !descriptor.enumerable || !Object.hasOwn(descriptor, "value") ||
      Array.isArray(value) && !/^(0|[1-9][0-9]*)$/u.test(key)) throw validationError()
    readOperationJson(descriptor.value, depth + 1, ancestors)
  }
  ancestors.delete(value)
}
const readOperation = (command) => {
  if (!isPlainObject(command) || typeof command.type !== "string") throw validationError()
  const type = command.type
  const exact = fields => {
    if (!hasExactFields(command, new Set(["type", ...fields]))) throw validationError()
  }
  if (type === "createNode" || type === "updateNode") {
    exact(["node"])
    const node = readNodes([command.node], { assets: new Map(), tasks: new Map(), media: new Map() }).items[0]
    return Object.freeze({ type, node })
  }
  if (type === "deleteNode" || type === "deleteEdge" || type === "deleteGroup") {
    const field = type === "deleteNode" ? "nodeId" : type === "deleteEdge" ? "edgeId" : "groupId"
    exact([field])
    return Object.freeze({ type, [field]: readNodeId(command[field]) })
  }
  if (type === "moveNodes") {
    exact(["positions"])
    if (!Array.isArray(command.positions) || command.positions.length < 1 || command.positions.length > 500) throw validationError()
    const seen = new Set(), positions = []
    for (let index = 0; index < command.positions.length; index += 1) {
      const position = command.positions[index]
      if (!Object.hasOwn(command.positions, index) || !hasExactFields(position, new Set(["nodeId", "x", "y"]))) throw validationError()
      const nodeId = readNodeId(position.nodeId)
      if (seen.has(nodeId)) throw validationError()
      seen.add(nodeId)
      positions.push(Object.freeze({ nodeId, x: readFiniteNumber(position.x), y: readFiniteNumber(position.y) }))
    }
    return Object.freeze({ type, positions: Object.freeze(positions) })
  }
  if (type === "upsertEdge") {
    exact(["edge"])
    if (!isPlainObject(command.edge)) throw validationError()
    const nodeIds = new Set([readNodeId(command.edge.source), readNodeId(command.edge.target)])
    return Object.freeze({ type, edge: readEdges([command.edge], nodeIds).items[0] })
  }
  if (type === "upsertGroup") {
    exact(["group"])
    if (!isPlainObject(command.group)) throw validationError()
    const nodeIds = new Set(readNodeIds(command.group.nodeIds)), edgeIds = new Set(readNodeIds(command.group.edgeIds))
    return Object.freeze({ type, group: readGroups([command.group], nodeIds, edgeIds)[0] })
  }
  if (type === "setOrder") {
    exact(["nodes", "edges", "groups"])
    return Object.freeze({ type, nodes: readDenseUniqueArray(command.nodes, readNodeId, 500),
      edges: readDenseUniqueArray(command.edges, readNodeId, 1000), groups: readDenseUniqueArray(command.groups, readNodeId, 100) })
  }
  if (type === "setViewport") {
    exact(["viewport"])
    if (!hasExactFields(command.viewport, new Set(["x", "y", "zoom"]))) throw validationError()
    return Object.freeze({ type, viewport: Object.freeze({ x: readFiniteNumber(command.viewport.x),
      y: readFiniteNumber(command.viewport.y), zoom: readFiniteNumber(command.viewport.zoom, { minimum: 0.01, maximum: 8 }) }) })
  }
  throw validationError()
}

export const readCanvasDocumentOperations = (value) => {
  readOperationJson(value)
  if (!hasExactFields(value, new Set(["version", "commands"])) || value.version !== 1 ||
    !Array.isArray(value.commands) || value.commands.length < 1 || value.commands.length > 4000) throw validationError()
  const commands = []
  for (let index = 0; index < value.commands.length; index += 1) {
    if (!Object.hasOwn(value.commands, index)) throw validationError()
    commands.push(readOperation(value.commands[index]))
  }
  return Object.freeze({ version: 1, commands: Object.freeze(commands) })
}

// The adapter invokes this only after its document row lock and CAS check. It
// receives a server-owned base, never a client-provided or separately loaded base.
export const applyCanvasDocumentOperations = (snapshot, input) => {
  const base = readCanvasDocumentSnapshot(snapshot).snapshot
  const operations = readCanvasDocumentOperations(input)
  let nodes = new Map(base.nodes.map(node => [node.id, node])), edges = new Map(base.edges.map(edge => [edge.id, edge])),
    groups = new Map(base.groups.map(group => [group.id, group])), viewport = base.viewport
  const deletedNodes = new Set()
  const requireExisting = (collection, id) => {
    if (!collection.has(id)) throw canvasError("CANVAS_DOCUMENT_CONFLICT", "Canvas operation target changed")
  }
  const reorder = (collection, ids) => {
    if (ids.length !== collection.size || ids.some(id => !collection.has(id))) throw validationError()
    return new Map(ids.map(id => [id, collection.get(id)]))
  }
  for (const command of operations.commands) {
    switch (command.type) {
      case "createNode":
        if (nodes.has(command.node.id)) throw canvasError("CANVAS_DOCUMENT_CONFLICT", "Canvas operation target changed")
        nodes.set(command.node.id, command.node)
        break
      case "updateNode":
        requireExisting(nodes, command.node.id)
        nodes.set(command.node.id, command.node)
        break
      case "deleteNode":
        requireExisting(nodes, command.nodeId)
        nodes.delete(command.nodeId); deletedNodes.add(command.nodeId)
        break
      case "moveNodes":
        for (const { nodeId, x, y } of command.positions) {
          requireExisting(nodes, nodeId)
          nodes.set(nodeId, { ...nodes.get(nodeId), position: { x, y } })
        }
        break
      case "upsertEdge": edges.set(command.edge.id, command.edge); break
      case "deleteEdge": requireExisting(edges, command.edgeId); edges.delete(command.edgeId); break
      case "upsertGroup": groups.set(command.group.id, command.group); break
      case "deleteGroup": requireExisting(groups, command.groupId); groups.delete(command.groupId); break
      case "setOrder": nodes = reorder(nodes, command.nodes); edges = reorder(edges, command.edges); groups = reorder(groups, command.groups); break
      case "setViewport": viewport = command.viewport; break
    }
    if (nodes.size > CANVAS_GRAPH_LIMITS.nodes || edges.size > CANVAS_GRAPH_LIMITS.edges || groups.size > 100) throw validationError()
  }
  // Preserve legacy snapshot semantics and historical createdFromNodeIds. A
  // delete must nevertheless explicitly repair references to the removed node.
  for (const { data } of nodes.values()) {
    const references = [...data.referenceNodeIds ?? [], ...data.contextNodeIds ?? [],
      ...Object.values(data.referenceMediaNodeIdsBySlot ?? {}).flat()]
    if (references.some(id => deletedNodes.has(id) && !nodes.has(id))) throw validationError()
  }
  return readCanvasDocumentSnapshot({ version: 1, nodes: [...nodes.values()], edges: [...edges.values()], groups: [...groups.values()], viewport })
}

// Only the local project service supplies this identity. No network-provided actor.
const readActor = ({ user, workspace }) => {
  const userId = user?.id
  if (typeof userId !== "string" || !UUID.test(userId) || workspace?.type !== "personal" ||
    workspace.id !== userId || Object.hasOwn(workspace, "membership")) throw validationError()
  return Object.freeze({ userId, workspaceType: "personal", workspaceId: userId })
}

const readIdempotencyKey = (value) => readSafeText(value, 255)
export { readActor as readCanvasActor }
const readTitle = (value) => readSafeText(value, 200)
const readLimit = (value) => {
  if (!Number.isSafeInteger(value) || value < 1 || value > 100) throw validationError()
  return value
}
const readStateVersion = (value) => {
  if (!Number.isSafeInteger(value) || value < 0) throw validationError()
  return value
}
const readCursor = (value) => value === undefined || value === null
  ? null
  : readSafeText(value, 512)
const publicStoreError = (error) => {
  const message = PUBLIC_ERRORS[error?.code]
  if (!message) return unavailable(error)
  const result = canvasError(error.code, message)
  if (error.code === "CANVAS_DOCUMENT_REFERENCE_UNAVAILABLE" && Number.isSafeInteger(error.unavailableNodeIndex) &&
    error.unavailableNodeIndex >= 0 && error.unavailableNodeIndex < CANVAS_GRAPH_LIMITS.nodes) {
    result.unavailableNodeIndex = error.unavailableNodeIndex
  }
  return result
}

export const createCanvasDocuments = ({ store } = {}) => {
  if (!store || typeof store !== "object") throw new TypeError("Canvas Document store is required")
  return Object.freeze({
    list: async (input = {}) => {
      if (typeof store.list !== "function") throw new TypeError("store.list must be a function")
      const actor = readActor(input)
      try {
        return await store.list(Object.freeze({
          actor,
          limit: readLimit(input.limit ?? 20),
          cursor: readCursor(input.cursor)
        }))
      } catch (error) {
        throw publicStoreError(error)
      }
    },
    get: async (input = {}, { metadataOnly = false } = {}) => {
      if (typeof store.get !== "function") throw new TypeError("store.get must be a function")
      const actor = readActor(input)
      try {
        return await store.get(Object.freeze({ actor, documentId: readUuid(input.documentId),
          ...(metadataOnly === true ? { metadataOnly: true } : {}) }))
      } catch (error) {
        throw publicStoreError(error)
      }
    },
    create: async (input = {}) => {
      if (typeof store.create !== "function") throw new TypeError("store.create must be a function")
      const actor = readActor(input)
      const { snapshot, relations } = readCanvasDocumentSnapshot(input.snapshot)
      if (snapshot.nodes.some(node => Object.hasOwn(node.data, "artifactReference"))) throw validationError()
      const projectType = input.projectType ?? "canvas"
      if (!["canvas", "novel", "comic", "commerce"].includes(projectType)) throw validationError()
      try {
        return await store.create(Object.freeze({
          actor,
          idempotencyKey: readIdempotencyKey(input.idempotencyKey),
          title: readTitle(input.title),
          projectType,
          ...(input.draft ? { draft: input.draft } : {}),
          snapshot,
          relations
        }))
      } catch (error) {
        throw publicStoreError(error)
      }
    },
    update: async (input = {}) => {
      if (typeof store.update !== "function") throw new TypeError("store.update must be a function")
      const actor = readActor(input)
      const titleProvided = Object.hasOwn(input, "title")
      const snapshotProvided = Object.hasOwn(input, "snapshot")
      const operationsProvided = Object.hasOwn(input, "operations")
      const coverAssetProvided = Object.hasOwn(input, "coverAssetId")
      if (snapshotProvided && operationsProvided || !titleProvided && !snapshotProvided && !operationsProvided && !coverAssetProvided) throw validationError()
      const coverAssetId = coverAssetProvided && input.coverAssetId !== null ? readUuid(input.coverAssetId) : null
      const operation = {
        actor,
        documentId: readUuid(input.documentId),
        idempotencyKey: readIdempotencyKey(input.idempotencyKey),
        expectedStateVersion: readStateVersion(input.expectedStateVersion),
        ...(titleProvided ? { title: readTitle(input.title) } : {}),
        ...(coverAssetProvided ? { coverAssetProvided: true, coverAssetId } : {}),
        titleProvided,
        snapshotProvided
      }
      if (snapshotProvided) {
        const { snapshot, relations } = readCanvasDocumentSnapshot(input.snapshot)
        operation.snapshot = snapshot
        operation.relations = relations
      }
      if (operationsProvided) operation.operations = readCanvasDocumentOperations(input.operations)
      try {
        return await store.update(Object.freeze(operation))
      } catch (error) {
        throw publicStoreError(error)
      }
    },
    delete: async (input = {}) => {
      if (typeof store.delete !== "function") throw new TypeError("store.delete must be a function")
      const actor = readActor(input)
      try {
        return await store.delete(Object.freeze({
          actor,
          documentId: readUuid(input.documentId),
          idempotencyKey: readIdempotencyKey(input.idempotencyKey),
          expectedStateVersion: readStateVersion(input.expectedStateVersion)
        }))
      } catch (error) {
        throw publicStoreError(error)
      }
    }
  })
}
