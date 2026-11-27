import { describe, expect, it } from "vitest";
import { startMass, stepMass, type MassState } from "./massDirector";
import { SCENES, type Station } from "./massScript";
import {
  READER_SEAT_ID,
  SANCTUARY_GAP,
  actorPoses,
  actorRoute,
  aisleSpotBeside,
  gestureCameraOf,
  pewStandSpot,
  type ActorPose,
} from "./massStaging";
import { pathLength, samplePath } from "./pathfinder";
import { HEAD_HEIGHT, HEAD_TOP, HEAD_WIDTH, SIT_SHIFT, seatedHeadTop } from "./bodyScale";
import { SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT } from "./firstPersonView";
import { BODY_RADIUS, WORLD, distance, isWalkable, rectOf, type Vec2 } from "./worldMap";

const church = WORLD.CHURCH;
const STEP = 1 / 30;
const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
const npcSeats = church.seats.filter((seat) => seat.occupant === "NPC");

function timeline(): MassState[] {
  let state = startMass();
  const states: MassState[] = [];
  while (!state.ended) {
    state = stepMass(state, STEP).state;
    states.push(state);
  }
  return states;
}
const states = timeline();
const poseOf = (state: MassState, id: string) =>
  actorPoses(church, state).find((pose) => pose.id === id)!;

const LEGS: Array<[Station, Station, boolean]> = [
  ["ENTRANCE", "ALTAR_FRONT", false],
  ["ALTAR_FRONT", "CHAIR", false],
  ["CHAIR", "AMBO", false],
  ["AMBO", "CHAIR", false],
  ["READER_SEAT", "AMBO", true],
  ["AMBO", "READER_SEAT", false],
];

