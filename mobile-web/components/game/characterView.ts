import { Group, Quaternion, Vector3, type Mesh } from "three";
import { handAt, type BodySpot } from "@/game/massScript";
import type { GestureMotion } from "@/game/massStaging";
import type { Gait } from "@/game/session";
import { BODY_RADIUS, type Vec2 } from "@/game/worldMap";
import { PALETTE } from "./palette";
import type { ShapeKit } from "./shapeKit";

export type Outfit = {
  shirt: number;
  trousers: number;
  hair: number;
  skin: number;
  stole?: number;
};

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
  dispose: () => void;
};

const TURN_SHARPNESS = 14;
const HIP_HEIGHT = 0.4;
// 앞으로 뻗은 다리 아랫면이 신자석 앉는 면(0.45m)에 닿는 높이
const SIT_LIFT = 0.13;
const ARM_LENGTH = 0.42;
const SHOULDER = new Vector3(0, 0.88, 0);
const BOUNCE: Record<Gait, { steps: number; height: number }> = {
  IDLE: { steps: 0, height: 0 },
  WALK: { steps: 2.2, height: 0.06 },
  RUN: { steps: 3.4, height: 0.1 },
};

// 상체 기준 좌표. 앞쪽이 +z이고 캐릭터의 오른쪽은 -x
const CENTER = {
  FOREHEAD: [0, 1.36, 0.3],
  LIPS: [0, 1.1, 0.33],
  CHEST: [-0.02, 0.76, 0.22],
} as const;
const STROKE = 0.06;
const near = ([x, y, z]: readonly number[], dx: number, dy: number): [number, number, number] => [
  x + dx,
  y + dy,
  z + 0.01,
];
const SPOTS: Record<BodySpot, [number, number, number]> = {
  REST: [-0.32, 0.46, 0.02],
  FOREHEAD: [...CENTER.FOREHEAD],
  LIPS: [...CENTER.LIPS],
  CHEST: [...CENTER.CHEST],
  CHEST_OUT: [-0.06, 0.86, 0.52],
  LEFT_SHOULDER: [0.24, 0.86, 0.2],
  RIGHT_SHOULDER: [-0.22, 0.86, 0.2],
  ...(Object.fromEntries(
    (["FOREHEAD", "LIPS", "CHEST"] as const).flatMap((part) => [
      [`${part}_UP`, near(CENTER[part], 0, STROKE)],
      [`${part}_DOWN`, near(CENTER[part], 0, -STROKE)],
      [`${part}_LEFT`, near(CENTER[part], STROKE, 0)],
      [`${part}_RIGHT`, near(CENTER[part], -STROKE, 0)],
    ]),
  ) as Record<`${keyof typeof CENTER}_${"UP" | "DOWN" | "LEFT" | "RIGHT"}`, [number, number, number]>),
};

const yawOf = (facing: Vec2) => Math.atan2(facing.x, facing.z);
const smoothstep = (t: number) => t * t * (3 - 2 * t);
const DOWN = new Vector3(0, -1, 0);

// -PI~PI 경계를 넘을 때 반대쪽으로 크게 도는 것을 막음
function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  if (turn < -Math.PI) return turn + Math.PI * 2;
  return turn;
}

type Arm = { pivot: Group; sleeve: Mesh; hand: Mesh };

function createArm(kit: ShapeKit, outfit: Outfit, side: 1 | -1): Arm {
  const pivot = new Group();
  pivot.position.set(side * 0.3, SHOULDER.y, 0);
  const sleeve = kit.sphere(outfit.shirt, [0.16, ARM_LENGTH, 0.16], [0, -ARM_LENGTH / 2, 0]);
  const hand = kit.sphere(outfit.skin, [0.12, 0.12, 0.12], [0, -ARM_LENGTH, 0]);
  pivot.add(sleeve, hand);
  return { pivot, sleeve, hand };
}

const toward = new Vector3();
const turn = new Quaternion();

// 손이 목표 점에 닿도록 어깨에서 돌리고 팔 길이를 늘였다 줄임
function reach(arm: Arm, target: Vector3) {
  toward.copy(target).sub(arm.pivot.position);
  const length = Math.min(ARM_LENGTH * 1.7, Math.max(ARM_LENGTH * 0.6, toward.length()));
  turn.setFromUnitVectors(DOWN, toward.normalize());
  arm.pivot.quaternion.copy(turn);
  arm.sleeve.scale.y = length;
  arm.sleeve.position.y = -length / 2;
  arm.hand.position.y = -length;
}

