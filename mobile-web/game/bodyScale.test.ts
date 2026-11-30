import { describe, expect, it } from "vitest";
import { HAIR, HAIR_STYLES, TOY_BODY, type Ellipsoid } from "./art/toyBody";
import { TOY_TREE } from "./art/toyTree";
import {
  BODY_LANDMARKS,
  CHARACTER_HEIGHT,
  CLOTH_THICKNESS,
  HAND_RADIUS,
  HEAD_HEIGHT,
  HEAD_TOP,
  HEAD_WIDTH,
  SEATED_EYE_HEIGHT,
  SEAT_SURFACE_HEIGHT,
  SIT_SHIFT,
  STANDING_EYE_HEIGHT,
  TOUCH_SPOTS,
  seatedHeadTop,
} from "./bodyScale";
import type { BodySpot } from "./massScript";
import { WORLD } from "./worldMap";
const church = WORLD.CHURCH;

// 겉면을 촘촘히 훑어 가장 가까운 거리를 잼. 테스트용이라 느려도 됨
function distanceToEllipsoid(point: readonly number[], { center, radius }: Ellipsoid): number {
  let best = Infinity;
  for (let i = 0; i <= 180; i++) {
    const theta = (i / 180) * Math.PI;
    for (let j = 0; j < 360; j++) {
      const phi = (j / 360) * Math.PI * 2;
      const x = center[0] + radius[0] * Math.sin(theta) * Math.cos(phi);
      const y = center[1] + radius[1] * Math.cos(theta);
      const z = center[2] + radius[2] * Math.sin(theta) * Math.sin(phi);
      best = Math.min(best, Math.hypot(point[0] - x, point[1] - y, point[2] - z));
    }
  }
  return best;
}
const pews = church.props.filter((prop) => prop.kind === "PEW");
const spots = Object.entries(BODY_LANDMARKS) as Array<[BodySpot, [number, number, number]]>;

describe("몸 크기", () => {
  it("2~3등신: 머리 높이가 키의 1/3 이상 1/2 이하", () => {
    expect(HEAD_HEIGHT).toBeGreaterThanOrEqual(CHARACTER_HEIGHT / 3);
    expect(HEAD_HEIGHT).toBeLessThanOrEqual(CHARACTER_HEIGHT / 2);
  });

  it("옆자리 신자 머리가 겹치지 않음", () => {
    for (const pew of pews) {
      const xs = church.seats
        .filter((seat) => seat.pewId === pew.id)
        .map((seat) => seat.position.x)
        .sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1], pew.id).toBeGreaterThanOrEqual(HEAD_WIDTH + 0.1);
      }
    }
  });

  it("앉은 눈 높이는 앉은 머리 꼭대기보다 낮고 키의 절반보다 높음", () => {
    expect(SEATED_EYE_HEIGHT).toBeLessThan(seatedHeadTop(1));
    expect(SEATED_EYE_HEIGHT).toBeGreaterThan(CHARACTER_HEIGHT / 2);
  });

  it("신자석 앉는 면은 등받이보다 낮고, 앉은 눈은 등받이보다 높음", () => {
    for (const pew of pews) {
      expect(SEAT_SURFACE_HEIGHT, pew.id).toBeLessThan(pew.height);
      expect(SEATED_EYE_HEIGHT, pew.id).toBeGreaterThan(pew.height);
    }
  });

  it("일어서면 시야가 키의 10% 이상 높아짐", () => {
    expect(STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT).toBeGreaterThanOrEqual(CHARACTER_HEIGHT * 0.1);
  });

  it("짚는 곳 순서와 방향", () => {
    const { FOREHEAD, LIPS, CHEST, LEFT_SHOULDER, RIGHT_SHOULDER } = BODY_LANDMARKS;
    expect(FOREHEAD[1]).toBeGreaterThan(LIPS[1]);
    expect(LIPS[1]).toBeGreaterThan(CHEST[1]);
    expect(LEFT_SHOULDER[0]).toBeGreaterThan(0);
    expect(RIGHT_SHOULDER[0]).toBeLessThan(0);
    for (const [spot, [, , z]] of spots) {
      if (spot === "REST") continue;
      expect(z, spot).toBeGreaterThan(0);
    }
  });

  it("짚는 곳이 몸 범위 안", () => {
    for (const [spot, [x, y]] of spots) {
      expect(Math.abs(x), spot).toBeLessThanOrEqual(HEAD_WIDTH / 2);
      expect(y, spot).toBeGreaterThan(0);
      expect(y, spot).toBeLessThanOrEqual(CHARACTER_HEIGHT);
    }
  });

  it("머리카락 꼭대기가 키와 같고, 장난감 나무 잎은 그보다 위", () => {
    expect(HEAD_TOP).toBeCloseTo(CHARACTER_HEIGHT, 9);
    const lowestLeaf = Math.min(...TOY_TREE.blobs.map(({ at, radius }) => at[1] - radius));
    expect(lowestLeaf).toBeGreaterThanOrEqual(HEAD_TOP);
  });

  it("앉으면 엉덩이가 앉는 면에 닿고, 눈과 머리도 같은 만큼 내려감", () => {
    const { hips } = TOY_BODY;
    expect(hips.center[1] - hips.radius[1] + SIT_SHIFT).toBeCloseTo(SEAT_SURFACE_HEIGHT, 9);
    expect(SEATED_EYE_HEIGHT - STANDING_EYE_HEIGHT).toBeCloseTo(SIT_SHIFT, 9);
    expect(seatedHeadTop(1) - seatedHeadTop(0)).toBeCloseTo(SIT_SHIFT, 9);
  });

  it("앉아서 다리를 앞으로 뻗어도 다리가 앉는 면 아래로 내려가지 않음", () => {
    const { leg } = TOY_BODY;
    expect(leg.hip[1] + SIT_SHIFT - leg.radius).toBeGreaterThanOrEqual(SEAT_SURFACE_HEIGHT);
  });

  it("짚는 곳의 손 공은 얼굴 겉면, 몸통은 덧입는 옷 겉면에 닿음", () => {
    const { head, torso } = TOY_BODY;
    for (const spot of TOUCH_SPOTS) {
      const onHead = spot.startsWith("FOREHEAD") || spot.startsWith("LIPS");
      const expected = HAND_RADIUS + (onHead ? 0 : CLOTH_THICKNESS);
      expect(distanceToEllipsoid(BODY_LANDMARKS[spot], onHead ? head : torso), spot).toBeCloseTo(expected, 2);
    }
  });

  it("이마를 짚는 손은 눈 위에 있고, 손 가운데는 모든 머리 모양의 앞머리 끝보다 낮음", () => {
    const { head, face } = TOY_BODY;
    const eyeTop = face.eye.y + face.eye.radius[1];
    for (const spot of TOUCH_SPOTS.filter((each) => each.startsWith("FOREHEAD"))) {
      const [, y] = BODY_LANDMARKS[spot];
      expect(y - HAND_RADIUS, spot).toBeGreaterThan(eyeTop);
      for (const style of HAIR_STYLES) {
        const fringe = head.center[1] + (head.radius[1] + HAIR.thickness) * Math.sin(HAIR.styles[style].tilt);
        expect(y, `${spot} ${style}`).toBeLessThan(fringe);
      }
    }
  });
});
