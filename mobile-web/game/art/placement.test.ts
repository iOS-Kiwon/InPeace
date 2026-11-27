import { describe, expect, it } from "vitest";
import { MODEL_BOUNDS } from "./modelBounds";
import { fitInto, fitUpright, placedBox, type Box, type Turn } from "./placement";

const TURNS: Turn[] = [0, 1, 2, 3];
const target: Box = { min: [1, 0.5, -3], max: [3.5, 2, -2] };

const expectBox = (actual: Box, expected: Box) => {
  for (let k = 0; k < 3; k++) {
    expect(actual.min[k]).toBeCloseTo(expected.min[k], 6);
    expect(actual.max[k]).toBeCloseTo(expected.max[k], 6);
  }
};

describe("모델 놓기", () => {
  it("fitInto는 어느 방향으로 돌려도 모델 겉상자를 목표 상자에 꼭 맞춤", () => {
    for (const model of ["building/wall", "nature/tree_oak", "town/roof-high-gable"]) {
      for (const turn of TURNS) expectBox(placedBox(fitInto(model, target, turn)), target);
    }
  });

  it("fitUpright는 비율을 지키고 바닥에 세우며 목표 상자 안에 들어감", () => {
    for (const turn of TURNS) {
      const placement = fitUpright("nature/tree_oak", target, turn);
      const [sx, sy, sz] = placement.scale;
      expect(sy).toBeCloseTo(sx, 9);
      expect(sz).toBeCloseTo(sx, 9);
      const box = placedBox(placement);
      expect(box.min[1]).toBeCloseTo(target.min[1], 6);
      for (let k = 0; k < 3; k++) {
        expect(box.min[k]).toBeGreaterThanOrEqual(target.min[k] - 1e-9);
        expect(box.max[k]).toBeLessThanOrEqual(target.max[k] + 1e-9);
      }
      expect((box.min[0] + box.max[0]) / 2).toBeCloseTo(2.25, 6);
      expect((box.min[2] + box.max[2]) / 2).toBeCloseTo(-2.5, 6);
    }
  });

  it("반 바퀴 돌리면 앞뒤가 바뀜", () => {
    const { min, max } = MODEL_BOUNDS["nature/fence_simple"];
    const box = placedBox({ model: "nature/fence_simple", position: [0, 0, 0], scale: [1, 1, 1], turn: 2 });
    expect(box.min[2]).toBeCloseTo(-max[2], 9);
    expect(box.max[2]).toBeCloseTo(-min[2], 9);
  });
});
