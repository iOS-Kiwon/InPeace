import { PALETTE } from "@/components/game/palette";

export type PaletteKey = keyof typeof PALETTE;

// Nature Kit처럼 색표 그림 없이 재질 이름으로 칠한 모델의 색
export const MATERIAL_COLOR: Record<string, PaletteKey> = {
  grass: "plant",
  leafsGreen: "leaves",
  leafsDark: "leavesDark",
  leafsFall: "leavesFall",
  woodBark: "trunk",
  woodBarkDark: "trunkDark",
  woodBirch: "woodBirch",
  woodInner: "woodInner",
  wood: "wood",
  woodDark: "woodDark",
  dirt: "flowerSoil",
  dirtDark: "soilDark",
  stone: "stone",
  stoneDark: "stoneDark",
  _defaultMat: "stone",
  water: "water",
  Water: "water",
  glass: "glass",
  colorRed: "flowerRed",
  colorRedDark: "flowerRedDark",
  colorYellow: "flowerYellow",
  colorPurple: "flowerPurple",
  colorWhite: "flowerWhite",
  colorTan: "flowerTan",
  corn: "flowerTan",
};

export function materialColor(name: string): number | null {
  const key = Object.hasOwn(MATERIAL_COLOR, name) ? MATERIAL_COLOR[name] : undefined;
  return key ? PALETTE[key] : null;
}
