import type { BodySpot } from "./massScript";

// Kenney Mini Characters 원본 치수(m). 머리 폭은 머리카락을 뺀 얼굴 기준
const KENNEY_HEIGHT = 0.671;
const KENNEY_HEAD_BOTTOM = 0.343;
const KENNEY_HEAD_WIDTH = 0.454;
const KENNEY_HIP = 0.176;
const KENNEY_EYE = 0.49;

export const CHARACTER_HEIGHT = 1.2;
export const CHARACTER_SCALE = CHARACTER_HEIGHT / KENNEY_HEIGHT;
export const HEAD_WIDTH = KENNEY_HEAD_WIDTH * CHARACTER_SCALE;
export const HEAD_HEIGHT = (KENNEY_HEIGHT - KENNEY_HEAD_BOTTOM) * CHARACTER_SCALE;
export const BODY_RADIUS = 0.35;

const HIP_HEIGHT = KENNEY_HIP * CHARACTER_SCALE;
export const SEAT_SURFACE_HEIGHT = 0.15;
// 앉으면 엉덩이가 선 자세의 엉덩이 높이에서 앉는 면 높이로 옮겨감
const SIT_SHIFT = SEAT_SURFACE_HEIGHT - HIP_HEIGHT;

export const STANDING_EYE_HEIGHT = KENNEY_EYE * CHARACTER_SCALE;
export const SEATED_EYE_HEIGHT = STANDING_EYE_HEIGHT + SIT_SHIFT;

// sit은 0(섬)에서 1(다 앉음)까지
export function seatedHeadTop(sit: number): number {
  return CHARACTER_HEIGHT + SIT_SHIFT * sit;
}

// 선 자세의 발 가운데 기준 좌표. 앞쪽이 +z이고 캐릭터의 오른쪽은 -x
const CENTER = {
  FOREHEAD: [0, 1.0, 0.32],
  LIPS: [0, 0.74, 0.32],
  CHEST: [-0.02, 0.44, 0.21],
} as const;
const STROKE = 0.05;
const near = ([x, y, z]: readonly number[], dx: number, dy: number): [number, number, number] => [
  x + dx,
  y + dy,
  z + 0.01,
];
export const BODY_LANDMARKS: Record<BodySpot, [number, number, number]> = {
  REST: [-0.36, 0.15, 0.03],
  FOREHEAD: [...CENTER.FOREHEAD],
  LIPS: [...CENTER.LIPS],
  CHEST: [...CENTER.CHEST],
  CHEST_OUT: [-0.05, 0.5, 0.42],
  LEFT_SHOULDER: [0.2, 0.52, 0.17],
  RIGHT_SHOULDER: [-0.18, 0.52, 0.17],
  ...(Object.fromEntries(
    (["FOREHEAD", "LIPS", "CHEST"] as const).flatMap((part) => [
      [`${part}_UP`, near(CENTER[part], 0, STROKE)],
      [`${part}_DOWN`, near(CENTER[part], 0, -STROKE)],
      [`${part}_LEFT`, near(CENTER[part], STROKE, 0)],
      [`${part}_RIGHT`, near(CENTER[part], -STROKE, 0)],
    ]),
  ) as Record<`${keyof typeof CENTER}_${"UP" | "DOWN" | "LEFT" | "RIGHT"}`, [number, number, number]>),
};
