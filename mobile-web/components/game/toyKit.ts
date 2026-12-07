import {
  BufferAttribute,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  Vector4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  Object3D,
  RedFormat,
  RingGeometry,
  Shape,
  SkinnedMesh,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { planMerge } from "@/game/art/mergePlan";
import { TOY_TREE } from "@/game/art/toyTree";
import { TOON_RAMP, toonRampBytes } from "@/game/art/toonRamp";
import { PATTERN_OF, PATTERN_SIZE, SURFACE_PATTERNS, patternCenters, surfacePatternBytes, type PatternKind } from "@/game/art/surfacePattern";
import { TOY_COLORS, type ToyColor } from "./palette";

// GLOW는 빛을 받지 않고 스스로 밝은 불빛. 화면 빛 번짐이 이것만 잡도록 색보다 밝게 칠함
export type Finish = "MATTE" | "GLOSS" | "GLOW";
type Triple = [number, number, number];
export type ToyMaterial = MeshToonMaterial | MeshBasicMaterial;

const GLOW_BOOST = 3.2;
const ROUGHNESS = { MATTE: 0.8, GLOSS: 0.42 };
// 캐릭터 테두리 빛. 배경에서 또렷이 떠 보이게 하되 옷 색을 덮지 않을 만큼
const RIM = { color: 0xfff4e0, strength: 0.32, power: 2.6 };
// 장소의 고른 채움 빛은 만화 명암인 건물에 맞춘 세기라 사람이 다 받으면 둥근 그늘이 사라지므로 이만큼만 받음
const PEOPLE_FILL = 0.35;
const SHADOW_COLOR = 0x1a1f2b;
const SHADOW_LIFT = 0.012;
// 이보다 작은 구는 면을 줄여도 티가 안 남
const SMALL_BALL = 0.2;

// 장소가 바뀌어도 캐릭터와 신자가 같은 재질을 계속 쓰므로 무대 전체가 함께 씀
const materials = new Map<string, ToyMaterial | MeshStandardMaterial>();
let shadowMaterial: MeshBasicMaterial | null = null;
let ramp: DataTexture | null = null;
let pattern: { texture: DataTexture; centers: number[] } | null = null;
// 멀리 비스듬히 보이는 바닥 무늬가 뭉개지지 않을 만큼. GPU 상한보다 크면 three가 줄임
const PATTERN_ANISOTROPY = 4;
// 지평선 가까이 아주 비스듬한 먼 땅은 anisotropy 상한을 넘어 mipmap이 무늬를 다 고르지 못하고 띠가 남으므로 이 거리(m) 사이에서 걷어냄
const PATTERN_FADE = { from: 24, to: 40 };

// 모든 장난감 재질이 함께 쓰는 명암 단계 텍스처
function toonRamp(): DataTexture {
  if (!ramp) {
    ramp = new DataTexture(toonRampBytes(), TOON_RAMP.size, 1, RedFormat);
    ramp.minFilter = LinearFilter;
    ramp.magFilter = LinearFilter;
    ramp.generateMipmaps = false;
    ramp.needsUpdate = true;
  }
  return ramp;
}

// 네 가지 결을 RGBA에 하나씩 담은 반복 무늬
function surfacePattern() {
  if (!pattern) {
    const bytes = surfacePatternBytes();
    const texture = new DataTexture(bytes, PATTERN_SIZE, PATTERN_SIZE, RGBAFormat);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = PATTERN_ANISOTROPY;
    texture.needsUpdate = true;
    pattern = { texture, centers: patternCenters(bytes) };
  }
  return pattern;
}

// 합친 도형에는 UV가 없어 월드 위치를 면이 가장 많이 향한 축의 평면에 비춰 무늬를 읽음
// 같은 색이면 성당과 마당이 한 재질을 쓰므로 무늬도 재질이 아니라 위치로 정해짐
function patterned(material: MeshToonMaterial, kind: PatternKind): void {
  const { channel, meters, amount } = SURFACE_PATTERNS[kind];
  const { texture, centers } = surfacePattern();
  const mask = new Vector4(0, 0, 0, 0);
  mask.setComponent(channel, 1);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      patternMap: { value: texture },
      patternMask: { value: mask },
      patternScale: { value: 1 / meters },
      patternAmount: { value: amount },
      patternCenter: { value: centers[channel] },
    });
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vPatternPosition;\nvarying vec3 vPatternNormal;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vec4 patternWorld = vec4(transformed, 1.0);
vec3 patternNormal = objectNormal;
#ifdef USE_INSTANCING
patternWorld = instanceMatrix * patternWorld;
patternNormal = mat3(instanceMatrix) * patternNormal;
#endif
vPatternPosition = (modelMatrix * patternWorld).xyz;
vPatternNormal = mat3(modelMatrix) * patternNormal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform sampler2D patternMap;
uniform vec4 patternMask;
uniform float patternScale;
uniform float patternAmount;
uniform float patternCenter;
varying vec3 vPatternPosition;
varying vec3 vPatternNormal;
void main() {`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 patternFacing = abs(vPatternNormal);
vec2 patternUv = patternFacing.y > max(patternFacing.x, patternFacing.z) ? vPatternPosition.xz : (patternFacing.x > patternFacing.z ? vPatternPosition.zy : vPatternPosition.xy);
float patternValue = dot(texture2D(patternMap, patternUv * patternScale), patternMask);
float patternNear = 1.0 - smoothstep(${PATTERN_FADE.from.toFixed(1)}, ${PATTERN_FADE.to.toFixed(1)}, length(vViewPosition));
diffuseColor.rgb *= 1.0 + patternAmount * patternNear * (patternValue - patternCenter);`,
      );
  };
  material.customProgramCacheKey = () => "toy-pattern";
}

