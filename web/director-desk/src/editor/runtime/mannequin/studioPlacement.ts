import { Box3, Matrix4, Mesh, type Group } from "three"
import { getBodyPreset, type CharacterBodyType } from "./bodyTypes"
import { getUE4GroundedLabelY } from "../ue4Mannequin/ue4MannequinRig"
import { VIEWPORT_OBJECT_LABEL_VERTICAL_GAP } from "../../schema/viewportLabels"

// The primitive is authored around its hips. Measure height in its neutral pose,
// then keep its scale fixed while limbs move. The editor expects metres above a floor.
export function studioBodyScale(type?: CharacterBodyType) {
  const preset = getBodyPreset(type)
  const p = preset.proportions
  const head =
    p.hipY +
    p.pelvisRadius * 0.6 +
    p.torsoLowerHeight +
    p.torsoUpperHeight +
    p.torsoUpperRadius * 0.3 +
    p.neckHeight +
    p.headRadius * (0.75 + p.headScale[1])
  const sole =
    p.hipY -
    p.pelvisRadius * 0.35 -
    (p.thighLength + p.thighRadius + p.kneeRadius) -
    (p.calfLength + p.calfRadius + p.ankleRadius) -
    p.footRadius * (1 + p.footScale[2]) -
    0.045
  return (
    (getUE4GroundedLabelY(type) - VIEWPORT_OBJECT_LABEL_VERTICAL_GAP) / ((head - sole) * preset.defaultScale[1])
  )
}

export function placeStudioBody(root: Group, type?: CharacterBodyType) {
  const bounds = new Box3()
  const local = new Matrix4()
  root.scale.setScalar(studioBodyScale(type))
  root.position.y = 0
  root.updateWorldMatrix(true, true)
  const inverse = new Matrix4()
  if (root.parent) inverse.copy(root.parent.matrixWorld).invert()
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return
    const geometry = part.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    local.multiplyMatrices(inverse, part.matrixWorld)
    bounds.union(geometry.boundingBox.clone().applyMatrix4(local))
  })
  if (bounds.isEmpty()) return getUE4GroundedLabelY(type)
  root.position.y = -bounds.min.y
  root.updateWorldMatrix(true, true)
  return bounds.max.y - bounds.min.y + VIEWPORT_OBJECT_LABEL_VERTICAL_GAP
}
