import { describe, expect, it } from "vitest";
import {
  BODY_RADIUS,
  COURTYARD_START,
  SIT_RANGE,
  WORLD,
  distance,
  findDoorAt,
  findSeatNear,
  frontOfSeat,
  isWalkable,
  nearestWalkable,
  rectOf,
  type PlaceId,
  type PropKind,
} from "./worldMap";

const PLACES: PlaceId[] = ["COURTYARD", "CHURCH"];

function kindsOf(place: PlaceId): Set<PropKind> {
  return new Set(WORLD[place].props.map((prop) => prop.kind));
}

describe("맵 데이터", () => {
  it("앞마당에 성당 외벽, 나무, 화단, 벤치, 길이 있음", () => {
    const kinds = kindsOf("COURTYARD");
    for (const kind of ["CHURCH_FACADE", "TREE", "FLOWER_BED", "BENCH", "PATH"] as const) {
      expect(kinds.has(kind)).toBe(true);
    }
  });

  it("성당 내부에 중앙 통로, 신자석, 제대, 독서대, 사제석, 십자가가 있음", () => {
    const kinds = kindsOf("CHURCH");
    for (const kind of ["AISLE", "PEW", "ALTAR", "AMBO", "PRIEST_CHAIR", "CROSS"] as const) {
      expect(kinds.has(kind)).toBe(true);
    }
    expect(WORLD.CHURCH.walled).toBe(true);
  });

  it("신자석은 중앙 통로 좌우에 여러 줄", () => {
    const pews = WORLD.CHURCH.props.filter((prop) => prop.kind === "PEW");
    const left = pews.filter((pew) => rectOf(pew).maxX < 0);
    const right = pews.filter((pew) => rectOf(pew).minX > 0);
    expect(left.length).toBeGreaterThanOrEqual(3);
    expect(right.length).toBe(left.length);
  });

  it("모든 소품이 바닥 안에 있고 id가 겹치지 않음", () => {
    for (const place of PLACES) {
      const map = WORLD[place];
      const ids = map.props.map((prop) => prop.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const prop of map.props) {
        const rect = rectOf(prop);
        expect(rect.minX).toBeGreaterThanOrEqual(map.floor.minX);
        expect(rect.maxX).toBeLessThanOrEqual(map.floor.maxX);
        expect(rect.minZ).toBeGreaterThanOrEqual(map.floor.minZ);
        expect(rect.maxZ).toBeLessThanOrEqual(map.floor.maxZ);
      }
    }
  });

  // nearestWalkable은 몸 두께만큼 키운 장애물끼리 겹치지 않는다는 전제로 가장 가까운 곳을 찾음
  it("막는 소품끼리는 몸 두께 2배보다 넓게 떨어져 있음", () => {
    for (const place of PLACES) {
      const blocking = WORLD[place].props.filter((prop) => prop.blocks);
      for (let i = 0; i < blocking.length; i++) {
        for (let j = i + 1; j < blocking.length; j++) {
          const a = rectOf(blocking[i]);
          const b = rectOf(blocking[j]);
          const gapX = Math.max(a.minX - b.maxX, b.minX - a.maxX);
          const gapZ = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ);
          const gap = Math.max(gapX, gapZ);
          if (gap <= 2 * BODY_RADIUS) {
            throw new Error(`${blocking[i].id}와 ${blocking[j].id} 사이가 ${gap}m`);
          }
        }
      }
    }
  });

  it("앞마당 시작 위치는 갈 수 있는 곳이고 문 영역 밖", () => {
    expect(isWalkable(WORLD.COURTYARD, COURTYARD_START.position)).toBe(true);
    expect(findDoorAt(WORLD.COURTYARD, COURTYARD_START.position)).toBeNull();
  });
});

