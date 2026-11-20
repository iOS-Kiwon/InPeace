import { describe, expect, it } from "vitest";
import {
  NOTICE_CHURCH_ENTERED,
  NOTICE_NO_RUNNING_INDOORS,
  RUN_SPEED,
  WALK_SPEED,
} from "./experienceFlow";
import {
  ARRIVING_SECONDS,
  ENTRY_NOTICE_SECONDS,
  HINT_TAP_TO_MOVE,
  LEAVING_SECONDS,
  RUN_NOTICE_SECONDS,
  advance,
  createSession,
  gaitOf,
  hudOf,
  passDoor,
  tapGround,
  type GameSession,
} from "./session";
import type { TapHit } from "./tapTarget";
import { WORLD, distance, type Vec2 } from "./worldMap";

const FRAME = 1 / 60;
const frontDoor = WORLD.COURTYARD.doors[0];
const exitDoor = WORLD.CHURCH.doors[0];

const ground = (x: number, z: number): TapHit => ({ point: { x, z }, propId: null });

function run(session: GameSession, seconds: number): GameSession {
  let current = session;
  for (let t = 0; t < seconds - 1e-9; t += FRAME) current = advance(current, FRAME);
  return current;
}

function runUntil(session: GameSession, done: (s: GameSession) => boolean, limit = 30) {
  let current = session;
  for (let t = 0; t < limit; t += FRAME) {
    if (done(current)) return current;
    current = advance(current, FRAME);
  }
  throw new Error("시간 안에 끝나지 않음");
}

function secondsToArrive(session: GameSession): number {
  let current = session;
  let seconds = 0;
  while (current.move) {
    current = advance(current, FRAME);
    seconds += FRAME;
  }
  return seconds;
}

function inChurch(): GameSession {
  return passDoor(createSession(), frontDoor);
}

const near = (a: Vec2, b: Vec2) => expect(distance(a, b)).toBeLessThan(1e-6);

describe("탭 이동", () => {
  it("탭하면 걷기 시작하고 도착하면 멈춤", () => {
    const started = tapGround(createSession(), ground(3, 5), false);
    expect(started.move?.speed).toBe(WALK_SPEED);
    expect(gaitOf(started)).toBe("WALK");
    near(started.move!.goal, { x: 3, z: 5 });

    const arrived = runUntil(started, (s) => s.move === null);
    near(arrived.position, { x: 3, z: 5 });
    expect(gaitOf(arrived)).toBe("IDLE");
  });

  it("첫 탭에 첫 안내를 숨김", () => {
    expect(hudOf(createSession()).hint).toBe(HINT_TAP_TO_MOVE);
    expect(hudOf(tapGround(createSession(), ground(3, 5), false)).hint).toBeNull();
  });

  it("장애물 너머를 탭하면 돌아가는 경로", () => {
    const started = tapGround(createSession(), ground(-3.5, 0), false);
    expect(started.move!.path.length).toBeGreaterThan(2);
  });

  it("이동 중 다른 곳을 탭하면 지금 자리에서 새 목적지로", () => {
    const walking = run(tapGround(createSession(), ground(-4, 4), false), 1);
    const here = walking.position;
    const rerouted = tapGround(walking, ground(4, 4), false);
    near(rerouted.move!.path[0], here);
    near(rerouted.move!.goal, { x: 4, z: 4 });
    near(advance(rerouted, 0).position, here);
  });

  it("미사 중에는 탭을 무시", () => {
    const mass: GameSession = { ...inChurch(), flow: "MASS" };
    expect(tapGround(mass, ground(0, 0), false)).toBe(mass);
  });
});

