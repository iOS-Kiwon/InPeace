import {
  INITIAL_FLOW_STATE,
  canShowSitButton,
  cameraViewOf,
  decideMove,
  transition,
  type CameraView,
  type FlowEvent,
  type FlowState,
} from "./experienceFlow";
import {
  SEATED_EYE_HEIGHT,
  STANDING_EYE_HEIGHT,
  firstPersonGaze,
} from "./firstPersonView";
import { startMass, stepMass, type MassState } from "./massDirector";
import { MASS_END_NOTICE, SCENES, type LiturgyPart, type Speaker } from "./massScript";
import {
  actorPoses,
  aisleSpotBeside,
  gestureCameraOf,
  gestureMotionOf,
  pewStandSpot,
  type ActorPose,
  type GestureCamera,
  type GestureMotion,
} from "./massStaging";
import { findPath, samplePath, type Path } from "./pathfinder";
import { tapTarget, type TapHit } from "./tapTarget";
import {
  COURTYARD_START,
  WORLD,
  findDoorAt,
  distance,
  findSeatNear,
  frontOfSeat,
  type Door,
  type PlaceId,
  type Seat,
  type Vec2,
} from "./worldMap";

export type Move = {
  path: Path;
  goal: Vec2;
  traveled: number;
  speed: number;
  running: boolean;
};

export type Transit =
  | { phase: "LEAVING"; remaining: number; door: Door }
  | { phase: "ARRIVING"; remaining: number };

// keep인 안내는 다른 안내에 덮여도 남은 시간을 기억했다가 다시 띄움
export type Notice = { text: string; remaining: number; keep: boolean };

export type GameSession = {
  flow: FlowState;
  place: PlaceId;
  position: Vec2;
  facing: Vec2;
  move: Move | null;
  transit: Transit | null;
  notice: Notice | null;
  waitingNotice: Notice | null;
  hintVisible: boolean;
  // 마지막으로 앉았던 자리. 일어선 뒤에도 남음
  lastSeat: Seat | null;
  // 지금 앉아 있으면 앉은 뒤 흐른 초, 아니면 null
  seatedSeconds: number | null;
  mass: MassState | null;
  // 앉기 버튼을 눌러 자리 앞으로 걸어가는 중이면 그 자리
  pendingSeat: Seat | null;
  // 순간 이동마다 1씩 늘어남. 화면은 이 값이 바뀌면 걸어오는 과정 없이 바로 세움
  snapCount: number;
};

export type Gait = "IDLE" | "WALK" | "RUN";

export type Hud = {
  place: string;
  task: string;
  hint: string | null;
  notice: string | null;
  curtain: boolean;
  sitButton: boolean;
  // 버튼을 눌러 자리로 걸어가는 중. 버튼 자리를 비우면 연타가 바닥 탭으로 새므로 누를 수 없는 버튼으로 남김
  sitPending: boolean;
  mass: MassHud | null;
  exitHint: boolean;
};

export type MassHud = {
  part: LiturgyPart;
  scene: string;
  index: number;
  total: number;
  speaker: Speaker;
  subtitle: string | null;
};

export const RUN_NOTICE_SECONDS = 2.5;
export const ENTRY_NOTICE_SECONDS = 4;
export const LEAVING_SECONDS = 0.22;
export const ARRIVING_SECONDS = 0.3;
export const SIT_SECONDS = 0.5;
export const END_NOTICE_SECONDS = 6;

export const HINT_TAP_TO_MOVE = "화면을 탭하면 걸어가요. 두 번 탭하면 뛰어요.";

const HUD_TITLES: Record<FlowState, { place: string; task: string }> = {
  COURTYARD: { place: "성당 앞마당", task: "성당 문으로 걸어가 보세요" },
  CHURCH_PREP: { place: "성당 내부", task: "자리를 찾아 앉으세요" },
  MASS: { place: "성당 내부", task: "미사 중" },
  GESTURE: { place: "성당 내부", task: "미사 중" },
  POST_MASS: { place: "성당 내부", task: "출입구로 나갈 수 있어요" },
};

