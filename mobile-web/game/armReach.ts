import { FOREARM_REACH, UPPER_ARM } from "./bodyScale";

export type Vec3 = [number, number, number];
export type ArmPose = { elbow: Vec3; hand: Vec3 };

// 오른팔 팔꿈치가 굽는 쪽. 얼굴을 짚을 때는 바깥·아래, 몸통을 짚을 때는 바깥·앞
const HEAD_POLE: Vec3 = [-1, 0, 0.3];
const CHEST_POLE: Vec3 = [-0.3, -1, 1];
const POLE_BLEND = { from: 0.62, to: 0.87 };
// 짚는 곳 사이를 옮길 때 큰 머리와 둥근 몸을 스치지 않도록 앞으로 부풀려 지나감
const PATH_BULGE = 0.08;
const BULGE_FULL_DISTANCE = 0.15;

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function mixInto(out: Vec3, a: Vec3, b: Vec3, t: number): Vec3 {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

// 손 높이에 따라 팔꿈치 방향을 이어서 바꿔 동작 중 팔꿈치가 튀지 않음
export function elbowPole(hand: Vec3, out: Vec3 = [0, 0, 0]): Vec3 {
  return mixInto(out, CHEST_POLE, HEAD_POLE, smoothstep((hand[1] - POLE_BLEND.from) / (POLE_BLEND.to - POLE_BLEND.from)));
}

// blend 0이면 from, 1이면 to. 그 사이는 몸 앞으로 휘어 감
export function handPath(from: Vec3, to: Vec3, blend: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  mixInto(out, from, to, blend);
  out[2] += Math.sin(Math.PI * blend) * PATH_BULGE * Math.min(1, distance / BULGE_FULL_DISTANCE);
  return out;
}

// hand는 손 가운데. 팔꿈치는 어깨-손 선에서 pole 쪽으로 굽힘. 닿지 않으면 그 방향으로 닿는 데까지만 뻗음
// 매 프레임 사람마다 부르므로 out에 담아 새 객체를 만들지 않음
export function solveArm(
  shoulder: Vec3,
  target: Vec3,
  pole: Vec3,
  upper = UPPER_ARM,
  fore = FOREARM_REACH,
  out: ArmPose = { elbow: [0, 0, 0], hand: [0, 0, 0] },
): ArmPose {
  let dx = target[0] - shoulder[0];
  let dy = target[1] - shoulder[1];
  let dz = target[2] - shoulder[2];
  const length = Math.hypot(dx, dy, dz);
  if (length > 1e-9) {
    dx /= length;
    dy /= length;
    dz /= length;
  } else {
    const poleLength = Math.hypot(pole[0], pole[1], pole[2]);
    dx = pole[0] / poleLength;
    dy = pole[1] / poleLength;
    dz = pole[2] / poleLength;
  }
  const reach = Math.min(upper + fore - 1e-6, Math.max(Math.abs(upper - fore) + 1e-6, length));
  out.hand[0] = shoulder[0] + dx * reach;
  out.hand[1] = shoulder[1] + dy * reach;
  out.hand[2] = shoulder[2] + dz * reach;

  const cosine = (upper * upper + reach * reach - fore * fore) / (2 * upper * reach);
  const angle = Math.acos(Math.min(1, Math.max(-1, cosine)));
  // pole에서 어깨-손 방향 성분을 뺀 쪽으로 굽힘
  let along = pole[0] * dx + pole[1] * dy + pole[2] * dz;
  let sx = pole[0] - dx * along;
  let sy = pole[1] - dy * along;
  let sz = pole[2] - dz * along;
  if (Math.hypot(sx, sy, sz) < 1e-9) {
    [sx, sy, sz] = Math.abs(dy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    along = sx * dx + sy * dy + sz * dz;
    sx -= dx * along;
    sy -= dy * along;
    sz -= dz * along;
  }
  const sideLength = Math.hypot(sx, sy, sz);
  const forward = upper * Math.cos(angle);
  const outward = (upper * Math.sin(angle)) / sideLength;
  out.elbow[0] = shoulder[0] + dx * forward + sx * outward;
  out.elbow[1] = shoulder[1] + dy * forward + sy * outward;
  out.elbow[2] = shoulder[2] + dz * forward + sz * outward;
  return out;
}
