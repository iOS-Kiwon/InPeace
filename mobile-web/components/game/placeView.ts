import { Group, Mesh, type Material, type MeshBasicMaterial, type Object3D } from "three";
import { churchArt } from "@/game/art/churchLayout";
import { courtyardDecor, courtyardGround, propArt } from "@/game/art/courtyardLayout";
import { CHARACTER_HEIGHT } from "@/game/bodyScale";
import type { PlaceMap } from "@/game/worldMap";
import { receiveShadows } from "./lighting";
import { createSkyDome } from "./skyDome";
import { TOY_COLORS } from "./palette";
import { buildToyArt } from "./toyArt";
import { disposeGeometries } from "./toyKit";

export type PlaceView = {
  group: Group;
  background: number;
  setSeeThrough: (propIds: ReadonlySet<string>) => void;
  // 캐릭터를 가리면 비치게 할 수 있는 소품 메시들. 가림 검사는 이것만 대상으로 함
  seeThroughCandidates: Object3D[];
  // 처음 비칠 때 셰이더를 그 자리에서 만들면 한 프레임이 길게 멈추므로, 비친 상태로 미리 한 번 만들어 둠
  prewarm: (compile: () => void) => void;
  dispose: () => void;
};

const SEE_THROUGH_OPACITY = 0.35;
// 캐릭터 키보다 낮은 소품은 몸 일부만 가리므로 비치게 하지 않음
const SEE_THROUGH_MIN_HEIGHT = CHARACTER_HEIGHT;
const SKY_RADIUS = 150;

export function createPlaceView(map: PlaceMap): PlaceView {
  const group = new Group();
  const meshesOf = new Map<string, Mesh[]>();
  const tall = new Set(map.props.filter((prop) => prop.height >= SEE_THROUGH_MIN_HEIGHT).map((prop) => prop.id));
  const art = buildToyArt(
    map.walled
      ? churchArt(map)
      : [...courtyardGround(map), ...map.props.flatMap((prop) => propArt(map, prop)), ...courtyardDecor(map)],
  );
  group.add(art);
  // 앞마당 바닥 밖 땅(80m)과 구름보다 멀고 카메라 먼 쪽 한계(300m)보다 가까움
  const sky = map.walled ? null : createSkyDome(SKY_RADIUS);
  if (sky) group.add(sky);
  // 합친 뒤의 메시에서 모아야 비치기와 가림 검사가 실제로 그리는 메시를 대상으로 함
  group.traverse((node) => {
    const propId = node.userData.propId;
    if (typeof propId !== "string" || !tall.has(propId)) return;
    const meshes = meshesOf.get(propId) ?? [];
    node.traverse((inner) => {
      if (inner instanceof Mesh) meshes.push(inner);
    });
    meshesOf.set(propId, meshes);
  });
  receiveShadows(group);
  if (sky) sky.receiveShadow = false;

  // 장난감 재질은 무대 전체가 나눠 쓰므로 고치지 않고 비친 사본을 만듦. 사본만 이 장소가 해제
  const fadedOf = new Map<Material, Material>();
  const faded = (solid: Material) => {
    let copy = fadedOf.get(solid);
    if (!copy) {
      copy = solid.clone();
      copy.transparent = true;
      copy.opacity = SEE_THROUGH_OPACITY;
      copy.depthWrite = false;
      fadedOf.set(solid, copy);
    }
    return copy;
  };
  const solidOf = new Map<Mesh, Material | Material[]>();
  let seeThrough: ReadonlySet<string> = new Set();
  const setSeeThrough = (propIds: ReadonlySet<string>) => {
    for (const id of new Set([...seeThrough, ...propIds])) {
      const fade = propIds.has(id);
      if (fade === seeThrough.has(id)) continue;
      for (const mesh of meshesOf.get(id) ?? []) {
        const solid = solidOf.get(mesh) ?? mesh.material;
        solidOf.set(mesh, solid);
        mesh.material = !fade ? solid : Array.isArray(solid) ? solid.map(faded) : faded(solid);
      }
    }
    seeThrough = new Set(propIds);
  };

  return {
    group,
    background: map.walled ? TOY_COLORS.pathStone : TOY_COLORS.skyHorizon,
    setSeeThrough,
    seeThroughCandidates: [...meshesOf.values()].flat(),
    prewarm: (compile) => {
      if (meshesOf.size === 0) return;
      setSeeThrough(new Set(meshesOf.keys()));
      compile();
      setSeeThrough(new Set());
    },
    dispose: () => {
      group.removeFromParent();
      disposeGeometries(art);
      if (sky) {
        sky.geometry.dispose();
        (sky.material as MeshBasicMaterial).dispose();
      }
      for (const copy of fadedOf.values()) copy.dispose();
    },
  };
}
