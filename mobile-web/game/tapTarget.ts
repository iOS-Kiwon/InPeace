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

// 탭한 화면 점의 바닥 좌표와 맞힌 소품 id
export type TapHit = { point: Vec2; propId: string | null };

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

// 건물 위쪽이나 그 너머 하늘을 탭하면 바닥과 만나는 점이 건물 뒤로 넘어가므로 문 달린 건물은 문으로 보냄
export function tapTarget(map: PlaceMap, hit: TapHit): Vec2 {
  const onFloor = clampTo(map.floor, hit.point);
  const prop =
    map.props.find((candidate) => candidate.id === hit.propId) ??
    map.props.find((candidate) => candidate.blocks && contains(rectOf(candidate), onFloor));
  if (!prop) return hit.point;
  const door = doorBeside(map, prop);
  if (door) return centerOf(door.area);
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
