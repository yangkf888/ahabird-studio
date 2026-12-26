import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import type { Group, MeshStandardMaterial, SkinnedMesh } from "three";
import { UE4MannequinModel } from "./UE4MannequinModel";

const clones = vi.hoisted(() => [] as Group[]);
const frames = vi.hoisted(() => [] as Array<{ color: string; pose: number[] }>);

vi.mock("three/examples/jsm/utils/SkeletonUtils.js", async () => {
  const actual = await vi.importActual<typeof import("three/examples/jsm/utils/SkeletonUtils.js")>("three/examples/jsm/utils/SkeletonUtils.js");
  return {
    ...actual,
    clone: (source: Group) => {
      const result = actual.clone(source) as Group;
      clones.push(result);
      return result;
    }
  };
});

vi.mock("@react-three/fiber", async () => {
  const Three = await import("three");
  const scene = new Three.Group();
  const geometry = new Three.BoxGeometry(0.2, 0.4, 0.2);
  const count = geometry.getAttribute("position").count;
  const weights = new Float32Array(count * 4);
  for (let index = 0; index < count; index += 1) weights[index * 4] = 1;
  geometry.setAttribute("skinIndex", new Three.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute("skinWeight", new Three.Float32BufferAttribute(weights, 4));
  const bone = new Three.Bone();
  bone.name = "Bip001_L_UpperArm_08";
  const mesh = new Three.SkinnedMesh(geometry, new Three.MeshStandardMaterial({ name: "Body" }));
  mesh.name = "test-skinned-character";
  mesh.add(bone);
  mesh.bind(new Three.Skeleton([bone]));
  scene.add(mesh);
  const model = { scene, animations: [] };
  return {
    useLoader: () => model,
    useThree: () => ({
      invalidate: () => {
        const clone = clones[clones.length - 1];
        const currentMesh = clone.getObjectByName("test-skinned-character") as SkinnedMesh;
        frames.push({
          color: (currentMesh.material as MeshStandardMaterial).color.getHexString(),
          pose: clone.getObjectByName("Bip001_L_UpperArm_08")!.quaternion.toArray()
        });
      }
    })
  };
});

beforeEach(() => {
  clones.length = 0;
  frames.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("requests a demand frame after changing a bone pose on the same cloned primitive", () => {
  const { rerender } = render(<UE4MannequinModel rigState={{ rigType: "ue4-mannequin", posePresetId: "stand", controls: {} }} />);
  const scene = clones[0];
  const bone = scene.getObjectByName("Bip001_L_UpperArm_08")!;
  const originalPose = bone.quaternion.clone();
  frames.length = 0;

  rerender(<UE4MannequinModel rigState={{ rigType: "ue4-mannequin", posePresetId: "stand", controls: { "leftShoulder.pitch": 45 } }} />);

  expect(clones).toHaveLength(1);
  expect(bone.quaternion.angleTo(originalPose)).toBeGreaterThan(0.1);
  expect(frames).toHaveLength(1);
  expect(frames[0].pose).toEqual(bone.quaternion.toArray());
});

it("requests a demand frame after tinting the existing material without replacing the primitive", () => {
  const { rerender } = render(<UE4MannequinModel color="#4F8EF7" />);
  const scene = clones[0];
  const mesh = scene.getObjectByName("test-skinned-character") as SkinnedMesh;
  const material = mesh.material as MeshStandardMaterial;
  frames.length = 0;

  rerender(<UE4MannequinModel color="#E0524D" />);

  expect(clones).toHaveLength(1);
  expect(mesh.material).toBe(material);
  expect(material.color.getHexString()).toBe("e0524d");
  expect(frames).toEqual([{ color: "e0524d", pose: scene.getObjectByName("Bip001_L_UpperArm_08")!.quaternion.toArray() }]);
});
