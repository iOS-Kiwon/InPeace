import { ARM_BEND_RADIUS, ARM_LENGTH, ARM_SEGMENTS, BODY_LANDMARKS, RAISED_RIGHT_SHOULDER, RIGHT_SHOULDER_JOINT } from "./bodyScale";
import type { BodySpot } from "./massScript";

export type Vec3 = [number, number, number];
export type Side = "R" | "L";

// 왼손은 합장 때만 오른손과 마주 오고 나머지 동안은 몸 옆에 내림
const leftSpot = (spot: BodySpot): BodySpot => (spot === "PRAY" ? "PRAY" : "REST");
const mirrorX = (out: Vec3, side: Side): Vec3 => {
  if (side === "L") out[0] = -out[0];
  return out;
};

// 쉬는 어깨(0)에서 든 어깨(1)까지 옮기는 정도. 손이 그 자리에 닿을 만큼 어깨가 가깝고, 팔이 머리·몸통을 뚫지 않는 값
function shrugOf(spot: BodySpot): number {
  if (spot.startsWith("FOREHEAD")) return 1;
  if (spot.startsWith("LIPS")) return 0.5;
  if (spot.startsWith("CHEST")) return 0.2;
  if (spot === "LEFT_SHOULDER") return 1;
  if (spot === "PRAY") return 0.45;
  return 0;
}

// 오른팔이 휘는 쪽. 얼굴을 짚을 때는 바깥, 몸통을 짚을 때는 아래·앞
const HEAD_POLE: Vec3 = [-1, 0, 0.6];
const CHEST_POLE: Vec3 = [-1, -0.6, 0.8];
const PRAY_POLE: Vec3 = [0.15, -1, 0.2];
const POLE_BLEND = { from: 0.62, to: 0.87 };
// 휘는 원호 반지름은 어깨-손 거리의 이 몫을 넘지 않음
const BEND_RADIUS_SHARE = 0.47;
// 짚는 곳 사이를 옮길 때 큰 머리와 둥근 몸을 스치지 않도록 앞으로 부풀려 지나감
const PATH_BULGE = 0.1;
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

