import {
  INITIAL_FLOW_STATE,
  canShowSitButton,
  cameraViewOf,
  decideMove,
  transition,
  type CameraView,
  type FlowState,
} from "./experienceFlow";
import { firstPersonGaze } from "./firstPersonView";
import { findPath, samplePath, type Path } from "./pathfinder";
import { tapTarget, type TapHit } from "./tapTarget";
import {
  COURTYARD_START,
  WORLD,
  findDoorAt,
  findSeatNear,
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
  seat: Seat | null;
  seatedSeconds: number;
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
};

export const RUN_NOTICE_SECONDS = 2.5;
export const ENTRY_NOTICE_SECONDS = 4;
export const LEAVING_SECONDS = 0.22;
export const ARRIVING_SECONDS = 0.3;
export const SIT_SECONDS = 0.5;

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
    seat: null,
    seatedSeconds: 0,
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
    return { ...noticed, move: { ...session.move, ...gait }, hintVisible: false };
  }

  const map = WORLD[session.place];
  const found = findPath(map, session.position, tapTarget(map, hit));
  if (!found.reachable) return session;

  return {
    ...noticed,
    move: { path: found.points, goal: found.goal, traveled: 0, ...gait },
    hintVisible: false,
  };
}

function seatInReach(session: GameSession): Seat | null {
  if (session.transit || !canShowSitButton(session.flow)) return null;
  return findSeatNear(WORLD[session.place], session.position);
}

export function sitDown(session: GameSession): GameSession {
  const seat = seatInReach(session);
  if (!seat) return session;
  const result = transition(session.flow, { type: "SIT_REQUESTED", nearPew: true });
  if (!result.changed) return session;
  return {
    ...session,
    flow: result.state,
    position: seat.position,
    facing: seat.facing,
    move: null,
    notice: null,
    waitingNotice: null,
    hintVisible: false,
    seat,
    seatedSeconds: 0,
    snapCount: session.snapCount + 1,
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

export function advance(session: GameSession, deltaSeconds: number): GameSession {
  const noticed = tickNotice(session, deltaSeconds);
  const ticked = noticed.seat
    ? { ...noticed, seatedSeconds: noticed.seatedSeconds + deltaSeconds }
    : noticed;
  if (ticked.transit) return tickTransit(ticked, ticked.transit, deltaSeconds);
  if (ticked.move) return tickMove(ticked, ticked.move, deltaSeconds);
  return ticked;
}

export function gaitOf(session: GameSession): Gait {
  if (!session.move) return "IDLE";
  return session.move.running ? "RUN" : "WALK";
}

export function sitAmountOf(session: GameSession): number {
  return session.seat ? Math.min(1, session.seatedSeconds / SIT_SECONDS) : 0;
}

// 앉는 모습을 3인칭으로 먼저 보여 준 뒤 1인칭으로 넘어감
export function cameraViewOfSession(session: GameSession): CameraView {
  if (session.seat && session.seatedSeconds < SIT_SECONDS) return "THIRD_PERSON_FOLLOW";
  return cameraViewOf(session.flow);
}

export function gazeOf(session: GameSession): Vec2 | null {
  return session.seat ? firstPersonGaze(WORLD[session.place], session.seat) : null;
}

export function hudOf(session: GameSession): Hud {
  return {
    ...HUD_TITLES[session.flow],
    hint: session.hintVisible ? HINT_TAP_TO_MOVE : null,
    notice: session.notice?.text ?? null,
    curtain: session.transit?.phase === "LEAVING",
    sitButton: seatInReach(session) !== null,
  };
}
