import { describe, expect, it } from "vitest";
import { crucifixTop } from "./art/churchLayout";
import {
  FIRST_PERSON_FOV_DEGREES,
  GAZE_HEIGHT,
  SEATED_EYE_HEIGHT,
  STANDING_EYE_HEIGHT,
  NARROWEST_ASPECT,
  firstPersonVerticalFov,
  firstPersonGaze,
  horizontalFov,
  sanctuarySpread,
} from "./firstPersonView";
import { WORLD, rectOf, type Seat, type Vec2 } from "./worldMap";

const church = WORLD.CHURCH;
const playerSeats = church.seats.filter((seat) => seat.occupant === "PLAYER");
const npcSeats = church.seats.filter((seat) => seat.occupant === "NPC");
const halfView = horizontalFov(NARROWEST_ASPECT) / 2;
const MARGIN = (2 * Math.PI) / 180;

// 자리에서 시선 방향을 0으로 본 각도. 오른쪽이 양수
function bearingFromGaze(seat: Seat, point: Vec2): number {
  const gaze = firstPersonGaze(church, seat);
  const look = Math.atan2(gaze.x - seat.position.x, -(gaze.z - seat.position.z));
  const to = Math.atan2(point.x - seat.position.x, -(point.z - seat.position.z));
  return to - look;
}

describe("1인칭 구도", () => {
  it("390x844 세로 화면의 좌우 화각은 약 37도", () => {
    expect((horizontalFov(NARROWEST_ASPECT) * 180) / Math.PI).toBeCloseTo(37.1, 0);
  });

  it("사용자 자리가 적어도 네 곳", () => {
    expect(playerSeats.length).toBeGreaterThanOrEqual(4);
  });

  it("모든 사용자 자리에서 제대·독서대·사제석 전체가 좌우 화각 안", () => {
    const sanctuary = church.props.filter((prop) =>
      ["ALTAR", "AMBO", "PRIEST_CHAIR"].includes(prop.kind),
    );
    expect(sanctuary).toHaveLength(3);
    for (const seat of playerSeats) {
      expect(sanctuarySpread(church, seat)).toBeLessThan(halfView * 2 - MARGIN * 2);
      for (const prop of sanctuary) {
        const rect = rectOf(prop);
        for (const corner of [
          { x: rect.minX, z: rect.minZ },
          { x: rect.maxX, z: rect.minZ },
          { x: rect.minX, z: rect.maxZ },
          { x: rect.maxX, z: rect.maxZ },
        ]) {
          expect(Math.abs(bearingFromGaze(seat, corner))).toBeLessThan(halfView - MARGIN);
        }
      }
    }
  });

  it("모든 사용자 자리에서 앞줄 신자가 적어도 화면 가장자리에 걸쳐 보임", () => {
    // 머리 폭 절반만큼 화면 밖으로 나가도 가장자리에 걸쳐 보임
    const EDGE = (4 * Math.PI) / 180;
    for (const seat of playerSeats) {
      const visible = npcSeats.filter(
        (npc) =>
          npc.position.z < seat.position.z &&
          Math.abs(bearingFromGaze(seat, npc.position)) < halfView + EDGE,
      );
      expect(visible.length, seat.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("화면 비율이 달라도 좌우 화각은 기준 화면보다 좁아지지 않음", () => {
    for (const [w, h] of [[390, 844], [360, 640], [430, 932], [360, 800], [844, 390]]) {
      const aspect = w / h;
      const vertical = (firstPersonVerticalFov(aspect) * Math.PI) / 180;
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
      expect(horizontal, `${w}x${h}`).toBeGreaterThanOrEqual(halfView * 2 - 1e-9);
      expect(firstPersonVerticalFov(aspect)).toBeGreaterThanOrEqual(FIRST_PERSON_FOV_DEGREES);
    }
  });

  it("앉아도 서도, 화면 비율이 달라도 제대 아래 끝과 십자고상 꼭대기가 위아래 화각 안", () => {
    const altar = church.props.find((prop) => prop.kind === "ALTAR")!;
    const cross = church.props.find((prop) => prop.kind === "CROSS")!;
    const points = [
      { x: altar.center.x, y: 0, z: rectOf(altar).maxZ },
      { x: cross.center.x, y: crucifixTop(cross), z: cross.center.z },
    ];
    for (const seat of playerSeats) {
      const gaze = firstPersonGaze(church, seat);
      for (const eye of [SEATED_EYE_HEIGHT, STANDING_EYE_HEIGHT]) {
        const pitch = Math.atan2(GAZE_HEIGHT - eye, Math.hypot(gaze.x - seat.position.x, gaze.z - seat.position.z));
        for (const [w, h] of [[390, 844], [360, 640], [430, 932]]) {
          const half = (firstPersonVerticalFov(w / h) * Math.PI) / 360;
          for (const point of points) {
            const angle = Math.atan2(point.y - eye, Math.hypot(point.x - seat.position.x, point.z - seat.position.z));
            expect(Math.abs(angle - pitch), `${seat.id} ${w}x${h}`).toBeLessThan(half - MARGIN * 2);
          }
        }
      }
    }
  });
});
