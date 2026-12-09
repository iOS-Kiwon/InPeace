// 눈부시지 않게 한 단계 내린 따뜻한 회백색. 바닥은 진하게, 벽은 밝게, 테두리는 벽보다 조금 진하게 해 면이 구분됨
export const BASE_COLORS = Object.freeze({
  sky: 0xdde8ef,
  ground: 0xd3cfc7,
  plaza: 0xc9c4bb,
  plazaTile: 0xbfbab1,
  pathStone: 0xe0dcd5,
  white: 0xebe7e0,
  wallShade: 0xd6d0c6,
});

// 앞마당 하늘. 위는 진하고 지평선 쪽은 옅음
export const SKY_COLORS = Object.freeze({
  skyTop: 0x6fa8dc,
  skyHorizon: 0xcfe4f2,
  cloud: 0xfbfbfa,
});

export const ACCENT_COLORS = Object.freeze({
  red: 0xe2483f,
  redDark: 0xc93a33,
  burgundy: 0x8c2f3c,
  blue: 0x3d6fe0,
  blueDark: 0x2f59bf,
  skyBlue: 0x6fa8dc,
  glass: 0x9fd2f5,
  gold: 0xf5bf2b,
  yellow: 0xffcc2e,
  pink: 0xff7aa8,
  purple: 0x8a5cf0,
  green: 0x2fae62,
  grass: 0x5fb46c,
  grassDark: 0x47a85a,
  leaf: 0x3daa52,
  leafLight: 0x5cc068,
});

export const DETAIL_COLORS = Object.freeze({
  trunk: 0xb07a4f,
  soil: 0x8a6448,
  metal: 0x5a5d66,
  opening: 0x2b3550,
});

export const BODY_COLORS = Object.freeze({
  skin: 0xf2cfae,
  hairBlack: 0x2b2524,
  hairBrown: 0x6e4630,
  hairChestnut: 0x9a5b34,
  hairGrey: 0x8f8a84,
  eye: 0x1d1d22,
  cheek: 0xff9a9a,
  mouth: 0x8a3a3a,
  shoe: 0x3a3d46,
});

export const TOY_COLORS = Object.freeze({ ...BASE_COLORS, ...SKY_COLORS, ...ACCENT_COLORS, ...DETAIL_COLORS, ...BODY_COLORS });

export type ToyColor = keyof typeof TOY_COLORS;
