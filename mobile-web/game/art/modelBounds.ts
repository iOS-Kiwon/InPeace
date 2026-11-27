import type { ModelId } from "./modelManifest";

export type Bounds = { min: [number, number, number]; max: [number, number, number] };

// Kenney 단위. 노드 이동까지 반영한 겉상자
export const MODEL_BOUNDS: Record<ModelId, Bounds> = {
  "town/roof-high-gable": { min: [-0.55, -0.0447, -0.5671], max: [0.55, 1.1118, 0.5671] },
  "town/lantern": { min: [-0.1082, 0, -0.1122], max: [0.1082, 1.556, 0.1122] },
  "town/stall-bench": { min: [-0.13, 0, -0.47], max: [0.13, 0.2255, 0.47] },
  "town/road": { min: [-0.5, 0, -0.5], max: [0.5, 0.025, 0.5] },
  "building/wall": { min: [-0.05, 0, -1], max: [0.05, 2.4, 1] },
  "building/wall-window-round-detailed": { min: [-0.1, 0, -1], max: [0.1, 2.4, 1] },
  "building/wall-window-wide-round-detailed": { min: [-0.1, 0, -2], max: [0.1, 2.4, 2] },
  "building/wall-doorway-wide-round": { min: [-0.1, 0, -2], max: [0.1, 2.4, 2] },
  "building/column": { min: [-0.25, 0, -0.25], max: [0.25, 2.4, 0.25] },
  "building/border": { min: [0.05, 0, -1], max: [0.25, 0.3, 1] },
  "castle/tower-square-base": { min: [-0.5, 0, -0.5], max: [0.5, 1.01, 0.5] },
  "castle/tower-square-arch": { min: [-0.465, 0, -0.465], max: [0.465, 1.01, 0.465] },
  "castle/tower-square-top-roof": { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
  "nature/flower_redA": { min: [-0.1045, -0.05, -0.0905], max: [0.0546, 0.2425, 0.0905] },
  "nature/flower_redB": { min: [-0.1287, -0.05, -0.1196], max: [0.0786, 0.2085, 0.1196] },
  "nature/flower_yellowA": { min: [-0.1045, -0.05, -0.0905], max: [0.0546, 0.1425, 0.0905] },
  "nature/flower_yellowB": { min: [-0.1287, -0.05, -0.1196], max: [0.0786, 0.1085, 0.1196] },
  "nature/flower_purpleA": { min: [-0.1045, -0.05, -0.0905], max: [0.0546, 0.1925, 0.0905] },
  "nature/grass": { min: [-0.1988, -0.05, -0.2393], max: [0.1822, 0.204, 0.1528] },
  "nature/grass_large": { min: [-0.1991, -0.05, -0.2121], max: [0.2099, 0.204, 0.1958] },
  "nature/plant_bush": { min: [-0.198, -0.05, -0.198], max: [0.198, 0.1944, 0.198] },
  "nature/plant_bushDetailed": { min: [-0.3013, -0.05, -0.3013], max: [0.3013, 0.3104, 0.3013] },
  "nature/mushroom_red": { min: [-0.0861, -0.05, -0.0954], max: [0.0879, 0.1528, 0.1055] },
  "nature/stone_smallA": { min: [-0.1804, -0.05, -0.1804], max: [0.1804, 0.1412, 0.1804] },
  "nature/tree_oak": { min: [-0.3203, -0.05, -0.3698], max: [0.3203, 1.1762, 0.3698] },
  "nature/fence_simple": { min: [-0.5, -0.05, -0.5], max: [0.5, 0.295, -0.43] },
};
