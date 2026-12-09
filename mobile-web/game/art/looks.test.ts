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
import { CARPET_COLOR } from "./courtyardLayout";
import { HAIR_STYLES } from "./toyBody";
import { ACCENT_COLORS, BASE_COLORS, BODY_COLORS, DETAIL_COLORS } from "./toyPalette";

const npcSeats = WORLD.CHURCH.seats.filter((seat) => seat.occupant === "NPC");
const allLooks: Look[] = [PLAYER_LOOK, PRIEST_LOOK, READER_LOOK, ...CONGREGATION_LOOKS];
const sameLook = (a: Look, b: Look) => JSON.stringify(a) === JSON.stringify(b);
const hairColors = Object.keys(BODY_COLORS).filter((key) => key.startsWith("hair"));
const clothColors = [...Object.keys(BASE_COLORS), ...Object.keys(ACCENT_COLORS), ...Object.keys(DETAIL_COLORS)];

describe("사람 모습", () => {
  it("같은 id에는 늘 같은 모습", () => {
    for (const seat of npcSeats) expect(congregationLook(seat.id)).toBe(congregationLook(seat.id));
  });

  it("신자 모습은 정해 둔 목록 안에서만 나옴 (조합 수가 늘지 않음)", () => {
    expect(CONGREGATION_LOOKS.length).toBeLessThanOrEqual(16);
    for (let i = 0; i < 500; i++) expect(CONGREGATION_LOOKS).toContain(congregationLook(`any-${i}`));
  });

  it("성당 신자석에 머리 모양 세 가지와 체형 두 가지가 모두 섞임", () => {
    const looks = npcSeats.map((seat) => congregationLook(seat.id));
    expect(new Set(looks.map((look) => look.hair)).size).toBe(HAIR_STYLES.length);
    expect(new Set(looks.map((look) => look.build)).size).toBe(2);
  });

  it("목록 안에 같은 모습이 두 번 없음", () => {
    for (let i = 0; i < CONGREGATION_LOOKS.length; i++) {
      for (let j = i + 1; j < CONGREGATION_LOOKS.length; j++) {
        expect(sameLook(CONGREGATION_LOOKS[i], CONGREGATION_LOOKS[j]), `${i} ${j}`).toBe(false);
      }
    }
  });

  it("신자는 덧옷을 입지 않고 내 캐릭터·사제·독서자와 같은 모습도 아님", () => {
    for (const look of CONGREGATION_LOOKS) {
      expect(look.vestment).toBeUndefined();
      for (const other of [PLAYER_LOOK, PRIEST_LOOK, READER_LOOK]) expect(sameLook(look, other)).toBe(false);
    }
  });

  it("내 캐릭터 웃옷은 다른 사람 웃옷, 성당 카펫과 같은 색 이름이 아님", () => {
    for (const other of [PRIEST_LOOK, READER_LOOK, ...CONGREGATION_LOOKS]) expect(other.shirt).not.toBe(PLAYER_LOOK.shirt);
    expect(PLAYER_LOOK.shirt).not.toBe(CARPET_COLOR);
  });

  it("수염은 사제만 있고, 사제 머리와 수염은 갈색", () => {
    expect(allLooks.filter((look) => look.beard)).toEqual([PRIEST_LOOK]);
    expect(PRIEST_LOOK.hairColor).toBe("hairBrown");
    for (const seat of npcSeats) expect(lookOf("CONGREGATION", seat.id).beard, seat.id).toBeUndefined();
  });

  it("독서자는 미사 전 신자석에 앉아 있을 때와 독서할 때 같은 모습", () => {
    expect(lookOf("CONGREGATION", READER_SEAT_ID)).toBe(READER_LOOK);
    expect(lookOf("READER", READER_SEAT_ID)).toBe(READER_LOOK);
    expect(lookOf("PRIEST", "priest")).toBe(PRIEST_LOOK);
    expect(lookOf("CONGREGATION", npcSeats[1].id)).toBe(congregationLook(npcSeats[1].id));
  });

  it("머리색은 색표의 머리카락 색, 옷 색은 색표의 바탕·포인트·물건 색", () => {
    for (const look of allLooks) {
      expect(hairColors, JSON.stringify(look)).toContain(look.hairColor);
      expect(clothColors, JSON.stringify(look)).toContain(look.shirt);
      expect(clothColors, JSON.stringify(look)).toContain(look.pants);
    }
  });
});
