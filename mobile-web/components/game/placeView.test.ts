import { Mesh, type Material } from "three";
import { describe, expect, it } from "vitest";
import { WORLD } from "@/game/worldMap";
import { createPlaceView } from "./placeView";

function materialsOf(place: ReturnType<typeof createPlaceView>): Set<Material> {
  const found = new Set<Material>();
  place.group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) found.add(material);
  });
  return found;
}

const meshCount = (place: ReturnType<typeof createPlaceView>) => {
  let count = 0;
  place.group.traverse((node) => {
    if (node instanceof Mesh) count++;
  });
  return count;
};

describe("성당 안과 앞마당의 재질", () => {
  it("성당 안 모든 재질이 앞마당에서도 쓰는 재질(같은 객체)", () => {
    const courtyard = createPlaceView(WORLD.COURTYARD);
    const church = createPlaceView(WORLD.CHURCH);
    const outside = materialsOf(courtyard);
    const inside = materialsOf(church);
    const extra = [...inside].filter((material) => !outside.has(material)).map((material) => material.name || material.type);
    expect(extra).toEqual([]);
    expect(inside.size).toBeGreaterThan(5);
    courtyard.dispose();
    church.dispose();
  });

  it("성당 안은 재질별로 합쳐져 메시 수가 적음", () => {
    const church = createPlaceView(WORLD.CHURCH);
    expect(meshCount(church)).toBeLessThanOrEqual(80);
    church.dispose();
  });
});
