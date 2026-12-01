import { Group, Quaternion, Vector3, type Bone } from "three";
import type { Look } from "@/game/art/looks";
import { TOY_BODY } from "@/game/art/toyBody";
import { bendArm, elbowPole, gestureArm, prayWeight, type Side, type Vec3 } from "@/game/armReach";
import { ARM_LENGTH, ARM_SEGMENTS, BODY_LANDMARKS, RIGHT_SHOULDER_JOINT, SEAT_SURFACE_HEIGHT, SIT_SHIFT } from "@/game/bodyScale";
import { handAt, type BodySpot } from "@/game/massScript";
import type { GestureMotion } from "@/game/massStaging";
import type { Gait } from "@/game/session";
import type { Vec2 } from "@/game/worldMap";
import { contactShadow } from "./toyKit";
import { LIMB_AXIS, armBones, createToyCharacter, type BoneName } from "./toyCharacter";

export type CharacterView = {
  group: Group;
  // sit은 0(서 있음)에서 1(다 앉음)까지
  setPose: (
    position: Vec2,
    facing: Vec2,
    gait: Gait,
    sit: number,
    gesture: GestureMotion | null,
  ) => void;
  snapPose: (position: Vec2, facing: Vec2) => void;
  animate: (deltaSeconds: number) => void;
  // 동작 확인용. 오른손 가운데와 지금 짚어야 할 곳의 월드 좌표. 손을 쓰지 않는 동안은 null
  handReach: () => { hand: Vec3; spot: Vec3; weight: number } | null;
  dispose: () => void;
};

const TURN_SHARPNESS = 14;
const GAIT_SHARPNESS = 10;
const GESTURE_FADE_SECONDS = 0.35;
// 걸음 한 번(왼발·오른발)의 빠르기와 크기. 짧은 다리로 걷기·뛰기 속도를 내려면 잰걸음이어야 발이 덜 미끄러져 보임
const STRIDE: Record<Gait, { hz: number; swing: number; knee: number; bounce: number; arm: number; lean: number }> = {
  IDLE: { hz: 0, swing: 0, knee: 0, bounce: 0, arm: 0, lean: 0 },
  WALK: { hz: 2.9, swing: 0.55, knee: 0.5, bounce: 0.035, arm: 0.45, lean: 0.04 },
  RUN: { hz: 4, swing: 0.85, knee: 0.9, bounce: 0.06, arm: 0.7, lean: 0.14 },
};
const BREATH = { hz: 0.35, scale: 0.012, head: 0.005 };
// 합장 때 손 공을 위아래로 늘리는 몫. 1 : 1.35
const PRAY_STRETCH = 0.35;
const SHADOW_RADIUS = 0.3;
const SHADOW_STRENGTH = 0.3;

const { arm, neck } = TOY_BODY;
const LEFT_SHOULDER_JOINT: Vec3 = [-RIGHT_SHOULDER_JOINT[0], RIGHT_SHOULDER_JOINT[1], RIGHT_SHOULDER_JOINT[2]];
// 앉은 자세에서 오른손이 쉬는 무릎 위 자리. 왼손은 x를 뒤집음
const HAND_ON_LAP: Vec3 = [-0.17, 0.46, 0.3];

const yawOf = (facing: Vec2) => Math.atan2(facing.x, facing.z);
const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// -PI~PI 경계를 넘을 때 반대쪽으로 크게 도는 것을 막음
function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  if (turn < -Math.PI) return turn + Math.PI * 2;
  return turn;
}

