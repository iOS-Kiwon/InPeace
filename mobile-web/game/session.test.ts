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
  SIT_SECONDS,
  cameraViewOfSession,
  gazeOf,
  passDoor,
  showNotice,
  sitAmountOf,
  sitDown,
  tapGround,
  type GameSession,
} from "./session";
import { firstPersonGaze } from "./firstPersonView";
import type { TapHit } from "./tapTarget";
import { WORLD, distance, findSeatNear, type Vec2 } from "./worldMap";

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

function settledInChurch(): GameSession {
  return run(inChurch(), ENTRY_NOTICE_SECONDS + FRAME);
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
    const walking = tapGround(settledInChurch(), ground(0, 0), false);
    const doubled = tapGround(walking, ground(0, 0), true);
    expect(doubled.move?.speed).toBe(WALK_SPEED);
    expect(doubled.move?.running).toBe(false);
    expect(hudOf(doubled).notice).toBe(NOTICE_NO_RUNNING_INDOORS);
    expect(hudOf(run(doubled, RUN_NOTICE_SECONDS + 0.05)).notice).toBeNull();
  });

  it("안내가 떠 있는 동안 또 더블탭해도 안내는 하나이고 사라지는 시각만 늦춰짐", () => {
    const first = tapGround(tapGround(settledInChurch(), ground(0, 0), false), ground(0, 0), true);
    const later = run(first, 1);
    const again = tapGround(tapGround(later, ground(0, 2), false), ground(0, 2), true);
    expect(again.notice).toEqual({
      text: NOTICE_NO_RUNNING_INDOORS,
      remaining: RUN_NOTICE_SECONDS,
      keep: false,
    });
    expect(hudOf(run(again, RUN_NOTICE_SECONDS - 0.1)).notice).toBe(NOTICE_NO_RUNNING_INDOORS);
  });
});

