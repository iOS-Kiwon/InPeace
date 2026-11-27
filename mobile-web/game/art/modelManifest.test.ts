import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PALETTE } from "@/components/game/palette";
import { solveArm, type Vec3 } from "../armReach";
import {
  BODY_LANDMARKS,
  CHARACTER_SCALE,
  ELBOW_POLE,
  FOREARM,
  FOREARM_RADIUS,
  HAND_HALF_DEPTH,
  HAND_LENGTH,
  WRIST_RADIUS,
  RIGHT_SHOULDER_JOINT,
  TOUCH_SPOTS,
  UPPER_ARM,
  touchLandmarks,
} from "../bodyScale";
import {
  CHARACTER_FOREHEAD,
  CHARACTER_HEAD,
  CHARACTER_TINT_CELLS,
  COLORMAP_SIZE,
  MODEL_MANIFEST,
  PACK_CELL_COLORS,
  isCharacter,
  modelUrl,
  type ModelId,
  type TintCell,
  type TintPart,
} from "./modelManifest";
import { readAccessor, readGlb } from "./glbFile";

const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));
const MODELS_DIR = join(PUBLIC_DIR, "models");
const MAX_MODELS_BYTES = 4 * 1024 * 1024;
const MAX_CHARACTERS = 6;

const ids = Object.keys(MODEL_MANIFEST) as ModelId[];
const publicPath = (id: ModelId) => join(PUBLIC_DIR, modelUrl(id));

function totalBytes(dir: string): number {
  let sum = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const info = statSync(path);
    sum += info.isDirectory() ? totalBytes(path) : info.size;
  }
  return sum;
}

function jointsByTexel(path: string): Texel[] {
  const glb = readGlb(path);
  const joints = glb.json.skins?.[0]?.joints ?? [];
  const found: Texel[] = [];
  for (const mesh of glb.json.meshes) {
    for (const primitive of mesh.primitives) {
      const uv = readAccessor(glb, primitive.attributes.TEXCOORD_0);
      const joint = readAccessor(glb, primitive.attributes.JOINTS_0);
      const weight = readAccessor(glb, primitive.attributes.WEIGHTS_0);
      uv.forEach(([u, v], vertex) => {
        const strongest = weight[vertex].indexOf(Math.max(...weight[vertex]));
        found.push({
          x: Math.floor(u * COLORMAP_SIZE),
          y: Math.floor(v * COLORMAP_SIZE),
          joint: glb.json.nodes[joints[joint[vertex][strongest]]].name ?? "",
        });
      });
    }
  }
  return found;
}

const ALLOWED_JOINTS: Record<TintPart, string[] | null> = {
  shirt: ["torso", "arm-left", "arm-right"],
  trousers: ["torso", "leg-left", "leg-right"],
  hair: ["head"],
  skin: null,
};
// 부위를 빠짐없이 덮으려면 이 뼈들이 모두 그 부위 칸을 써야 함
const REQUIRED_JOINTS: Record<TintPart, string[]> = {
  shirt: ["torso", "arm-left", "arm-right"],
  trousers: ["leg-left", "leg-right"],
  hair: ["head"],
  skin: ["head", "arm-left", "arm-right"],
};

type Texel = { x: number; y: number; joint: string };
const cellKey = (texel: { x: number; y: number }) =>
  `${Math.floor(texel.x / 64) * 64},${Math.floor(texel.y / 128) * 128}`;
const insideAny = (texel: Texel, cells: TintCell[]) =>
  cells.some(
    (cell) =>
      texel.x >= cell.x &&
      texel.x < cell.x + cell.width &&
      texel.y >= cell.y &&
      texel.y < cell.y + cell.height,
  );