describe("사제·독서자 동선", () => {
  it("독서대와 제대 사이 좁은 틈을 지나지 않고, 장애물에 닿지 않음", () => {
    const gap = {
      minX: SANCTUARY_GAP.minX - BODY_RADIUS + 0.01,
      maxX: SANCTUARY_GAP.maxX + BODY_RADIUS - 0.01,
      minZ: SANCTUARY_GAP.minZ - BODY_RADIUS + 0.01,
      maxZ: SANCTUARY_GAP.maxZ + BODY_RADIUS - 0.01,
    };
    for (const [from, to, sitting] of LEGS) {
      const route = actorRoute(from, to, sitting);
      const length = pathLength(route);
      // 앉은 자리에서 일어나 나오는 첫 걸음은 신자석 안에서 시작함
      for (let d = sitting ? 0.8 : 0; d <= length; d += 0.05) {
        const { position } = samplePath(route, d);
        const inGap =
          position.x > gap.minX && position.x < gap.maxX && position.z > gap.minZ && position.z < gap.maxZ;
        expect(inGap, `${from}->${to}`).toBe(false);
        expect(isWalkable(church, position), `${from}->${to}`).toBe(true);
      }
    }
  });

  it("미사 전에는 사제가 없고 독서자 자리 신자도 그냥 앉아 있음", () => {
    const poses = actorPoses(church, null);
    expect(poses.some((pose) => pose.role === "PRIEST")).toBe(false);
    expect(poses.find((pose) => pose.id === READER_SEAT_ID)?.role).toBe("CONGREGATION");
    expect(poses.every((pose) => pose.sit === 1)).toBe(true);
  });

  it("입당 때 사제가 출입구 쪽에서 걸어 들어와 장면 안에 제대 앞에 도착", () => {
    const sceneZero = states.filter((state) => state.leadIn === 0 && state.scene === 0);
    const first = poseOf(sceneZero[0], "priest");
    const last = poseOf(sceneZero[sceneZero.length - 1], "priest");
    expect(first.position.z).toBeGreaterThan(9);
    expect(sceneZero.some((state) => poseOf(state, "priest").walking)).toBe(true);
    expect(last.walking).toBe(false);
    expect(last.position.z).toBeLessThan(-6);
    expect(Math.abs(last.position.x)).toBeLessThan(0.5);
  });

  it("독서자는 화답송까지 독서대에 있다가 복음 시연 전에 자리로 돌아와 앉음", () => {
    const reading = states.filter((state) => state.leadIn === 0 && state.scene === 4);
    const ambo = church.props.find((prop) => prop.kind === "AMBO")!;
    for (const fraction of [0.5, 0.8]) {
      const pose = poseOf(reading[Math.floor(reading.length * fraction)], READER_SEAT_ID);
      expect(pose.walking).toBe(false);
      expect(distance(pose.position, ambo.center)).toBeLessThan(1.2);
    }
    const gospelGesture = states.find((state) => state.scene === 5 && state.gesture)!;
    const back = poseOf(gospelGesture, READER_SEAT_ID);
    expect(back.walking).toBe(false);
    expect(distance(back.position, church.seats.find((seat) => seat.id === READER_SEAT_ID)!.position)).toBeLessThan(0.8);
  });

  it("복음과 강론은 사제가 독서대, 독서 때는 사제석에 앉음, 마지막 장면은 사제석", () => {
    const at = (scene: number, fraction: number) => {
      const list = states.filter((state) => state.leadIn === 0 && state.scene === scene && !state.gesture);
      return poseOf(list[Math.floor((list.length - 1) * fraction)], "priest");
    };
    const ambo = church.props.find((prop) => prop.kind === "AMBO")!;
    const chair = church.props.find((prop) => prop.kind === "PRIEST_CHAIR")!;
    expect(distance(at(4, 0.5).position, chair.center)).toBeLessThan(0.3);
    expect(at(4, 0.5).sit).toBeGreaterThan(0.9);
    expect(distance(at(5, 0.99).position, ambo.center)).toBeLessThan(1.2);
    expect(distance(at(6, 0.5).position, ambo.center)).toBeLessThan(1.2);
    expect(distance(at(7, 0.99).position, chair.center)).toBeLessThan(1.2);
  });

  it("몸동작 시연 중에는 걷는 사람이 없음", () => {
    for (const state of states.filter((entry) => entry.gesture)) {
      expect(actorPoses(church, state).some((pose: ActorPose) => pose.walking)).toBe(false);
    }
  });

  it("장면 순서대로 사제 다리 계획이 끝나기 전에 장면이 끝나지 않음", () => {
    for (const scene of SCENES) {
      for (const leg of [...scene.priest.legs, ...scene.reader]) {
        expect(leg.at).toBeLessThan(scene.seconds);
      }
    }
  });
});

describe("자리 주변 위치", () => {
  it("서 있는 자리는 앞줄 등받이와 겹치지 않음", () => {
    for (const seat of [...playerSeats, ...npcSeats]) {
      const stand = pewStandSpot(seat);
      const front = church.props
        .filter((prop) => prop.kind === "PEW")
        .map(rectOf)
        .filter((rect) => rect.maxZ < seat.position.z - 0.5 && stand.x > rect.minX && stand.x < rect.maxX);
      for (const rect of front) expect(stand.z - rect.maxZ).toBeGreaterThan(0.25);
    }
  });

  it("미사 뒤 세우는 통로 쪽 자리는 갈 수 있는 곳", () => {
    for (const seat of playerSeats) {
      expect(isWalkable(church, aisleSpotBeside(church, seat))).toBe(true);
    }
  });

  it("시연 카메라는 통로 위에 있고 내 캐릭터까지 신자 머리에 가리지 않음", () => {
    for (const seat of playerSeats) {
      const camera = gestureCameraOf(church, seat);
      expect(isWalkable(church, { x: camera.eye.x, z: camera.eye.z })).toBe(true);
      const a = { x: camera.eye.x, z: camera.eye.z };
      const b = { x: camera.target.x, z: camera.target.z };
      for (const npc of npcSeats) {
        const t = Math.max(
          0,
          Math.min(
            1,
            ((npc.position.x - a.x) * (b.x - a.x) + (npc.position.z - a.z) * (b.z - a.z)) /
              ((b.x - a.x) ** 2 + (b.z - a.z) ** 2),
          ),
        );
        const closest = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
        expect(distance(closest, npc.position), `${seat.id} / ${npc.id}`).toBeGreaterThan(0.5);
      }
    }
  });
});

