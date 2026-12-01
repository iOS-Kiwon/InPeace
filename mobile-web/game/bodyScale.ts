import { HAIR, HAIR_STYLES, TOY_BODY, type Ellipsoid, type Triple } from "./art/toyBody";
import type { BodySpot } from "./massScript";

type Vec3 = Triple;

const { head, hips, torso, arm, hand, face } = TOY_BODY;

export const CHARACTER_HEIGHT = 1.2;
// 머리카락 꼭대기. 올림머리도 이보다 낮음
export const HEAD_TOP = Math.max(
  ...HAIR_STYLES.map((style) => {
    const bun = HAIR.styles[style].bun;
    return Math.max(head.center[1] + head.radius[1] + HAIR.thickness, bun ? bun.at[1] + bun.radius : 0);
  }),
);
export const HEAD_HEIGHT = HEAD_TOP - (head.center[1] - head.radius[1]);
// 머리 모양 중 가장 넓은 것
export const HEAD_WIDTH =
  2 * (head.radius[0] + HAIR.thickness + Math.max(...HAIR_STYLES.map((style) => HAIR.styles[style].puff)));
export const BODY_RADIUS = 0.35;

export const SEAT_SURFACE_HEIGHT = 0.15;
// 앉으면 엉덩이 아래가 앉는 면에 닿도록 몸 전체가 내려감
export const SIT_SHIFT = SEAT_SURFACE_HEIGHT - (hips.center[1] - hips.radius[1]);

export const STANDING_EYE_HEIGHT = face.eye.y;
export const SEATED_EYE_HEIGHT = STANDING_EYE_HEIGHT + SIT_SHIFT;

// sit은 0(섬)에서 1(다 앉음)까지. 머리카락 꼭대기 기준
export function seatedHeadTop(sit: number): number {
  return HEAD_TOP + SIT_SHIFT * sit;
}

export const RIGHT_SHOULDER_JOINT: Vec3 = [-arm.shoulder[0], arm.shoulder[1], arm.shoulder[2]];
export const RAISED_RIGHT_SHOULDER: Vec3 = [-arm.raisedShoulder[0], arm.raisedShoulder[1], arm.raisedShoulder[2]];
export const ARM_LENGTH = arm.length;
export const ARM_BEND_RADIUS = arm.bendRadius;
export const ARM_SEGMENTS = arm.segments;
export const HAND_RADIUS = hand.radius;
// 타원체 앞쪽(+z) 겉면에서 (x, y)의 점과 바깥 방향
export function frontSurface({ center, radius }: Ellipsoid, x: number, y: number): { point: Vec3; normal: Vec3 } {
  const u = (x - center[0]) / radius[0];
  const v = (y - center[1]) / radius[1];
  const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  const normal: Vec3 = [u / radius[0], v / radius[1], w / radius[2]];
  const length = Math.hypot(...normal);
  return {
    point: [x, y, center[2] + w * radius[2]],
    normal: [normal[0] / length, normal[1] / length, normal[2] / length],
  };
}

// 몸통에 덧입는 장백의·영대·조끼 두께까지. 몸통을 짚는 손은 이만큼 더 떠서 옷 위에 얹힘
export const CLOTH_THICKNESS = 0.012;

// 손 가운데가 놓일 곳. 손 공이 그 점에서 겉면(옷이면 옷 겉면)에 닿음
function touching(body: Ellipsoid, x: number, y: number): Vec3 {
  const { point, normal } = frontSurface(body, x, y);
  const lift = HAND_RADIUS + (body === torso ? CLOTH_THICKNESS : 0);
  return [point[0] + normal[0] * lift, point[1] + normal[1] * lift, point[2] + normal[2] * lift];
}

const CENTER = {
  FOREHEAD: { body: head, at: [-0.04, 0.99] },
  LIPS: { body: head, at: [0, face.mouth.y] },
  CHEST: { body: torso, at: [0, 0.55] },
} as const;
// 작은 십자 획. 이마는 눈 위에서 앞머리 아래까지가 좁아 세로 획을 짧게 함
const STROKE: Record<keyof typeof CENTER, { across: number; down: number }> = {
  FOREHEAD: { across: 0.035, down: 0.015 },
  LIPS: { across: 0.04, down: 0.012 },
  CHEST: { across: 0.05, down: 0.035 },
};
const SHOULDER = { x: 0.13, y: 0.615 };

const strokes = Object.fromEntries(
  (Object.keys(CENTER) as Array<keyof typeof CENTER>).flatMap((part) => {
    const { body, at } = CENTER[part];
    const { across, down } = STROKE[part];
    return [
      [part, touching(body, at[0], at[1])],
      [`${part}_UP`, touching(body, at[0], at[1] + down)],
      [`${part}_DOWN`, touching(body, at[0], at[1] - down)],
      [`${part}_LEFT`, touching(body, at[0] + across, at[1])],
      [`${part}_RIGHT`, touching(body, at[0] - across, at[1])],
    ];
  }),
) as Record<Exclude<BodySpot, "REST" | "CHEST_OUT" | "LEFT_SHOULDER" | "RIGHT_SHOULDER" | "PRAY">, Vec3>;

// 합장. 두 손 공이 가슴 가운데 앞에서 맞닿고(오른손 기준, 왼손은 x를 뒤집음), 가슴 옷 겉면에서 PRAY.ahead만큼 떨어짐
export const PRAY = { y: 0.63, gap: 0.002, ahead: 0.09 };
const prayHand = (): Vec3 => {
  const x = -(HAND_RADIUS + PRAY.gap / 2);
  const { point } = frontSurface(torso, x, PRAY.y);
  return [x, PRAY.y, point[2] + CLOTH_THICKNESS + HAND_RADIUS + PRAY.ahead];
};

// 선 자세의 발 가운데 기준 손 가운데 좌표
export const BODY_LANDMARKS: Record<BodySpot, Vec3> = {
  // 몸 옆으로 곧게 내린 팔 끝
  REST: [
    RIGHT_SHOULDER_JOINT[0] - arm.length * Math.sin(arm.spread),
    RIGHT_SHOULDER_JOINT[1] - arm.length * Math.cos(arm.spread),
    RIGHT_SHOULDER_JOINT[2],
  ],
  CHEST_OUT: [-0.05, 0.58, 0.36],
  LEFT_SHOULDER: touching(torso, SHOULDER.x, SHOULDER.y),
  RIGHT_SHOULDER: touching(torso, -SHOULDER.x, SHOULDER.y),
  PRAY: prayHand(),
  ...strokes,
};

// 손이 몸에 닿는 곳. 손이 머무는 곳, 가슴 치기 준비 자리, 합장은 뺌
export const TOUCH_SPOTS = (Object.keys(BODY_LANDMARKS) as BodySpot[]).filter(
  (spot) => spot !== "REST" && spot !== "CHEST_OUT" && spot !== "PRAY",
);
