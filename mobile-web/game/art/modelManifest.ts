export type ModelPack =
  | "mini-characters"
  | "fantasy-town-kit"
  | "building-kit"
  | "castle-kit"
  | "nature-kit";

export type ModelId = string;

export type ModelEntry = { pack: ModelPack; file: string };

const PREFIX: Record<ModelPack, string> = {
  "mini-characters": "char",
  "fantasy-town-kit": "town",
  "building-kit": "building",
  "castle-kit": "castle",
  "nature-kit": "nature",
};

const PICKED: Record<ModelPack, string[]> = {
  "mini-characters": ["male-a", "male-b", "male-d", "female-b", "female-d", "female-f"],
  "fantasy-town-kit": [
    "wall",
    "wall-half",
    "wall-corner",
    "wall-arch",
    "wall-arch-top",
    "wall-arch-top-detail",
    "wall-door",
    "wall-doorway-round",
    "wall-window-round",
    "wall-window-glass",
    "roof",
    "roof-gable",
    "roof-gable-end",
    "roof-point",
    "roof-corner",
    "pillar-stone",
    "stairs-stone",
    "stairs-wide-stone",
    "fountain-round",
    "fountain-round-detail",
    "lantern",
    "fence",
    "fence-gate",
    "hedge",
    "hedge-large",
    "rock-small",
    "rock-large",
    "tree",
    "tree-high-round",
    "stall-bench",
    "road",
    "banner-green",
  ],
  "building-kit": [
    "wall",
    "wall-doorway-wide-round",
    "wall-window-wide-round",
    "wall-window-round",
    "column",
    "floor",
  ],
  "castle-kit": [
    "tower-square-base",
    "tower-square-mid-windows",
    "tower-square-top-roof",
    "tower-square-roof",
    "tower-hexagon-roof",
    "tower-square-arch",
    "door",
  ],
  "nature-kit": [
    "flower_redA",
    "flower_yellowA",
    "flower_purpleA",
    "grass",
    "grass_large",
    "plant_bush",
    "plant_bushSmall",
    "rock_smallA",
    "stone_smallA",
    "tree_default",
    "tree_oak",
    "tree_fat",
    "fence_simple",
    "path_stone",
    "path_stoneCircle",
    "log",
  ],
};

const fileOf = (pack: ModelPack, name: string) =>
  pack === "mini-characters" ? `character-${name}.glb` : `${name}.glb`;

export const MODEL_MANIFEST: Record<ModelId, ModelEntry> = Object.fromEntries(
  (Object.keys(PICKED) as ModelPack[]).flatMap((pack) =>
    PICKED[pack].map((name) => [`${PREFIX[pack]}/${name}`, { pack, file: fileOf(pack, name) }]),
  ),
);

export function modelUrl(id: ModelId): string {
  const entry = MODEL_MANIFEST[id];
  if (!entry) throw new Error(`목록에 없는 모델: ${id}`);
  return `/models/${entry.pack}/${entry.file}`;
}

export function isCharacter(id: ModelId): boolean {
  return MODEL_MANIFEST[id]?.pack === "mini-characters";
}

export type TintPart = "shirt" | "trousers" | "hair" | "skin";

export type TintCell = { x: number; y: number; width: number; height: number };

export const COLORMAP_SIZE = 512;

const cell = (x: number, y: number): TintCell => ({ x, y, width: 64, height: 128 });

// 같은 칸을 눈·신발 같은 다른 부위와 함께 쓰는 부위는 뺌. 그 부위까지 같은 색이 되기 때문
export const CHARACTER_TINT_CELLS: Record<ModelId, Partial<Record<TintPart, TintCell[]>>> = {
  "char/male-a": { skin: [cell(64, 256)], shirt: [cell(256, 256)], trousers: [cell(0, 128)] },
  "char/male-b": { skin: [cell(128, 256)], shirt: [cell(448, 256)], trousers: [cell(0, 128)] },
  "char/male-d": { skin: [cell(128, 256)], hair: [cell(0, 256)] },
  "char/female-b": { skin: [cell(128, 256)], hair: [cell(0, 256)], trousers: [cell(128, 128)] },
  "char/female-d": { skin: [cell(128, 256)], hair: [cell(0, 256)] },
  "char/female-f": {
    skin: [cell(128, 256)],
    hair: [cell(64, 256), cell(0, 256)],
    trousers: [cell(0, 128)],
  },
};