/** 같은 색과 마감이면 늘 같은 재질 객체. 해제는 disposeToyMaterials로만 */
export function toyMaterial(color: ToyColor, finish: Finish = "GLOSS"): ToyMaterial {
  const key = `${color}/${finish}`;
  let found = materials.get(key) as ToyMaterial | undefined;
  if (!found) {
    const kind = PATTERN_OF[color];
    if (finish === "GLOW") found = new MeshBasicMaterial({ color: new Color(TOY_COLORS[color]).multiplyScalar(GLOW_BOOST) });
    else {
      found = new MeshToonMaterial({ color: TOY_COLORS[color], gradientMap: toonRamp() });
      if (kind) patterned(found, kind);
    }
    found.name = key;
    materials.set(key, found);
  }
  return found;
}

/** 색을 정점마다 담은 도형용(사람). 같은 마감이면 늘 같은 재질 객체 */
export function toyVertexMaterial(finish: Exclude<Finish, "GLOW"> = "GLOSS"): MeshStandardMaterial {
  const key = `vertex/${finish}`;
  let found = materials.get(key) as MeshStandardMaterial | undefined;
  if (!found) {
    found = new MeshStandardMaterial({ vertexColors: true, roughness: ROUGHNESS[finish], metalness: 0 });
    found.onBeforeCompile = (shader) => {
      shader.uniforms.rimColor = { value: new Color(RIM.color) };
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `uniform vec3 rimColor;\nvoid main() {`)
        .replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>\nirradiance *= ${PEOPLE_FILL.toFixed(3)};`)
        .replace(
          "#include <opaque_fragment>",
          `outgoingLight += rimColor * diffuseColor.rgb * ${RIM.strength.toFixed(3)} * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), ${RIM.power.toFixed(2)});
#include <opaque_fragment>`,
        );
    };
    found.customProgramCacheKey = () => "toy-rim";
    found.name = key;
    materials.set(key, found);
  }
  return found;
}

