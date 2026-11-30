import { Group, Vector3, type Bone } from "three";
import type { Look } from "@/game/art/looks";
import { TOY_BODY } from "@/game/art/toyBody";
import { elbowPole, handPath, solveArm, type ArmPose, type Vec3 } from "@/game/armReach";
import {
  BODY_LANDMARKS,
  RAISED_RIGHT_SHOULDER,
  RIGHT_SHOULDER_JOINT,
  SEAT_SURFACE_HEIGHT,
  SIT_SHIFT,
} from "@/game/bodyScale";
import { handAt } from "@/game/massScript";
import type { GestureMotion } from "@/game/massStaging";
import type { Gait } from "@/game/session";
import type { Vec2 } from "@/game/worldMap";
import { contactShadow } from "./toyKit";
import { LIMB_AXIS, createToyCharacter, type BoneName } from "./toyCharacter";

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
  WALK: { hz: 2.9, swing: 0.55, knee: 0.5, bounce: 0.035, arm: 0.12, lean: 0.04 },
  RUN: { hz: 4, swing: 0.85, knee: 0.9, bounce: 0.06, arm: 0.2, lean: 0.14 },
};
const BREATH = { hz: 0.35, scale: 0.012, head: 0.005 };
const SHADOW_RADIUS = 0.3;
const SHADOW_STRENGTH = 0.3;

const { arm, neck } = TOY_BODY;
const LEFT_SHOULDER_JOINT: Vec3 = [-RIGHT_SHOULDER_JOINT[0], RIGHT_SHOULDER_JOINT[1], RIGHT_SHOULDER_JOINT[2]];
// 손이 쉬는 자리(오른손. 왼손은 x를 뒤집음). 선 자세는 몸 옆으로 살짝 벌림, 앉은 자세는 무릎 위
const HAND_HANGING: Vec3 = [-0.25, 0.22, 0.03];
const HAND_ON_LAP: Vec3 = [-0.12, 0.48, 0.2];
// 시연하는 동안 쓰지 않는 왼손은 몸 옆에 붙여 오른팔 동작을 가리지 않게 함
const LEFT_HAND_DURING_GESTURE: Vec3 = [0.25, 0.28, 0.02];
// 쉬는 팔은 팔꿈치를 바깥·뒤로 굽힘
const RESTING_POLE: Vec3 = [-0.7, 0, -1];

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

function copy(out: Vec3, source: Vec3): Vec3 {
  out[0] = source[0];
  out[1] = source[1];
  out[2] = source[2];
  return out;
}

const mirrored = (out: Vec3, [x, y, z]: Vec3): Vec3 => {
  out[0] = -x;
  out[1] = y;
  out[2] = z;
  return out;
};

type ArmBones = { shoulder: Bone; lift: Bone; upper: Bone; fore: Bone; hand: Bone };

// 매 프레임 쓰는 계산 칸. 프레임마다 새 객체를 만들지 않음
const work = {
  shoulder: [0, 0, 0] as Vec3,
  target: [0, 0, 0] as Vec3,
  idle: [0, 0, 0] as Vec3,
  pole: [0, 0, 0] as Vec3,
  gesturePole: [0, 0, 0] as Vec3,
  from: [0, 0, 0] as Vec3,
  to: [0, 0, 0] as Vec3,
  side: [0, 0, 0] as Vec3,
  arm: { elbow: [0, 0, 0], hand: [0, 0, 0] } as ArmPose,
  a: new Vector3(),
  b: new Vector3(),
};

// 팔 뼈 세 개를 어깨·팔꿈치·손 자리에 놓고, 어깨 둘레 몸통을 쉬는 어깨(rest)에서 옮긴 만큼 끌고 감. 몸 뼈 기준
// lift는 앞뒤로는 옮기지 않는 몫
function placeArm(bones: ArmBones, rest: Vec3, shoulder: Vec3, pose: ArmPose): void {
  const { a, b } = work;
  bones.shoulder.position.set(shoulder[0] - rest[0], shoulder[1] - rest[1], shoulder[2] - rest[2]);
  bones.lift.position.set(shoulder[0] - rest[0], shoulder[1] - rest[1], 0);
  bones.upper.position.set(...shoulder);
  bones.upper.quaternion.setFromUnitVectors(LIMB_AXIS, a.set(...pose.elbow).sub(b.set(...shoulder)).normalize());
  bones.fore.position.set(...pose.elbow);
  bones.fore.quaternion.setFromUnitVectors(LIMB_AXIS, a.set(...pose.hand).sub(b.set(...pose.elbow)).normalize());
  bones.hand.position.set(...pose.hand);
  bones.hand.quaternion.copy(bones.fore.quaternion);
}

export function createCharacterView(look: Look): CharacterView {
  const group = new Group();
  const toy = createToyCharacter(look);
  group.add(toy.root);
  const bone = (name: BoneName) => toy.bones[name];
  const right: ArmBones = { shoulder: bone("shoulderR"), lift: bone("shoulderLiftR"), upper: bone("upperArmR"), fore: bone("foreArmR"), hand: bone("handR") };
  const left: ArmBones = { shoulder: bone("shoulderL"), lift: bone("shoulderLiftL"), upper: bone("upperArmL"), fore: bone("foreArmL"), hand: bone("handL") };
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

  const animateArms = () => {
    const { shoulder, target, idle, pole, from, to, side } = work;
    const armSwing = Math.sin(stridePhase) * stride("arm") * (1 - sitAmount);
    mix(idle, HAND_HANGING, HAND_ON_LAP, sitAmount);

    // 왼팔
    mirrored(target, idle);
    target[2] += armSwing;
    mix(target, target, LEFT_HAND_DURING_GESTURE, gestureWeight * (1 - sitAmount));
    mirrored(pole, RESTING_POLE);
    solveArm(LEFT_SHOULDER_JOINT, target, pole, arm.upper, undefined, work.arm);
    placeArm(left, LEFT_SHOULDER_JOINT, LEFT_SHOULDER_JOINT, work.arm);

    // 오른팔. 시연 중에는 어깨를 으쓱하고 짚는 곳을 따라감
    idle[2] -= armSwing;
    mix(shoulder, RIGHT_SHOULDER_JOINT, RAISED_RIGHT_SHOULDER, gestureWeight);
    if (gestureWeight > 0) {
      const motion = gesture ? handAt(gesture.kind, gesture.seconds) : null;
      copy(from, BODY_LANDMARKS[motion?.from ?? "REST"]);
      copy(to, BODY_LANDMARKS[motion?.to ?? "REST"]);
      handPath(from, to, smoothstep(motion?.blend ?? 0), side);
      mix(target, idle, side, gestureWeight);
      mix(pole, RESTING_POLE, elbowPole(side, work.gesturePole), gestureWeight);
    } else {
      copy(target, idle);
      copy(pole, RESTING_POLE);
    }
    solveArm(shoulder, target, pole, arm.upper, undefined, work.arm);
    placeArm(right, RIGHT_SHOULDER_JOINT, shoulder, work.arm);

    reachShown = gestureWeight > 0;
    if (reachShown) {
      toy.root.updateMatrixWorld(true);
      toWorld(work.arm.hand, reading.hand);
      toWorld(side, reading.spot);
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

