import { describe, expect, it } from "vitest";
import { RUN_SPEED, WALK_SPEED } from "./experienceFlow";
import {
  findPath,
  followPath,
  pathLength,
  samplePath,
  type Path,
} from "./pathfinder";
import {
  BODY_RADIUS,
  COURTYARD_START,
  WORLD,
  distance,
  findDoorAt,
  findSeatNear,
  frontOfSeat,
  isWalkable,
  rectOf,
  type PlaceMap,
  type Vec2,
} from "./worldMap";

const yard = WORLD.COURTYARD;
const church = WORLD.CHURCH;

function mustFind(map: PlaceMap, start: Vec2, target: Vec2) {
  const result = findPath(map, start, target);
  if (!result.reachable) throw new Error("경로 없음");
  return result;
}

// 길 찾기 구현과 별개로, 경로 위를 촘촘히 찍어 몸이 장애물에 닿는지 확인
function expectClearOfObstacles(map: PlaceMap, points: Path) {
  const total = pathLength(points);
  const margin = BODY_RADIUS - 1e-3;
  for (let traveled = 0; traveled <= total; traveled += 0.05) {
    const { position } = samplePath(points, traveled);
    expect(position.x).toBeGreaterThanOrEqual(map.floor.minX + margin);
    expect(position.x).toBeLessThanOrEqual(map.floor.maxX - margin);
    expect(position.z).toBeGreaterThanOrEqual(map.floor.minZ + margin);
    expect(position.z).toBeLessThanOrEqual(map.floor.maxZ - margin);
    for (const prop of map.props) {
      if (!prop.blocks) continue;
      const rect = rectOf(prop);
      const inside =
        position.x > rect.minX - margin &&
        position.x < rect.maxX + margin &&
        position.z > rect.minZ - margin &&
        position.z < rect.maxZ + margin;
      if (inside) {
        throw new Error(`${prop.id}에 닿음: ${position.x}, ${position.z}`);
      }
    }
  }
}

describe("길 찾기", () => {
  it("장애물이 없으면 시작과 끝 두 점의 직선", () => {
    const start = { x: -1, z: 9 };
    const target = { x: 2, z: 5 };
    const result = mustFind(yard, start, target);
    expect(result.points).toEqual([start, target]);
    expect(result.goal).toEqual(target);
  });

  it("장애물 너머를 찍으면 돌아감", () => {
    const start = { x: -3.5, z: 4 };
    const target = { x: -3.5, z: 0 };
    const result = mustFind(yard, start, target);
    expect(result.points.length).toBeGreaterThan(2);
    expect(result.points[0]).toEqual(start);
    expect(result.points.at(-1)).toEqual(target);
    expect(pathLength(result.points)).toBeGreaterThan(distance(start, target));
    expectClearOfObstacles(yard, result.points);
  });

  it("돌아가는 길에 필요 없는 꺾임이 없음", () => {
    const start = { x: -3.5, z: 4 };
    const target = { x: -3.5, z: 0 };
    const { points } = mustFind(yard, start, target);
    // 화단 하나를 돌 때는 모서리 두 곳만 꺾으면 됨
    expect(points.length).toBe(4);
    const bed = rectOf(yard.props.find((prop) => prop.id === "flower-bed-w")!);
    const shortest =
      2 * Math.hypot(bed.maxX + BODY_RADIUS + 3.5, 4 - (bed.maxZ + BODY_RADIUS)) +
      (bed.maxZ - bed.minZ + 2 * BODY_RADIUS);
    expect(pathLength(points)).toBeCloseTo(shortest, 1);
  });

  it("장애물 안을 찍으면 가까운 갈 수 있는 곳이 목적지", () => {
    const tree = yard.props.find((prop) => prop.id === "tree-sw")!;
    const result = mustFind(yard, COURTYARD_START.position, tree.center);
    expect(isWalkable(yard, result.goal)).toBe(true);
    expect(result.points.at(-1)).toEqual(result.goal);
    expect(distance(result.goal, tree.center)).toBeLessThan(
      tree.size.x / 2 + BODY_RADIUS + 0.01,
    );
    expectClearOfObstacles(yard, result.points);
  });

  it("바닥 밖을 찍으면 바닥 안쪽 가장 가까운 곳이 목적지", () => {
    const result = mustFind(yard, COURTYARD_START.position, { x: 40, z: 9 });
    expect(result.goal.x).toBeCloseTo(yard.floor.maxX - BODY_RADIUS);
    expect(result.goal.z).toBeCloseTo(9);
    expectClearOfObstacles(yard, result.points);
  });

  it("길이 막혀 있으면 예외 없이 갈 수 없다는 결과", () => {
    const split: PlaceMap = {
      id: "COURTYARD",
      floor: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
      walled: false,
      props: [
        {
          id: "wall",
          kind: "CHURCH_FACADE",
          center: { x: 0, z: 0 },
          size: { x: 10, z: 1 },
          height: 3,
          blocks: true,
        },
      ],
      doors: [],
      seats: [],
    };
    expect(findPath(split, { x: 0, z: 3 }, { x: 0, z: -3 })).toEqual({
      reachable: false,
    });
    expect(findPath(split, { x: 0, z: 3 }, { x: 2, z: 4 }).reachable).toBe(true);
  });

  it("갈 수 있는 곳이 하나도 없는 맵에서도 예외 없이 갈 수 없다는 결과", () => {
    const tiny: PlaceMap = {
      id: "COURTYARD",
      floor: { minX: 0, maxX: 0.2, minZ: 0, maxZ: 0.2 },
      walled: false,
      props: [],
      doors: [],
      seats: [],
    };
    expect(findPath(tiny, { x: 0, z: 0 }, { x: 1, z: 1 })).toEqual({
      reachable: false,
    });
  });

  it("시작 위치와 같은 곳을 찍으면 길이 0인 경로", () => {
    const result = mustFind(yard, { x: 1, z: 1 }, { x: 1, z: 1 });
    expect(pathLength(result.points)).toBe(0);
  });

  it("앞마당 시작 위치에서 성당 정문을 찍으면 문 영역에 도착", () => {
    const facade = yard.props.find((prop) => prop.kind === "CHURCH_FACADE")!;
    const tappedDoor = { x: 0, z: rectOf(facade).maxZ - 0.5 };
    const result = mustFind(yard, COURTYARD_START.position, tappedDoor);
    expect(findDoorAt(yard, result.goal)?.to).toBe("CHURCH");
    expectClearOfObstacles(yard, result.points);
  });

  it("성당 입구에서 모든 사용자 자리 근처까지 갈 수 있음", () => {
    const entry = yard.doors[0].arrival;
    const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
    for (const seat of playerSeats) {
      const result = mustFind(church, entry, frontOfSeat(church, seat));
      expect(findSeatNear(church, result.goal)).toBe(seat);
      expectClearOfObstacles(church, result.points);
    }
  });

  it("성당 안에서 신자석 너머 옆 통로로 갈 때 신자석을 돌아감", () => {
    const entry = yard.doors[0].arrival;
    const target = { x: -5.3, z: 1 };
    const result = mustFind(church, entry, target);
    expect(result.goal).toEqual(target);
    expect(result.points.length).toBeGreaterThan(2);
    expectClearOfObstacles(church, result.points);
  });

  it("성당 안에서 출입구로 돌아가 문 영역에 도착", () => {
    const result = mustFind(church, { x: 0.5, z: -5 }, { x: 0, z: 11 });
    expect(findDoorAt(church, result.goal)?.to).toBe("COURTYARD");
    expectClearOfObstacles(church, result.points);
  });

  it("여러 지점 사이의 경로가 모두 장애물과 겹치지 않음", () => {
    for (const map of [yard, church]) {
      const spots: Vec2[] = [];
      for (let x = map.floor.minX; x <= map.floor.maxX; x += 2.3) {
        for (let z = map.floor.minZ; z <= map.floor.maxZ; z += 2.9) {
          spots.push({ x, z });
        }
      }
      const start = map === yard ? COURTYARD_START.position : yard.doors[0].arrival;
      for (const spot of spots) {
        const result = mustFind(map, start, spot);
        expectClearOfObstacles(map, result.points);
      }
    }
  });
});

