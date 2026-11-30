import { describe, expect, it } from "vitest";
import {
  FOLLOW_BACK,
  FOLLOW_FOV_DEGREES,
  FOLLOW_HEIGHT,
  FOLLOW_LOOK_AHEAD,
  FOLLOW_LOOK_HEIGHT,
  followCameraX,
} from "./followCamera";
import { HEAD_TOP } from "./bodyScale";
import { createSession, followRangeOf } from "./session";
import { COURTYARD_START, WORLD, isWalkable, type PlaceId } from "./worldMap";
import { pieceBox, propArt } from "./art/courtyardLayout";

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

// 화면 코드와 따로, 카메라 투영을 직접 계산해 화면 안(-1~1)인지 봄
function project(eye: V, target: V, point: V, aspect: number): [number, number] {
  const forward = unit(sub(target, eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const p = sub(point, eye);
  const depth = dot(p, forward);
  const t = Math.tan((FOLLOW_FOV_DEGREES * Math.PI) / 360);
  return [dot(p, right) / (depth * t * aspect), dot(p, up) / (depth * t)];
}

describe("3인칭 따라가기 카메라", () => {
  for (const place of ["COURTYARD", "CHURCH"] as PlaceId[]) {
    for (const [w, h] of [[390, 844], [844, 390], [360, 640], [430, 932]]) {
      it(`${place} ${w}x${h}: 걸을 수 있는 모든 곳에서 캐릭터 머리와 발이 화면 안`, () => {
        const map = WORLD[place];
        const range = followRangeOf({ ...createSession(), place });
        const aspect = w / h;
        let checked = 0;
        for (let x = map.floor.minX; x <= map.floor.maxX; x += 0.25) {
          for (let z = map.floor.minZ; z <= map.floor.maxZ; z += 0.25) {
            if (!isWalkable(map, { x, z })) continue;
            const cx = followCameraX(x, range, aspect);
            const eye: V = [cx, FOLLOW_HEIGHT, z + FOLLOW_BACK];
            const target: V = [cx, FOLLOW_LOOK_HEIGHT, z - FOLLOW_LOOK_AHEAD];
            for (const y of [0, HEAD_TOP]) {
              const [nx, ny] = project(eye, target, [x, y, z], aspect);
              expect(Math.abs(nx), `${x},${z}`).toBeLessThan(0.95);
              expect(Math.abs(ny), `${x},${z}`).toBeLessThan(0.95);
            }
            checked++;
          }
        }
        expect(checked).toBeGreaterThan(100);
      });
    }
  }

  it("앞마당 시작 자리에서 종탑 꼭대기 십자가가 화면 안이고, 캐릭터는 카메라 쪽을 봄", () => {
    const map = WORLD.COURTYARD;
    const facade = map.props.find((prop) => prop.kind === "CHURCH_FACADE")!;
    const top = propArt(map, facade)
      .map(pieceBox)
      .reduce((best, box) => (box.max[1] > best.max[1] ? box : best));
    const cross: V = [(top.min[0] + top.max[0]) / 2, top.max[1], (top.min[2] + top.max[2]) / 2];
    const { position, facing } = COURTYARD_START;
    const range = followRangeOf(createSession());
    for (const [w, h] of [[390, 844], [844, 390], [360, 640], [430, 932]]) {
      const aspect = w / h;
      const cx = followCameraX(position.x, range, aspect);
      const eye: V = [cx, FOLLOW_HEIGHT, position.z + FOLLOW_BACK];
      const target: V = [cx, FOLLOW_LOOK_HEIGHT, position.z - FOLLOW_LOOK_AHEAD];
      const [nx, ny] = project(eye, target, cross, aspect);
      expect(Math.abs(nx), `${w}x${h}`).toBeLessThan(0.9);
      // 위쪽 안내 띠에 가리지 않을 만큼 아래
      expect(ny, `${w}x${h}`).toBeLessThan(0.85);
      expect(ny, `${w}x${h}`).toBeGreaterThan(0);
      expect(facing.x * (eye[0] - position.x) + facing.z * (eye[2] - position.z)).toBeGreaterThan(0);
    }
  });

  it("범위 안에서는 범위대로, 범위 밖 멀리 가면 캐릭터를 따라감", () => {
    const range = { minX: 0, maxX: 0 };
    expect(followCameraX(1, range, 390 / 844)).toBe(0);
    expect(followCameraX(5.5, range, 390 / 844)).toBeGreaterThan(2);
  });
});
