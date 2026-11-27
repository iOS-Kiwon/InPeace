import { MODEL_BOUNDS } from "./modelBounds";
import type { ModelId } from "./modelManifest";

export type Vec3 = [number, number, number];
export type Box = { min: Vec3; max: Vec3 };
// 위에서 볼 때 시계 반대 방향 90도 단위. three.js의 rotation.y = turn * PI/2
export type Turn = 0 | 1 | 2 | 3;
export type Placement = { model: ModelId; position: Vec3; scale: Vec3; turn: Turn };

const swapsAxes = (turn: Turn) => turn % 2 === 1;

function turnedBox({ min, max }: Box, turn: Turn): Box {
  const [x0, x1, z0, z1] =
    turn === 0
      ? [min[0], max[0], min[2], max[2]]
      : turn === 1
        ? [min[2], max[2], -max[0], -min[0]]
        : turn === 2
          ? [-max[0], -min[0], -max[2], -min[2]]
          : [-max[2], -min[2], min[0], max[0]];
  return { min: [x0, min[1], z0], max: [x1, max[1], z1] };
}

function scaledBox({ min, max }: Box, scale: Vec3): Box {
  return {
    min: [min[0] * scale[0], min[1] * scale[1], min[2] * scale[2]],
    max: [max[0] * scale[0], max[1] * scale[1], max[2] * scale[2]],
  };
}

export function placedBox({ model, position, scale, turn }: Placement): Box {
  const box = turnedBox(scaledBox(MODEL_BOUNDS[model], scale), turn);
  return {
    min: [box.min[0] + position[0], box.min[1] + position[1], box.min[2] + position[2]],
    max: [box.max[0] + position[0], box.max[1] + position[1], box.max[2] + position[2]],
  };
}

const sizeOf = ({ min, max }: Box): Vec3 => [max[0] - min[0], max[1] - min[1], max[2] - min[2]];

function placeAt(model: ModelId, scale: Vec3, turn: Turn, corner: Vec3): Placement {
  const box = placedBox({ model, position: [0, 0, 0], scale, turn });
  return {
    model,
    scale,
    turn,
    position: [corner[0] - box.min[0], corner[1] - box.min[1], corner[2] - box.min[2]],
  };
}

// 축마다 따로 늘여 모델 겉상자를 target에 꼭 맞춤
export function fitInto(model: ModelId, target: Box, turn: Turn = 0): Placement {
  const [mx, my, mz] = sizeOf(MODEL_BOUNDS[model]);
  const [tx, ty, tz] = sizeOf(target);
  const scale: Vec3 = swapsAxes(turn) ? [tz / mx, ty / my, tx / mz] : [tx / mx, ty / my, tz / mz];
  return placeAt(model, scale, turn, target.min);
}

// 비율을 지킨 채 target 안에서 가장 크게. 바닥에 세우고 가로는 가운데
export function fitUpright(model: ModelId, target: Box, turn: Turn = 0): Placement {
  const turned = sizeOf(turnedBox(MODEL_BOUNDS[model], turn));
  const room = sizeOf(target);
  const s = Math.min(room[0] / turned[0], room[1] / turned[1], room[2] / turned[2]);
  const scale: Vec3 = [s, s, s];
  return placeAt(model, scale, turn, [
    target.min[0] + (room[0] - turned[0] * s) / 2,
    target.min[1],
    target.min[2] + (room[2] - turned[2] * s) / 2,
  ]);
}
