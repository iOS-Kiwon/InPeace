export const BASE_COLORS = Object.freeze({
  sky: 0xeef3f7,
  ground: 0xf1f2f4,
  plaza: 0xe6e7ea,
  plazaTile: 0xdcdde1,
  pathStone: 0xf4f4f6,
  white: 0xf7f7f5,
  wallShade: 0xeceae6,
});

export const ACCENT_COLORS = Object.freeze({
  red: 0xe2483f,
  redDark: 0xc93a33,
  blue: 0x3d6fe0,
  blueDark: 0x2f59bf,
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
  skin: 0xd9a77f,
  hairBlack: 0x2b2524,
  hairBrown: 0x6e4630,
  hairChestnut: 0x9a5b34,
  hairGrey: 0x8f8a84,
  eye: 0x1d1d22,
  cheek: 0xff9a9a,
  mouth: 0x8a3a3a,
  shoe: 0x3a3d46,
});

export const TOY_COLORS = Object.freeze({ ...BASE_COLORS, ...ACCENT_COLORS, ...DETAIL_COLORS, ...BODY_COLORS });

export type ToyColor = keyof typeof TOY_COLORS;
