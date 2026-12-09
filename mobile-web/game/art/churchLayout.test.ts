import { describe, expect, it } from "vitest";
import { HEAD_HEIGHT, HEAD_TOP, SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT, seatedHeadTop } from "../bodyScale";
import { FOLLOW_BACK, FOLLOW_HEIGHT, followCameraX } from "../followCamera";
import { NARROWEST_ASPECT } from "../firstPersonView";
import { startMass, stepMass, type MassState } from "../massDirector";
import { READER_SEAT_ID, actorPoses, pewStandSpot, type ActorPose } from "../massStaging";
import { WORLD, isWalkable, type PropKind } from "../worldMap";
import { CHURCH_ROOM, churchArt, churchPropArt, crucifixTop } from "./churchLayout";
import { CARPET_COLOR, pieceBox, type Box, type ToyPiece } from "./courtyardLayout";
import { CRUCIFIX } from "./liturgyKit";
import { TOY_BODY } from "./toyBody";

type P = [number, number, number];

const church = WORLD.CHURCH;
const all = churchArt(church);
const propOf = (kind: PropKind) => church.props.find((prop) => prop.kind === kind)!;
const artOf = (kind: PropKind) => churchPropArt(church, propOf(kind));
const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
const FOLLOW_RANGE = { minX: 0, maxX: 0 };

// 선분 a-b가 상자를 지나는지(슬랩 방식)
function segmentHits(a: P, b: P, { min, max }: Box): boolean {
  let enter = 0;
  let leave = 1;
  for (let k = 0; k < 3; k++) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-12) {
      if (a[k] < min[k] || a[k] > max[k]) return false;
      continue;
    }
    let t0 = (min[k] - a[k]) / d;
    let t1 = (max[k] - a[k]) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    enter = Math.max(enter, t0);
    leave = Math.min(leave, t1);
    if (enter > leave) return false;
  }
  return true;
}

function timeline(): MassState[] {
  let state = startMass();
  const states: MassState[] = [];
  while (!state.ended) {
    state = stepMass(state, 1 / 30).state;
    states.push(state);
  }
  return states;
}
const states = timeline().filter((state, i) => state.leadIn === 0 && !state.gesture && i % 6 === 0);

const eyesOf = (standing: number) =>
  playerSeats.map((seat) => {
    const at = {
      x: seat.position.x + (pewStandSpot(seat).x - seat.position.x) * standing,
      z: seat.position.z + (pewStandSpot(seat).z - seat.position.z) * standing,
    };
    return { id: seat.id, eye: [at.x, SEATED_EYE_HEIGHT + (STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT) * standing, at.z] as P };
  });