export function createCharacterView(kit: ShapeKit, outfit: Outfit): CharacterView {
  const group = new Group();

  group.add(
    kit.cylinder(0x000000, [BODY_RADIUS * 2, 0.02, BODY_RADIUS * 2], [0, 0.06, 0], 0.18),
  );

  // 앉은 자세에서 다리와 상체를 따로 움직일 수 있게 나눠 둠. 앞쪽은 +z
  const legs = new Group();
  legs.position.y = HIP_HEIGHT;
  legs.add(
    kit.cylinder(outfit.trousers, [0.17, HIP_HEIGHT, 0.17], [-0.11, -HIP_HEIGHT / 2, 0]),
    kit.cylinder(outfit.trousers, [0.17, HIP_HEIGHT, 0.17], [0.11, -HIP_HEIGHT / 2, 0]),
  );

  const upper = new Group();
  upper.add(
    kit.cylinder(outfit.shirt, [0.5, 0.55, 0.42], [0, 0.66, 0]),
    kit.sphere(outfit.skin, [0.66, 0.62, 0.62], [0, 1.22, 0]),
    kit.sphere(outfit.hair, [0.78, 0.66, 0.7], [0, 1.34, -0.12]),
    kit.sphere(PALETTE.eye, [0.07, 0.09, 0.05], [-0.13, 1.2, 0.29]),
    kit.sphere(PALETTE.eye, [0.07, 0.09, 0.05], [0.13, 1.2, 0.29]),
    kit.sphere(PALETTE.cheek, [0.1, 0.07, 0.05], [-0.22, 1.1, 0.24]),
    kit.sphere(PALETTE.cheek, [0.1, 0.07, 0.05], [0.22, 1.1, 0.24]),
  );
  if (outfit.stole !== undefined) {
    upper.add(
      kit.box(outfit.stole, [0.07, 0.5, 0.02], [-0.09, 0.68, 0.215]),
      kit.box(outfit.stole, [0.07, 0.5, 0.02], [0.09, 0.68, 0.215]),
    );
  }
  const rightArm = createArm(kit, outfit, -1);
  const leftArm = createArm(kit, outfit, 1);
  upper.add(rightArm.pivot, leftArm.pivot);
  reach(leftArm, new Vector3(0.32, 0.46, 0.02));

  const body = new Group();
  body.add(legs, upper);
  group.add(body);

  let targetYaw = 0;
  let gait: Gait = "IDLE";
  let stepPhase = 0;
  let sitAmount = 0;
  const from = new Vector3();
  const to = new Vector3();

  const placeHand = (gesture: GestureMotion | null) => {
    const hand = gesture ? handAt(gesture.kind, gesture.seconds) : null;
    from.set(...SPOTS[hand?.from ?? "REST"]);
    to.set(...SPOTS[hand?.to ?? "REST"]);
    reach(rightArm, from.lerp(to, smoothstep(Math.min(1, Math.max(0, hand?.blend ?? 0)))));
  };
  placeHand(null);

  return {
    group,
    setPose: (position, facing, nextGait, sit, gesture) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      gait = nextGait;
      sitAmount = sit * sit * (3 - 2 * sit);
      placeHand(gesture);
    },
    snapPose: (position, facing) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      group.rotation.y = targetYaw;
      gait = "IDLE";
    },
    animate: (deltaSeconds) => {
      const blend = 1 - Math.exp(-TURN_SHARPNESS * deltaSeconds);
      group.rotation.y += shortestTurn(group.rotation.y, targetYaw) * blend;

      const bounce = BOUNCE[gait];
      stepPhase = bounce.steps === 0 ? 0 : stepPhase + deltaSeconds * bounce.steps * Math.PI;
      body.position.y = Math.abs(Math.sin(stepPhase)) * bounce.height + SIT_LIFT * sitAmount;
      legs.rotation.x = (-Math.PI / 2) * sitAmount;
    },
    dispose: () => {
      group.removeFromParent();
    },
  };
}
