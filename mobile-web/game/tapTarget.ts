import {
  distance,
  frontOfSeat,
  rectOf,
  type Door,
  type PlaceMap,
  type Prop,
  type Rect,
  type Seat,
  type Vec2,
} from "./worldMap";

// 탭한 화면 점의 바닥 좌표, 맞은 높이, 맞힌 소품 id
export type TapHit = { point: Vec2; height: number; propId: string | null };

// 문 옆 이만큼까지 벽 아래쪽을 탭해도 문을 노린 것으로 침
const DOOR_REACH = 0.8;
// 건물 높이에서 이 비율보다 위를 맞히면 벽 앞이 아니라 건물 자체를 탭한 것으로 침
const UPPER_WALL = 0.6;

const TOUCH = 1e-6;

function contains(rect: Rect, point: Vec2): boolean {
  return (
    point.x >= rect.minX &&
    point.x <= rect.maxX &&
    point.z >= rect.minZ &&
    point.z <= rect.maxZ
  );
}

function clampTo(rect: Rect, point: Vec2): Vec2 {
  return {
    x: Math.min(rect.maxX, Math.max(rect.minX, point.x)),
    z: Math.min(rect.maxZ, Math.max(rect.minZ, point.z)),
  };
}

function touches(a: Rect, b: Rect): boolean {
  const overlapX = a.minX <= b.maxX + TOUCH && b.minX <= a.maxX + TOUCH;
  const overlapZ = a.minZ <= b.maxZ + TOUCH && b.minZ <= a.maxZ + TOUCH;
  return overlapX && overlapZ;
}

function doorBeside(map: PlaceMap, prop: Prop): Door | null {
  if (!prop.blocks) return null;
  const rect = rectOf(prop);
  return map.doors.find((door) => touches(door.area, rect)) ?? null;
}

function centerOf(rect: Rect): Vec2 {
  return { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 };
}

function aimsAtDoor(hit: TapHit, prop: Prop, door: Door): boolean {
  if (hit.propId !== prop.id) return true;
  if (hit.height >= prop.height * UPPER_WALL) return true;
  const doorRect = door.area;
  return hit.point.x >= doorRect.minX - DOOR_REACH && hit.point.x <= doorRect.maxX + DOOR_REACH;
}

// 건물 위쪽이나 그 너머 하늘을 탭하면 바닥과 만나는 점이 건물 뒤로 넘어가므로 문 달린 건물은 문으로 보냄
// 벽 아래쪽을 문에서 떨어진 곳에 탭하면 벽 앞으로만 감
export function tapTarget(map: PlaceMap, hit: TapHit): Vec2 {
  const onFloor = clampTo(map.floor, hit.point);
  const prop =
    map.props.find((candidate) => candidate.id === hit.propId) ??
    map.props.find((candidate) => candidate.blocks && contains(rectOf(candidate), onFloor));
  if (!prop) return hit.point;
  const door = doorBeside(map, prop);
  if (door) return aimsAtDoor(hit, prop, door) ? centerOf(door.area) : hit.point;
  if (prop.kind !== "PEW") return hit.point;
  // 신자석 어디를 탭해도 앉을 수 있는 자리 앞으로. 가장 가까운 빈 곳은 등받이 뒤일 수도 있고,
  // 사용자 자리가 없는 신자석이면 왜 못 앉는지 알 수 없으므로 가장 가까운 사용자 자리로 보냄
  const playerSeats = map.seats.filter((candidate) => candidate.occupant === "PLAYER");
  const seat =
    playerSeats.find((candidate) => candidate.pewId === prop.id) ??
    playerSeats.reduce<Seat | null>(
      (best, candidate) =>
        !best || distance(candidate.position, hit.point) < distance(best.position, hit.point)
          ? candidate
          : best,
      null,
    );
  return seat ? frontOfSeat(map, seat) : hit.point;
}
