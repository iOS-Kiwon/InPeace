import { describe, expect, it } from "vitest";
import { solveArm, type Vec3 } from "./armReach";
import {
  BODY_LANDMARKS,
  ELBOW_POLE,
  FOREARM,
  HAND_LENGTH,
  RIGHT_SHOULDER_JOINT,
  TOUCH_SPOTS,
  UPPER_ARM,
} from "./bodyScale";
import type { BodySpot } from "./massScript";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const FACE_FRONTS = [0.28, 0.3, 0.371];

const isHeadSpot = (spot: BodySpot) => spot.startsWith("FOREHEAD") || spot.startsWith("LIPS");

function targetsFor(front: number): Array<[BodySpot, Vec3]> {
  return (Object.keys(BODY_LANDMARKS) as BodySpot[]).map((spot) => {
    const [x, y, z] = BODY_LANDMARKS[spot];
    return [spot, [x, y, isHeadSpot(spot) ? Math.max(z, front + 0.035) : z]];
  });
}

describe("팔 뻗기", () => {
  it("모든 짚는 곳에 손이 정확히 닿음 (얼굴 앞면 깊이가 달라도)", () => {
    for (const front of FACE_FRONTS) {
      for (const [spot, target] of targetsFor(front)) {
        const { hand } = solveArm(RIGHT_SHOULDER_JOINT, target, ELBOW_POLE);
        expect(distance(hand, target), `${spot} front=${front}`).toBeLessThan(0.001);
      }
    }
  });

  it("위팔과 아래팔+손 길이는 늘 그대로", () => {
    for (const [spot, target] of targetsFor(0.3)) {
      const { elbow, hand } = solveArm(RIGHT_SHOULDER_JOINT, target, ELBOW_POLE);
      expect(distance(RIGHT_SHOULDER_JOINT, elbow), spot).toBeCloseTo(UPPER_ARM, 6);
      expect(distance(elbow, hand), spot).toBeCloseTo(FOREARM + HAND_LENGTH, 6);
    }
  });

  it("닿지 않는 곳은 그쪽으로 팔을 다 뻗은 데서 멈춤", () => {
    const far: Vec3 = [0, 3, 3];
    const { hand } = solveArm(RIGHT_SHOULDER_JOINT, far, ELBOW_POLE);
    expect(distance(RIGHT_SHOULDER_JOINT, hand)).toBeCloseTo(UPPER_ARM + FOREARM + HAND_LENGTH, 3);
  });

  it("짚는 곳 목록에는 손이 머무는 곳과 가슴 치기 준비 자리가 없음", () => {
    expect(TOUCH_SPOTS).not.toContain("REST");
    expect(TOUCH_SPOTS).not.toContain("CHEST_OUT");
    expect(TOUCH_SPOTS).toContain("FOREHEAD");
  });
});