describe("PACK_CELL_COLORS", () => {
  it("다시 칠하는 칸은 색표 그림 안의 칸이고, 그 묶음 모델 중 하나 이상이 그 칸을 씀", () => {
    for (const [pack, recolors] of Object.entries(PACK_CELL_COLORS)) {
      const models = ids.filter((id) => MODEL_MANIFEST[id].pack === pack);
      const used = models.flatMap((id) => {
        const glb = readGlb(publicPath(id));
        return glb.json.meshes.flatMap((mesh) =>
          mesh.primitives
            .filter((primitive) => primitive.attributes.TEXCOORD_0 !== undefined)
            .flatMap((primitive) => readAccessor(glb, primitive.attributes.TEXCOORD_0))
            .map(([u, v]) => ({ x: u * COLORMAP_SIZE, y: v * COLORMAP_SIZE })),
        );
      });
      for (const { cell, color } of recolors ?? []) {
        expect(PALETTE, `${pack} ${color}`).toHaveProperty(color);
        expect(cell.x + cell.width, pack).toBeLessThanOrEqual(COLORMAP_SIZE);
        expect(cell.y + cell.height, pack).toBeLessThanOrEqual(COLORMAP_SIZE);
        const inside = used.some(
          ({ x, y }) => x >= cell.x && x < cell.x + cell.width && y >= cell.y && y < cell.y + cell.height,
        );
        expect(inside, `${pack} (${cell.x}, ${cell.y})`).toBe(true);
      }
    }
  });

  it("묶음이 다른 지붕도 같은 roof 색 칸을 씀", () => {
    for (const id of ["town/roof-high-gable", "castle/tower-square-top-roof"]) {
      const roofCells = (PACK_CELL_COLORS[MODEL_MANIFEST[id].pack] ?? [])
        .filter(({ color }) => color === "roof")
        .map(({ cell }) => cell);
      const glb = readGlb(publicPath(id));
      const texels = glb.json.meshes.flatMap((mesh) =>
        mesh.primitives.flatMap((primitive) => readAccessor(glb, primitive.attributes.TEXCOORD_0)),
      );
      const onRoof = texels.filter(([u, v]) =>
        roofCells.some(
          (cell) =>
            u * COLORMAP_SIZE >= cell.x &&
            u * COLORMAP_SIZE < cell.x + cell.width &&
            v * COLORMAP_SIZE >= cell.y &&
            v * COLORMAP_SIZE < cell.y + cell.height,
        ),
      );
      expect(onRoof.length, id).toBeGreaterThan(0);
    }
  });
});

describe("MODEL_MANIFEST", () => {
  it("목록의 모든 파일이 public/models에 있음", () => {
    for (const id of ids) expect(existsSync(publicPath(id)), id).toBe(true);
  });

  it("GLB가 쓰는 색표 그림이 같은 묶음 폴더에 있음", () => {
    for (const id of ids) {
      const { pack } = MODEL_MANIFEST[id];
      const images = readGlb(publicPath(id)).json.images ?? [];
      if (pack === "nature-kit") {
        expect(images, id).toEqual([]);
        continue;
      }
      expect(images.map((image) => image.uri), id).toEqual(["Textures/colormap.png"]);
      expect(existsSync(join(MODELS_DIR, pack, "Textures", "colormap.png")), pack).toBe(true);
    }
  });

  it("public/models 전체가 4MB 이하", () => {
    expect(totalBytes(MODELS_DIR)).toBeLessThanOrEqual(MAX_MODELS_BYTES);
  });

  it("캐릭터 GLB는 6개 이하", () => {
    expect(ids.filter(isCharacter).length).toBeLessThanOrEqual(MAX_CHARACTERS);
  });

  it("public/models에 목록에 없는 GLB가 없음", () => {
    const listed = new Set(ids.map(publicPath));
    for (const pack of readdirSync(MODELS_DIR)) {
      const dir = join(MODELS_DIR, pack);
      if (!statSync(dir).isDirectory()) continue;
      for (const name of readdirSync(dir).filter((file) => file.endsWith(".glb"))) {
        expect(listed.has(join(dir, name)), join(pack, name)).toBe(true);
      }
    }
  });

  it("CREDITS.md에 쓰는 묶음 이름과 CC0가 모두 적혀 있음", () => {
    const credits = readFileSync(join(MODELS_DIR, "CREDITS.md"), "utf8");
    expect(credits).toContain("CC0");
    for (const pack of new Set(ids.map((id) => MODEL_MANIFEST[id].pack))) {
      expect(credits, pack).toContain(pack);
    }
  });

  it("modelUrl은 /models/<묶음>/<파일>", () => {
    expect(modelUrl("char/male-a")).toBe("/models/mini-characters/character-male-a.glb");
  });
});

