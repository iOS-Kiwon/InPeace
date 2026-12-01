import { describe, expect, it } from "vitest";
import { aimArm, bendArm, elbowPole, gestureArm, type Vec3 } from "./armReach";
import { ARM_BEND_RADIUS, ARM_LENGTH, ARM_SEGMENTS, BODY_LANDMARKS, RIGHT_SHOULDER_JOINT, TOUCH_SPOTS } from "./bodyScale";
import { GESTURE_KEYFRAMES, type BodySpot } from "./massScript";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const angle = (a: Vec3, b: Vec3) =>
  Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))));
const line = () => Array.from({ length: ARM_SEGMENTS + 1 }, (): Vec3 => [0, 0, 0]);
const step = ARM_LENGTH / ARM_SEGMENTS;
const spots = Object.keys(BODY_LANDMARKS) as BodySpot[];

describe("휘는 팔", () => {
  it("손이 팔 길이만큼 떨어져 있으면 곧은 막대이고 마디 간격이 같음", () => {
    const points = line();
    const shoulder: Vec3 = [0, 0, 0];
    bendArm(shoulder, [0, -ARM_LENGTH, 0], [-1, 0, 0], points);
    for (let k = 1; k <= ARM_SEGMENTS; k++) {
      expect(distance(points[k], points[k - 1])).toBeCloseTo(step, 9);
      if (k > 1) expect(angle(sub(points[k], points[k - 1]), sub(points[k - 1], points[k - 2]))).toBeLessThan(1e-6);
    }
  });

  it("손이 가까우면 어깨에서 손까지 이어지고, 관 길이는 그대로, 마디마다 꺾임이 둥근 반지름 안", () => {
    const shoulder: Vec3 = [0, 0, 0];
    for (const target of [[0, -0.3, 0.1], [0.1, 0.1, 0.2], [0.05, 0.02, 0.15], [0, 0, 0.2]] as Vec3[]) {
      const points = line();
      bendArm(shoulder, target, [-1, -0.5, 0.5], points);
      expect(distance(points[0], shoulder), `${target}`).toBeLessThan(1e-9);
      expect(distance(points[ARM_SEGMENTS], target), `${target}`).toBeLessThan(1e-6);
      for (let k = 1; k <= ARM_SEGMENTS; k++) {
        // 원호 위 두 점 사이 곧은 거리는 호 길이보다 조금 짧음
        const gap = distance(points[k], points[k - 1]);
        expect(gap, `${target} ${k}`).toBeLessThanOrEqual(step + 1e-9);
        expect(gap, `${target} ${k}`).toBeGreaterThan(step * 0.97);
        if (k > 1) {
          const turn = angle(sub(points[k], points[k - 1]), sub(points[k - 1], points[k - 2]));
          expect(turn, `${target} ${k}`).toBeLessThanOrEqual(step / Math.min(ARM_BEND_RADIUS, distance(shoulder, target) * 0.47) + 1e-6);
        }
      }
    }
  });

  it("어깨와 손 사이가 0.05~0.38 어디여도 관 길이가 그대로이고 마디 간격이 고름", () => {
    const shoulder: Vec3 = [0, 0, 0];
    for (let d = 0.05; d <= ARM_LENGTH + 1e-9; d += 0.0025) {
      const points = line();
      bendArm(shoulder, [0, -d, 0.02 * d], [-1, -0.5, 0.5], points);
      const gaps = points.slice(1).map((each, k) => distance(each, points[k]));
      const total = gaps.reduce((sum, each) => sum + each, 0);
      expect(total, `d=${d.toFixed(4)}`).toBeGreaterThan(ARM_LENGTH * 0.97);
      // 마디 간격은 원호 위 두 점의 곧은 거리라 아주 작은 원호에서는 호 길이보다 조금 짧음
      expect(Math.min(...gaps), `d=${d.toFixed(4)}`).toBeGreaterThan(step * 0.9);
      expect(Math.max(...gaps), `d=${d.toFixed(4)}`).toBeLessThanOrEqual(step + 1e-9);
    }
  });

  it("휘는 쪽은 pole 쪽", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const hand: Vec3 = [0, -0.2, 0];
    for (const pole of [[1, 0, 0], [0, 0, 1], [-1, 0, 0.5]] as Vec3[]) {
      const points = line();
      bendArm(shoulder, hand, pole, points);
      const middle = points[ARM_SEGMENTS / 2];
      expect(middle[0] * pole[0] + middle[2] * pole[2], `${pole}`).toBeGreaterThan(0.05);
    }
  });

  it("손이 팔 길이보다 멀면 그쪽으로 다 뻗음", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const hand: Vec3 = [0, 0, 0];
    const far: Vec3 = [0, 3, 3];
    for (let i = 0; i < 3; i++) hand[i] = far[i];
    const points = line();
    bendArm(shoulder, hand, [1, 0, 0], points);
    expect(distance(points[ARM_SEGMENTS], shoulder)).toBeCloseTo(ARM_LENGTH, 9);
  });

  it("모든 짚는 곳에 손이 실제로 닿음(팔 길이 안)", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const hand: Vec3 = [0, 0, 0];
    for (const spot of spots) {
      aimArm(spot, shoulder, hand);
      expect(distance(hand, BODY_LANDMARKS[spot]), spot).toBeLessThan(1e-9);
      expect(distance(hand, shoulder), spot).toBeLessThanOrEqual(ARM_LENGTH + 1e-9);
    }
  });

  it("쉬는 자리는 어깨를 옮기지 않고 팔을 다 뻗은 곧은 팔", () => {
    const shoulder: Vec3 = [0, 0, 0];
    const hand: Vec3 = [0, 0, 0];
    aimArm("REST", shoulder, hand);
    expect(shoulder).toEqual(RIGHT_SHOULDER_JOINT);
    expect(distance(hand, shoulder)).toBeCloseTo(ARM_LENGTH, 9);
  });

  it("휘는 쪽과 동작 중 손 자리가 이어서 바뀜", () => {
    for (let y = 0.3; y < 1.1; y += 0.01) expect(distance(elbowPole([0, y, 0.2]), elbowPole([0, y + 0.01, 0.2]))).toBeLessThan(0.1);
    const shoulder: Vec3 = [0, 0, 0];
    const hand: Vec3 = [0, 0, 0];
    for (const frames of Object.values(GESTURE_KEYFRAMES)) {
      for (let i = 1; i < frames.length; i++) {
        let last: Vec3 | null = null;
        for (let k = 0; k <= 50; k++) {
          gestureArm(frames[i - 1].spot, frames[i].spot, k / 50, shoulder, hand);
          if (last) expect(distance(hand, last), `${frames[i - 1].spot}>${frames[i].spot} ${k}`).toBeLessThan(0.05);
          last = [...hand];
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