describe("경로 따라가기", () => {
  const corner: Path = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: 3 },
  ];

  it("출발 시점에는 시작 위치와 첫 구간 방향", () => {
    expect(followPath(corner, WALK_SPEED, 0)).toEqual({
      position: { x: 0, z: 0 },
      facing: { x: 1, z: 0 },
      arrived: false,
    });
  });

  it("간 거리가 음수면 시작 위치", () => {
    expect(samplePath(corner, -2).position).toEqual({ x: 0, z: 0 });
  });

  it("걷기 속도로 1초 뒤에는 그만큼 간 위치", () => {
    const sample = followPath(corner, WALK_SPEED, 1);
    expect(sample.position.x).toBeCloseTo(WALK_SPEED);
    expect(sample.position.z).toBeCloseTo(0);
    expect(sample.arrived).toBe(false);
  });

  it("뛰기 속도로 1초 뒤에는 꺾인 다음 구간 위에 있고 방향도 바뀜", () => {
    const sample = followPath(corner, RUN_SPEED, 1);
    expect(sample.position.x).toBeCloseTo(4);
    expect(sample.position.z).toBeCloseTo(RUN_SPEED - 4);
    expect(sample.facing).toEqual({ x: 0, z: 1 });
    expect(sample.arrived).toBe(false);
  });

  it("같은 시간이면 뛰기가 걷기보다 멀리 감", () => {
    const walked = followPath(corner, WALK_SPEED, 1.2).position;
    const ran = followPath(corner, RUN_SPEED, 1.2).position;
    expect(distance(corner[0], ran)).toBeGreaterThan(distance(corner[0], walked));
  });

  it("전체 길이를 다 가면 마지막 점에서 도착, 방향은 마지막 구간", () => {
    const seconds = pathLength(corner) / WALK_SPEED;
    for (const elapsed of [seconds, seconds + 10]) {
      expect(followPath(corner, WALK_SPEED, elapsed)).toEqual({
        position: { x: 4, z: 3 },
        facing: { x: 0, z: 1 },
        arrived: true,
      });
    }
  });

  it("도착 직전에는 아직 도착이 아님", () => {
    expect(samplePath(corner, pathLength(corner) - 0.01).arrived).toBe(false);
  });

  it("점 하나짜리 경로는 바로 도착이고 방향 없음", () => {
    expect(samplePath([{ x: 2, z: 2 }], 0)).toEqual({
      position: { x: 2, z: 2 },
      facing: null,
      arrived: true,
    });
  });

  it("앞마당 시작 위치에서 정문까지 걷기로 5~12초, 뛰면 그 절반쯤", () => {
    const result = findPath(yard, COURTYARD_START.position, { x: 0, z: -8 });
    if (!result.reachable) throw new Error("경로 없음");
    const length = pathLength(result.points);
    expect(length / WALK_SPEED).toBeGreaterThan(5);
    expect(length / WALK_SPEED).toBeLessThan(12);
    expect(length / RUN_SPEED).toBeLessThan(length / WALK_SPEED / 1.8);
  });
});
