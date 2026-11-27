import { CHARACTER_HEIGHT } from "./bodyScale";

// 3인칭 따라가기 카메라의 자리. 화면 코드의 카메라와 이 계산이 같은 값을 씀
export const FOLLOW_HEIGHT = 12;
export const FOLLOW_BACK = 10;
export const FOLLOW_LOOK_AHEAD = 3.5;
export const FOLLOW_LOOK_HEIGHT = 1;
export const FOLLOW_FOV_DEGREES = 58;

const EDGE_MARGIN = 0.8;

export type FollowRange = { minX: number; maxX: number };

// 머리가 발보다 카메라에 가까워 화면 폭이 좁으므로 머리 깊이 기준
export function followHalfWidth(aspect: number): number {
  const fy = FOLLOW_LOOK_HEIGHT - FOLLOW_HEIGHT;
  const fz = -(FOLLOW_BACK + FOLLOW_LOOK_AHEAD);
  const length = Math.hypot(fy, fz);
  const depth = ((CHARACTER_HEIGHT - FOLLOW_HEIGHT) * fy + -FOLLOW_BACK * fz) / length;
  return depth * Math.tan((FOLLOW_FOV_DEGREES * Math.PI) / 360) * aspect;
}

// 범위 쪽으로 당기되 캐릭터가 화면 가장자리에서 여유를 두고 안쪽에 남게 묶음
export function followCameraX(x: number, range: FollowRange, aspect: number): number {
  const slack = Math.max(0, followHalfWidth(aspect) - EDGE_MARGIN);
  const wanted = Math.min(range.maxX, Math.max(range.minX, x));
  return Math.min(x + slack, Math.max(x - slack, wanted));
}
