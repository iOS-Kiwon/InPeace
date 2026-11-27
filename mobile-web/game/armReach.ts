import { FOREARM, HAND_LENGTH, UPPER_ARM } from "./bodyScale";

export type Vec3 = [number, number, number];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const added = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: Vec3): Vec3 => scaled(a, 1 / Math.hypot(...a));

// hand는 손끝. 팔꿈치는 어깨-손끝 선에서 pole 쪽으로 굽힘. 닿지 않으면 그 방향으로 닿는 데까지만 뻗음
export function solveArm(
  shoulder: Vec3,
  target: Vec3,
  pole: Vec3,
  upper = UPPER_ARM,
  fore = FOREARM + HAND_LENGTH,
): { elbow: Vec3; hand: Vec3 } {
  const toward = added(target, scaled(shoulder, -1));
  const length = Math.hypot(...toward);
  const direction = length > 1e-9 ? scaled(toward, 1 / length) : unit(pole);
  const reach = Math.min(upper + fore - 1e-6, Math.max(Math.abs(upper - fore) + 1e-6, length));
  const hand = added(shoulder, scaled(direction, reach));

  const cosine = (upper * upper + reach * reach - fore * fore) / (2 * upper * reach);
  const angle = Math.acos(Math.min(1, Math.max(-1, cosine)));
  let side = added(pole, scaled(direction, -dot(pole, direction)));
  if (Math.hypot(...side) < 1e-9) side = Math.abs(direction[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  side = unit(added(side, scaled(direction, -dot(side, direction))));
  const elbow = added(
    shoulder,
    added(scaled(direction, upper * Math.cos(angle)), scaled(side, upper * Math.sin(angle))),
  );
  return { elbow, hand };
}