describe("문", () => {
  it("두 장소의 문이 서로를 가리킴", () => {
    expect(WORLD.COURTYARD.doors.map((door) => door.to)).toEqual(["CHURCH"]);
    expect(WORLD.CHURCH.doors.map((door) => door.to)).toEqual(["COURTYARD"]);
  });

  it("통과 뒤 서는 위치는 갈 수 있는 곳이고 그쪽 문 영역 밖이라 곧바로 되돌아가지 않음", () => {
    for (const place of PLACES) {
      for (const door of WORLD[place].doors) {
        const destination = WORLD[door.to];
        expect(isWalkable(destination, door.arrival)).toBe(true);
        expect(findDoorAt(destination, door.arrival)).toBeNull();
        expect(Math.hypot(door.arrivalFacing.x, door.arrivalFacing.z)).toBeCloseTo(1);
      }
    }
  });

  it("문 영역 안에 갈 수 있는 곳이 있음", () => {
    for (const place of PLACES) {
      const map = WORLD[place];
      for (const door of map.doors) {
        const center = {
          x: (door.area.minX + door.area.maxX) / 2,
          z: (door.area.minZ + door.area.maxZ) / 2,
        };
        const reachable = nearestWalkable(map, center);
        expect(reachable).not.toBeNull();
        expect(findDoorAt(map, reachable!)).toBe(door);
      }
    }
  });

  it("문 영역 밖에서는 문을 찾지 못함", () => {
    expect(findDoorAt(WORLD.COURTYARD, { x: 5, z: 5 })).toBeNull();
  });
});

