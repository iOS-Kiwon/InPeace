import { CHARACTER_HEIGHT, STANDING_EYE_HEIGHT } from "./bodyScale";
import type { MassState } from "./massDirector";
import { GESTURE_LEAD_SECONDS, SCENES, type GestureKind, type Station } from "./massScript";
import { findPath, pathLength, samplePath, type Path } from "./pathfinder";
import {
  BODY_RADIUS,
  WORLD,
  frontOfSeat,
  rectOf,
  type PlaceMap,
  type Prop,
  type Seat,
  type Vec2,
} from "./worldMap";

export type ActorRole = "CONGREGATION" | "PRIEST" | "READER";

export type ActorPose = {
  id: string;
  role: ActorRole;
  position: Vec2;
  facing: Vec2;
  // 0은 섬, 1은 다 앉음
  sit: number;
  walking: boolean;
};

export type GestureMotion = { kind: GestureKind; seconds: number };

export type GestureCamera = {
  eye: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
};

export const ACTOR_WALK_SPEED = 1.8;
export const READER_SEAT_ID = "seat-0-L-1";
const SETTLE_SECONDS = 0.5;
const PEW_STAND_OFFSET = 0.55;
const AISLE_STAND_OFFSET = 0.5;
const SOUTH: Vec2 = { x: 0, z: 1 };
const NORTH: Vec2 = { x: 0, z: -1 };

const church = WORLD.CHURCH;

function propOf(map: PlaceMap, kind: Prop["kind"]): Prop {
  const found = map.props.find((prop) => prop.kind === kind);
  if (!found) throw new Error(`${kind} 없음`);
  return found;
}

function besideProp(prop: Prop, toward: Vec2): Vec2 {
  const reach = Math.abs(prop.size.x * toward.x + prop.size.z * toward.z) / 2 + BODY_RADIUS + 0.05;
  return { x: prop.center.x + toward.x * reach, z: prop.center.z + toward.z * reach };
}

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  z: a.z + (b.z - a.z) * t,
});

export function pewStandSpot(seat: Seat): Vec2 {
  return {
    x: seat.position.x + seat.facing.x * PEW_STAND_OFFSET,
    z: seat.position.z + seat.facing.z * PEW_STAND_OFFSET,
  };
}

// 미사가 끝나면 자리 안에서 걷기 시작하면 신자석을 뚫어 보이므로 통로 쪽으로 옮겨 세움
export function aisleSpotBeside(map: PlaceMap, seat: Seat): Vec2 {
  const aisle = propOf(map, "AISLE").center.x;
  return { x: aisle + Math.sign(seat.position.x - aisle) * AISLE_STAND_OFFSET, z: seat.position.z };
}

const readerSeat = church.seats.find((seat) => seat.id === READER_SEAT_ID)!;
const ambo = propOf(church, "AMBO");
const altar = propOf(church, "ALTAR");
const chair = propOf(church, "PRIEST_CHAIR");

type StationSpot = { stand: Vec2; sit: Vec2; facing: Vec2; routeEnd: Vec2 };

const STATIONS: Record<Station, StationSpot> = (() => {
  const spot = (stand: Vec2, facing: Vec2, sit = stand, routeEnd = stand): StationSpot => ({
    stand,
    sit,
    facing,
    routeEnd,
  });
  return {
    ENTRANCE: spot({ x: 0, z: church.floor.maxZ - 1.4 }, NORTH),
    ALTAR_FRONT: spot(besideProp(altar, SOUTH), NORTH),
    CHAIR: spot(besideProp(chair, SOUTH), SOUTH, chair.center),
    AMBO: spot(besideProp(ambo, NORTH), SOUTH),
    READER_SEAT: spot(
      pewStandSpot(readerSeat),
      readerSeat.facing,
      readerSeat.position,
      frontOfSeat(church, readerSeat),
    ),
  };
})();

// 독서대와 제대 사이는 몸이 겨우 지나는 틈이라 사제·독서자 동선에서는 막힌 곳으로 침
export const SANCTUARY_GAP = (() => {
  const a = rectOf(ambo);
  const b = rectOf(altar);
  const [left, right] = a.maxX < b.minX ? [a, b] : [b, a];
  return {
    minX: left.maxX,
    maxX: right.minX,
    minZ: Math.max(a.minZ, b.minZ),
    maxZ: Math.min(a.maxZ, b.maxZ),
  };
})();

const ROUTE_MAP: PlaceMap = {
  ...church,
  props: [
    ...church.props,
    {
      id: "sanctuary-gap",
      kind: "AISLE",
      center: {
        x: (SANCTUARY_GAP.minX + SANCTUARY_GAP.maxX) / 2,
        z: (SANCTUARY_GAP.minZ + SANCTUARY_GAP.maxZ) / 2,
      },
      size: {
        x: SANCTUARY_GAP.maxX - SANCTUARY_GAP.minX,
        z: SANCTUARY_GAP.maxZ - SANCTUARY_GAP.minZ,
      },
      height: 0,
      blocks: true,
    },
  ],
};

const routes = new Map<string, Path>();
export function actorRoute(from: Station, to: Station, fromSitting = false): Path {
  const key = `${from}>${to}>${fromSitting}`;
  let route = routes.get(key);
  if (!route) {
    const start = fromSitting ? STATIONS[from].sit : STATIONS[from].stand;
    const found = findPath(ROUTE_MAP, start, STATIONS[to].routeEnd);
    route = found.reachable ? found.points : [start, STATIONS[to].routeEnd];
    routes.set(key, route);
  }
  return route;
}

