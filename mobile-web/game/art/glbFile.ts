import { readFileSync } from "node:fs";

// node:fs를 쓰므로 테스트 전용. 앱 코드에서 불러오지 않음

export type GltfJson = {
  scenes?: Array<{ nodes: number[] }>;
  nodes: Array<{
    name?: string;
    mesh?: number;
    children?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }>;
  skins?: Array<{ joints: number[] }>;
  meshes: Array<{
    primitives: Array<{ attributes: Record<string, number>; indices?: number; material?: number }>;
  }>;
  materials?: Array<{
    name?: string;
    pbrMetallicRoughness?: { baseColorTexture?: unknown; baseColorFactor?: number[] };
  }>;
  accessors: Array<{
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    type: string;
    count: number;
    normalized?: boolean;
    min?: number[];
    max?: number[];
  }>;
  bufferViews: Array<{ byteOffset?: number; byteStride?: number }>;
  images?: Array<{ uri?: string }>;
};

export type Glb = { json: GltfJson; bin: Buffer };

export function readGlb(path: string): Glb {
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
  5125: { size: 4, read: (b: Buffer, at: number) => b.readUInt32LE(at), max: 4294967295 },
  5126: { size: 4, read: (b: Buffer, at: number) => b.readFloatLE(at), max: 1 },
} as const;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readAccessor({ json, bin }: Glb, index: number): number[][] {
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

export function sceneBounds(glb: Glb): { min: number[]; max: number[] } {
  const { json } = glb;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const visit = (index: number, offset: number[]) => {
    const node = json.nodes[index];
    const isIdentity = (values: number[] | undefined, identity: number[]) =>
      !values || values.every((value, k) => Math.abs(value - identity[k]) < 1e-9);
    if (!isIdentity(node.rotation, [0, 0, 0, 1]) || !isIdentity(node.scale, [1, 1, 1])) {
      throw new Error(`회전·크기가 있는 노드: ${node.name}`);
    }
    const at = offset.map((value, k) => value + (node.translation?.[k] ?? 0));
    if (node.mesh !== undefined) {
      for (const primitive of json.meshes[node.mesh].primitives) {
        for (const [x, y, z] of readAccessor(glb, primitive.attributes.POSITION)) {
          [x, y, z].forEach((value, k) => {
            min[k] = Math.min(min[k], value + at[k]);
            max[k] = Math.max(max[k], value + at[k]);
          });
        }
      }
    }
    for (const child of node.children ?? []) visit(child, at);
  };
  for (const root of json.scenes?.[0]?.nodes ?? []) visit(root, [0, 0, 0]);
  return { min, max };
}
