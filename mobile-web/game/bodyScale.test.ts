import { describe, expect, it } from "vitest";
import { CHARACTER_HEAD } from "./art/modelManifest";
import {
  BODY_LANDMARKS,
  CHARACTER_HEIGHT,
  CHARACTER_SCALE,
  HAND_HALF_DEPTH,
  HEAD_HEIGHT,
  HEAD_TOP,
  HEAD_WIDTH,
  SEATED_EYE_HEIGHT,
  SEAT_SURFACE_HEIGHT,
  SIT_LIFT,
  SIT_SHIFT,
  STANDING_EYE_HEIGHT,
  TOUCH_SPOTS,
  seatedHeadTop,
  touchLandmarks,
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

  it("머리 폭과 꼭대기는 쓰는 캐릭터 중 가장 큰 값", () => {
    const heads = Object.values(CHARACTER_HEAD);
    for (const head of heads) {
      expect(head.halfWidth * 2 * CHARACTER_SCALE).toBeLessThanOrEqual(HEAD_WIDTH + 1e-9);
      expect(head.top * CHARACTER_SCALE).toBeLessThanOrEqual(HEAD_TOP + 1e-9);
    }
    expect(heads.some((head) => Math.abs(head.top * CHARACTER_SCALE - HEAD_TOP) < 1e-9)).toBe(true);
    expect(HEAD_TOP).toBeGreaterThanOrEqual(CHARACTER_HEIGHT);
  });

  it("앉으면 몸통이 앉는 면 높이로 내려가고, 눈과 머리도 같은 만큼 내려감", () => {
    expect(SIT_SHIFT).toBeLessThan(0);
    expect(SEATED_EYE_HEIGHT - STANDING_EYE_HEIGHT).toBeCloseTo(SIT_SHIFT, 9);
    expect(seatedHeadTop(1) - seatedHeadTop(0)).toBeCloseTo(SIT_SHIFT, 9);
    expect(SIT_LIFT).toBeGreaterThan(0);
  });

  it("짚는 곳은 몸 겉면에서 손 두께 절반만큼 앞", () => {
    const flat = touchLandmarks(() => 0.2);
    for (const spot of TOUCH_SPOTS) expect(flat[spot][2], spot).toBeCloseTo(0.2 + HAND_HALF_DEPTH, 9);
    expect(flat.REST).toEqual(BODY_LANDMARKS.REST);
    expect(flat.CHEST_OUT).toEqual(BODY_LANDMARKS.CHEST_OUT);
  });

  it("손바닥 넓이 안에 튀어나온 면이 있으면 그 면에 맞춤", () => {
    const [x, y] = BODY_LANDMARKS.CHEST;
    const bump = touchLandmarks((px, py) => (px === x && py > y ? 0.25 : 0.15));
    expect(bump.CHEST[2]).toBeCloseTo(0.25 + HAND_HALF_DEPTH, 9);
  });

  it("앞에서 몸이 안 보이는 곳은 기본 좌표를 씀", () => {
    expect(touchLandmarks(() => null)).toEqual(BODY_LANDMARKS);
  });
});