function normalize(out: Vec3): Vec3 {
  const length = Math.hypot(out[0], out[1], out[2]) || 1;
  out[0] /= length;
  out[1] /= length;
  out[2] /= length;
  return out;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// 손 높이에 따라 휘는 쪽을 이어서 바꿔 동작 중 팔이 튀지 않음. 합장에 가까울수록(pray 0~1) 팔꿈치를 아래로 모음. 왼팔은 좌우를 뒤집음
export function elbowPole(hand: Vec3, out: Vec3 = [0, 0, 0], side: Side = "R", pray = 0): Vec3 {
  mixInto(out, CHEST_POLE, HEAD_POLE, smoothstep((hand[1] - POLE_BLEND.from) / (POLE_BLEND.to - POLE_BLEND.from)));
  mixInto(out, out, PRAY_POLE, Math.sqrt(pray));
  return mirrorX(out, side);
}

// 합장으로 가거나 내리는 중 합장 쪽에 가까운 정도. 0이면 합장과 상관없는 자세
export function prayWeight(from: BodySpot, to: BodySpot, blend: number): number {
  return (to === "PRAY" ? blend : 0) + (from === "PRAY" ? 1 - blend : 0);
}

// blend 0이면 from, 1이면 to. 그 사이는 몸 앞으로 휘어 감
function handPath(from: Vec3, to: Vec3, blend: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  mixInto(out, from, to, blend);
  out[2] += Math.sin(Math.PI * blend) * PATH_BULGE * Math.min(1, distance / BULGE_FULL_DISTANCE);
  return out;
}

// 손이 어깨에서 팔 길이보다 멀면 그쪽으로 다 뻗은 데까지
function clampReach(shoulder: Vec3, hand: Vec3): Vec3 {
  const x = hand[0] - shoulder[0];
  const y = hand[1] - shoulder[1];
  const z = hand[2] - shoulder[2];
  const distance = Math.hypot(x, y, z);
  if (distance <= ARM_LENGTH) return hand;
  const scale = ARM_LENGTH / distance;
  hand[0] = shoulder[0] + x * scale;
  hand[1] = shoulder[1] + y * scale;
  hand[2] = shoulder[2] + z * scale;
  return hand;
}

// 그 짚는 곳에 닿는 어깨 자리와 손 가운데. 왼팔은 오른팔 자리를 좌우로 뒤집음
export function aimArm(spot: BodySpot, shoulder: Vec3, hand: Vec3, side: Side = "R"): void {
  const own = side === "R" ? spot : leftSpot(spot);
  mixInto(shoulder, RIGHT_SHOULDER_JOINT, RAISED_RIGHT_SHOULDER, shrugOf(own));
  const target = BODY_LANDMARKS[own];
  hand[0] = target[0];
  hand[1] = target[1];
  hand[2] = target[2];
  clampReach(shoulder, hand);
  mirrorX(shoulder, side);
  mirrorX(hand, side);
}

const scratch = {
  fromShoulder: [0, 0, 0] as Vec3,
  toShoulder: [0, 0, 0] as Vec3,
  fromHand: [0, 0, 0] as Vec3,
  toHand: [0, 0, 0] as Vec3,
  u: [0, 0, 0] as Vec3,
  n: [0, 0, 0] as Vec3,
  e1: [0, 0, 0] as Vec3,
  e2: [0, 0, 0] as Vec3,
  elbow: [0, 0, 0] as Vec3,
  t1: [0, 0, 0] as Vec3,
  t2: [0, 0, 0] as Vec3,
  center: [0, 0, 0] as Vec3,
  r1: [0, 0, 0] as Vec3,
  w: [0, 0, 0] as Vec3,
};

// 짚는 곳 from에서 to로 옮기는 중(blend 0~1)의 어깨 자리와 손 가운데
// 어깨는 앞으로 옮길 때 먼저, 되돌릴 때 나중에 움직여 팔이 내려오는 동안 얼굴·가슴을 스치지 않음
// 매 프레임 사람마다 부르므로 넘긴 배열에 담고 새 객체를 만들지 않음
export function gestureArm(from: BodySpot, to: BodySpot, blend: number, shoulder: Vec3, hand: Vec3, side: Side = "R"): void {
  const { fromShoulder, toShoulder, fromHand, toHand } = scratch;
  aimArm(from, fromShoulder, fromHand, side);
  aimArm(to, toShoulder, toHand, side);
  const back = toShoulder[2] < fromShoulder[2];
  mixInto(shoulder, fromShoulder, toShoulder, back ? blend * blend : 1 - (1 - blend) * (1 - blend));
  if (from === "PRAY" || to === "PRAY") swingPath(shoulder, fromShoulder, fromHand, toShoulder, toHand, blend, hand);
  else handPath(fromHand, toHand, blend, hand);
  clampReach(shoulder, hand);
}

// 어깨에서 손으로 가는 방향을 돌리며 거리는 서서히 바꿈. 팔이 거의 곧은 채 앞으로 돌아와 끝에서만 휘므로 팔꿈치가 옆으로 벌어지지 않음
function swingPath(shoulder: Vec3, fromShoulder: Vec3, fromHand: Vec3, toShoulder: Vec3, toHand: Vec3, blend: number, out: Vec3): Vec3 {
  const { e1, e2 } = scratch;
  for (let i = 0; i < 3; i++) {
    e1[i] = fromHand[i] - fromShoulder[i];
    e2[i] = toHand[i] - toShoulder[i];
  }
  const fromLength = Math.hypot(e1[0], e1[1], e1[2]);
  const toLength = Math.hypot(e2[0], e2[1], e2[2]);
  normalize(e1);
  normalize(e2);
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(e1, e2))));
  const sin = Math.sin(angle);
  const a = sin < 1e-6 ? 1 - blend : Math.sin((1 - blend) * angle) / sin;
  const b = sin < 1e-6 ? blend : Math.sin(blend * angle) / sin;
  // 팔을 펼 때는 일찍, 접을 때는 늦게 길이를 바꿔 옮기는 동안 거의 곧은 팔
  const stretch = toLength > fromLength ? 1 - (1 - blend) ** 3 : blend ** 3;
  const length = fromLength + (toLength - fromLength) * stretch;
  for (let i = 0; i < 3; i++) out[i] = shoulder[i] + (e1[i] * a + e2[i] * b) * length;
  return out;
}

