import {
  CanvasTexture,
  type AnimationClip,
  type Material,
  type Mesh,
  type Skeleton,
  type SkinnedMesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  CHARACTER_TINT_CELLS,
  COLORMAP_SIZE,
  MODEL_MANIFEST,
  PACK_CELL_COLORS,
  isCharacter,
  modelUrl,
  type CharacterTint,
  type ModelId,
  type ModelPack,
  type TintCell,
  type TintPart,
} from "@/game/art/modelManifest";
import { materialColor } from "@/game/art/materialColors";
import { pastelHex, pastelize, tintCell } from "@/game/art/pastel";
import { PALETTE } from "./palette";

export type { CharacterTint };

export type CharacterClone = {
  root: Object3D;
  clips: AnimationClip[];
  // 복제마다 새로 생기는 뼈대 텍스처 해제. 모양·재질·색표 그림은 library.dispose가 해제
  dispose: () => void;
};

export type ModelLibrary = {
  // 캐릭터는 뼈대를 나눠 쓰면 깨지므로 받지 않음. cloneCharacter를 씀
  clone: (id: ModelId) => Object3D;
  // 같은 모델·같은 색 조합은 색표 그림과 재질을 나눠 씀
  cloneCharacter: (id: ModelId, tint?: CharacterTint) => CharacterClone;
  dispose: () => void;
};

type Paint = { canvas: HTMLCanvasElement; texture: CanvasTexture };

function meshesOf(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  return meshes;
}

function materialsOf(mesh: Mesh): MeshStandardMaterial[] {
  const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return list as MeshStandardMaterial[];
}

function textureLike(canvas: HTMLCanvasElement, like: Texture): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.flipY = like.flipY;
  texture.colorSpace = like.colorSpace;
  texture.wrapS = like.wrapS;
  texture.wrapT = like.wrapT;
  texture.magFilter = like.magFilter;
  texture.minFilter = like.minFilter;
  return texture;
}

function pastelPaint(source: Texture, pack: ModelPack): Paint {
  const image = source.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("색표 그림을 읽을 canvas를 만들 수 없음");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  const done = new Map<number, number>();
  for (let at = 0; at < data.length; at += 4) {
    const key = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
    let hex = done.get(key);
    if (hex === undefined) {
      const [r, g, b] = pastelize([data[at], data[at + 1], data[at + 2]]);
      hex = (r << 16) | (g << 8) | b;
      done.set(key, hex);
    }
    data[at] = hex >> 16;
    data[at + 1] = (hex >> 8) & 255;
    data[at + 2] = hex & 255;
  }
  const scale = canvas.width / COLORMAP_SIZE;
  for (const { cell, color } of PACK_CELL_COLORS[pack] ?? []) {
    tintCell(data, canvas.width, scaleCell(cell, scale), PALETTE[color]);
  }
  context.putImageData(pixels, 0, 0);
  return { canvas, texture: textureLike(canvas, source) };
}

const scaleCell = (cell: TintCell, scale: number): TintCell => ({
  x: cell.x * scale,
  y: cell.y * scale,
  width: cell.width * scale,
  height: cell.height * scale,
});