describe("CHARACTER_TINT_CELLS", () => {
  const characters = ids.filter(isCharacter);
  const entries = Object.entries(CHARACTER_TINT_CELLS).map(
    ([id, parts]) =>
      [id, Object.entries(parts) as Array<[TintPart, TintCell[]]>, jointsByTexel(publicPath(id))] as const,
  );

  it("색을 바꿀 수 있는 모델은 목록의 캐릭터뿐", () => {
    for (const id of Object.keys(CHARACTER_TINT_CELLS)) expect(characters, id).toContain(id);
  });

  it("한 캐릭터 안에서 부위끼리 칸이 겹치지 않고 색표 그림 안에 있음", () => {
    for (const [id, parts] of entries) {
      const list = parts.flatMap(([, cells]) => cells);
      expect(new Set(list.map(cellKey)).size, id).toBe(list.length);
      for (const cell of list) {
        expect(cell.x + cell.width, id).toBeLessThanOrEqual(COLORMAP_SIZE);
        expect(cell.y + cell.height, id).toBeLessThanOrEqual(COLORMAP_SIZE);
      }
    }
  });

  it("칸은 그 부위 뼈의 정점만 씀", () => {
    for (const [id, parts, texels] of entries) {
      for (const [part, cells] of parts) {
        const allowed = ALLOWED_JOINTS[part];
        if (!allowed) continue;
        for (const texel of texels.filter((each) => insideAny(each, cells))) {
          expect(allowed, `${id} ${part} ${cellKey(texel)}`).toContain(texel.joint);
        }
      }
    }
  });

  it("칸마다 그 부위의 필수 뼈가 모두 씀 (shirt는 몸통과 양팔, trousers는 양다리)", () => {
    for (const [id, parts, texels] of entries) {
      for (const [part, cells] of parts) {
        const used = new Set(
          texels.filter((each) => insideAny(each, cells)).map((each) => each.joint),
        );
        for (const joint of REQUIRED_JOINTS[part]) expect(used.has(joint), `${id} ${part} ${joint}`).toBe(true);
      }
    }
  });

  it("trousers 칸은 양다리에서 가장 많이 쓰는 칸", () => {
    for (const [id, parts, texels] of entries) {
      const cells = parts.find(([part]) => part === "trousers")?.[1];
      if (!cells) continue;
      for (const leg of ["leg-left", "leg-right"]) {
        const counts = new Map<string, number>();
        for (const texel of texels.filter((each) => each.joint === leg)) {
          counts.set(cellKey(texel), (counts.get(cellKey(texel)) ?? 0) + 1);
        }
        const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        expect(cells.map(cellKey), `${id} ${leg}`).toContain(top);
      }
    }
  });

  it("hair 칸은 머리 뼈만 쓰는 칸(피부 제외)을 빠짐없이 덮음", () => {
    for (const [id, parts, texels] of entries) {
      const hair = parts.find(([part]) => part === "hair")?.[1];
      if (!hair) continue;
      const skin = new Set((parts.find(([part]) => part === "skin")?.[1] ?? []).map(cellKey));
      const elsewhere = new Set(texels.filter((each) => each.joint !== "head").map(cellKey));
      const headOnly = new Set(
        texels
          .filter((each) => each.joint === "head")
          .map(cellKey)
          .filter((key) => !elsewhere.has(key) && !skin.has(key)),
      );
      expect([...headOnly].sort(), id).toEqual(hair.map(cellKey).sort());
    }
  });
});

type Triangle = [Vec3, Vec3, Vec3];

// 선 자세(뼈대 기본 자세)의 몸 겉면. 기본 자세의 팔은 옆으로 뻗어 있으므로 팔 뼈가 움직이는 면은 뺌
function bodyTriangles(path: string): Triangle[] {
  const glb = readGlb(path);
  const joints = glb.json.skins?.[0]?.joints ?? [];
  const triangles: Triangle[] = [];
  for (const mesh of glb.json.meshes) {
    for (const primitive of mesh.primitives) {
      const position = readAccessor(glb, primitive.attributes.POSITION);
      const joint = readAccessor(glb, primitive.attributes.JOINTS_0);
      const weight = readAccessor(glb, primitive.attributes.WEIGHTS_0);
      const isArm = (vertex: number) => {
        const strongest = weight[vertex].indexOf(Math.max(...weight[vertex]));
        return (glb.json.nodes[joints[joint[vertex][strongest]]].name ?? "").startsWith("arm-");
      };
      const index = readAccessor(glb, primitive.indices!).map(([at]) => at);
      for (let at = 0; at < index.length; at += 3) {
        const corners = [index[at], index[at + 1], index[at + 2]];
        if (corners.some(isArm)) continue;
        triangles.push(
          corners.map((vertex) => position[vertex].map((value) => value * CHARACTER_SCALE)) as Triangle,
        );
      }
    }
  }
  return triangles;
}

// 앞(+z)에서 (x, y)를 지나는 선이 몸과 만나는 가장 앞과 가장 뒤의 z
function depthAt(triangles: Triangle[], x: number, y: number): { front: number; back: number } | null {
  let front = -Infinity;
  let back = Infinity;
  for (const [a, b, c] of triangles) {
    const area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(area) < 1e-12) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / area;
    const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / area;
    const w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    const z = u * a[2] + v * b[2] + w * c[2];
    front = Math.max(front, z);
    back = Math.min(back, z);
  }
  return front === -Infinity ? null : { front, back };
}