export function createSession(): GameSession {
  return {
    flow: INITIAL_FLOW_STATE,
    place: "COURTYARD",
    position: COURTYARD_START.position,
    facing: COURTYARD_START.facing,
    move: null,
    transit: null,
    notice: null,
    waitingNotice: null,
    hintVisible: true,
    lastSeat: null,
    seatedSeconds: null,
    mass: null,
    pendingSeat: null,
    snapCount: 0,
  };
}

export function showNotice(
  session: GameSession,
  text: string,
  seconds: number,
  keep: boolean,
): GameSession {
  const notice: Notice = { text, remaining: seconds, keep };
  if (keep) return { ...session, notice, waitingNotice: null };
  const covered = session.notice?.keep ? session.notice : session.waitingNotice;
  return { ...session, notice, waitingNotice: covered };
}

export function tapGround(session: GameSession, hit: TapHit, wantsRun: boolean): GameSession {
  if (session.transit) return session;
  const decision = decideMove(session.flow, wantsRun);
  if (decision.kind === "BLOCKED") return session;

  const noticed =
    decision.kind === "WALK" && decision.notice
      ? showNotice(session, decision.notice, RUN_NOTICE_SECONDS, false)
      : session;
  const gait = { speed: decision.speed, running: decision.kind === "RUN" };

  // 더블탭의 두 번째 탭은 같은 곳을 다시 찍은 것이므로 가던 길 그대로 속도만 바꿈
  if (wantsRun && session.move) {
    return {
      ...noticed,
      move: { ...session.move, ...gait },
      hintVisible: false,
      pendingSeat: null,
    };
  }

  const map = WORLD[session.place];
  const found = findPath(map, session.position, tapTarget(map, hit));
  if (!found.reachable) return session;

  return {
    ...noticed,
    move: { path: found.points, goal: found.goal, traveled: 0, ...gait },
    hintVisible: false,
    pendingSeat: null,
  };
}

function seatInReach(session: GameSession): Seat | null {
  if (session.transit || session.pendingSeat || !canShowSitButton(session.flow)) return null;
  return findSeatNear(WORLD[session.place], session.position);
}

function settleInto(session: GameSession, seat: Seat): GameSession {
  const result = transition(session.flow, { type: "SIT_REQUESTED", nearPew: true });
  if (!result.changed) return { ...session, pendingSeat: null };
  return {
    ...session,
    flow: result.state,
    position: seat.position,
    facing: seat.facing,
    move: null,
    notice: null,
    waitingNotice: null,
    hintVisible: false,
    lastSeat: seat,
    seatedSeconds: 0,
    mass: startMass(),
    pendingSeat: null,
    snapCount: session.snapCount + 1,
  };
}

// 자리 앞까지 걸어간 뒤 앉힘. 멀리서 순간 이동하거나 등받이를 넘어 앉지 않게 함
// 흐름 상태는 도착해서야 바뀌므로 걷는 동안 다른 곳을 탭하면 앉기가 취소됨
export function sitDown(session: GameSession): GameSession {
  const seat = seatInReach(session);
  if (!seat) return session;
  const map = WORLD[session.place];
  const front = frontOfSeat(map, seat);
  if (distance(session.position, front) < 0.05) return settleInto(session, seat);
  const found = findPath(map, session.position, front);
  const decision = decideMove(session.flow, false);
  if (!found.reachable || decision.kind === "BLOCKED") return settleInto(session, seat);
  return {
    ...session,
    move: { path: found.points, goal: found.goal, traveled: 0, speed: decision.speed, running: false },
    hintVisible: false,
    pendingSeat: seat,
  };
}

