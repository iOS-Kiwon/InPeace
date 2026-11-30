import { STANDING_EYE_HEIGHT } from "./bodyScale";
import { rectOf, type PlaceMap, type PropKind, type Seat, type Vec2 } from "./worldMap";

export { SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT } from "./bodyScale";
// 제대 앞에 선 사제의 눈높이를 바라봄
export const GAZE_HEIGHT = STANDING_EYE_HEIGHT;
export const FIRST_PERSON_FOV_DEGREES = 72;
// 가장 좁게 보는 기준 화면 390x844
export const NARROWEST_ASPECT = 390 / 844;

const SANCTUARY: PropKind[] = ["ALTAR", "AMBO", "PRIEST_CHAIR"];
const GAZE_DISTANCE = 10;

export function horizontalFov(aspect: number): number {
  const half = (FIRST_PERSON_FOV_DEGREES * Math.PI) / 360;
  return 2 * Math.atan(Math.tan(half) * aspect);
}

// 자리에서 본 방향각. 자리가 바라보는 쪽이 0, 오른쪽이 양수
function bearingsOf(map: PlaceMap, seat: Seat): number[] {
  const forward = seat.facing;
  const right = { x: -forward.z, z: forward.x };
  return map.props
    .filter((prop) => SANCTUARY.includes(prop.kind))
    .flatMap((prop) => {
      const rect = rectOf(prop);
      return [
        { x: rect.minX, z: rect.minZ },
        { x: rect.maxX, z: rect.minZ },
        { x: rect.minX, z: rect.maxZ },
        { x: rect.maxX, z: rect.maxZ },
      ];
    })
    .map((corner) => {
      const dx = corner.x - seat.position.x;
      const dz = corner.z - seat.position.z;
      return Math.atan2(dx * right.x + dz * right.z, dx * forward.x + dz * forward.z);
    });
}

export function sanctuarySpread(map: PlaceMap, seat: Seat): number {
  const bearings = bearingsOf(map, seat);
  return Math.max(...bearings) - Math.min(...bearings);
}

// 제대·독서대·사제석이 좌우로 고르게 들어오도록 양 끝 방향의 가운데를 바라봄
export function firstPersonGaze(map: PlaceMap, seat: Seat): Vec2 {
  const bearings = bearingsOf(map, seat);
  const middle = (Math.max(...bearings) + Math.min(...bearings)) / 2;
  const forward = seat.facing;
  const right = { x: -forward.z, z: forward.x };
  const along = Math.cos(middle) * GAZE_DISTANCE;
  const across = Math.sin(middle) * GAZE_DISTANCE;
  return {
    x: seat.position.x + forward.x * along + right.x * across,
    z: seat.position.z + forward.z * along + right.z * across,
  };
}

// 기준 화면보다 좁은 화면에서는 세로 화각을 넓혀 좌우 화각을 기준 화면만큼 유지함
export function firstPersonVerticalFov(aspect: number): number {
  const keep = horizontalFov(NARROWEST_ASPECT) / 2;
  const needed = (2 * Math.atan(Math.tan(keep) / aspect) * 180) / Math.PI;
  return Math.max(FIRST_PERSON_FOV_DEGREES, needed);
}