function tintedPaint(base: Paint, id: ModelId, tint: CharacterTint): Paint {
  const canvas = document.createElement("canvas");
  canvas.width = base.canvas.width;
  canvas.height = base.canvas.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("색을 바꿀 canvas를 만들 수 없음");
  context.drawImage(base.canvas, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const cells = CHARACTER_TINT_CELLS[id] ?? {};
  const scale = canvas.width / COLORMAP_SIZE;
  for (const [part, hex] of Object.entries(tint) as Array<[TintPart, number | undefined]>) {
    if (hex === undefined) continue;
    for (const cell of cells[part] ?? []) {
      tintCell(pixels.data, canvas.width, scaleCell(cell, scale), pastelHex(hex));
    }
  }
  context.putImageData(pixels, 0, 0);
  return { canvas, texture: textureLike(canvas, base.texture) };
}

// GLTFLoader는 텍스처를 못 받아도 모델 불러오기를 성공으로 끝내므로 원본 정의와 대조함
function expectsTexture(gltf: GLTF, material: Material): boolean {
  const index = gltf.parser.associations.get(material)?.materials;
  if (index === undefined) return false;
  const definition = gltf.parser.json.materials?.[index];
  return definition?.pbrMetallicRoughness?.baseColorTexture !== undefined;
}

function tintKey(id: ModelId, tint: CharacterTint): string {
  const cells = CHARACTER_TINT_CELLS[id] ?? {};
  const parts = (Object.keys(tint) as TintPart[])
    .filter((part) => cells[part] && tint[part] !== undefined)
    .sort()
    .map((part) => `${part}:${tint[part]}`);
  return parts.length > 0 ? `${id}|${parts.join(",")}` : "";
}

export async function loadModelLibrary(
  onProgress?: (done: number, total: number) => void,
): Promise<ModelLibrary> {
  const ids = Object.keys(MODEL_MANIFEST);
  const loader = new GLTFLoader();
  let done = 0;
  onProgress?.(done, ids.length);
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const gltf = await loader.loadAsync(modelUrl(id));
      done += 1;
      onProgress?.(done, ids.length);
      return [id, gltf] as const;
    }),
  );
  const models = new Map<ModelId, GLTF>();
  for (const result of results) {
    if (result.status === "fulfilled") models.set(result.value[0], result.value[1]);
  }

  const paints = new Map<ModelPack, Paint>();
  const tinted = new Map<string, { paint: Paint; materials: Map<Material, Material> }>();

  const dispose = () => {
    for (const gltf of models.values()) {
      for (const mesh of meshesOf(gltf.scene)) {
        mesh.geometry.dispose();
        if ((mesh as SkinnedMesh).isSkinnedMesh) (mesh as SkinnedMesh).skeleton.dispose();
        for (const material of materialsOf(mesh)) {
          material.map?.dispose();
          material.dispose();
        }
      }
    }
    for (const paint of paints.values()) paint.texture.dispose();
    for (const { paint, materials } of tinted.values()) {
      paint.texture.dispose();
      for (const material of materials.values()) material.dispose();
    }
    models.clear();
    paints.clear();
    tinted.clear();
  };

  try {
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;

    for (const [id, gltf] of models) {
      const { pack } = MODEL_MANIFEST[id];
      const materials = new Set(meshesOf(gltf.scene).flatMap(materialsOf));
      for (const material of materials) {
        const original = material.map;
        if (!original) {
          if (expectsTexture(gltf, material)) throw new Error(`색표 그림을 못 읽음: ${id}`);
          material.color.setHex(materialColor(material.name) ?? pastelHex(material.color.getHex()));
          // Nature Kit은 금속 재질로 들어 있어 환경 반사 그림 없이는 거의 검게 보임
          material.metalness = 0;
          continue;
        }
        let paint = paints.get(pack);
        if (!paint) {
          paint = pastelPaint(original, pack);
          paints.set(pack, paint);
        }
        material.map = paint.texture;
        original.dispose();
      }
    }
  } catch (error) {
    dispose();
    throw error;
  }

  const sourceOf = (id: ModelId): GLTF => {
    const gltf = models.get(id);
    if (!gltf) throw new Error(`불러오지 않은 모델: ${id}`);
    return gltf;
  };

  const tintedMaterial = (id: ModelId, key: string, tint: CharacterTint, material: Material) => {
    let entry = tinted.get(key);
    if (!entry) {
      const base = paints.get(MODEL_MANIFEST[id].pack);
      if (!base) throw new Error(`색표 그림이 없는 모델: ${id}`);
      entry = { paint: tintedPaint(base, id, tint), materials: new Map() };
      tinted.set(key, entry);
    }
    let copy = entry.materials.get(material);
    if (!copy) {
      copy = material.clone();
      (copy as MeshStandardMaterial).map = entry.paint.texture;
      entry.materials.set(material, copy);
    }
    return copy;
  };

  return {
    clone: (id) => {
      if (isCharacter(id)) throw new Error(`캐릭터는 cloneCharacter로 복제: ${id}`);
      return sourceOf(id).scene.clone(true);
    },
    cloneCharacter: (id, tint) => {
      const gltf = sourceOf(id);
      const root = cloneSkinned(gltf.scene);
      const key = tint ? tintKey(id, tint) : "";
      if (tint && key) {
        for (const mesh of meshesOf(root)) {
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map((material) => tintedMaterial(id, key, tint, material))
            : tintedMaterial(id, key, tint, mesh.material);
        }
      }
      const skeletons = new Set<Skeleton>();
      root.traverse((node) => {
        if ((node as SkinnedMesh).isSkinnedMesh) skeletons.add((node as SkinnedMesh).skeleton);
      });
      return {
        root,
        clips: gltf.animations,
        dispose: () => {
          for (const skeleton of skeletons) skeleton.dispose();
        },
      };
    },
    dispose,
  };
}
