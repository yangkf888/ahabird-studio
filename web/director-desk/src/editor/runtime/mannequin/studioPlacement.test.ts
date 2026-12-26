import { Box3, BoxGeometry, Group, Mesh } from "three"
import { BODY_TYPE_OPTIONS } from "./bodyTypes"
import { placeStudioBody, studioBodyScale } from "./studioPlacement"

it.each(BODY_TYPE_OPTIONS)("keeps the $bodyType rig grounded in a translated, rotated set", ({ bodyType }) => {
  const set = new Group(),
    root = new Group(),
    mesh = new Mesh(new BoxGeometry(1, 3, 1))
  set.add(root)
  root.add(mesh)
  set.position.set(12, 5, 7)
  set.rotation.y = 0.56
  set.scale.setScalar(2)
  mesh.position.y = -0.7
  const y = placeStudioBody(root, bodyType)
  expect(y).toBeGreaterThan(1)
  expect(new Box3().setFromObject(root).min.y).toBeCloseTo(5)
  expect(root.scale.y).toBeCloseTo(studioBodyScale(bodyType))
  mesh.rotation.x = 0.35
  placeStudioBody(root, bodyType)
  expect(new Box3().setFromObject(root).min.y).toBeCloseTo(5)
  expect(root.scale.y).toBeCloseTo(studioBodyScale(bodyType))
})
