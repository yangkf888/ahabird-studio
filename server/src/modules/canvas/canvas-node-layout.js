const positive = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0

// Keep the unmeasured frame contract aligned with CanvasMediaNode and
// canvasMediaGeometry. Stored Agent card sizes from older versions may be 300px
// even when the visible landscape frame is 380px wide.
export const getCanvasMediaLayoutSize = (data = {}) => {
  const width = positive(data.mediaWidth) || positive(data.width) || positive(data.videoWidth)
  const height = positive(data.mediaHeight) || positive(data.height) || positive(data.videoHeight)
  const match = String(data.aspectRatio || "").trim().match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/u)
  const ratio = width && height ? width / height : match && positive(match[1]) && positive(match[2])
    ? Number(match[1]) / Number(match[2]) : 16 / 9
  let frameWidth = ratio < .78 ? 272 : ratio < 1.18 ? 320 : ratio < 1.7 ? 360 : 380
  if (frameWidth / ratio > 520) frameWidth = Math.max(180, Math.round(520 * ratio))
  return { width: frameWidth, height: Math.max(1, Math.round(frameWidth / ratio)) + 22 }
}

export const getCanvasNodeLayoutSize = node => {
  const width = positive(node.width) || positive(node.measured?.width)
  const height = positive(node.height) || positive(node.measured?.height)
  if (["image", "video"].includes(node.type)) {
    const frame = getCanvasMediaLayoutSize(node.data)
    return { width: Math.max(width, positive(node.measured?.width), frame.width),
      height: Math.max(height, positive(node.measured?.height), frame.height) }
  }
  return { width: width || (node.type === "text" ? 480 : 300), height: height || (node.type === "text" ? 320 : 300) }
}

// A conflict retry may find newly occupied space. Move only additions, keeping
// their horizontal reference -> prompt -> generation columns and all user nodes.
export const placeCanvasNodeAdditions = (existingNodes, candidates, gap = 60) => {
  const occupied = existingNodes.map(node => ({ ...node.position, ...getCanvasNodeLayoutSize(node) }))
  return candidates.map(candidate => {
    const size = getCanvasNodeLayoutSize(candidate)
    let y = candidate.position.y
    for (;;) {
      const blockers = occupied.filter(box => candidate.position.x < box.x + box.width + gap &&
        candidate.position.x + size.width + gap > box.x && y < box.y + box.height + gap && y + size.height + gap > box.y)
      if (!blockers.length) break
      y = Math.max(...blockers.map(box => box.y + box.height + gap))
    }
    const node = y === candidate.position.y ? candidate : { ...candidate, position: { ...candidate.position, y } }
    occupied.push({ ...node.position, ...size })
    return node
  })
}
