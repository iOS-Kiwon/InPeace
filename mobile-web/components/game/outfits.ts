import type { Outfit } from "./characterView";
import { PALETTE } from "./palette";

export const PLAYER_OUTFIT: Outfit = {
  shirt: PALETTE.shirt,
  trousers: PALETTE.trousers,
  hair: PALETTE.hair,
  skin: PALETTE.skin,
};

export const PRIEST_OUTFIT: Outfit = {
  shirt: PALETTE.alb,
  trousers: PALETTE.alb,
  hair: PALETTE.priestHair,
  skin: PALETTE.skin,
  stole: PALETTE.stole,
};

const SHIRTS = [0x8fb996, 0xe0b65a, 0xa99ad6, 0x7fb2d9, 0xe39aa6, 0x6fb3a8, 0xd9a07a];
const TROUSERS = [0x5f7896, 0x6d5a4b, 0x4f5d6b, 0x7a6f8f];
const HAIRS = [0x6b4a3a, 0x2f2622, 0x9a6a44, 0x4a3a33];
const SKINS = [PALETTE.skin, 0xeebd96, 0xd9a47e];

// 같은 자리 id에는 늘 같은 옷이 나오게 id로 고름
export function congregationOutfit(id: string): Outfit {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const pick = <T,>(list: T[], salt: number) => list[(hash >>> salt) % list.length];
  return {
    shirt: pick(SHIRTS, 0),
    trousers: pick(TROUSERS, 3),
    hair: pick(HAIRS, 6),
    skin: pick(SKINS, 9),
  };
}
