import { Group } from "three";
import type { Gait } from "@/game/session";
import { BODY_RADIUS, type Vec2 } from "@/game/worldMap";
import { PALETTE } from "./palette";
import { createShapeKit } from "./shapeKit";

export type CharacterView = {
  group: Group;
  // sit은 0(서 있음)에서 1(다 앉음)까지
  setPose: (position: Vec2, facing: Vec2, gait: Gait, sit: number) => void;
  snapPose: (position: Vec2, facing: Vec2) => void;
  animate: (deltaSeconds: number) => void;
  dispose: () => void;
};

const TURN_SHARPNESS = 14;
const HIP_HEIGHT = 0.4;
// 앞으로 뻗은 다리 아랫면이 신자석 앉는 면(0.45m)에 닿는 높이
const SIT_LIFT = 0.13;
const BOUNCE: Record<Gait, { steps: number; height: number }> = {
  IDLE: { steps: 0, height: 0 },
  WALK: { steps: 2.2, height: 0.06 },
  RUN: { steps: 3.4, height: 0.1 },
};

const yawOf = (facing: Vec2) => Math.atan2(facing.x, facing.z);

// -PI~PI 경계를 넘을 때 반대쪽으로 크게 도는 것을 막음
function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2);
  if (turn > Math.PI) return turn - Math.PI * 2;
  if (turn < -Math.PI) return turn + Math.PI * 2;
  return turn;
}

export function createCharacterView(): CharacterView {
  const kit = createShapeKit();
  const group = new Group();

  group.add(
    kit.cylinder(0x000000, [BODY_RADIUS * 2, 0.02, BODY_RADIUS * 2], [0, 0.06, 0], 0.18),
  );

  // 앉은 자세에서 다리와 상체를 따로 움직일 수 있게 나눠 둠. 앞쪽은 +z
  const legs = new Group();
  legs.position.y = HIP_HEIGHT;
  legs.add(
    kit.cylinder(PALETTE.trousers, [0.17, HIP_HEIGHT, 0.17], [-0.11, -HIP_HEIGHT / 2, 0]),
    kit.cylinder(PALETTE.trousers, [0.17, HIP_HEIGHT, 0.17], [0.11, -HIP_HEIGHT / 2, 0]),
  );

  const upper = new Group();
  upper.add(
    kit.cylinder(PALETTE.shirt, [0.5, 0.55, 0.42], [0, 0.66, 0]),
    kit.sphere(PALETTE.shirt, [0.16, 0.42, 0.16], [-0.3, 0.68, 0]),
    kit.sphere(PALETTE.shirt, [0.16, 0.42, 0.16], [0.3, 0.68, 0]),
    kit.sphere(PALETTE.skin, [0.66, 0.62, 0.62], [0, 1.22, 0]),
    kit.sphere(PALETTE.hair, [0.78, 0.66, 0.7], [0, 1.34, -0.12]),
    kit.sphere(PALETTE.eye, [0.07, 0.09, 0.05], [-0.13, 1.2, 0.29]),
    kit.sphere(PALETTE.eye, [0.07, 0.09, 0.05], [0.13, 1.2, 0.29]),
    kit.sphere(PALETTE.cheek, [0.1, 0.07, 0.05], [-0.22, 1.1, 0.24]),
    kit.sphere(PALETTE.cheek, [0.1, 0.07, 0.05], [0.22, 1.1, 0.24]),
  );
  const body = new Group();
  body.add(legs, upper);
  group.add(body);

  let targetYaw = 0;
  let gait: Gait = "IDLE";
  let stepPhase = 0;
  let sitAmount = 0;

  return {
    group,
    setPose: (position, facing, nextGait, sit) => {
      group.position.set(position.x, 0, position.z);
      targetYaw = yawOf(facing);
      gait = nextGait;
      sitAmount = sit * sit * (3 - 2 * sit);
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
      kit.dispose();
    },
  };
}
