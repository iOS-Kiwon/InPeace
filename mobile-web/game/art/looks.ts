import { READER_SEAT_ID, type ActorRole } from "../massStaging";
import type { HairStyle } from "./toyBody";
import type { ToyColor } from "./toyPalette";

export type Vestment = "PRIEST" | "READER";
export type Build = "SLIM" | "STOUT";

export type Look = {
  build: Build;
  hair: HairStyle;
  hairColor: ToyColor;
  shirt: ToyColor;
  pants: ToyColor;
  vestment?: Vestment;
  // 입 둘레를 감싸는 고리 수염. 색은 머리카락과 같음
  beard?: true;
};

export const PLAYER_LOOK: Look = { build: "SLIM", hair: "CROP", hairColor: "hairBlack", shirt: "skyBlue", pants: "blue" };

// 소매와 바지까지 장백의 색이라 장백의 아래로 보여도 흰 옷으로 보임
export const PRIEST_LOOK: Look = {
  build: "SLIM",
  hair: "CROP",
  hairColor: "hairBrown",
  shirt: "white",
  pants: "white",
  vestment: "PRIEST",
  beard: true,
};

export const READER_LOOK: Look = {
  build: "SLIM",
  hair: "BOB",
  hairColor: "hairBrown",
  shirt: "white",
  pants: "opening",
  vestment: "READER",
};

// 신자마다 몸을 따로 만들므로 조합을 이 목록으로 묶어 둠
export const CONGREGATION_LOOKS: Look[] = [
  { build: "SLIM", hair: "CROP", hairColor: "hairBrown", shirt: "green", pants: "opening" },
  { build: "STOUT", hair: "CROP", hairColor: "hairBlack", shirt: "yellow", pants: "blueDark" },
  { build: "SLIM", hair: "CROP", hairColor: "hairChestnut", shirt: "blue", pants: "metal" },
  { build: "STOUT", hair: "CROP", hairColor: "hairGrey", shirt: "purple", pants: "opening" },
  { build: "SLIM", hair: "BOB", hairColor: "hairBlack", shirt: "pink", pants: "blueDark" },
  { build: "SLIM", hair: "BOB", hairColor: "hairChestnut", shirt: "glass", pants: "metal" },
  { build: "STOUT", hair: "BOB", hairColor: "hairBrown", shirt: "green", pants: "blueDark" },
  { build: "SLIM", hair: "BOB", hairColor: "hairGrey", shirt: "yellow", pants: "opening" },
  { build: "SLIM", hair: "BUN", hairColor: "hairBlack", shirt: "purple", pants: "metal" },
  { build: "STOUT", hair: "BUN", hairColor: "hairBrown", shirt: "red", pants: "opening" },
  { build: "SLIM", hair: "BUN", hairColor: "hairChestnut", shirt: "gold", pants: "blueDark" },
  { build: "STOUT", hair: "CROP", hairColor: "hairBrown", shirt: "pink", pants: "metal" },
];

export function congregationLook(id: string): Look {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return CONGREGATION_LOOKS[hash % CONGREGATION_LOOKS.length];
}

// 독서자는 미사 전에는 신자 역할로 같은 자리에 앉아 있으므로 자리 id로 정함
export function lookOf(role: ActorRole, id: string): Look {
  if (role === "PRIEST") return PRIEST_LOOK;
  if (id === READER_SEAT_ID) return READER_LOOK;
  return congregationLook(id);
}
