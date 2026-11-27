import { CHARACTER_HEAD } from "./art/modelManifest";
import type { BodySpot } from "./massScript";

type Vec3 = [number, number, number];

// Kenney Mini Characters 원본 치수(Kenney 단위). 키와 머리 아래는 male-a 기준
const KENNEY_HEIGHT = 0.671;
const KENNEY_HEAD_BOTTOM = 0.343;
const KENNEY_HIP = 0.176;
const KENNEY_EYE = 0.49;
const KENNEY_RIGHT_SHOULDER: Vec3 = [-0.0999, 0.28775, -0.01725];
// sit 동작은 바닥에 앉는 자세라 몸 전체를 이만큼 내림
const KENNEY_SIT_DROP = 0.15;

export const CHARACTER_HEIGHT = 1.2;
export const CHARACTER_SCALE = CHARACTER_HEIGHT / KENNEY_HEIGHT;
export const HEAD_HEIGHT = (KENNEY_HEIGHT - KENNEY_HEAD_BOTTOM) * CHARACTER_SCALE;
// 쓰는 캐릭터 중 가장 넓은 머리와 가장 높은 머리카락 꼭대기
export const HEAD_WIDTH =
  Math.max(...Object.values(CHARACTER_HEAD).map((head) => head.halfWidth)) * 2 * CHARACTER_SCALE;
export const HEAD_TOP = Math.max(...Object.values(CHARACTER_HEAD).map((head) => head.top)) * CHARACTER_SCALE;
export const BODY_RADIUS = 0.35;

const HIP_HEIGHT = KENNEY_HIP * CHARACTER_SCALE;
export const SEAT_SURFACE_HEIGHT = 0.15;
// 앉으면 몸통 아래(엉덩이)가 선 자세의 높이에서 앉는 면 높이로 옮겨감
export const SIT_SHIFT = SEAT_SURFACE_HEIGHT - HIP_HEIGHT;
// sit 동작을 다 섞었을 때 몸을 다시 들어 올리는 높이
export const SIT_LIFT = SIT_SHIFT + KENNEY_SIT_DROP * CHARACTER_SCALE;

export const STANDING_EYE_HEIGHT = KENNEY_EYE * CHARACTER_SCALE;
export const SEATED_EYE_HEIGHT = STANDING_EYE_HEIGHT + SIT_SHIFT;

// sit은 0(섬)에서 1(다 앉음)까지. 얼굴 꼭대기 기준
export function seatedHeadTop(sit: number): number {
  return CHARACTER_HEIGHT + SIT_SHIFT * sit;
}

export const RIGHT_SHOULDER_JOINT: Vec3 = [
  KENNEY_RIGHT_SHOULDER[0] * CHARACTER_SCALE,
  KENNEY_RIGHT_SHOULDER[1] * CHARACTER_SCALE,
  KENNEY_RIGHT_SHOULDER[2] * CHARACTER_SCALE,
];
// 위팔은 어깨에서 Kenney 손 덩어리 가운데까지. 그 너머의 아래팔(팔꿈치에서 손목까지)과 손을 코드로 덧붙임
export const UPPER_ARM = 0.48;
export const FOREARM = 0.4;
export const FOREARM_RADIUS = 0.06;
export const WRIST_RADIUS = 0.045;
// 손목에서 손끝까지. 짚는 곳에 닿는 것은 손끝
export const HAND_LENGTH = 0.13;
// 팔꿈치가 굽는 쪽. 바깥·앞으로 굽혀야 아래팔이 큰 머리를 피해 얼굴 앞으로 올라감
export const ELBOW_POLE: Vec3 = [-0.3, 0.1, 1];
export const HAND_HALF_DEPTH = 0.04;
const FINGERTIP_HALF_SIZE = 0.012;

// 선 자세의 발 가운데 기준 좌표. 앞쪽이 +z이고 캐릭터의 오른쪽은 -x
// 이마 높이는 모델마다 다르므로 touchLandmarks가 바꿈. 가슴은 허리띠 위로 둠
const CENTER = {
  FOREHEAD: [0, 0.95, 0.335],
  LIPS: [0, 0.74, 0.32],
  CHEST: [-0.02, 0.47, 0.18],
} as const;
// 이마는 눈썹 위에서 앞머리 아래 끝까지가 좁으므로 세로 획을 짧게 함
const STROKE: Record<keyof typeof CENTER, { across: number; down: number }> = {
  FOREHEAD: { across: 0.04, down: 0.02 },
  LIPS: { across: 0.05, down: 0.05 },
  CHEST: { across: 0.05, down: 0.05 },
};
const near = ([x, y, z]: readonly number[], dx: number, dy: number): Vec3 => [x + dx, y + dy, z];
export const BODY_LANDMARKS: Record<BodySpot, Vec3> = {
  REST: [-0.14, 0.46, 0.3],
  FOREHEAD: [...CENTER.FOREHEAD],
  LIPS: [...CENTER.LIPS],
  CHEST: [...CENTER.CHEST],
  CHEST_OUT: [-0.05, 0.5, 0.42],
  LEFT_SHOULDER: [0.19, 0.56, 0.18],
  RIGHT_SHOULDER: [-0.19, 0.56, 0.18],
  ...(Object.fromEntries(
    (["FOREHEAD", "LIPS", "CHEST"] as const).flatMap((part) => [
      [`${part}_UP`, near(CENTER[part], 0, STROKE[part].down)],
      [`${part}_DOWN`, near(CENTER[part], 0, -STROKE[part].down)],
      [`${part}_LEFT`, near(CENTER[part], STROKE[part].across, 0)],
      [`${part}_RIGHT`, near(CENTER[part], -STROKE[part].across, 0)],
    ]),
  ) as Record<`${keyof typeof CENTER}_${"UP" | "DOWN" | "LEFT" | "RIGHT"}`, Vec3>),
};

// 손이 몸에 닿는 곳. 손이 머무는 곳과 가슴 치기 준비 자리는 뺌
export const TOUCH_SPOTS = (Object.keys(BODY_LANDMARKS) as BodySpot[]).filter(
  (spot) => spot !== "REST" && spot !== "CHEST_OUT",
);

// frontAt은 선 자세에서 앞에서 본 (x, y)의 몸 겉면 z. 손끝 넓이 안의 가장 튀어나온 면에 손끝이 닿게 함
// foreheadY는 그 모델의 이마 가운데 높이. 눈썹 위 피부와 앞머리 아래 끝 사이
export function touchLandmarks(
  frontAt: (x: number, y: number) => number | null,
  foreheadY: number = CENTER.FOREHEAD[1],
): Record<BodySpot, Vec3> {
  const result = { ...BODY_LANDMARKS };
  const lift = foreheadY - CENTER.FOREHEAD[1];
  for (const spot of TOUCH_SPOTS) {
    const [x, baseY, z] = BODY_LANDMARKS[spot];
    const y = spot.startsWith("FOREHEAD") ? baseY + lift : baseY;
    const fronts = [
      [0, 0],
      [FINGERTIP_HALF_SIZE, 0],
      [-FINGERTIP_HALF_SIZE, 0],
      [0, FINGERTIP_HALF_SIZE],
      [0, -FINGERTIP_HALF_SIZE],
    ]
      .map(([dx, dy]) => frontAt(x + dx, y + dy))
      .filter((front): front is number => front !== null);
    result[spot] = [x, y, fronts.length > 0 ? Math.max(...fronts) + HAND_HALF_DEPTH : z];
  }
  return result;
}
