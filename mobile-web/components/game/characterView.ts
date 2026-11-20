import { Group } from "three";
import { BODY_RADIUS, type Vec2 } from "@/game/worldMap";
import { PALETTE } from "./palette";
import { createShapeKit } from "./shapeKit";

export type CharacterView = {
  group: Group;
  setPose: (position: Vec2, facing: Vec2) => void;
  dispose: () => void;
};

export function createCharacterView(): CharacterView {
  const kit = createShapeKit();
  const group = new Group();

  group.add(
    kit.cylinder(0x000000, [BODY_RADIUS * 2, 0.02, BODY_RADIUS * 2], [0, 0.06, 0], 0.18),
  );

  // 앉은 자세에서 다리와 상체를 따로 움직일 수 있게 나눠 둠. 앞쪽은 +z
  const legs = new Group();
  legs.add(
    kit.cylinder(PALETTE.trousers, [0.17, 0.4, 0.17], [-0.11, 0.2, 0]),
    kit.cylinder(PALETTE.trousers, [0.17, 0.4, 0.17], [0.11, 0.2, 0]),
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
  group.add(legs, upper);

  return {
    group,
    setPose: (position, facing) => {
      group.position.set(position.x, 0, position.z);
      group.rotation.y = Math.atan2(facing.x, facing.z);
    },
    dispose: () => {
      group.removeFromParent();
      kit.dispose();
    },
  };
}
