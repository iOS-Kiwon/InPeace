import { BODY_RADIUS } from "./bodyScale";

export { BODY_RADIUS };

export type Vec2 = { x: number; z: number };

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };

export type PlaceId = "COURTYARD" | "CHURCH";

export type PropKind =
  | "CHURCH_FACADE"
  | "TREE"
  | "FLOWER_BED"
  | "BENCH"
  | "PATH"
  | "PEW"
  | "AISLE"
  | "ALTAR"
  | "AMBO"
  | "PRIEST_CHAIR"
  | "CROSS"
  | "TABERNACLE";

export type Prop = {
  id: string;
  kind: PropKind;
  center: Vec2;
  size: Vec2;
  height: number;
  blocks: boolean;
};

export type Door = {
  id: string;
  area: Rect;
  to: PlaceId;
  arrival: Vec2;
  arrivalFacing: Vec2;
};

export type Seat = {
  id: string;
  pewId: string;
  occupant: "PLAYER" | "NPC";
  position: Vec2;
  facing: Vec2;
};

export type PlaceMap = {
  id: PlaceId;
  floor: Rect;
  walled: boolean;
  props: Prop[];
  doors: Door[];
  seats: Seat[];
};

// 좌표 단위는 미터. x는 오른쪽, z는 화면 앞쪽(남쪽)이 양수. 장소마다 원점이 따로임
export const SIT_RANGE = 1.5;

const EPSILON = 1e-6;
const NORTH: Vec2 = { x: 0, z: -1 };
const SOUTH: Vec2 = { x: 0, z: 1 };

function prop(
  id: string,
  kind: PropKind,
  center: [number, number],
  size: [number, number],
  height: number,
  blocks = true,
): Prop {
  return {
    id,
    kind,
    center: { x: center[0], z: center[1] },
    size: { x: size[0], z: size[1] },
    height,
    blocks,
  };
}

const COURTYARD: PlaceMap = {
  id: "COURTYARD",
  floor: { minX: -9, maxX: 9, minZ: -12, maxZ: 12 },
  walled: false,
  props: [
    prop("facade", "CHURCH_FACADE", [0, -10], [14, 4], 5),
    prop("path", "PATH", [0, 2], [2.4, 20], 0.02, false),
    prop("tree-nw", "TREE", [-5, -4], [1.2, 1.2], 3.2),
    prop("tree-ne", "TREE", [5, -4], [1.2, 1.2], 3.2),
    prop("tree-sw", "TREE", [-6, 6], [1.2, 1.2], 3.2),
    prop("tree-se", "TREE", [6, 7], [1.2, 1.2], 3.2),
    prop("flower-bed-w", "FLOWER_BED", [-3.5, 2], [2.4, 1.2], 0.4),
    prop("flower-bed-e", "FLOWER_BED", [3.5, 2], [2.4, 1.2], 0.4),
    prop("bench-w", "BENCH", [-6, 0], [0.8, 2], 0.9),
    prop("bench-e", "BENCH", [6, 0], [0.8, 2], 0.9),
  ],
  doors: [
    {
      id: "church-front-door",
      area: { minX: -1.2, maxX: 1.2, minZ: -8, maxZ: -6.9 },
      to: "CHURCH",
      arrival: { x: 0, z: 8.5 },
      arrivalFacing: NORTH,
    },
  ],
  seats: [],
};

export const COURTYARD_START: { position: Vec2; facing: Vec2 } = {
  position: { x: 0, z: 8 },
  facing: SOUTH,
};

const PEW_ROW_Z = [-3, -1, 1, 3, 5];
const PEW_CENTER_X = 3.075;
const PEW_WIDTH = 3.75;
const PEW_HEIGHT = 0.5;
// 칸 1을 통로에서 조금 떨어뜨려야 그 칸 신자 머리가 사제석·독서대로 가는 시선 밖에 놓임
const SEAT_X = [1.7, 2.8, 3.72, 4.64];
// 세로 화면 1인칭에서 제대·독서대·사제석이 한 화면에 들어오는 뒤쪽 줄의 통로 쪽 칸만 사용자 자리
const PLAYER_ROWS = new Set([3, 4]);
// "줄-좌우-칸" 형식. 통로 쪽 칸(0)은 뒷줄에서 사제·독서자를 보는 시선을 머리로 가리므로 비워 둠
const NPC_SEAT_KEYS = new Set([
  "0-L-1",
  "0-L-2",
  "0-L-3",
  "0-R-1",
  "0-R-2",
  "0-R-3",
  "1-L-1",
  "1-L-2",
  "1-R-1",
  "1-R-3",
  "2-L-2",
  "2-L-3",
  "2-R-1",
  "2-R-2",
  "2-R-3",
  "3-L-2",
  "3-L-3",
  "3-R-2",
  "3-R-3",
  "4-L-3",
  "4-R-2",
]);

const pews: Prop[] = [];
const seats: Seat[] = [];
PEW_ROW_Z.forEach((z, row) => {
  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? -1 : 1;
    const pewId = `pew-${row}-${side}`;
    pews.push(prop(pewId, "PEW", [sign * PEW_CENTER_X, z], [PEW_WIDTH, 0.7], PEW_HEIGHT));
    SEAT_X.forEach((x, slot) => {
      const key = `${row}-${side}-${slot}`;
      const occupant =
        slot === 0 && PLAYER_ROWS.has(row) ? "PLAYER" : NPC_SEAT_KEYS.has(key) ? "NPC" : null;
      if (!occupant) return;
      seats.push({
        id: `seat-${key}`,
        pewId,
        occupant,
        position: { x: sign * x, z },
        facing: NORTH,
      });
    });
  }
});

