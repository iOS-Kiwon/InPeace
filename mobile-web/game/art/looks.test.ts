import { describe, expect, it } from "vitest";
import { READER_SEAT_ID } from "../massStaging";
import { WORLD } from "../worldMap";
import {
  CONGREGATION_LOOKS,
  PLAYER_LOOK,
  PRIEST_LOOK,
  READER_LOOK,
  congregationLook,
  lookOf,
  type Look,
} from "./looks";
import { CHARACTER_TINT_CELLS, isCharacter, type TintPart } from "./modelManifest";

const npcSeats = WORLD.CHURCH.seats.filter((seat) => seat.occupant === "NPC");
const allLooks: Look[] = [PLAYER_LOOK, PRIEST_LOOK, READER_LOOK, ...CONGREGATION_LOOKS];
const sameLook = (a: Look, b: Look) => JSON.stringify(a) === JSON.stringify(b);

describe("사람 모습", () => {
  it("같은 id에는 늘 같은 모습", () => {
    for (const seat of npcSeats) expect(congregationLook(seat.id)).toBe(congregationLook(seat.id));
  });

  it("신자 모습은 정해 둔 목록 안에서만 나옴 (색 조합 수가 늘지 않음)", () => {
    expect(CONGREGATION_LOOKS.length).toBeLessThanOrEqual(16);
    for (let i = 0; i < 500; i++) expect(CONGREGATION_LOOKS).toContain(congregationLook(`any-${i}`));
  });

  it("성당 신자석에 모델이 세 가지 이상 섞임", () => {
    const models = new Set(npcSeats.map((seat) => congregationLook(seat.id).model));
    expect(models.size).toBeGreaterThanOrEqual(3);
  });

  it("신자는 덧옷을 입지 않고 내 캐릭터·사제·독서자와 같은 모습도 아님", () => {
    for (const look of CONGREGATION_LOOKS) {
      expect(look.vestment).toBeUndefined();
      for (const other of [PLAYER_LOOK, PRIEST_LOOK, READER_LOOK]) expect(sameLook(look, other)).toBe(false);
    }
  });

  it("독서자는 미사 전 신자석에 앉아 있을 때와 독서할 때 같은 모습", () => {
    expect(lookOf("CONGREGATION", READER_SEAT_ID)).toBe(READER_LOOK);
    expect(lookOf("READER", READER_SEAT_ID)).toBe(READER_LOOK);
    expect(lookOf("PRIEST", "priest")).toBe(PRIEST_LOOK);
    expect(lookOf("CONGREGATION", npcSeats[1].id)).toBe(congregationLook(npcSeats[1].id));
  });

  it("모든 모습은 목록의 캐릭터를 쓰고, 색을 바꾸는 부위는 그 모델에서 바꿀 수 있는 부위", () => {
    for (const look of allLooks) {
      expect(isCharacter(look.model), look.model).toBe(true);
      const cells = CHARACTER_TINT_CELLS[look.model] ?? {};
      for (const part of Object.keys(look.tint ?? {}) as TintPart[]) {
        expect(cells[part], `${look.model} ${part}`).toBeDefined();
      }
    }
  });
});
