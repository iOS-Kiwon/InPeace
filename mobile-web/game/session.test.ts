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
  crowdOf,
  eyeHeightOf,
  followRangeOf,
  gestureCameraOfSession,
  gestureOf,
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
import { WORLD, distance, findSeatNear, frontOfSeat, isWalkable, type Vec2 } from "./worldMap";
import { MASS_END_NOTICE, SCENES } from "./massScript";
import { SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT } from "./firstPersonView";

const FRAME = 1 / 60;
const frontDoor = WORLD.COURTYARD.doors[0];
const exitDoor = WORLD.CHURCH.doors[0];

const ground = (x: number, z: number): TapHit => ({ point: { x, z }, height: 0, propId: null });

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
    const toDoor = tapGround(createSession(), { point: { x: 4, z: -8 }, height: 4, propId: "facade" }, false);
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
    tapGround(session, { point: { x: 4, z: 3 }, height: 0.5, propId: seat.pewId }, false);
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

  it("걷는 중 누르면 그 자리 앞까지 걸어간 뒤 앉음. 연타해도 한 번만", () => {
    const walking = runUntil(tapPew(settledInChurch()), (s) => hudOf(s).sitButton);
    const nearby = findSeatNear(WORLD.CHURCH, walking.position)!;
    const heading = sitDown(walking);
    expect(heading.flow).toBe("CHURCH_PREP");
    expect(heading.pendingSeat).toBe(nearby);
    expect(heading.move?.goal).toEqual(frontOfSeat(WORLD.CHURCH, nearby));
    expect(heading.move?.speed).toBe(WALK_SPEED);
    expect(hudOf(heading)).toMatchObject({ sitButton: true, sitPending: true });
    expect(sitDown(heading)).toBe(heading);
    expect(hudOf(run(heading, 0.3))).toMatchObject({ sitButton: true, sitPending: true });

    const seated = runUntil(heading, (s) => s.flow === "MASS");
    expect(seated.lastSeat).toBe(nearby);
    expect(seated.position).toEqual(nearby.position);
    expect(seated.facing).toEqual(nearby.facing);
    expect(seated.move).toBeNull();
    expect(seated.pendingSeat).toBeNull();
    expect(hudOf(seated)).toMatchObject({ sitButton: false, sitPending: false });
    expect(seated.snapCount).toBe(walking.snapCount + 1);
    expect(hudOf(seated).sitButton).toBe(false);
    expect(sitDown(seated)).toBe(seated);
  });

  it("자리로 걸어가는 중 다른 곳을 탭하면 앉기가 취소됨", () => {
    const walking = runUntil(tapPew(settledInChurch()), (s) => hudOf(s).sitButton);
    const heading = sitDown(walking);
    const elsewhere = tapGround(run(heading, 0.2), ground(0, 7), false);
    expect(elsewhere.pendingSeat).toBeNull();
    expect(hudOf(elsewhere).sitPending).toBe(false);
    const stopped = runUntil(elsewhere, (s) => !s.move);
    expect(stopped.flow).toBe("CHURCH_PREP");
  });

  it("맨 뒷줄 뒤에서 누르면 신자석을 돌아서 자리 앞으로 감", () => {
    const back = WORLD.CHURCH.seats.find((candidate) => candidate.id === "seat-4-R-0")!;
    const behind: GameSession = { ...settledInChurch(), position: { x: 1.7, z: 6.2 } };
    expect(findSeatNear(WORLD.CHURCH, behind.position)).toBe(back);
    const heading = sitDown(behind);
    expect(heading.move!.path.length).toBeGreaterThan(2);
    const seated = runUntil(heading, (s) => s.flow === "MASS");
    expect(seated.lastSeat).toBe(back);
  });

  it("신자석을 탭해 도착한 뒤 누르면 그 신자석에 앉음", () => {
    expect(sitDown(besideSeat()).lastSeat).toBe(seat);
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
    tapGround(session, { point: { x: -4, z: 5 }, height: 0.5, propId: seat.pewId }, false);

  it("입장 직후 바로 앉으면 입장 안내가 사라짐", () => {
    const seated = runUntil(
      sitDown(runUntil(tapPew(inChurch()), (s) => hudOf(s).sitButton)),
      (s) => s.flow === "MASS",
    );
    expect(hudOf(seated).notice).toBeNull();
    expect(hudOf(run(seated, ENTRY_NOTICE_SECONDS)).notice).toBeNull();
  });

  it("뛰기 안내에 덮인 입장 안내도 앉은 뒤 다시 나오지 않음", () => {
    const walking = tapPew(inChurch());
    const doubled = tapGround(walking, { point: { x: -4, z: 5 }, height: 0.5, propId: seat.pewId }, true);
    expect(doubled.waitingNotice?.text).toBe(NOTICE_CHURCH_ENTERED);
    const seated = runUntil(sitDown(runUntil(doubled, (s) => hudOf(s).sitButton)), (s) => s.flow === "MASS");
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

describe("미사 진행과 종료", () => {
  const seat = WORLD.CHURCH.seats.find((candidate) => candidate.id === "seat-3-R-0")!;
  const seatedAt = () =>
    sitDown(
      runUntil(
        tapGround(settledInChurch(), { point: { x: 4, z: 3 }, height: 0.5, propId: seat.pewId }, false),
        (s) => !s.move,
      ),
    );
  const STEP = 1 / 30;
  const runMass = (session: GameSession) => {
    const seen: GameSession[] = [];
    let current = session;
    for (let t = 0; t < 200 && current.flow !== "POST_MASS"; t += STEP) {
      current = advance(current, STEP);
      seen.push(current);
    }
    return { end: current, seen };
  };
  const { end, seen } = runMass(seatedAt());

  it("상단 장면 이름이 8개 순서대로 지나감", () => {
    const names: string[] = [];
    for (const s of seen) {
      const scene = hudOf(s).mass?.scene;
      if (scene && names[names.length - 1] !== scene) names.push(scene);
    }
    expect(names).toEqual(SCENES.map((scene) => scene.name));
    const sample = hudOf(seen.find((s) => hudOf(s).mass?.index === 3)!).mass!;
    expect(sample).toMatchObject({ part: "시작 예식", index: 3, total: 8 });
    expect(sample.subtitle).toBe(SCENES[2].subtitle);
  });

  it("몸동작 시연은 흐름 상태 GESTURE로, 시연 카메라와 동작이 함께 나옴", () => {
    const gestures = seen.filter((s) => s.flow === "GESTURE");
    expect(gestures.length).toBeGreaterThan(0);
    const kinds = [...new Set(gestures.map((s) => gestureOf(s)!.kind))];
    expect(kinds).toEqual(["SIGN_OF_CROSS", "BREAST_STRIKE", "SMALL_CROSSES"]);
    expect(gestures.every((s) => cameraViewOfSession(s) === "GESTURE_THIRD_PERSON")).toBe(true);
    expect(gestures.every((s) => gestureCameraOfSession(s) !== null)).toBe(true);
    expect(gestureCameraOfSession(seen[0])).toBeNull();
  });

  it("시연 중 탭과 문 통과는 무시", () => {
    const gesture = seen.find((s) => s.flow === "GESTURE")!;
    expect(tapGround(gesture, ground(0, 9), false)).toBe(gesture);
    expect(passDoor(gesture, exitDoor)).toBe(gesture);
  });

  it("회중이 서면 눈 높이가 올라가고 앉으면 내려감", () => {
    const standing = seen.find((s) => s.mass!.standing === 1)!;
    expect(eyeHeightOf(standing)).toBeCloseTo(STANDING_EYE_HEIGHT);
    expect(eyeHeightOf(seen[0])).toBeCloseTo(SEATED_EYE_HEIGHT);
    expect(sitAmountOf(standing)).toBe(0);
  });

  it("마지막 장면 뒤 POST_MASS, 통로 쪽에 바로 세우고 3인칭, 종료 안내", () => {
    expect(end.flow).toBe("POST_MASS");
    expect(end.seatedSeconds).toBeNull();
    expect(end.lastSeat).toBe(seat);
    expect(sitAmountOf(end)).toBe(0);
    expect(isWalkable(WORLD.CHURCH, end.position)).toBe(true);
    expect(end.snapCount).toBe(seen[0].snapCount + 1);
    expect(cameraViewOfSession(end)).toBe("THIRD_PERSON_FOLLOW");
    expect(gazeOf(end)).toBeNull();
    expect(hudOf(end)).toMatchObject({ notice: MASS_END_NOTICE, mass: null, exitHint: true });
    expect(end.notice?.keep).toBe(true);
    expect(end.facing.z).toBeGreaterThan(0);
  });

  it("미사가 끝나면 다시 걸을 수 있고 출입구로 나가면 앞마당", () => {
    const walking = tapGround(end, ground(0, 10.8), false);
    expect(walking.move).not.toBeNull();
    const out = run(runUntil(walking, (s) => s.transit !== null), LEAVING_SECONDS + FRAME);
    expect(out.place).toBe("COURTYARD");
    expect(out.mass).toBeNull();
    expect(crowdOf(out)).toEqual([]);
  });

  it("다시 들어와 다시 앉으면 첫 장면부터", () => {
    const walking = tapGround(end, ground(0, 10.8), false);
    const out = run(runUntil(walking, (s) => s.transit !== null), LEAVING_SECONDS + ARRIVING_SECONDS + FRAME);
    const back = run(passDoor(out, frontDoor), ENTRY_NOTICE_SECONDS + FRAME);
    expect(back.flow).toBe("CHURCH_PREP");
    expect(crowdOf(back).some((pose) => pose.role === "PRIEST")).toBe(false);
    const again = sitDown(
      runUntil(tapGround(back, { point: { x: 4, z: 3 }, height: 0.5, propId: seat.pewId }, false), (s) => !s.move),
    );
    expect(again.flow).toBe("MASS");
    expect(again.mass).toMatchObject({ scene: 0, sceneElapsed: 0, ended: false });
  });

  it("미사 중에는 사제가 보이고 미사 뒤에도 사제석에 남음", () => {
    expect(crowdOf(seen[100]).some((pose) => pose.role === "PRIEST")).toBe(true);
    const priest = crowdOf(end).find((pose) => pose.role === "PRIEST")!;
    const chair = WORLD.CHURCH.props.find((prop) => prop.kind === "PRIEST_CHAIR")!;
    expect(distance(priest.position, chair.center)).toBeLessThan(1.2);
  });
});

describe("3인칭 카메라 좌우 범위", () => {
  it("성당 안은 가운데 고정, 앞마당은 바닥 가장자리 안쪽까지", () => {
    expect(followRangeOf(inChurch())).toEqual({ minX: 0, maxX: 0 });
    const yard = followRangeOf(createSession());
    expect(yard.minX).toBeGreaterThan(WORLD.COURTYARD.floor.minX);
    expect(yard.maxX).toBeLessThan(WORLD.COURTYARD.floor.maxX);
  });
});
