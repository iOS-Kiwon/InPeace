import { READER_SEAT_ID, type ActorRole } from "../massStaging";
import type { CharacterTint, ModelId } from "./modelManifest";

export type Vestment = "PRIEST" | "READER";

export type Look = { model: ModelId; tint?: CharacterTint; vestment?: Vestment };

export const PLAYER_LOOK: Look = { model: "char/male-a", tint: { shirt: 0xee8f78, trousers: 0x5f7896 } };

// 소매와 바지까지 장백의 색으로 칠해 덧옷 아래로 보여도 흰 옷으로 보이게 함
export const PRIEST_LOOK: Look = {
  model: "char/male-a",
  tint: { shirt: 0xfbf7ee, trousers: 0xfbf7ee, skin: 0xeebd96 },
  vestment: "PRIEST",
};

export const READER_LOOK: Look = { model: "char/female-c", tint: { shirt: 0xf4efe4 }, vestment: "READER" };

// 신자마다 색표 그림 사본이 생기므로 조합을 이 목록으로 묶어 둠
export const CONGREGATION_LOOKS: Look[] = [
  { model: "char/male-a", tint: { shirt: 0x8fb996, trousers: 0x6d5a4b } },
  { model: "char/male-a", tint: { shirt: 0xe0b65a, trousers: 0x4f5d6b } },
  { model: "char/male-a", tint: { shirt: 0xa99ad6, trousers: 0x6d5a4b } },
  { model: "char/male-a", tint: { shirt: 0x7fb2d9, trousers: 0x4f5d6b } },
  { model: "char/male-d" },
  { model: "char/male-d", tint: { hair: 0x2f2622 } },
  { model: "char/male-d", tint: { hair: 0x9a6a44 } },
  { model: "char/female-c", tint: { shirt: 0xe39aa6 } },
  { model: "char/female-c", tint: { shirt: 0x6fb3a8 } },
  { model: "char/female-c", tint: { shirt: 0xd9a07a } },
  { model: "char/female-c", tint: { shirt: 0x8fb996 } },
  { model: "char/female-d" },
  { model: "char/female-d", tint: { hair: 0x6b4a3a } },
  { model: "char/female-d", tint: { hair: 0x2f2622 } },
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