const CHURCH: PlaceMap = {
  id: "CHURCH",
  floor: { minX: -6, maxX: 6, minZ: -11, maxZ: 11 },
  walled: true,
  props: [
    prop("aisle", "AISLE", [0, 2.5], [2, 17], 0.02, false),
    prop("cross", "CROSS", [0, -10.9], [1.4, 0.2], 2.4, false),
    // 감실은 십자고상 아래 받침대 위. 옆에 감실등
    prop("tabernacle", "TABERNACLE", [0, -10.4], [1.3, 0.6], 1.54),
    prop("altar", "ALTAR", [0, -7.5], [2.4, 1.1], 0.7),
    prop("ambo", "AMBO", [-2.4, -6.8], [0.8, 0.8], 0.75),
    prop("priest-chair", "PRIEST_CHAIR", [2.4, -9], [0.9, 0.9], 1.3),
    ...pews,
  ],
  doors: [
    {
      id: "church-exit",
      area: { minX: -1.2, maxX: 1.2, minZ: 10, maxZ: 11 },
      to: "COURTYARD",
      arrival: { x: 0, z: -5.5 },
      arrivalFacing: SOUTH,
    },
  ],
  seats,
};

export const WORLD: Record<PlaceId, PlaceMap> = { COURTYARD, CHURCH };

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function rectOf(target: Prop): Rect {
  return {
    minX: target.center.x - target.size.x / 2,
    maxX: target.center.x + target.size.x / 2,
    minZ: target.center.z - target.size.z / 2,
    maxZ: target.center.z + target.size.z / 2,
  };
}

function grow(rect: Rect, amount: number): Rect {
  return {
    minX: rect.minX - amount,
    maxX: rect.maxX + amount,
    minZ: rect.minZ - amount,
    maxZ: rect.maxZ + amount,
  };
}

function contains(rect: Rect, point: Vec2): boolean {
  return (
    point.x >= rect.minX &&
    point.x <= rect.maxX &&
    point.z >= rect.minZ &&
    point.z <= rect.maxZ
  );
}

// 몸 중심이 들어갈 수 없는 영역. 장애물을 몸 두께만큼 키운 것
export function blockedRects(map: PlaceMap): Rect[] {
  return map.props
    .filter((target) => target.blocks)
    .map((target) => grow(rectOf(target), BODY_RADIUS));
}

// 몸 중심이 있을 수 있는 바닥 범위. 바닥 가장자리에서 몸 두께만큼 안쪽
export function walkableBounds(map: PlaceMap): Rect {
  return grow(map.floor, -BODY_RADIUS);
}

// 막힌 영역의 경계선 위는 갈 수 있는 곳으로 침. 길 찾기가 모서리를 스치며 돌아가기 때문
export function isWalkable(map: PlaceMap, point: Vec2): boolean {
  if (!contains(grow(walkableBounds(map), EPSILON), point)) return false;
  return !blockedRects(map).some((rect) => contains(grow(rect, -EPSILON), point));
}

export function walkableCorners(map: PlaceMap): Vec2[] {
  return blockedRects(map)
    .flatMap((rect) => [
      { x: rect.minX, z: rect.minZ },
      { x: rect.maxX, z: rect.minZ },
      { x: rect.minX, z: rect.maxZ },
      { x: rect.maxX, z: rect.maxZ },
    ])
    .filter((corner) => isWalkable(map, corner));
}

export function nearestWalkable(map: PlaceMap, point: Vec2): Vec2 | null {
  const bounds = walkableBounds(map);
  const clamped = {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
    z: Math.min(bounds.maxZ, Math.max(bounds.minZ, point.z)),
  };
  if (isWalkable(map, clamped)) return clamped;

  const candidates = walkableCorners(map);
  for (const rect of blockedRects(map)) {
    if (!contains(rect, clamped)) continue;
    candidates.push(
      { x: rect.minX, z: clamped.z },
      { x: rect.maxX, z: clamped.z },
      { x: clamped.x, z: rect.minZ },
      { x: clamped.x, z: rect.maxZ },
    );
  }

  let best: Vec2 | null = null;
  for (const candidate of candidates) {
    if (!isWalkable(map, candidate)) continue;
    if (!best || distance(candidate, point) < distance(best, point)) {
      best = candidate;
    }
  }
  return best;
}

export function findDoorAt(map: PlaceMap, point: Vec2): Door | null {
  return map.doors.find((door) => contains(door.area, point)) ?? null;
}

// 자리가 붙은 신자석 앞, 몸이 닿지 않는 가장 가까운 곳
export function frontOfSeat(map: PlaceMap, seat: Seat): Vec2 {
  const pew = map.props.find((candidate) => candidate.id === seat.pewId);
  const reach = (pew ? Math.abs(pew.size.x * seat.facing.x) + Math.abs(pew.size.z * seat.facing.z) : 0) / 2 + BODY_RADIUS;
  return {
    x: seat.position.x + seat.facing.x * reach,
    z: seat.position.z + seat.facing.z * reach,
  };
}

// 신자석 사이에 서면 앞뒤 자리가 같은 거리가 되므로, 앉는 면이 이쪽을 향한 자리를 먼저 고름
export function findSeatNear(map: PlaceMap, point: Vec2): Seat | null {
  const rank = (seat: Seat) => {
    const inFront =
      (point.x - seat.position.x) * seat.facing.x + (point.z - seat.position.z) * seat.facing.z > 0;
    return (inFront ? 0 : SIT_RANGE * 2) + distance(seat.position, point);
  };
  let best: Seat | null = null;
  for (const seat of map.seats) {
    if (seat.occupant !== "PLAYER") continue;
    if (distance(seat.position, point) > SIT_RANGE) continue;
    if (!best || rank(seat) < rank(best)) best = seat;
  }
  return best;
}