describe("더블탭 뛰기", () => {
  it("앞마당에서 걷던 길 그대로 뛰기로 바뀌고 위치가 튀지 않음", () => {
    const walking = run(tapGround(createSession(), ground(0, -4), false), 0.2);
    const running = tapGround(walking, ground(0.1, -4), true);
    expect(running.move?.running).toBe(true);
    expect(running.move?.speed).toBe(RUN_SPEED);
    expect(running.move?.path).toBe(walking.move?.path);
    near(advance(running, 0).position, walking.position);
    const next = advance(running, 0.1);
    expect(distance(next.position, walking.position)).toBeCloseTo(RUN_SPEED * 0.1, 5);
  });

  it("같은 거리를 걷기보다 빨리 도착", () => {
    const target = ground(0, -4);
    const walking = tapGround(createSession(), target, false);
    const running = tapGround(walking, target, true);
    expect(secondsToArrive(running)).toBeLessThan(secondsToArrive(walking) * 0.6);
  });

  it("뛰는 중 한 번 탭하면 새 목적지로 걷기", () => {
    const running = tapGround(tapGround(createSession(), ground(0, -4), false), ground(0, -4), true);
    const walking = tapGround(run(running, 0.5), ground(4, 4), false);
    expect(walking.move?.running).toBe(false);
    expect(walking.move?.speed).toBe(WALK_SPEED);
  });

  it("성당 안에서는 걷기 속도 그대로, 안내를 띄우고 시간이 지나면 지움", () => {
    const walking = tapGround(inChurch(), ground(0, 0), false);
    const doubled = tapGround(walking, ground(0, 0), true);
    expect(doubled.move?.speed).toBe(WALK_SPEED);
    expect(doubled.move?.running).toBe(false);
    expect(hudOf(doubled).notice).toBe(NOTICE_NO_RUNNING_INDOORS);
    expect(hudOf(run(doubled, RUN_NOTICE_SECONDS + 0.05)).notice).toBeNull();
  });

  it("안내가 떠 있는 동안 또 더블탭해도 안내는 하나이고 사라지는 시각만 늦춰짐", () => {
    const first = tapGround(tapGround(inChurch(), ground(0, 0), false), ground(0, 0), true);
    const later = run(first, 1);
    const again = tapGround(tapGround(later, ground(0, 2), false), ground(0, 2), true);
    expect(again.notice).toEqual({ text: NOTICE_NO_RUNNING_INDOORS, remaining: RUN_NOTICE_SECONDS });
    expect(hudOf(run(again, RUN_NOTICE_SECONDS - 0.1)).notice).toBe(NOTICE_NO_RUNNING_INDOORS);
  });
});

describe("문 통과", () => {
  it("성당 외벽을 탭하면 정문으로 걸어가 성당 안으로, 입장 안내", () => {
    const toDoor = tapGround(createSession(), { point: { x: 4, z: -8 }, propId: "facade" }, false);
    const leaving = runUntil(toDoor, (s) => s.transit !== null);
    expect(leaving.transit?.phase).toBe("LEAVING");
    expect(leaving.move).toBeNull();
    expect(hudOf(leaving).curtain).toBe(true);
    expect(tapGround(leaving, ground(0, 5), false)).toBe(leaving);

    const arrived = run(leaving, LEAVING_SECONDS + FRAME);
    expect(arrived.flow).toBe("CHURCH_PREP");
    expect(arrived.place).toBe("CHURCH");
    near(arrived.position, frontDoor.arrival);
    expect(arrived.facing).toEqual(frontDoor.arrivalFacing);
    expect(arrived.transit?.phase).toBe("ARRIVING");
    expect(hudOf(arrived)).toMatchObject({
      place: "성당 내부",
      task: "자리를 찾아 앉으세요",
      notice: NOTICE_CHURCH_ENTERED,
      curtain: false,
    });

    const settled = run(arrived, ARRIVING_SECONDS + FRAME);
    expect(settled.transit).toBeNull();
    expect(hudOf(run(settled, ENTRY_NOTICE_SECONDS)).notice).toBeNull();
  });

  it("문 영역을 가로질러 다른 곳으로 가면 통과가 아님", () => {
    const start: GameSession = { ...createSession(), position: { x: -4, z: -7.3 } };
    const done = runUntil(tapGround(start, ground(4, -7.3), false), (s) => !s.move);
    expect(done.place).toBe("COURTYARD");
    expect(done.transit).toBeNull();
    near(done.position, { x: 4, z: -7.3 });
  });

  it("성당 출입구로 나가면 앞마당, 입장 안내는 없음", () => {
    const toExit = tapGround(inChurch(), ground(0, 10.8), false);
    const out = run(runUntil(toExit, (s) => s.transit !== null), LEAVING_SECONDS + FRAME);
    expect(out.flow).toBe("COURTYARD");
    expect(out.place).toBe("COURTYARD");
    near(out.position, exitDoor.arrival);
    expect(out.notice).toBeNull();
  });

  it("미사 중에는 문을 지나도 장소가 바뀌지 않음", () => {
    const mass: GameSession = { ...inChurch(), flow: "MASS" };
    expect(passDoor(mass, exitDoor)).toBe(mass);
  });

  it("문 통과를 받지 않는 상태로 문 영역에 들어서면 통과 시작 안 함", () => {
    const gesture: GameSession = {
      ...inChurch(),
      flow: "GESTURE",
      position: { x: 0, z: 9.5 },
      move: {
        path: [{ x: 0, z: 9.5 }, { x: 0, z: 10.5 }],
        goal: { x: 0, z: 10.5 },
        traveled: 0,
        speed: WALK_SPEED,
        running: false,
      },
    };
    const after = run(gesture, 1);
    expect(after.transit).toBeNull();
    expect(after.place).toBe("CHURCH");
  });
});
