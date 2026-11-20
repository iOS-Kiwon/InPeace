import { describe, expect, it } from "vitest";
import { tapTarget } from "./tapTarget";
import { WORLD, findDoorAt, findSeatNear, frontOfSeat } from "./worldMap";

const yard = WORLD.COURTYARD;
const church = WORLD.CHURCH;

describe("tapTarget", () => {
  it("바닥을 탭하면 그 점 그대로", () => {
    expect(tapTarget(yard, { point: { x: 3, z: 5 }, propId: null })).toEqual({ x: 3, z: 5 });
  });

  it("성당 외벽을 맞히면 정문 안쪽으로", () => {
    const target = tapTarget(yard, { point: { x: 5, z: -8 }, propId: "facade" });
    expect(findDoorAt(yard, target)?.id).toBe("church-front-door");
  });

  it("외벽 위 하늘을 탭해 바닥 점이 건물 뒤로 넘어가도 정문으로", () => {
    const target = tapTarget(yard, { point: { x: -3, z: -40 }, propId: null });
    expect(findDoorAt(yard, target)?.id).toBe("church-front-door");
  });

  it("문이 없는 소품을 맞히면 맞힌 점 그대로", () => {
    expect(tapTarget(yard, { point: { x: -5.3, z: -4.2 }, propId: "tree-nw" })).toEqual({
      x: -5.3,
      z: -4.2,
    });
  });

  it("건물 옆쪽 너머는 건물 뒤 바닥으로", () => {
    expect(tapTarget(yard, { point: { x: 20, z: -40 }, propId: null })).toEqual({ x: 20, z: -40 });
  });

  it("성당 안 신자석 어디를 맞혀도 그 신자석의 앉을 자리 앞으로", () => {
    const seat = church.seats.find((candidate) => candidate.id === "seat-3-R-0")!;
    const target = tapTarget(church, { point: { x: 4.4, z: 3.3 }, propId: "pew-3-R" });
    expect(target).toEqual(frontOfSeat(church, seat));
    expect(findSeatNear(church, target)).toBe(seat);
  });

  it("사용자 자리가 없는 신자석을 맞히면 가장 가까운 사용자 자리 앞으로", () => {
    const seat = church.seats.find((candidate) => candidate.id === "seat-3-L-0")!;
    const target = tapTarget(church, { point: { x: -3, z: 1.1 }, propId: "pew-2-L" });
    expect(target).toEqual(frontOfSeat(church, seat));
  });
});