export function passDoor(session: GameSession, door: Door): GameSession {
  const result = transition(session.flow, { type: "DOOR_PASSED" });
  if (!result.changed) return session;
  const moved: GameSession = {
    ...session,
    flow: result.state,
    place: door.to,
    position: door.arrival,
    facing: door.arrivalFacing,
    move: null,
    notice: null,
    waitingNotice: null,
    seatedSeconds: null,
    mass: null,
    pendingSeat: null,
    snapCount: session.snapCount + 1,
  };
  return result.notice ? showNotice(moved, result.notice, ENTRY_NOTICE_SECONDS, true) : moved;
}

function tickNotice(session: GameSession, deltaSeconds: number): GameSession {
  if (!session.notice) return session;
  const remaining = session.notice.remaining - deltaSeconds;
  if (remaining > 0) return { ...session, notice: { ...session.notice, remaining } };
  return { ...session, notice: session.waitingNotice, waitingNotice: null };
}

function tickTransit(session: GameSession, transit: Transit, deltaSeconds: number): GameSession {
  const remaining = transit.remaining - deltaSeconds;
  if (remaining > 0) return { ...session, transit: { ...transit, remaining } };
  if (transit.phase === "ARRIVING") return { ...session, transit: null };
  return {
    ...passDoor(session, transit.door),
    transit: { phase: "ARRIVING", remaining: ARRIVING_SECONDS },
  };
}

function tickMove(session: GameSession, move: Move, deltaSeconds: number): GameSession {
  const traveled = move.traveled + move.speed * deltaSeconds;
  const sample = samplePath(move.path, traveled);
  const moved: GameSession = {
    ...session,
    position: sample.position,
    facing: sample.facing ?? session.facing,
    move: sample.arrived ? null : { ...move, traveled },
  };
  if (sample.arrived && moved.pendingSeat) return settleInto(moved, moved.pendingSeat);

  // 목적지가 문 영역일 때만 통과. 문 앞을 가로질러 다른 곳으로 가는 길에 넘어가 버리지 않게 함
  const map = WORLD[session.place];
  const door = findDoorAt(map, sample.position);
  if (!door || findDoorAt(map, move.goal) !== door) return moved;
  if (!transition(session.flow, { type: "DOOR_PASSED" }).changed) return moved;
  return {
    ...moved,
    move: null,
    transit: { phase: "LEAVING", remaining: LEAVING_SECONDS, door },
  };
}

function standUpAfterMass(session: GameSession): GameSession {
  const map = WORLD[session.place];
  if (!session.lastSeat) return session;
  const position = aisleSpotBeside(map, session.lastSeat);
  const exit = map.doors[0]?.area;
  const toward = exit
    ? { x: (exit.minX + exit.maxX) / 2 - position.x, z: (exit.minZ + exit.maxZ) / 2 - position.z }
    : { x: 0, z: 1 };
  const length = Math.hypot(toward.x, toward.z) || 1;
  const stood: GameSession = {
    ...session,
    position,
    facing: { x: toward.x / length, z: toward.z / length },
    seatedSeconds: null,
    snapCount: session.snapCount + 1,
  };
  return showNotice(stood, MASS_END_NOTICE, END_NOTICE_SECONDS, true);
}

function applyMassEvent(session: GameSession, event: FlowEvent): GameSession {
  const result = transition(session.flow, event);
  if (!result.changed) return session;
  const moved = { ...session, flow: result.state };
  return event.type === "MASS_ENDED" ? standUpAfterMass(moved) : moved;
}

function tickMass(session: GameSession, deltaSeconds: number): GameSession {
  if (!session.mass) return session;
  const { state, events } = stepMass(session.mass, deltaSeconds);
  const stepped = events.reduce(applyMassEvent, { ...session, mass: state });
  const seat = stepped.lastSeat;
  if (stepped.seatedSeconds === null || !seat) return stepped;
  const stand = pewStandSpot(seat);
  return {
    ...stepped,
    position: {
      x: seat.position.x + (stand.x - seat.position.x) * state.standing,
      z: seat.position.z + (stand.z - seat.position.z) * state.standing,
    },
  };
}

