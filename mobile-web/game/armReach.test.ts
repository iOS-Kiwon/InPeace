import { describe, expect, it } from "vitest";
import { elbowPole, handPath, solveArm, type Vec3 } from "./armReach";
import { TOY_BODY, type Ellipsoid } from "./art/toyBody";
import {
  BODY_LANDMARKS,
  FOREARM_REACH,
  HAND_RADIUS,
  RAISED_RIGHT_SHOULDER,
  TOUCH_SPOTS,
  UPPER_ARM,
} from "./bodyScale";
import { GESTURE_KEYFRAMES, type BodySpot } from "./massScript";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const along = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const spots = Object.entries(BODY_LANDMARKS) as Array<[BodySpot, Vec3]>;

// 반지름 r인 구가 타원체를 graze보다 깊이 파고드는지. 타원체를 r - graze만큼 부풀려 가운데가 그 안이면 파고든 것
function sinksInto(point: Vec3, r: number, { center, radius }: Ellipsoid, graze: number): boolean {
  const grow = r - graze;
  return (
    ((point[0] - center[0]) / (radius[0] + grow)) ** 2 +
      ((point[1] - center[1]) / (radius[1] + grow)) ** 2 +
      ((point[2] - center[2]) / (radius[2] + grow)) ** 2 <
    1
  );
}

const GRAZE = 0.01;
// 위팔 시작 부분은 몸통 속 어깨 관절에서 나오므로 몸통을 빠져나올 때까지는 묻혀 있음. 그 길이의 상한
const SHOULDER_BURIED_MAX = 0.12;

// 어깨에서 팔꿈치 쪽으로 위팔 겉면이 몸통을 빠져나오는 비율
function buriedUntil(shoulder: Vec3, elbow: Vec3, radius: number): number {
  for (let t = 0; t <= 1; t += 0.005) {
    if (!sinksInto(along(shoulder, elbow, t), radius, TOY_BODY.torso, GRAZE)) return t;
  }
  return 1;
}
const BODIES: Array<[string, Ellipsoid]> = [
  ["head", TOY_BODY.head],
  ["torso", TOY_BODY.torso],
  ["hips", TOY_BODY.hips],
];

// 동작 중 손이 지나가는 모든 자리. 짚는 곳과 짚는 곳 사이도 포함
const passes: Array<[string, Vec3]> = Object.entries(GESTURE_KEYFRAMES).flatMap(([kind, frames]) =>
  frames.slice(1).flatMap((frame, i) => {
    const from = BODY_LANDMARKS[frames[i].spot];
    const to = BODY_LANDMARKS[frame.spot];
    return Array.from({ length: 11 }, (_, k): [string, Vec3] => [
      `${kind} ${frames[i].spot}>${frame.spot} ${k / 10}`,
      handPath(from, to, k / 10),
    ]);
  }),
);