const GRAZE = 0.01;
// 손바닥이 가슴에 붙을 때는 목걸이·옷깃 같은 튀어나온 장식 위에 얹힘
const PALM_GRAZE = 0.015;
// 손끝 쪽은 짚을 때 몸에 닿으므로 뺌
const FINGERTIP = 0.05;
const along = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

describe("캐릭터 모양과 짚는 곳", () => {
  const shapes = ids.filter(isCharacter).map((id) => [id, bodyTriangles(publicPath(id))] as const);

  it("CHARACTER_HEAD 표는 모델의 머리 꼭대기와 반폭", () => {
    expect(Object.keys(CHARACTER_HEAD).sort()).toEqual(ids.filter(isCharacter).sort());
    expect(Object.keys(CHARACTER_FOREHEAD).sort()).toEqual(ids.filter(isCharacter).sort());
    for (const id of ids.filter(isCharacter)) {
      const glb = readGlb(publicPath(id));
      const head = glb.json.nodes.findIndex((node) => node.name === "head-mesh");
      const meshIndex = (glb.json.nodes[head] as { mesh?: number }).mesh!;
      const points = glb.json.meshes[meshIndex].primitives.flatMap((primitive) =>
        readAccessor(glb, primitive.attributes.POSITION),
      );
      expect(Math.max(...points.map(([, y]) => y)), id).toBeCloseTo(CHARACTER_HEAD[id].top, 3);
      expect(Math.max(...points.map(([x]) => Math.abs(x))), id).toBeCloseTo(CHARACTER_HEAD[id].halfWidth, 3);
    }
  });

  it("모든 캐릭터에서 짚는 곳 뒤에 몸이 있고, 기본 좌표에서 크게 벗어나지 않음", () => {
    for (const [id, triangles] of shapes) {
      const spots = touchLandmarks(
        (x, y) => depthAt(triangles, x, y)?.front ?? null,
        CHARACTER_FOREHEAD[id] * CHARACTER_SCALE,
      );
      for (const spot of TOUCH_SPOTS) {
        const [x, y, z] = spots[spot];
        const depth = depthAt(triangles, x, y);
        expect(depth, `${id} ${spot}`).not.toBeNull();
        expect(z, `${id} ${spot}`).toBeGreaterThan(depth!.front);
        expect(Math.abs(z - BODY_LANDMARKS[spot][2]), `${id} ${spot}`).toBeLessThan(0.08);
      }
    }
  });

  it("모든 캐릭터에서 손끝이 짚는 곳에 닿고, 팔 겉면이 얼굴·몸에 1cm(손바닥은 1.5cm) 넘게 파묻히지 않음", () => {
    for (const [id, triangles] of shapes) {
      const spots = touchLandmarks(
        (x, y) => depthAt(triangles, x, y)?.front ?? null,
        CHARACTER_FOREHEAD[id] * CHARACTER_SCALE,
      );
      for (const [spot, target] of Object.entries(spots)) {
        const { elbow, hand } = solveArm(RIGHT_SHOULDER_JOINT, target, ELBOW_POLE);
        expect(Math.hypot(hand[0] - target[0], hand[1] - target[1], hand[2] - target[2]), `${id} ${spot}`).toBeLessThan(0.001);
        const wrist = along(elbow, hand, FOREARM / (FOREARM + HAND_LENGTH));
        // 어깨 관절 바로 옆은 원래 몸에 붙어 있음
        const samples: Array<[Vec3, number, number]> = [
          ...Array.from({ length: 16 }, (_, i): [Vec3, number, number] => [
            along(RIGHT_SHOULDER_JOINT, elbow, 0.15 / UPPER_ARM + (i / 15) * (1 - 0.15 / UPPER_ARM)),
            FOREARM_RADIUS,
            GRAZE,
          ]),
          ...Array.from({ length: 16 }, (_, i): [Vec3, number, number] => [
            along(elbow, wrist, i / 15),
            FOREARM_RADIUS + (WRIST_RADIUS - FOREARM_RADIUS) * (i / 15),
            GRAZE,
          ]),
          ...Array.from({ length: 6 }, (_, i): [Vec3, number, number] => [
            along(wrist, hand, (i / 5) * (1 - FINGERTIP / HAND_LENGTH)),
            HAND_HALF_DEPTH,
            PALM_GRAZE,
          ]),
        ];
        for (const [[x, y, z], radius, graze] of samples) {
          const depth = depthAt(triangles, x, y);
          if (!depth || z < depth.back) continue;
          expect(z, `${id} ${spot} (${x.toFixed(2)}, ${y.toFixed(2)})`).toBeGreaterThan(depth.front + radius - graze);
        }
      }
    }
  });
});