export function advance(session: GameSession, deltaSeconds: number): GameSession {
  const noticed = tickNotice(session, deltaSeconds);
  const seated =
    noticed.seatedSeconds === null
      ? noticed
      : { ...noticed, seatedSeconds: noticed.seatedSeconds + deltaSeconds };
  const ticked = tickMass(seated, deltaSeconds);
  if (ticked.transit) return tickTransit(ticked, ticked.transit, deltaSeconds);
  if (ticked.move) return tickMove(ticked, ticked.move, deltaSeconds);
  return ticked;
}

export function gaitOf(session: GameSession): Gait {
  if (!session.move) return "IDLE";
  return session.move.running ? "RUN" : "WALK";
}

export function sitAmountOf(session: GameSession): number {
  if (session.seatedSeconds === null) return 0;
  const settled = Math.min(1, session.seatedSeconds / SIT_SECONDS);
  return settled * (1 - (session.mass?.standing ?? 0));
}

// 앉는 모습을 3인칭으로 먼저 보여 준 뒤 1인칭으로 넘어감
export function cameraViewOfSession(session: GameSession): CameraView {
  if (session.seatedSeconds !== null && session.seatedSeconds < SIT_SECONDS) {
    return "THIRD_PERSON_FOLLOW";
  }
  return cameraViewOf(session.flow);
}

export function gazeOf(session: GameSession): Vec2 | null {
  if (session.seatedSeconds === null || !session.lastSeat) return null;
  return firstPersonGaze(WORLD[session.place], session.lastSeat);
}

// 성당은 좌우를 가운데에 고정하고, 앞마당은 바닥 밖 빈 곳이 크게 보이지 않을 만큼만 따라감
const FOLLOW_MARGIN = 5;
export function followRangeOf(session: GameSession): { minX: number; maxX: number } {
  const floor = WORLD[session.place].floor;
  const center = (floor.minX + floor.maxX) / 2;
  if (WORLD[session.place].walled) return { minX: center, maxX: center };
  return {
    minX: Math.min(center, floor.minX + FOLLOW_MARGIN),
    maxX: Math.max(center, floor.maxX - FOLLOW_MARGIN),
  };
}

export function eyeHeightOf(session: GameSession): number {
  const standing = session.mass?.standing ?? 0;
  return SEATED_EYE_HEIGHT + (STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT) * standing;
}

export function gestureCameraOfSession(session: GameSession): GestureCamera | null {
  if (session.flow !== "GESTURE" || !session.lastSeat) return null;
  return gestureCameraOf(session.lastSeat);
}

export function gestureOf(session: GameSession): GestureMotion | null {
  return session.flow === "GESTURE" ? gestureMotionOf(session.mass) : null;
}

export function crowdOf(session: GameSession): ActorPose[] {
  return actorPoses(WORLD[session.place], session.mass);
}

function massHudOf(session: GameSession): MassHud | null {
  const mass = session.mass;
  if (!mass || (session.flow !== "MASS" && session.flow !== "GESTURE")) return null;
  const scene = SCENES[mass.scene];
  return {
    part: scene.part,
    scene: scene.name,
    index: mass.scene + 1,
    total: SCENES.length,
    speaker: scene.speaker,
    subtitle: mass.leadIn > 0 ? null : scene.subtitle,
  };
}

export function hudOf(session: GameSession): Hud {
  return {
    ...HUD_TITLES[session.flow],
    hint: session.hintVisible ? HINT_TAP_TO_MOVE : null,
    notice: session.notice?.text ?? null,
    curtain: session.transit?.phase === "LEAVING",
    sitButton: session.pendingSeat !== null || seatInReach(session) !== null,
    sitPending: session.pendingSeat !== null,
    mass: massHudOf(session),
    exitHint: session.flow === "POST_MASS" && session.place === "CHURCH",
  };
}