describe("팔 뻗기", () => {
  it("모든 짚는 곳에 손이 정확히 닿음", () => {
    for (const [spot, target] of spots) {
      const { hand } = solveArm(RAISED_RIGHT_SHOULDER, target, elbowPole(target));
      expect(distance(hand, target), spot).toBeLessThan(0.001);
    }
  });

  it("위팔과 팔꿈치-손 길이는 늘 그대로", () => {
    for (const [spot, target] of spots) {
      const { elbow, hand } = solveArm(RAISED_RIGHT_SHOULDER, target, elbowPole(target));
      expect(distance(RAISED_RIGHT_SHOULDER, elbow), spot).toBeCloseTo(UPPER_ARM, 6);
      expect(distance(elbow, hand), spot).toBeCloseTo(FOREARM_REACH, 6);
    }
  });

  it("닿지 않는 곳은 그쪽으로 팔을 다 뻗은 데서 멈춤", () => {
    const far: Vec3 = [0, 3, 3];
    const { hand } = solveArm(RAISED_RIGHT_SHOULDER, far, elbowPole(far));
    expect(distance(RAISED_RIGHT_SHOULDER, hand)).toBeCloseTo(UPPER_ARM + FOREARM_REACH, 3);
  });

  it("이마까지 팔을 다 펴지 않고 굽혀서 닿음", () => {
    const reach = distance(RAISED_RIGHT_SHOULDER, BODY_LANDMARKS.FOREHEAD_UP);
    expect(reach).toBeLessThan((UPPER_ARM + FOREARM_REACH) * 0.95);
  });

  it("옮겨 가는 길은 양 끝에서 짚는 곳 그대로이고 그 사이는 몸 앞으로 휨", () => {
    const { FOREHEAD, CHEST } = BODY_LANDMARKS;
    expect(handPath(FOREHEAD, CHEST, 0)).toEqual(FOREHEAD);
    expect(distance(handPath(FOREHEAD, CHEST, 1), CHEST)).toBeLessThan(1e-9);
    expect(handPath(FOREHEAD, CHEST, 0.5)[2]).toBeGreaterThan(along(FOREHEAD, CHEST, 0.5)[2]);
  });

  it("팔꿈치 방향은 손 높이를 따라 이어서 바뀜", () => {
    for (let y = 0.3; y < 1.1; y += 0.01) {
      const a = elbowPole([0, y, 0.2]);
      const b = elbowPole([0, y + 0.01, 0.2]);
      expect(distance(a, b)).toBeLessThan(0.1);
    }
  });

  it("out을 넘기면 그 객체에 담고 새로 만들지 않음", () => {
    const out = { elbow: [0, 0, 0] as Vec3, hand: [0, 0, 0] as Vec3 };
    const pole: Vec3 = [0, 0, 0];
    const path: Vec3 = [0, 0, 0];
    const target = handPath(BODY_LANDMARKS.FOREHEAD, BODY_LANDMARKS.CHEST, 0.3, path);
    expect(target).toBe(path);
    expect(elbowPole(target, pole)).toBe(pole);
    expect(solveArm(RAISED_RIGHT_SHOULDER, target, pole, UPPER_ARM, FOREARM_REACH, out)).toBe(out);
    expect(distance(out.hand, target)).toBeLessThan(0.001);
  });

  it("짚는 곳 목록에는 손이 머무는 곳과 가슴 치기 준비 자리가 없음", () => {
    expect(TOUCH_SPOTS).not.toContain("REST");
    expect(TOUCH_SPOTS).not.toContain("CHEST_OUT");
    expect(TOUCH_SPOTS).toContain("FOREHEAD");
  });

  it("동작 내내 팔과 손이 머리·몸통·엉덩이를 뚫지 않음", () => {
    const { upperRadius, foreRadius, fore } = TOY_BODY.arm;
    for (const [label, target] of passes) {
      const { elbow, hand } = solveArm(RAISED_RIGHT_SHOULDER, target, elbowPole(target));
      const wrist = along(elbow, hand, fore / FOREARM_REACH);
      const buried = buriedUntil(RAISED_RIGHT_SHOULDER, elbow, upperRadius);
      expect(buried * UPPER_ARM, `${label} 위팔이 몸통 속에 묻힌 길이`).toBeLessThan(SHOULDER_BURIED_MAX);
      const samples: Array<[Vec3, number, string]> = [
        ...Array.from({ length: 12 }, (_, i): [Vec3, number, string] => [
          along(RAISED_RIGHT_SHOULDER, elbow, buried + (i / 11) * (1 - buried)),
          upperRadius,
          "upper",
        ]),
        ...Array.from({ length: 12 }, (_, i): [Vec3, number, string] => [along(elbow, wrist, i / 11), foreRadius, "fore"]),
        [hand, HAND_RADIUS, "hand"],
      ];
      for (const [point, radius, part] of samples) {
        for (const [name, body] of BODIES) {
          expect(sinksInto(point, radius, body, GRAZE), `${label} ${part} -> ${name}`).toBe(false);
        }
      }
    }
  });
});