type ActorPlan = { initial: Station; legsOf: (scene: number) => { at: number; to: Station }[] };

const PRIEST_PLAN: ActorPlan = { initial: "ENTRANCE", legsOf: (i) => SCENES[i].priest.legs };
const READER_PLAN: ActorPlan = { initial: "READER_SEAT", legsOf: (i) => SCENES[i].reader };

const sceneStarts = SCENES.reduce<number[]>(
  (starts, scene, i) => [...starts, i === 0 ? 0 : starts[i - 1] + SCENES[i - 1].seconds],
  [],
);

function nowOf(state: MassState): number {
  if (state.leadIn > 0) return -state.leadIn;
  return sceneStarts[state.scene] + state.sceneElapsed;
}

function restSitOf(role: ActorRole, station: Station, state: MassState): number {
  if (station === "READER_SEAT") return 1 - state.standing;
  if (role !== "PRIEST" || station !== "CHAIR") return 0;
  const scene = SCENES[state.scene];
  const previous = SCENES[state.scene - 1];
  const sitsHere = scene.priest.sitsAtChair || (previous?.priest.sitsAtChair ?? false);
  return sitsHere && !state.ended ? 1 - state.standing : 0;
}

function restPose(id: string, role: ActorRole, station: Station, state: MassState): ActorPose {
  const spot = STATIONS[station];
  const sit = restSitOf(role, station, state);
  return { id, role, position: lerp(spot.stand, spot.sit, sit), facing: spot.facing, sit, walking: false };
}

function actorPose(id: string, role: ActorRole, plan: ActorPlan, state: MassState): ActorPose {
  const now = nowOf(state);
  let station = plan.initial;
  let active: { from: Station; to: Station; start: number } | null = null;
  for (let i = 0; i < SCENES.length; i++) {
    for (const leg of plan.legsOf(i)) {
      const start = sceneStarts[i] + leg.at;
      if (start > now) break;
      active = { from: station, to: leg.to, start };
      station = leg.to;
    }
  }
  if (!active) return restPose(id, role, station, state);

  const startSit = restSitOf(role, active.from, state);
  const route = actorRoute(active.from, active.to, startSit > 0.5);
  const since = now - active.start;
  const traveled = since * ACTOR_WALK_SPEED;
  const length = pathLength(route);
  if (traveled < length) {
    const sample = samplePath(route, traveled);
    return {
      id,
      role,
      position: sample.position,
      facing: sample.facing ?? STATIONS[active.to].facing,
      sit: Math.max(0, startSit * (1 - since / SETTLE_SECONDS)),
      walking: true,
    };
  }
  const rest = restPose(id, role, active.to, state);
  const settle = Math.min(1, (since - length / ACTOR_WALK_SPEED) / SETTLE_SECONDS);
  return { ...rest, position: lerp(route[route.length - 1], rest.position, settle) };
}

function congregationPose(seat: Seat, state: MassState | null): ActorPose {
  const standing = state?.standing ?? 0;
  return {
    id: seat.id,
    role: "CONGREGATION",
    position: lerp(seat.position, pewStandSpot(seat), standing),
    facing: seat.facing,
    sit: 1 - standing,
    walking: false,
  };
}

// 미사 전에는 사제가 없고, 독서자도 신자석에 앉아 있음
export function actorPoses(map: PlaceMap, state: MassState | null): ActorPose[] {
  if (map.id !== church.id) return [];
  const congregation = map.seats
    .filter((seat) => seat.occupant === "NPC")
    .map((seat) => (seat.id === READER_SEAT_ID && state ? null : congregationPose(seat, state)))
    .filter((pose): pose is ActorPose => pose !== null);
  if (!state) return congregation;
  return [
    ...congregation,
    actorPose(READER_SEAT_ID, "READER", READER_PLAN, state),
    actorPose("priest", "PRIEST", PRIEST_PLAN, state),
  ];
}

export function gestureMotionOf(state: MassState | null): GestureMotion | null {
  if (!state?.gesture) return null;
  return { kind: state.gesture.kind, seconds: state.gesture.elapsed - GESTURE_LEAD_SECONDS };
}

export const GESTURE_FOV_DEGREES = 50;
// 오른팔 팔꿈치가 몸 오른쪽으로 나오므로 카메라가 몸 가운데보다 조금 오른쪽을 봄
const GESTURE_AIM_RIGHT = 0.1;
const GESTURE_DISTANCE = 2.2;
const GESTURE_LEFT = 0.6;

// 시연 카메라는 내 캐릭터 앞에서 조금 왼쪽에 섬. 오른손이 몸을 가로질러 짚으므로 오른쪽에서 보면 팔이 손을 가림
// 사용자 자리 앞 칸은 줄마다 비어 있어 신자 머리가 끼지 않음
export function gestureCameraOf(seat: Seat): GestureCamera {
  const stand = pewStandSpot(seat);
  const { x: fx, z: fz } = seat.facing;
  const right = { x: -fz, z: fx };
  return {
    eye: {
      x: stand.x + fx * GESTURE_DISTANCE - right.x * GESTURE_LEFT,
      y: STANDING_EYE_HEIGHT,
      z: stand.z + fz * GESTURE_DISTANCE - right.z * GESTURE_LEFT,
    },
    target: { x: stand.x + right.x * GESTURE_AIM_RIGHT, y: CHARACTER_HEIGHT * 0.55, z: stand.z + right.z * GESTURE_AIM_RIGHT },
  };
}