function contactShadowMaterial(): MeshBasicMaterial {
  shadowMaterial ??= new MeshBasicMaterial({
    color: SHADOW_COLOR,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  return shadowMaterial;
}

/** 무대를 버릴 때 한 번. 해제 뒤 다시 쓰면 새로 만듦 */
export function disposeToyMaterials(): void {
  for (const material of materials.values()) material.dispose();
  materials.clear();
  shadowMaterial?.dispose();
  shadowMaterial = null;
  ramp?.dispose();
  ramp = null;
  pattern?.texture.dispose();
  pattern = null;
}

export type ToyShapeOptions = { finish?: Finish; castShadow?: boolean };

/** geometry는 이 메시 하나가 가짐 */
export function toyMesh(
  geometry: BufferGeometry,
  color: ToyColor,
  position: Triple,
  { finish, castShadow = true }: ToyShapeOptions = {},
): Mesh {
  const mesh = new Mesh(geometry, toyMaterial(color, finish));
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

export function roundedBox(
  color: ToyColor,
  size: Triple,
  position: Triple,
  { radius = 0.08, segments = 3, ...options }: ToyShapeOptions & { radius?: number; segments?: number } = {},
): Mesh {
  // 반지름이 짧은 변의 절반을 넘으면 면이 뒤집힘
  const safe = Math.min(radius, Math.min(...size) / 2 - 0.001);
  return toyMesh(new RoundedBoxGeometry(...size, segments, safe), color, position, options);
}

/** 위가 반원인 판. position은 아래 가운데, 앞면은 +z */
export function archPanel(
  color: ToyColor,
  { width, height, depth }: { width: number; height: number; depth: number },
  position: Triple,
  options?: ToyShapeOptions,
): Mesh {
  const radius = width / 2;
  const straight = Math.max(height - radius, 0);
  const shape = new Shape();
  shape.moveTo(-radius, 0);
  shape.lineTo(-radius, straight);
  shape.absarc(0, straight, radius, Math.PI, 0, true);
  shape.lineTo(radius, 0);
  shape.lineTo(-radius, 0);
  const bevel = Math.min(0.06, depth / 3);
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  return toyMesh(geometry, color, position, options);
}

export function ball(
  color: ToyColor,
  radius: number,
  position: Triple,
  { scale = [1, 1, 1], segments, ...options }: ToyShapeOptions & { scale?: Triple; segments?: [number, number] } = {},
): Mesh {
  const [width, height] = segments ?? (radius * Math.max(...scale) < SMALL_BALL ? [10, 8] : [20, 14]);
  const mesh = toyMesh(new SphereGeometry(radius, width, height), color, position, options);
  mesh.scale.set(...scale);
  return mesh;
}

/** 세로로 선 캡슐. length는 둥근 끝을 뺀 가운데 길이. segments는 [둥근 끝, 둘레] */
export function capsule(
  color: ToyColor,
  radius: number,
  length: number,
  position: Triple,
  { segments = [6, 14], ...options }: ToyShapeOptions & { segments?: [number, number] } = {},
): Mesh {
  return toyMesh(new CapsuleGeometry(radius, length, ...segments), color, position, options);
}

export function cylinder(
  color: ToyColor,
  radius: number,
  height: number,
  position: Triple,
  { top = radius, segments = 16, ...options }: ToyShapeOptions & { top?: number; segments?: number } = {},
): Mesh {
  return toyMesh(new CylinderGeometry(top, radius, height, segments), color, position, options);
}

export function cone(
  color: ToyColor,
  radius: number,
  height: number,
  position: Triple,
  { segments = 16, ...options }: ToyShapeOptions & { segments?: number } = {},
): Mesh {
  return toyMesh(new ConeGeometry(radius, height, segments), color, position, options);
}

const noRaycast = () => {};

/** 탭 광선이 맞지 않게 함. 합쳐도 유지됨 */
export function unpickable<T extends Mesh>(mesh: T): T {
  mesh.raycast = noRaycast;
  return mesh;
}

/** 물건이 바닥에 닿는 곳의 옅은 그림자. position의 y는 닿는 면 높이. 탭에 맞지 않음 */
export function contactShadow(radiusX: number, radiusZ: number, position: Triple, strength = 0.22): Mesh {
  const geometry = new RingGeometry(0, 1, 20, 4);
  geometry.rotateX(-Math.PI / 2);
  const points = geometry.getAttribute("position");
  const colors = new Float32Array(points.count * 4);
  for (let k = 0; k < points.count; k++) {
    const r = Math.min(Math.hypot(points.getX(k), points.getZ(k)), 1);
    colors.set([1, 1, 1, strength * (1 - r * r) ** 2], k * 4);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 4));
  const mesh = new Mesh(geometry, contactShadowMaterial());
  mesh.scale.set(radiusX, 1, radiusZ);
  mesh.position.set(position[0], position[1] + SHADOW_LIFT, position[2]);
  mesh.renderOrder = 1;
  mesh.raycast = noRaycast;
  return mesh;
}

/** 구를 뭉친 장난감 나무. position은 밑동. 밑동 그림자는 따로 contactShadow로 */
export function blobTree(
  position: Triple,
  { scale = 1, leaf = "leaf", leafLight = "leafLight" }: { scale?: number; leaf?: ToyColor; leafLight?: ToyColor } = {},
): Group {
  const { trunk, blobs } = TOY_TREE;
  const tree = new Group();
  tree.position.set(...position);
  tree.add(
    cylinder("trunk", trunk.radius * scale, trunk.height * scale, [0, (trunk.height / 2) * scale, 0], {
      top: trunk.top * scale,
      segments: 12,
    }),
  );
  for (const { at, radius, tone } of blobs) {
    tree.add(ball(tone === "leaf" ? leaf : leafLight, radius * scale, [at[0] * scale, at[1] * scale, at[2] * scale]));
  }
  return tree;
}

function propIdOf(node: Object3D, root: Object3D): string | null {
  for (let at: Object3D | null = node; at; at = at === root ? null : at.parent) {
    if (typeof at.userData.propId === "string") return at.userData.propId;
  }
  return null;
}

function isMergeable(node: Object3D): node is Mesh {
  if (!(node instanceof Mesh) || node instanceof InstancedMesh || node instanceof SkinnedMesh) return false;
  const geometry = node.geometry as BufferGeometry;
  return (
    !Array.isArray(node.material) &&
    geometry.getAttribute("position") !== undefined &&
    Object.keys(geometry.morphAttributes).length === 0
  );
}

function bakeGeometry(mesh: Mesh, toRoot: Matrix4): BufferGeometry {
  const source = mesh.geometry as BufferGeometry;
  const baked = source.clone();
  const material = mesh.material as MeshBasicMaterial;
  const keep = new Set(["position", "normal", ...(material.vertexColors ? ["color"] : []), ...(material.map ? ["uv"] : [])]);
  for (const name of Object.keys(baked.attributes)) if (!keep.has(name)) baked.deleteAttribute(name);
  if (!baked.getAttribute("normal")) baked.computeVertexNormals();
  baked.clearGroups();
  const matrix = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  baked.applyMatrix4(matrix);
  // 거울처럼 뒤집힌 변환은 삼각형 감김 방향도 뒤집혀 앞뒤가 바뀜
  if (matrix.determinant() < 0) {
    const index = baked.getIndex();
    if (index) {
      for (let k = 0; k < index.count; k += 3) {
        const second = index.getX(k + 1);
        index.setX(k + 1, index.getX(k + 2));
        index.setX(k + 2, second);
      }
    } else {
      for (const attribute of Object.values(baked.attributes)) {
        for (let k = 0; k < attribute.count; k += 3) {
          for (let c = 0; c < attribute.itemSize; c++) {
            const second = attribute.getComponent(k + 1, c);
            attribute.setComponent(k + 1, c, attribute.getComponent(k + 2, c));
            attribute.setComponent(k + 2, c, second);
          }
        }
      }
    }
  }
  return baked;
}

/**
 * 움직이지 않는 메시를 소품(userData.propId) 묶음 안에서 재질별로 하나로 합침
 * - 소품 하나만 비치게 하거나 탭으로 가려내야 하므로 묶음 경계는 넘지 않음. 묶음 없는 메시끼리는 합침
 * - 결과의 각 묶음은 propId를 가진 Group. 그 밖의 userData와 이름은 남지 않음
 * - 합친 원본 메시의 geometry는 해제하고, 합치지 못하는 객체(InstancedMesh, 숨긴 메시 등)는 위치를 지켜 옮김. root는 다시 쓰지 않음
 */
export function mergeByMaterial(root: Object3D): Group {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const sources: Mesh[] = [];
  const kept: Object3D[] = [];
  const visit = (node: Object3D) => {
    // 숨긴 메시를 합치면 보이게 되므로 숨긴 채로 옮김
    if (node !== root && !node.visible) {
      kept.push(node);
      return;
    }
    if (node !== root && isMergeable(node)) sources.push(node);
    else if (node !== root && !(node.type === "Group" || node.type === "Object3D")) {
      kept.push(node);
      return;
    }
    for (const child of node.children) visit(child);
  };
  visit(root);

  const merged = new Group();
  merged.position.copy(root.position);
  merged.quaternion.copy(root.quaternion);
  merged.scale.copy(root.scale);
  const rootPropId = typeof root.userData.propId === "string" ? root.userData.propId : null;
  if (rootPropId) merged.userData.propId = rootPropId;
  const holders = new Map<string, Group>();
  const holderOf = (propId: string | null): Group => {
    if (propId === null || propId === rootPropId) return merged;
    let holder = holders.get(propId);
    if (!holder) {
      holder = new Group();
      holder.userData.propId = propId;
      holders.set(propId, holder);
      merged.add(holder);
    }
    return holder;
  };

  const flagsOf = (mesh: Mesh) =>
    [mesh.castShadow, mesh.receiveShadow, mesh.raycast === noRaycast, mesh.renderOrder, mesh.frustumCulled].join("/");
  const buckets = planMerge(
    sources.map((mesh) => ({
      group: propIdOf(mesh, root),
      material: (mesh.material as Material).uuid,
      flags: flagsOf(mesh),
    })),
  );
  for (const { group, members } of buckets) {
    const meshes = members.map((index) => sources[index]);
    let parts = meshes.map((mesh) => bakeGeometry(mesh, toRoot));
    if (parts.some((part) => !part.index) && parts.some((part) => part.index)) {
      parts = parts.map((part) => {
        if (!part.index) return part;
        const flat = part.toNonIndexed();
        part.dispose();
        return flat;
      });
    }
    const geometry = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!geometry) throw new Error(`mergeByMaterial: ${(meshes[0].material as Material).name} 합치기 실패`);
    if (parts.length > 1) for (const part of parts) part.dispose();
    const first = meshes[0];
    const mesh = new Mesh(geometry, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = first.frustumCulled;
    if (first.raycast === noRaycast) mesh.raycast = noRaycast;
    holderOf(group).add(mesh);
  }

  const keptGeometries = new Set<BufferGeometry>();
  for (const node of kept) {
    node.traverse((inner) => {
      if (inner instanceof Mesh) keptGeometries.add(inner.geometry);
    });
    const propId = propIdOf(node, root);
    node.matrix.multiplyMatrices(toRoot, node.matrixWorld);
    node.matrix.decompose(node.position, node.quaternion, node.scale);
    holderOf(propId).add(node);
  }
  for (const geometry of new Set(sources.map((mesh) => mesh.geometry as BufferGeometry))) {
    if (!keptGeometries.has(geometry)) geometry.dispose();
  }
  return merged;
}

/** 재질은 무대가 함께 쓰므로 두고 geometry만 해제 */
export function disposeGeometries(root: Object3D): void {
  root.traverse((node) => {
    if (node instanceof Mesh) node.geometry.dispose();
  });
}