describe("안내 칸", () => {
  it("입장 안내가 뛰기 안내에 덮이면 남은 시간을 기억했다가 다시 띄움", () => {
    const entered = run(inChurch(), 1);
    const doubled = tapGround(tapGround(entered, ground(0, 0), false), ground(0, 0), true);
    expect(hudOf(doubled).notice).toBe(NOTICE_NO_RUNNING_INDOORS);

    const back = run(doubled, RUN_NOTICE_SECONDS + FRAME);
    expect(hudOf(back).notice).toBe(NOTICE_CHURCH_ENTERED);
    expect(back.notice!.remaining).toBeCloseTo(ENTRY_NOTICE_SECONDS - 1, 1);
    expect(hudOf(run(back, ENTRY_NOTICE_SECONDS - 1 + FRAME)).notice).toBeNull();
  });

  it("뛰기 안내를 거듭 띄워도 기억한 입장 안내는 그대로", () => {
    const entered = run(inChurch(), 1);
    const once = tapGround(tapGround(entered, ground(0, 0), false), ground(0, 0), true);
    const twice = tapGround(tapGround(run(once, 1), ground(0, 2), false), ground(0, 2), true);
    expect(twice.waitingNotice?.text).toBe(NOTICE_CHURCH_ENTERED);
    expect(hudOf(run(twice, RUN_NOTICE_SECONDS + FRAME)).notice).toBe(NOTICE_CHURCH_ENTERED);
  });

  it("덮여도 다시 띄울 안내는 기다리던 안내를 밀어냄", () => {
    const covered = showNotice(
      showNotice(createSession(), "먼저", 3, true),
      NOTICE_NO_RUNNING_INDOORS,
      2,
      false,
    );
    const replaced = showNotice(covered, "나중", 3, true);
    expect(replaced.notice?.text).toBe("나중");
    expect(replaced.waitingNotice).toBeNull();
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

describe("앉기", () => {
  const seat = WORLD.CHURCH.seats.find((candidate) => candidate.id === "seat-3-R-0")!;
  const tapPew = (session: GameSession) =>
    tapGround(session, { point: { x: 4, z: 3 }, propId: seat.pewId }, false);
  const besideSeat = () => runUntil(tapPew(settledInChurch()), (s) => !s.move);

  it("입장 위치에서는 앉기 버튼이 없고 신자석 앞에 가면 생김", () => {
    expect(hudOf(inChurch()).sitButton).toBe(false);
    expect(hudOf(besideSeat()).sitButton).toBe(true);
  });

  it("걸어가는 도중에도 범위에 들어오면 버튼이 생김", () => {
    const walking = runUntil(tapPew(settledInChurch()), (s) => hudOf(s).sitButton);
    expect(walking.move).not.toBeNull();
  });

  it("앞마당에서는 버튼이 없음", () => {
    expect(hudOf(createSession()).sitButton).toBe(false);
  });

  it("누르면 이동을 멈추고 지금 범위 안의 자리로 옮겨 앉음. 연타해도 한 번만", () => {
    const walking = runUntil(tapPew(settledInChurch()), (s) => hudOf(s).sitButton);
    const nearby = findSeatNear(WORLD.CHURCH, walking.position)!;
    const seated = sitDown(walking);
    expect(seated.flow).toBe("MASS");
    expect(seated.seat).toBe(nearby);
    expect(seated.position).toEqual(nearby.position);
    expect(seated.facing).toEqual(nearby.facing);
    expect(seated.move).toBeNull();
    expect(seated.snapCount).toBe(walking.snapCount + 1);
    expect(hudOf(seated).sitButton).toBe(false);
    expect(sitDown(seated)).toBe(seated);
  });

  it("멀리서 누르면 아무 일 없음", () => {
    const far = settledInChurch();
    expect(findSeatNear(WORLD.CHURCH, far.position)).toBeNull();
    expect(sitDown(far)).toBe(far);
  });

  it("신자석을 탭해 도착한 뒤 누르면 그 신자석에 앉음", () => {
    expect(sitDown(besideSeat()).seat).toBe(seat);
  });

  it("앉은 뒤에는 탭과 더블탭을 무시", () => {
    const seated = sitDown(besideSeat());
    expect(tapGround(seated, ground(0, 5), false)).toBe(seated);
    expect(tapGround(seated, ground(0, 5), true)).toBe(seated);
  });

  it("앉는 동안은 3인칭, 다 앉으면 1인칭으로 제대 쪽을 바라봄", () => {
    const seated = sitDown(besideSeat());
    expect(cameraViewOfSession(seated)).toBe("THIRD_PERSON_FOLLOW");
    expect(sitAmountOf(seated)).toBe(0);
    const half = run(seated, SIT_SECONDS / 2);
    expect(sitAmountOf(half)).toBeCloseTo(0.5, 1);
    const done = run(seated, SIT_SECONDS + FRAME);
    expect(sitAmountOf(done)).toBe(1);
    expect(cameraViewOfSession(done)).toBe("FIRST_PERSON");
    expect(gazeOf(done)).toEqual(firstPersonGaze(WORLD.CHURCH, seat));
    expect(gazeOf(besideSeat())).toBeNull();
  });

  it("몸동작 시연 상태는 흐름 규칙대로 시연 시점", () => {
    const gesture: GameSession = { ...run(sitDown(besideSeat()), 1), flow: "GESTURE" };
    expect(cameraViewOfSession(gesture)).toBe("GESTURE_THIRD_PERSON");
  });
});

describe("앉을 때 안내", () => {
  const seat = WORLD.CHURCH.seats.find((candidate) => candidate.id === "seat-4-L-0")!;
  const tapPew = (session: GameSession) =>
    tapGround(session, { point: { x: -4, z: 5 }, propId: seat.pewId }, false);

  it("입장 직후 바로 앉으면 입장 안내가 사라짐", () => {
    const seated = sitDown(runUntil(tapPew(inChurch()), (s) => hudOf(s).sitButton));
    expect(seated.flow).toBe("MASS");
    expect(hudOf(seated).notice).toBeNull();
    expect(hudOf(run(seated, ENTRY_NOTICE_SECONDS)).notice).toBeNull();
  });

  it("뛰기 안내에 덮인 입장 안내도 앉은 뒤 다시 나오지 않음", () => {
    const walking = tapPew(inChurch());
    const doubled = tapGround(walking, { point: { x: -4, z: 5 }, propId: seat.pewId }, true);
    expect(doubled.waitingNotice?.text).toBe(NOTICE_CHURCH_ENTERED);
    const seated = sitDown(runUntil(doubled, (s) => hudOf(s).sitButton));
    expect(seated.waitingNotice).toBeNull();
    expect(hudOf(run(seated, RUN_NOTICE_SECONDS + ENTRY_NOTICE_SECONDS)).notice).toBeNull();
  });
});

describe("바로 세우기 번호", () => {
  it("문 통과와 앉기 때만 늘어남", () => {
    const start = createSession();
    expect(start.snapCount).toBe(0);
    expect(run(tapGround(start, ground(3, 5), false), 2).snapCount).toBe(0);
    expect(inChurch().snapCount).toBe(1);
  });
});