describe("신자석 자리", () => {
  const church = WORLD.CHURCH;
  const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
  const npcSeats = church.seats.filter((seat) => seat.occupant === "NPC");

  it("사용자 자리와 NPC 자리가 따로 있고 위치가 겹치지 않음", () => {
    expect(playerSeats.length).toBeGreaterThan(0);
    expect(npcSeats.length).toBeGreaterThanOrEqual(3);
    const keys = church.seats.map((seat) => `${seat.position.x},${seat.position.z}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("모든 자리가 자기 신자석 위에 있고 제대 쪽을 바라봄", () => {
    const altar = church.props.find((prop) => prop.kind === "ALTAR")!;
    for (const seat of church.seats) {
      const pew = church.props.find((prop) => prop.id === seat.pewId)!;
      const rect = rectOf(pew);
      expect(seat.position.x).toBeGreaterThan(rect.minX);
      expect(seat.position.x).toBeLessThan(rect.maxX);
      expect(seat.position.z).toBeGreaterThanOrEqual(rect.minZ);
      expect(seat.position.z).toBeLessThanOrEqual(rect.maxZ);
      expect(seat.facing).toEqual({ x: 0, z: -1 });
      expect(altar.center.z).toBeLessThan(seat.position.z);
    }
  });

  it("사용자 자리 앞에 서면 그 자리를 찾음", () => {
    for (const seat of playerSeats) {
      const beside = frontOfSeat(church, seat);
      expect(isWalkable(church, beside)).toBe(true);
      expect(distance(beside, seat.position)).toBeLessThanOrEqual(SIT_RANGE);
      expect(findSeatNear(church, beside)).toBe(seat);
    }
  });

  it("신자석 사이에 서면 앉는 면이 이쪽을 향한 자리를 고름", () => {
    const front = playerSeats.find((seat) => seat.id === "seat-3-R-0")!;
    const back = playerSeats.find((seat) => seat.id === "seat-4-R-0")!;
    const between = { x: front.position.x, z: (front.position.z + back.position.z) / 2 };
    expect(distance(between, front.position)).toBeCloseTo(distance(between, back.position));
    expect(findSeatNear(church, between)).toBe(back);
  });

  it("중앙 통로 한가운데에서는 좌우 어느 자리도 잡지 않음", () => {
    for (const seat of playerSeats) {
      expect(findSeatNear(church, { x: 0, z: seat.position.z })).toBeNull();
    }
  });

  it("멀리서는 자리를 찾지 못함", () => {
    expect(findSeatNear(church, church.doors[0].arrival)).toBeNull();
    expect(findSeatNear(church, { x: 0, z: -9.5 })).toBeNull();
    expect(findSeatNear(WORLD.COURTYARD, COURTYARD_START.position)).toBeNull();
  });

  it("NPC 자리는 가까이 가도 앉을 자리로 나오지 않음", () => {
    for (const seat of npcSeats) {
      expect(findSeatNear(church, seat.position)?.occupant ?? "PLAYER").toBe("PLAYER");
    }
  });
});

describe("갈 수 있는 곳 판정", () => {
  const yard = WORLD.COURTYARD;

  it("장애물 안과 몸 두께 안쪽은 못 감", () => {
    const tree = yard.props.find((prop) => prop.kind === "TREE")!;
    const rect = rectOf(tree);
    expect(isWalkable(yard, tree.center)).toBe(false);
    expect(isWalkable(yard, { x: rect.maxX + BODY_RADIUS / 2, z: tree.center.z })).toBe(false);
    expect(isWalkable(yard, { x: rect.maxX + BODY_RADIUS + 0.01, z: tree.center.z })).toBe(true);
  });

  it("바닥 밖과 가장자리의 몸 두께 안쪽은 못 감", () => {
    expect(isWalkable(yard, { x: yard.floor.maxX + 1, z: 0 })).toBe(false);
    expect(isWalkable(yard, { x: yard.floor.maxX - BODY_RADIUS / 2, z: 5 })).toBe(false);
  });

  it("길과 중앙 통로는 막지 않음", () => {
    expect(isWalkable(yard, { x: 0, z: 2 })).toBe(true);
    expect(isWalkable(WORLD.CHURCH, { x: 0, z: 1 })).toBe(true);
  });

  it("갈 수 있는 곳은 그대로 돌려줌", () => {
    expect(nearestWalkable(yard, { x: 1, z: 5 })).toEqual({ x: 1, z: 5 });
  });

  it("장애물 안을 찍으면 그 장애물 바로 옆의 갈 수 있는 곳", () => {
    const bed = yard.props.find((prop) => prop.id === "flower-bed-w")!;
    const tapped = { x: bed.center.x, z: bed.center.z + 0.3 };
    const result = nearestWalkable(yard, tapped)!;
    expect(isWalkable(yard, result)).toBe(true);
    expect(result.x).toBeCloseTo(tapped.x);
    expect(result.z).toBeCloseTo(rectOf(bed).maxZ + BODY_RADIUS);
  });

  it("바닥 밖을 찍으면 바닥 안쪽 가장 가까운 곳", () => {
    const result = nearestWalkable(yard, { x: 30, z: 5 })!;
    expect(result.x).toBeCloseTo(yard.floor.maxX - BODY_RADIUS);
    expect(result.z).toBeCloseTo(5);
  });

  it("찾은 곳이 촘촘히 훑어 찾은 가장 가까운 갈 수 있는 곳보다 멀지 않음", () => {
    const taps = [
      { x: 0, z: -40 },
      { x: 0, z: -10 },
      { x: -6.9, z: -11.5 },
      { x: 20, z: -20 },
      { x: -5, z: -4 },
      { x: 6.1, z: 0.4 },
      { x: -2.9, z: 1 },
      { x: 4.4, z: 3 },
      { x: 0.2, z: -7.4 },
      { x: 3, z: -9 },
    ];
    for (const map of [yard, WORLD.CHURCH]) {
      for (const tap of taps) {
        let bruteForce = Infinity;
        for (let x = map.floor.minX; x <= map.floor.maxX; x += 0.05) {
          for (let z = map.floor.minZ; z <= map.floor.maxZ; z += 0.05) {
            const spot = { x, z };
            if (isWalkable(map, spot)) {
              bruteForce = Math.min(bruteForce, distance(spot, tap));
            }
          }
        }
        const result = nearestWalkable(map, tap)!;
        expect(isWalkable(map, result)).toBe(true);
        expect(distance(result, tap)).toBeLessThanOrEqual(bruteForce + 1e-6);
      }
    }
  });
});
