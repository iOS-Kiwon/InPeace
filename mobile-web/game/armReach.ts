import { ARM_LENGTH, BODY_LANDMARKS, RAISED_RIGHT_SHOULDER, RIGHT_SHOULDER_JOINT } from "./bodyScale";
import type { BodySpot } from "./massScript";

export type Vec3 = [number, number, number];

// 쉬는 어깨(0)에서 든 어깨(1)까지 옮기는 정도. 곧은 팔이 그 자리 앞에 가깝게 오면서 머리·몸통을 뚫지 않는 값
function shrugOf(spot: BodySpot): number {
  if (spot.startsWith("FOREHEAD") || spot === "LEFT_SHOULDER") return 1;
  if (spot.startsWith("CHEST")) return 0.5;
  if (spot.startsWith("LIPS")) return 0.35;
  if (spot === "RIGHT_SHOULDER") return 0.2;
  return 0;
}

function mixInto(out: Vec3, a: Vec3, b: Vec3, t: number): Vec3 {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

// 곧은 팔 끝(손 가운데). 어깨에서 늘 length만큼 떨어지므로 목표가 그보다 가까우면 목표 바로 앞(+z)으로 밀어 냄
export function reachHand(shoulder: Vec3, target: Vec3, length = ARM_LENGTH, out: Vec3 = [0, 0, 0]): Vec3 {
  const dx = target[0] - shoulder[0];
  const dy = target[1] - shoulder[1];
  const dz = target[2] - shoulder[2];
  const gap = dx * dx + dy * dy + dz * dz - length * length;
  if (gap > 0) {
    const scale = length / Math.sqrt(dx * dx + dy * dy + dz * dz);
    out[0] = shoulder[0] + dx * scale;
    out[1] = shoulder[1] + dy * scale;
    out[2] = shoulder[2] + dz * scale;
    return out;
  }
  out[0] = target[0];
  out[1] = target[1];
  out[2] = target[2] - dz + Math.sqrt(dz * dz - gap);
  return out;
}

// 그 짚는 곳을 향한 오른쪽 어깨 자리와 팔 방향(단위 벡터)
export function aimArm(spot: BodySpot, shoulder: Vec3, direction: Vec3): void {
  mixInto(shoulder, RIGHT_SHOULDER_JOINT, RAISED_RIGHT_SHOULDER, shrugOf(spot));
  reachHand(shoulder, BODY_LANDMARKS[spot], ARM_LENGTH, direction);
  const x = direction[0] - shoulder[0];
  const y = direction[1] - shoulder[1];
  const z = direction[2] - shoulder[2];
  const length = Math.hypot(x, y, z);
  direction[0] = x / length;
  direction[1] = y / length;
  direction[2] = z / length;
}

const azimuthOf = (v: Vec3) => Math.atan2(v[0], v[2]);
const elevationOf = (v: Vec3) => Math.asin(Math.min(1, Math.max(-1, v[1])));

// 어깨를 축으로 팔을 돌림. 손이 내려갈 때는 옆으로 먼저 벌린 뒤 내리고, 올라갈 때는 먼저 들고 안으로 모아 둥근 배를 스치지 않음
export function swingArm(from: Vec3, to: Vec3, t: number, out: Vec3 = [0, 0, 0]): Vec3 {
  let turn = azimuthOf(to) - azimuthOf(from);
  if (turn > Math.PI) turn -= Math.PI * 2;
  if (turn < -Math.PI) turn += Math.PI * 2;
  const early = 1 - (1 - t) * (1 - t);
  const late = t * t;
  const down = elevationOf(to) < elevationOf(from);
  const azimuth = azimuthOf(from) + turn * (down ? early : late);
  const elevation = elevationOf(from) + (elevationOf(to) - elevationOf(from)) * (down ? late : early);
  out[0] = Math.cos(elevation) * Math.sin(azimuth);
  out[1] = Math.sin(elevation);
  out[2] = Math.cos(elevation) * Math.cos(azimuth);
  return out;
}

const scratch = {
  fromShoulder: [0, 0, 0] as Vec3,
  toShoulder: [0, 0, 0] as Vec3,
  fromDirection: [0, 0, 0] as Vec3,
  toDirection: [0, 0, 0] as Vec3,
};

// 짚는 곳 from에서 to로 옮기는 중(blend 0~1)의 오른쪽 어깨 자리와 팔 방향
// 어깨는 앞으로 옮길 때 먼저, 되돌릴 때 나중에 움직여 팔이 내려오는 동안 얼굴·가슴을 스치지 않음
// 매 프레임 사람마다 부르므로 넘긴 배열에 담고 새 객체를 만들지 않음
export function gestureArm(from: BodySpot, to: BodySpot, blend: number, shoulder: Vec3, direction: Vec3): void {
  const { fromShoulder, toShoulder, fromDirection, toDirection } = scratch;
  aimArm(from, fromShoulder, fromDirection);
  aimArm(to, toShoulder, toDirection);
  const back = toShoulder[2] < fromShoulder[2];
  mixInto(shoulder, fromShoulder, toShoulder, back ? blend * blend : 1 - (1 - blend) * (1 - blend));
  swingArm(fromDirection, toDirection, blend, direction);
}
