import { describe, expect, it } from "vitest";
import { aimArm, gestureArm, reachHand, swingArm, type Vec3 } from "./armReach";
import { ARM_LENGTH, BODY_LANDMARKS, RIGHT_SHOULDER_JOINT, TOUCH_SPOTS } from "./bodyScale";
import { GESTURE_KEYFRAMES, type BodySpot } from "./massScript";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const handOf = (shoulder: Vec3, direction: Vec3): Vec3 => [
  shoulder[0] + direction[0] * ARM_LENGTH,
  shoulder[1] + direction[1] * ARM_LENGTH,
  shoulder[2] + direction[2] * ARM_LENGTH,
];
const spots = Object.keys(BODY_LANDMARKS) as BodySpot[];

describe("곧은 팔", () => {
  it("손은 어깨에서 늘 팔 길이만큼 떨어짐", () => {
    const shoulder: Vec3 = [0, 0, 0];
    for (const target of [[0, 0.1, 0.1], [0.5, 0.5, 0.5], [0, -1, 0]] as Vec3[]) {
      expect(distance(reachHand(shoulder, target, 0.3), shoulder)).toBeCloseTo(0.3, 9);
    }
  });

  it("팔보다 가까운 목표는 정면에서 같은 자리, 그보다 앞(+z)에 손이 옴", () => {
    const target: Vec3 = [0.05, 0.1, 0.1];
    const hand = reachHand([0, 0, 0], target, 0.3);
    expect(hand[0]).toBe(target[0]);
    expect(hand[1]).toBe(target[1]);
    expect(hand[2]).toBeGreaterThan(target[2]);
  });

  it("팔보다 먼 목표는 그쪽으로 다 뻗은 데서 멈춤", () => {
    const hand = reachHand([0, 0, 0], [0, 3, 0], 0.3);
    expect(hand).toEqual([0, 0.3, 0]);
  });

  it("쉬는 자리 말고 모든 곳에서 손이 정면으로 본 그 자리 4cm 안, 몸 앞(+z)에 옴", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const direction: Vec3 = [0, 0, 0];
    for (const spot of spots.filter((each) => each !== "REST")) {
      aimArm(spot, shoulder, direction);
      const hand = handOf(shoulder, direction);
      const target = BODY_LANDMARKS[spot];
      expect(Math.hypot(hand[0] - target[0], hand[1] - target[1]), spot).toBeLessThan(0.04);
      expect(hand[2], spot).toBeGreaterThan(0.1);
    }
  });

  it("쉬는 자리는 몸 옆으로 내린 팔이고 어깨를 옮기지 않음", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const direction: Vec3 = [0, 0, 0];
    aimArm("REST", shoulder, direction);
    expect(shoulder).toEqual(RIGHT_SHOULDER_JOINT);
    expect(direction[1]).toBeLessThan(-0.9);
    expect(direction[0]).toBeLessThan(0);
  });

  it("어깨를 축으로 돌릴 때 방향은 늘 단위 벡터이고 양 끝은 그대로", () => {
    const from: Vec3 = [-0.35, -0.94, 0];
    const to: Vec3 = [0.2, 0.8, 0.566];
    for (let t = 0; t <= 1; t += 0.05) expect(Math.hypot(...swingArm(from, to, t)), `${t}`).toBeCloseTo(1, 9);
    expect(distance(swingArm(from, to, 0), from)).toBeLessThan(0.01);
    expect(distance(swingArm(from, to, 1), [0.2, 0.8, 0.566].map((v) => v / Math.hypot(0.2, 0.8, 0.566)) as Vec3)).toBeLessThan(1e-3);
  });

  it("손이 내려갈 때는 옆으로 먼저 벌린 뒤 내림", () => {
    const front: Vec3 = [0, 0, 1];
    const hanging: Vec3 = [-0.35, -0.94, 0];
    const half = swingArm(front, hanging, 0.5);
    // 방위각은 75%, 높이는 25%만 옮김
    expect(Math.atan2(half[0], half[2])).toBeLessThan((Math.atan2(-0.35, 0) * 3) / 5);
    expect(half[1]).toBeGreaterThan(-0.5);
  });

  it("동작 내내 팔 방향과 어깨 자리가 이어서 바뀜", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const direction: Vec3 = [0, 0, 0];
    for (const frames of Object.values(GESTURE_KEYFRAMES)) {
      for (let i = 1; i < frames.length; i++) {
        let last: Vec3 | null = null;
        for (let k = 0; k <= 50; k++) {
          gestureArm(frames[i - 1].spot, frames[i].spot, k / 50, shoulder, direction);
          const hand = handOf(shoulder, direction);
          if (last) expect(distance(hand, last), `${frames[i - 1].spot}>${frames[i].spot} ${k}`).toBeLessThan(0.05);
          last = hand;
        }
      }
    }
  });

  it("짚는 곳 목록에는 손이 머무는 곳과 가슴 치기 준비 자리가 없음", () => {
    expect(TOUCH_SPOTS).not.toContain("REST");
    expect(TOUCH_SPOTS).not.toContain("CHEST_OUT");
    expect(TOUCH_SPOTS).toContain("FOREHEAD");
  });
});
