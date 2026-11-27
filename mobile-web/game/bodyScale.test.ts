import { describe, expect, it } from "vitest";
import {
  BODY_LANDMARKS,
  CHARACTER_HEIGHT,
  HEAD_HEIGHT,
  HEAD_WIDTH,
  SEATED_EYE_HEIGHT,
  SEAT_SURFACE_HEIGHT,
  STANDING_EYE_HEIGHT,
  seatedHeadTop,
} from "./bodyScale";
import type { BodySpot } from "./massScript";
import { WORLD } from "./worldMap";

const church = WORLD.CHURCH;
const pews = church.props.filter((prop) => prop.kind === "PEW");
const spots = Object.entries(BODY_LANDMARKS) as Array<[BodySpot, [number, number, number]]>;

describe("몸 크기", () => {
  it("2~3등신: 머리 높이가 키의 1/3 이상 1/2 이하", () => {
    expect(HEAD_HEIGHT).toBeGreaterThanOrEqual(CHARACTER_HEIGHT / 3);
    expect(HEAD_HEIGHT).toBeLessThanOrEqual(CHARACTER_HEIGHT / 2);
  });

  it("옆자리 신자 머리가 겹치지 않음", () => {
    for (const pew of pews) {
      const xs = church.seats
        .filter((seat) => seat.pewId === pew.id)
        .map((seat) => seat.position.x)
        .sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1], pew.id).toBeGreaterThanOrEqual(HEAD_WIDTH + 0.1);
      }
    }
  });

  it("앉은 눈 높이는 앉은 머리 꼭대기보다 낮고 키의 절반보다 높음", () => {
    expect(SEATED_EYE_HEIGHT).toBeLessThan(seatedHeadTop(1));
    expect(SEATED_EYE_HEIGHT).toBeGreaterThan(CHARACTER_HEIGHT / 2);
  });

  it("신자석 앉는 면은 등받이보다 낮고, 앉은 눈은 등받이보다 높음", () => {
    for (const pew of pews) {
      expect(SEAT_SURFACE_HEIGHT, pew.id).toBeLessThan(pew.height);
      expect(SEATED_EYE_HEIGHT, pew.id).toBeGreaterThan(pew.height);
    }
  });

  it("일어서면 시야가 키의 10% 이상 높아짐", () => {
    expect(STANDING_EYE_HEIGHT - SEATED_EYE_HEIGHT).toBeGreaterThanOrEqual(CHARACTER_HEIGHT * 0.1);
  });

  it("짚는 곳 순서와 방향", () => {
    const { FOREHEAD, LIPS, CHEST, LEFT_SHOULDER, RIGHT_SHOULDER } = BODY_LANDMARKS;
    expect(FOREHEAD[1]).toBeGreaterThan(LIPS[1]);
    expect(LIPS[1]).toBeGreaterThan(CHEST[1]);
    expect(LEFT_SHOULDER[0]).toBeGreaterThan(0);
    expect(RIGHT_SHOULDER[0]).toBeLessThan(0);
    for (const [spot, [, , z]] of spots) {
      if (spot === "REST") continue;
      expect(z, spot).toBeGreaterThan(0);
    }
  });

  it("짚는 곳이 몸 범위 안", () => {
    for (const [spot, [x, y]] of spots) {
      expect(Math.abs(x), spot).toBeLessThanOrEqual(HEAD_WIDTH / 2);
      expect(y, spot).toBeGreaterThan(0);
      expect(y, spot).toBeLessThanOrEqual(CHARACTER_HEIGHT);
    }
  });
});
