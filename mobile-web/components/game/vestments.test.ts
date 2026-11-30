import { Vector3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { TOY_BODY } from "@/game/art/toyBody";
import { BODY_LANDMARKS, CLOTH_THICKNESS, HAND_RADIUS, TOUCH_SPOTS } from "@/game/bodyScale";
import { vestmentPieces } from "./vestments";

const { torso } = TOY_BODY;
// 몸통을 짚는 손이 닿는 가장 낮은 높이
const LOWEST_TOUCH =
  Math.min(...TOUCH_SPOTS.filter((spot) => spot.startsWith("CHEST") || spot.endsWith("SHOULDER")).map((spot) => BODY_LANDMARKS[spot][1])) -
  HAND_RADIUS;

// 몸통 타원체 가운데에서 그 점 쪽으로 잰 겉면 밖 거리. 법선 방향 거리보다 크거나 같음
function outsideTorso(point: Vector3): number {
  const offset = point.clone().sub(new Vector3(...torso.center));
  const scale = Math.hypot(offset.x / torso.radius[0], offset.y / torso.radius[1], offset.z / torso.radius[2]);
  return offset.length() * (1 - 1 / scale);
}

describe("옷 두께", () => {
  it("손이 닿는 높이에서 장백의·영대·조끼 겉면이 몸통 겉면에서 CLOTH_THICKNESS 안", () => {
    for (const kind of ["PRIEST", "READER"] as const) {
      const gaps: number[] = [];
      for (const { mesh } of vestmentPieces(kind)) {
        mesh.updateMatrix();
        const position = (mesh.geometry as BufferGeometry).getAttribute("position");
        const point = new Vector3();
        for (let k = 0; k < position.count; k++) {
          point.fromBufferAttribute(position, k).applyMatrix4(mesh.matrix);
          // 몸통 꼭대기 근처는 목 둘레 가장자리라 손이 닿지 않음
          if (point.y < LOWEST_TOUCH || point.y > torso.center[1] + torso.radius[1] * 0.9) continue;
          gaps.push(outsideTorso(point));
        }
        mesh.geometry.dispose();
      }
      expect(gaps.length, kind).toBeGreaterThan(50);
      expect(Math.max(...gaps), kind).toBeLessThanOrEqual(CLOTH_THICKNESS);
      expect(Math.min(...gaps), kind).toBeGreaterThan(0);
    }
  });
});