// 팔 길이를 지키며 어깨에서 손까지 잇는 관의 가운데 선. 손이 팔 길이보다 가까우면 pole 쪽으로 둥글게 휨
// 두 곧은 마디 사이를 반지름 ARM_BEND_RADIUS 이하 원호로 이어 꺾인 데가 없음. points에 ARM_SEGMENTS + 1개 점을 같은 간격으로 담음
export function bendArm(shoulder: Vec3, hand: Vec3, pole: Vec3, points: Vec3[]): void {
  const { u, n, e1, e2, elbow, t1, t2, center, r1, w } = scratch;
  u[0] = hand[0] - shoulder[0];
  u[1] = hand[1] - shoulder[1];
  u[2] = hand[2] - shoulder[2];
  const distance = Math.hypot(u[0], u[1], u[2]);
  normalize(u);
  const step = ARM_LENGTH / ARM_SEGMENTS;
  if (distance >= ARM_LENGTH - 1e-6) {
    for (let k = 0; k <= ARM_SEGMENTS; k++) {
      for (let i = 0; i < 3; i++) points[k][i] = shoulder[i] + u[i] * step * k;
    }
    return;
  }

  // 휘는 쪽은 pole에서 어깨-손 방향 성분을 뺀 것
  const along = dot(pole, u);
  n[0] = pole[0] - u[0] * along;
  n[1] = pole[1] - u[1] * along;
  n[2] = pole[2] - u[2] * along;
  if (Math.hypot(n[0], n[1], n[2]) < 1e-6) [n[0], n[1], n[2]] = Math.abs(u[1]) < 0.9 ? [0, -1, 0] : [1, 0, 0];
  normalize(n);
  // 원호 지름이 어깨-손 거리보다 작아야 두 마디가 남아 어느 거리에서도 팔 길이를 맞출 수 있음
  const radius = Math.min(ARM_BEND_RADIUS, distance * BEND_RADIUS_SHARE);
  const pathOf = (phi: number) => distance / Math.sin(phi / 2) - (2 * radius) / Math.tan(phi / 2) + radius * (Math.PI - phi);
  let low = 2 * Math.acos(Math.min(1, distance / (2 * radius))) + 1e-6;
  let high = Math.PI;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (pathOf(middle) > ARM_LENGTH) low = middle;
    else high = middle;
  }
  const phi = (low + high) / 2;
  const leg = distance / (2 * Math.sin(phi / 2));
  const cut = radius / Math.tan(phi / 2);
  const rise = Math.sqrt(Math.max(0, leg * leg - (distance * distance) / 4));
  for (let i = 0; i < 3; i++) elbow[i] = (shoulder[i] + hand[i]) / 2 + n[i] * rise;
  for (let i = 0; i < 3; i++) {
    e1[i] = shoulder[i] - elbow[i];
    e2[i] = hand[i] - elbow[i];
  }
  normalize(e1);
  normalize(e2);
  const toCenter = radius / Math.sin(phi / 2);
  for (let i = 0; i < 3; i++) {
    t1[i] = elbow[i] + e1[i] * cut;
    t2[i] = elbow[i] + e2[i] * cut;
    w[i] = e1[i] + e2[i];
  }
  normalize(w);
  for (let i = 0; i < 3; i++) {
    center[i] = elbow[i] + w[i] * toCenter;
    r1[i] = (t1[i] - center[i]) / radius;
    w[i] = -e1[i];
  }
  // 원호는 t1에서 r1 방향으로 시작해 어깨에서 멀어지는 쪽(-e1)으로 돎
  const arc = Math.PI - phi;
  const straight = leg - cut;
  for (let k = 0; k <= ARM_SEGMENTS; k++) {
    const s = step * k;
    const point = points[k];
    if (s <= straight) {
      for (let i = 0; i < 3; i++) point[i] = shoulder[i] - e1[i] * s;
    } else if (s <= straight + radius * arc) {
      const angle = (s - straight) / radius;
      for (let i = 0; i < 3; i++) point[i] = center[i] + radius * (r1[i] * Math.cos(angle) + w[i] * Math.sin(angle));
    } else {
      const rest = Math.min(straight, s - straight - radius * arc);
      for (let i = 0; i < 3; i++) point[i] = t2[i] + e2[i] * rest;
    }
  }
}
