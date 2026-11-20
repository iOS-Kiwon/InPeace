export const PALETTE = {
  sky: 0xbfe3f2,
  churchBackdrop: 0x5a4a44,
  grass: 0x9ccb84,
  grassOutside: 0x86b872,
  path: 0xe9d3a8,
  doorMat: 0xd8c7a6,
  facade: 0xf6ead4,
  roof: 0xc98f72,
  door: 0x8a5e44,
  doorFrame: 0xd9b48a,
  trunk: 0x9a7356,
  leaves: 0x6fae7c,
  flowerSoil: 0xa98467,
  flowerLeaves: 0x7fbd7a,
  flowerPink: 0xf3a6b5,
  flowerYellow: 0xf6d67a,
  wood: 0xb98a66,
  woodDark: 0x94694c,
  churchFloor: 0xe6d6bd,
  aisle: 0xc98b8b,
  wall: 0xf3e9d8,
  // 아래를 향한 면이라 반구 조명의 어두운 땅빛을 받으므로 벽보다 밝게 둠
  ceiling: 0xfffaf2,
  altar: 0xe9dcc3,
  altarCloth: 0xfffaf0,
  gold: 0xd9a95b,
  skin: 0xf7cfae,
  hair: 0x6b4a3a,
  shirt: 0xee8f78,
  trousers: 0x5f7896,
  eye: 0x3a2c28,
  cheek: 0xf2a3a0,
  goalMarker: 0xfff6d8,
} as const;

export function cssColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, "0")}`;
}
