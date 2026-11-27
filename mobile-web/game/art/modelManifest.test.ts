import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CHARACTER_TINT_CELLS,
  COLORMAP_SIZE,
  MODEL_MANIFEST,
  isCharacter,
  modelUrl,
  type ModelId,
  type TintCell,
  type TintPart,
} from "./modelManifest";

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

type GltfJson = {
  nodes: Array<{ name?: string }>;
  skins?: Array<{ joints: number[] }>;
  meshes: Array<{ primitives: Array<{ attributes: Record<string, number> }> }>;
  accessors: Array<{
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    type: string;
    count: number;
    normalized?: boolean;
  }>;
  bufferViews: Array<{ byteOffset?: number; byteStride?: number }>;
  images?: Array<{ uri?: string }>;
};

function readGlb(path: string): { json: GltfJson; bin: Buffer } {
  const file = readFileSync(path);
  const jsonLength = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString("utf8")) as GltfJson;
  const binStart = 20 + jsonLength;
  const binLength = file.readUInt32LE(binStart);
  return { json, bin: file.subarray(binStart + 8, binStart + 8 + binLength) };
}

const COMPONENT = {
  5121: { size: 1, read: (b: Buffer, at: number) => b.readUInt8(at), max: 255 },
  5123: { size: 2, read: (b: Buffer, at: number) => b.readUInt16LE(at), max: 65535 },
  5126: { size: 4, read: (b: Buffer, at: number) => b.readFloatLE(at), max: 1 },
} as const;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessor({ json, bin }: { json: GltfJson; bin: Buffer }, index: number): number[][] {
  const accessor = json.accessors[index];
  const view = json.bufferViews[accessor.bufferView];
  const component = COMPONENT[accessor.componentType as keyof typeof COMPONENT];
  const width = WIDTH[accessor.type];
  const stride = view.byteStride ?? component.size * width;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const scale = accessor.normalized ? component.max : 1;
  return Array.from({ length: accessor.count }, (_, item) =>
    Array.from(
      { length: width },
      (_, k) => component.read(bin, start + item * stride + k * component.size) / scale,
    ),
  );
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