describe("성당 안 그림", () => {
  it("가운데 통로와 문 앞 매트는 마당 문 매트와 같은 카펫 색", () => {
    expect(artOf("AISLE").map((piece) => piece.color)).toEqual([CARPET_COLOR]);
    for (const door of church.doors) {
      const mat = all.find((piece) => {
        const box = pieceBox(piece);
        return piece.color === CARPET_COLOR && box.max[1] < 0.1 && box.min[0] <= door.area.minX + 1e-6 && box.max[0] >= door.area.maxX - 1e-6;
      });
      expect(mat, door.id).toBeDefined();
    }
  });

  it("맵의 성당 소품마다 그림이 있고 그 소품 묶음에 담김", () => {
    for (const prop of church.props) {
      const pieces = churchPropArt(church, prop).filter((piece) => piece.shape !== "SHADOW");
      expect(pieces.length, prop.id).toBeGreaterThan(0);
      for (const piece of pieces) expect(piece.group, prop.id).toBe(prop.id);
    }
  });

  it("남쪽 벽 위 띠는 3인칭 카메라 눈보다 높고, 남쪽 벽은 낮음", () => {
    expect(CHURCH_ROOM.southBand.bottom).toBeGreaterThan(FOLLOW_HEIGHT);
    expect(CHURCH_ROOM.southWall).toBeLessThan(SEATED_EYE_HEIGHT);
  });

  it("3인칭 카메라에서 남쪽 가까이 선 캐릭터 머리까지 벽·문·띠가 가리지 않음", () => {
    const shell = all.filter((piece) => piece.group === null && piece.shape !== "SHADOW").map(pieceBox);
    const head = HEAD_TOP - HEAD_HEIGHT / 2;
    const blocked: string[] = [];
    for (let z = 4; z <= church.floor.maxZ; z += 0.25) {
      for (let x = church.floor.minX; x <= church.floor.maxX; x += 0.25) {
        if (!isWalkable(church, { x, z })) continue;
        for (const aspect of [NARROWEST_ASPECT, 0.6]) {
          const camera: P = [followCameraX(x, FOLLOW_RANGE, aspect), FOLLOW_HEIGHT, z + FOLLOW_BACK];
          if (shell.some((box) => segmentHits(camera, [x, head, z], box))) blocked.push(`${x},${z}`);
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it("3인칭 카메라 눈보다 높은 조각(천장, 남쪽 띠)은 탭에 맞지 않음", () => {
    const high = all.filter((piece) => pieceBox(piece).min[1] > FOLLOW_HEIGHT);
    expect(high.length).toBeGreaterThan(0);
    for (const piece of high) expect(piece.pickable, `${piece.shape} ${piece.color}`).toBe(false);
  });

  it("십자고상은 제대 뒤 가운데에 있고 제대에 선 사람 머리보다 높이 걸림", () => {
    const cross = propOf("CROSS");
    const altar = propOf("ALTAR");
    expect(cross.center.x).toBeCloseTo(altar.center.x, 6);
    expect(cross.center.z).toBeLessThan(altar.center.z);
    expect(CRUCIFIX.bottom).toBeGreaterThan(HEAD_TOP);
    expect(Math.max(...artOf("CROSS").map((piece) => pieceBox(piece).max[1]))).toBeCloseTo(crucifixTop(cross), 6);
  });

  it("모든 사용자 자리 x 모든 장면에서 십자고상 몸이 제대·독서대와 서 있는 사제 머리에 가리지 않음", () => {
    const cross = propOf("CROSS");
    const body = artOf("CROSS").filter((piece) => piece.color === "gold").map(pieceBox);
    const corpus: P[] = body.map(({ min, max }) => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, max[2]]);
    const furniture = [...artOf("ALTAR"), ...artOf("AMBO")].filter((piece) => piece.shape !== "SHADOW").map(pieceBox);
    const radius = Math.max(...TOY_BODY.head.radius) + 0.02;
    const blocked = new Set<string>();
    for (const state of states) {
      const heads = actorPoses(church, state)
        .filter((pose) => pose.role === "PRIEST" && !pose.walking)
        .map((pose): P => [pose.position.x, seatedHeadTop(pose.sit) - HEAD_HEIGHT / 2, pose.position.z]);
      for (const { id, eye } of eyesOf(state.standing)) {
        for (const point of corpus) {
          if (furniture.some((box) => segmentHits(eye, point, box))) blocked.add(`${id} 가구`);
          for (const head of heads) {
            const d: P = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
            const t = Math.max(0, Math.min(1, ((head[0] - eye[0]) * d[0] + (head[1] - eye[1]) * d[1] + (head[2] - eye[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
            const gap = Math.hypot(eye[0] + d[0] * t - head[0], eye[1] + d[1] * t - head[1], eye[2] + d[2] * t - head[2]);
            if (gap < radius) blocked.add(`${id} 장면${state.scene + 1} 사제 머리`);
          }
        }
      }
    }
    expect(cross.height).toBeGreaterThan(0);
    expect([...blocked]).toEqual([]);
  });

  it("독서대 뒤에 선 사람 입이 모든 사용자 자리에서 그린 독서대에 가리지 않음", () => {
    const ambo = artOf("AMBO").filter((piece: ToyPiece) => piece.shape !== "SHADOW").map(pieceBox);
    const atAmbo = (pose: ActorPose) =>
      (pose.role === "READER" || pose.role === "PRIEST") && !pose.walking && pose.sit === 0 &&
      Math.hypot(pose.position.x - propOf("AMBO").center.x, pose.position.z - propOf("AMBO").center.z) < 1;
    const { mouth } = TOY_BODY.face;
    let checked = 0;
    const blocked = new Set<string>();
    for (const state of states) {
      for (const pose of actorPoses(church, state).filter(atAmbo)) {
        const front = TOY_BODY.head.radius[2];
        const target: P = [pose.position.x + pose.facing.x * front, mouth.y - mouth.radius[1], pose.position.z + pose.facing.z * front];
        for (const { id, eye } of eyesOf(state.standing)) {
          checked++;
          if (ambo.some((box) => segmentHits(eye, target, box))) blocked.add(`${id} ${pose.id === READER_SEAT_ID ? "독서자" : "사제"}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect([...blocked]).toEqual([]);
  });
});