describe("1인칭에서 사제·독서자가 보임", () => {
  const HEAD_CLEARANCE = HEAD_WIDTH / 2 + 0.2;
  const readerSeat = church.seats.find((seat) => seat.id === READER_SEAT_ID)!;
  const headHeight = (pose: ActorPose) => seatedHeadTop(pose.sit) - HEAD_HEIGHT / 2;
  const lean = (from: Vec2, to: Vec2, t: number) => ({
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
  });

  it("머리 범위는 가장 높은 머리카락 꼭대기와 가장 넓은 머리까지 덮음", () => {
    for (const sit of [0, 1]) {
      const center = seatedHeadTop(sit) - HEAD_HEIGHT / 2;
      expect(HEAD_TOP + SIT_SHIFT * sit - center).toBeLessThan(HEAD_CLEARANCE);
    }
    expect(HEAD_WIDTH / 2).toBeLessThan(HEAD_CLEARANCE);
  });

  it("모든 사용자 자리 x 모든 장면에서 서 있는 사제·독서자 머리까지 시선이 신자 머리에 가리지 않음", () => {
    const samples = states.filter((state, i) => state.leadIn === 0 && !state.gesture && i % 8 === 0);
    for (const state of samples) {
      const poses = actorPoses(church, state);
      const atOwnSeat = (pose: ActorPose) =>
        pose.role === "READER" && distance(pose.position, readerSeat.position) < 1;
      const targets = poses.filter(
        (pose) => (pose.role === "PRIEST" || pose.role === "READER") && !pose.walking && !atOwnSeat(pose),
      );
      const blockers = poses.filter((pose) => pose.role === "CONGREGATION" || atOwnSeat(pose));
      for (const seat of playerSeats) {
        const me = lean(seat.position, pewStandSpot(seat), state.standing);
        const eyeY = SEATED_EYE_HEIGHT + (STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT) * state.standing;
        for (const target of targets) {
          const d = { x: target.position.x - me.x, y: headHeight(target) - eyeY, z: target.position.z - me.z };
          const length2 = d.x ** 2 + d.y ** 2 + d.z ** 2;
          for (const blocker of blockers) {
            const by = headHeight(blocker) - eyeY;
            const u = ((blocker.position.x - me.x) * d.x + by * d.y + (blocker.position.z - me.z) * d.z) / length2;
            if (u <= 0.05 || u >= 0.95) continue;
            const gap = Math.hypot(
              me.x + d.x * u - blocker.position.x,
              d.y * u - by,
              me.z + d.z * u - blocker.position.z,
            );
            expect(
              gap,
              `${seat.id} 장면${state.scene + 1} ${target.role} <- ${blocker.id}`,
            ).toBeGreaterThan(HEAD_CLEARANCE);
          }
        }
      }
    }
  });

  it("독서대에 선 독서자 얼굴이 모든 사용자 자리에서 독서대에 가리지 않음", () => {
    const ambo = church.props.find((prop) => prop.kind === "AMBO")!;
    const rect = rectOf(ambo);
    const reading = states.filter((state) => state.leadIn === 0 && state.scene === 4 && !state.gesture);
    const reader = poseOf(reading[Math.floor(reading.length / 2)], READER_SEAT_ID);
    expect(reader.walking).toBe(false);
    for (const seat of playerSeats) {
      for (const standing of [0, 1]) {
        const me = lean(seat.position, pewStandSpot(seat), standing);
        const eyeY = SEATED_EYE_HEIGHT + (STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT) * standing;
        for (let t = 0; t <= 1; t += 0.01) {
          const x = me.x + (reader.position.x - me.x) * t;
          const z = me.z + (reader.position.z - me.z) * t;
          if (x < rect.minX || x > rect.maxX || z < rect.minZ || z > rect.maxZ) continue;
          expect(eyeY + (headHeight(reader) - eyeY) * t, `${seat.id} standing=${standing}`).toBeGreaterThan(ambo.height);
        }
      }
    }
  });
});
