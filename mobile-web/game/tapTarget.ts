import { rectOf, type Door, type PlaceMap, type Prop, type Rect, type Vec2 } from "./worldMap";

// 화면 점에서 쏜 선이 처음 맞은 곳. 소품을 맞혔으면 그 소품 id, 바닥·벽·하늘이면 null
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
  const door = prop ? doorBeside(map, prop) : null;
  return door ? centerOf(door.area) : hit.point;
}