function mix(out: Vec3, a: Vec3, b: Vec3, t: number): Vec3 {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

type ArmBones = { shoulder: Bone; lift: Bone; links: Bone[]; hand: Bone; palm: Bone };

// 매 프레임 쓰는 계산 칸. 프레임마다 새 객체를 만들지 않음
const work = {
  shoulder: [0, 0, 0] as Vec3,
  gestureShoulder: [0, 0, 0] as Vec3,
  gestureHand: [0, 0, 0] as Vec3,
  idle: [0, 0, 0] as Vec3,
  lap: [0, 0, 0] as Vec3,
  pole: [0, 0, 0] as Vec3,
  spot: [0, 0, 0] as Vec3,
  hand: [0, 0, 0] as Vec3,
  points: Array.from({ length: ARM_SEGMENTS + 1 }, (): Vec3 => [0, 0, 0]),
  a: new Vector3(),
  b: new Vector3(),
  previous: new Vector3(),
  turn: new Quaternion(),
};

function normalize(out: Vec3): Vec3 {
  const length = Math.hypot(out[0], out[1], out[2]) || 1;
  out[0] /= length;
  out[1] /= length;
  out[2] /= length;
  return out;
}

// 쉬는 팔 방향. side는 캐릭터 왼쪽 1, 오른쪽 -1. 선 자세는 몸 옆으로 벌려 내리고 swing만큼 앞뒤로 흔듦, 앉으면 무릎 위로
function idleDirection(out: Vec3, side: number, swing: number, sit: number, shoulder: Vec3): Vec3 {
  const { lap } = work;
  out[0] = side * Math.sin(arm.spread);
  out[1] = -Math.cos(arm.spread) * Math.cos(swing);
  out[2] = Math.cos(arm.spread) * Math.sin(swing);
  lap[0] = HAND_ON_LAP[0] * -side - shoulder[0];
  lap[1] = HAND_ON_LAP[1] - shoulder[1];
  lap[2] = HAND_ON_LAP[2] - shoulder[2];
  normalize(lap);
  return normalize(mix(out, out, lap, sit));
}

function straightArm(shoulder: Vec3, direction: Vec3, points: Vec3[]): void {
  points.forEach((point, k) => {
    for (let i = 0; i < 3; i++) point[i] = shoulder[i] + direction[i] * (ARM_LENGTH / ARM_SEGMENTS) * k;
  });
}

// 팔 마디 뼈를 관 가운데 선의 점에 두고 다음 점 쪽으로 돌림. 어깨 둘레 몸통은 쉬는 어깨(rest)에서 옮긴 만큼 끌고 감. 몸 뼈 기준
// lift는 앞뒤로는 옮기지 않는 몫
// 마디마다 앞 마디에서 꺾인 만큼만 더 돌려 이웃 마디끼리 축 둘레로 비틀리지 않음. 비틀리면 섞인 고리가 가늘어짐
function placeArm(bones: ArmBones, rest: Vec3, points: Vec3[], pray: number): void {
  const { a, b, previous, turn } = work;
  const shoulder = points[0];
  bones.shoulder.position.set(shoulder[0] - rest[0], shoulder[1] - rest[1], shoulder[2] - rest[2]);
  bones.lift.position.set(shoulder[0] - rest[0], shoulder[1] - rest[1], 0);
  previous.copy(LIMB_AXIS);
  bones.links.forEach((link, k) => {
    a.set(...points[k + 1]).sub(b.set(...points[k])).normalize();
    turn.setFromUnitVectors(previous, a);
    if (k === 0) link.quaternion.copy(turn);
    else link.quaternion.copy(bones.links[k - 1].quaternion).premultiply(turn);
    link.position.set(...points[k]);
    previous.copy(a);
  });
  bones.hand.position.set(...points[ARM_SEGMENTS]);
  bones.hand.quaternion.copy(bones.links[bones.links.length - 1].quaternion);
  // 합장하는 만큼 손을 몸 위아래로 늘려 손끝이 위로 선 모양
  bones.palm.position.set(...points[ARM_SEGMENTS]);
  bones.palm.scale.y = 1 + PRAY_STRETCH * pray;
}

export function createCharacterView(look: Look): CharacterView {
  const group = new Group();
  const toy = createToyCharacter(look);
  group.add(toy.root);
  const bone = (name: BoneName) => toy.bones[name];
  const right: ArmBones = { shoulder: bone("shoulderR"), lift: bone("shoulderLiftR"), links: armBones("R").map(bone), hand: bone("handR"), palm: bone("palmR") };
  const left: ArmBones = { shoulder: bone("shoulderL"), lift: bone("shoulderLiftL"), links: armBones("L").map(bone), hand: bone("handL"), palm: bone("palmL") };
  const legs = [
    { thigh: bone("thighL"), shin: bone("shinL"), phase: 0 },
    { thigh: bone("thighR"), shin: bone("shinR"), phase: Math.PI },
  ];

  // 해 그림자와 겹쳐도 테두리가 두 겹으로 보이지 않도록 가장자리가 흐린 원판. 앉으면 앉는 면 위로 올라감
  const shadow = contactShadow(SHADOW_RADIUS, SHADOW_RADIUS, [0, 0, 0], SHADOW_STRENGTH);
  const shadowFloor = shadow.position.y;
  group.add(shadow);

  let targetYaw = 0;
  let gait: Gait = "IDLE";
  let sitAmount = 0;
  let gesture: GestureMotion | null = null;
  let gestureWeight = 0;
  let stridePhase = 0;
  // 신자들이 한꺼번에 숨쉬지 않게 사람마다 다른 데서 시작
  let breathPhase = Math.random() * Math.PI * 2;
  const gaitWeight: Record<Gait, number> = { IDLE: 1, WALK: 0, RUN: 0 };
  const reading = { hand: [0, 0, 0] as Vec3, spot: [0, 0, 0] as Vec3, weight: 0 };
  let reachShown = false;

  const stride = (key: keyof (typeof STRIDE)["WALK"]) =>
    STRIDE.WALK[key] * gaitWeight.WALK + STRIDE.RUN[key] * gaitWeight.RUN;

  const toWorld = (point: Vec3, out: Vec3) => {
    work.a.set(...point);
    bone("body").localToWorld(work.a);
    out[0] = work.a.x;
    out[1] = work.a.y;
    out[2] = work.a.z;
  };

  const animateBody = (deltaSeconds: number) => {
    const moving = 1 - gaitWeight.IDLE;
    stridePhase = (stridePhase + deltaSeconds * Math.PI * 2 * stride("hz")) % (Math.PI * 2);
    breathPhase = (breathPhase + deltaSeconds * Math.PI * 2 * BREATH.hz) % (Math.PI * 2);
    const standing = 1 - sitAmount;
    const breath = Math.sin(breathPhase) * (1 - gestureWeight);

    const body = bone("body");
    body.position.y = SIT_SHIFT * sitAmount + Math.abs(Math.sin(stridePhase)) * stride("bounce") * standing;
    body.rotation.x = stride("lean") * standing;
    bone("torso").scale.y = 1 + BREATH.scale * breath;
    bone("head").position.y = neck[1] + BREATH.head * breath;

    // 앉으면 다리를 앞으로 곧게 뻗음
    for (const each of legs) {
      const swing = Math.sin(stridePhase + each.phase);
      each.thigh.rotation.x = -swing * stride("swing") * standing * moving - (Math.PI / 2) * sitAmount;
      each.shin.rotation.x = Math.max(0, swing) * stride("knee") * standing * moving;
    }
  };

  // 평소에는 곧고, 시연 중에는 어깨를 옮기고 손을 짚는 곳에 대며 모자란 길이만큼 둥글게 휨
  const moveArm = (side: Side, bones: ArmBones, rest: Vec3, idle: Vec3, from: BodySpot, to: BodySpot, blend: number) => {
    const { shoulder, gestureShoulder, gestureHand, pole, hand, points } = work;
    const pray = prayWeight(from, to, blend) * gestureWeight;
    if (gestureWeight > 0) {
      gestureArm(from, to, blend, gestureShoulder, gestureHand, side);
      for (let i = 0; i < 3; i++) hand[i] = rest[i] + idle[i] * ARM_LENGTH;
      mix(hand, hand, gestureHand, gestureWeight);
      mix(shoulder, rest, gestureShoulder, gestureWeight);
      bendArm(shoulder, hand, elbowPole(hand, pole, side, pray), points);
    } else {
      straightArm(rest, idle, points);
    }
    placeArm(bones, rest, points, pray);
  };

  const animateArms = () => {
    const { idle, spot, points } = work;
    const swing = Math.sin(stridePhase) * stride("arm") * (1 - sitAmount);
    const motion = gesture ? handAt(gesture.kind, gesture.seconds) : null;
    const from = motion?.from ?? "REST";
    const to = motion?.to ?? "REST";
    const blend = smoothstep(motion?.blend ?? 0);

    // 왼팔은 합장 때만 휨. 시연 중에는 흔들지 않음
    idleDirection(idle, 1, swing * (1 - gestureWeight), sitAmount, LEFT_SHOULDER_JOINT);
    moveArm("L", left, LEFT_SHOULDER_JOINT, idle, from, to, blend);

    idleDirection(idle, -1, -swing, sitAmount, RIGHT_SHOULDER_JOINT);
    moveArm("R", right, RIGHT_SHOULDER_JOINT, idle, from, to, blend);
    mix(spot, BODY_LANDMARKS[from], BODY_LANDMARKS[to], blend);

    reachShown = gestureWeight > 0;
    if (reachShown) {
      toy.root.updateMatrixWorld(true);
      toWorld(points[ARM_SEGMENTS], reading.hand);
      toWorld(spot, reading.spot);
      reading.weight = gestureWeight;
    }
  };

  return {
    group,
    setPose: (position, facing, nextGait, sit, nextGesture) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      gait = nextGait;
      sitAmount = smoothstep(sit);
      gesture = nextGesture;
    },
    snapPose: (position, facing) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      group.rotation.y = targetYaw;
      gait = "IDLE";
    },
    animate: (deltaSeconds) => {
      const turnBlend = 1 - Math.exp(-TURN_SHARPNESS * deltaSeconds);
      group.rotation.y += shortestTurn(group.rotation.y, targetYaw) * turnBlend;

      const gaitBlend = 1 - Math.exp(-GAIT_SHARPNESS * deltaSeconds);
      for (const each of Object.keys(gaitWeight) as Gait[]) {
        gaitWeight[each] += ((each === gait ? 1 : 0) - gaitWeight[each]) * gaitBlend;
      }
      const fade = deltaSeconds / GESTURE_FADE_SECONDS;
      gestureWeight = Math.min(1, Math.max(0, gestureWeight + (gesture ? fade : -fade)));

      animateBody(deltaSeconds);
      animateArms();
      shadow.position.y = shadowFloor + SEAT_SURFACE_HEIGHT * sitAmount;
    },
    handReach: () => (reachShown ? reading : null),
    dispose: () => {
      group.removeFromParent();
      toy.dispose();
      shadow.geometry.dispose();
    },
  };
}

