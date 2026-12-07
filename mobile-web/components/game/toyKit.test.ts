import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, MeshToonMaterial, Object3D, Raycaster, ShaderLib, Vector3, Vector4, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { BLOOM } from "./postEffects";
import {
  archPanel,
  ball,
  blobTree,
  contactShadow,
  mergeByMaterial,
  roundedBox,
  disposeToyMaterials,
  toyMaterial,
  toyVertexMaterial,
} from "./toyKit";

const meshesOf = (root: Object3D): Mesh[] => {
  const found: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) found.push(node);
  });
  return found;
};

const propIdOf = (node: Object3D | null): string | null => {
  for (let at = node; at; at = at.parent) {
    if (typeof at.userData.propId === "string") return at.userData.propId;
  }
  return null;
};

const shootDown = (root: Object3D, x: number, z: number) => {
  root.updateMatrixWorld(true);
  return new Raycaster(new Vector3(x, 10, z), new Vector3(0, -1, 0)).intersectObject(root, true);
};

function twoTrees() {
  const root = new Group();
  for (const [id, x] of [["tree-1", 2], ["tree-2", -2]] as const) {
    const tree = blobTree([x, 0, 0]);
    tree.userData.propId = id;
    root.add(tree);
  }
  root.add(contactShadow(1, 1, [0, 0, 4]));
  return mergeByMaterial(root);
}

// 법선과 반대로 감긴 삼각형 수
function flippedTriangles(geometry: BufferGeometry): { bad: number; total: number } {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const index = geometry.getIndex();
  const at = (k: number) => (index ? index.getX(k) : k);
  const [a, b, c, n] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  let bad = 0;
  let total = 0;
  for (let k = 0; k < (index ? index.count : position.count); k += 3) {
    a.fromBufferAttribute(position, at(k));
    b.fromBufferAttribute(position, at(k + 1)).sub(a);
    c.fromBufferAttribute(position, at(k + 2)).sub(a);
    const face = b.cross(c);
    if (face.lengthSq() < 1e-12) continue;
    n.fromBufferAttribute(normal, at(k))
      .add(new Vector3().fromBufferAttribute(normal, at(k + 1)))
      .add(new Vector3().fromBufferAttribute(normal, at(k + 2)));
    total++;
    if (face.dot(n) < 0) bad++;
  }
  return { bad, total };
}

describe("mergeByMaterial", () => {
  it("나무 두 그루는 propId별 묶음으로 나뉘고 묶음 안에서는 재질별 하나", () => {
    const merged = twoTrees();
    const holders = merged.children.filter((child) => typeof child.userData.propId === "string");
    expect(holders.map((holder) => holder.userData.propId).sort()).toEqual(["tree-1", "tree-2"]);
    for (const holder of holders) {
      const materials = meshesOf(holder).map((mesh) => mesh.material);
      expect(new Set(materials).size).toBe(materials.length);
    }
  });

  it("위에서 쏜 광선이 tree-1을 맞힘", () => {
    const hits = shootDown(twoTrees(), 2, 0);
    expect(hits.length).toBeGreaterThan(0);
    expect(propIdOf(hits[0].object)).toBe("tree-1");
  });

  it("원판 그림자만 있는 곳은 아무것도 맞지 않음", () => {
    expect(shootDown(twoTrees(), 0, 4)).toHaveLength(0);
  });

  it("거울 변환 뒤에도 감김 방향과 법선이 맞음", () => {
    const root = new Group();
    const box = roundedBox("red", [1, 1, 1], [0, 0, 0]);
    box.scale.set(-1, 1, 1);
    const arch = archPanel("red", { width: 1, height: 1.5, depth: 0.2 }, [3, 0, 0]);
    arch.scale.set(-1, 1, 1);
    root.add(box, arch);
    const [mesh] = meshesOf(mergeByMaterial(root));
    const { bad, total } = flippedTriangles(mesh.geometry);
    expect(total).toBeGreaterThan(0);
    expect(bad).toBe(0);
  });

  it("인덱스 있는 도형과 없는 도형이 섞여도 하나로 합쳐지고 frustumCulled를 물려받음", () => {
    const root = new Group();
    const box = roundedBox("red", [1, 1, 1], [0, 0, 0]);
    const sphere = ball("red", 0.5, [2, 0, 0]);
    expect(box.geometry.index).toBeNull();
    expect(sphere.geometry.index).not.toBeNull();
    for (const mesh of [box, sphere]) mesh.frustumCulled = false;
    const corners = box.geometry.getAttribute("position").count + sphere.geometry.index!.count;
    root.add(box, sphere);
    const meshes = meshesOf(mergeByMaterial(root));
    expect(meshes).toHaveLength(1);
    expect(meshes[0].frustumCulled).toBe(false);
    expect(meshes[0].geometry.getAttribute("position").count).toBe(corners);
  });

  it("나무에는 밑동 그림자가 없어 그림자를 묶음 밖에서 한꺼번에 그릴 수 있음", () => {
    const tree = blobTree([0, 0, 0]);
    expect(meshesOf(tree).some((mesh) => mesh.material === contactShadow(1, 1, [0, 0, 0]).material)).toBe(false);
  });

  it("그림자 드리움이 다르면 따로 남음", () => {
    const root = new Group();
    root.add(ball("leaf", 0.5, [0, 0.5, 0], { castShadow: false }), ball("leaf", 0.5, [2, 0.5, 0]));
    const meshes = meshesOf(mergeByMaterial(root));
    expect(meshes.map((mesh) => mesh.castShadow).sort()).toEqual([false, true]);
  });

  it("루트 변환과 합치지 못하는 객체의 월드 위치를 지킴", () => {
    const root = new Group();
    root.position.set(5, 0, 0);
    root.rotation.y = 1;
    const prop = new Group();
    prop.userData.propId = "p";
    prop.position.set(1, 0, 0);
    prop.scale.setScalar(2);
    root.add(prop);
    const gold = ball("gold", 0.3, [0, 1, 0]);
    const instanced = new InstancedMesh(new BoxGeometry(), toyMaterial("gold"), 2);
    instanced.position.set(0, 2, 0);
    prop.add(gold, instanced);
    root.updateMatrixWorld(true);
    const goldBefore = gold.getWorldPosition(new Vector3());
    const instancedBefore = instanced.getWorldPosition(new Vector3());

    const merged = mergeByMaterial(root);
    merged.updateMatrixWorld(true);
    const goldAfter = meshesOf(merged).find((mesh) => !(mesh instanceof InstancedMesh))!;
    goldAfter.geometry.computeBoundingBox();
    const center = goldAfter.localToWorld(goldAfter.geometry.boundingBox!.getCenter(new Vector3()));
    expect(center.distanceTo(goldBefore)).toBeLessThan(1e-6);
    expect(instanced.getWorldPosition(new Vector3()).distanceTo(instancedBefore)).toBeLessThan(1e-6);
    expect(propIdOf(instanced)).toBe("p");
  });

  it("숨긴 메시는 합치지 않고 숨긴 채로 둠", () => {
    const root = new Group();
    const hidden = ball("pink", 0.3, [2, 0, 0]);
    hidden.visible = false;
    root.add(ball("pink", 0.3, [0, 0, 0]), hidden);
    const meshes = meshesOf(mergeByMaterial(root));
    expect(meshes).toHaveLength(2);
    expect(meshes.filter((mesh) => mesh.visible)).toHaveLength(1);
    expect(hidden.visible).toBe(false);
  });
});

describe("재질 나눠 쓰기", () => {
  it("사람 재질은 마감마다 하나이고, 만화 명암인 건물과 달리 반짝임과 둥근 그늘이 있는 재질", () => {
    const vertex = toyVertexMaterial();
    expect(toyVertexMaterial("GLOSS")).toBe(vertex);
    expect(toyVertexMaterial("MATTE")).not.toBe(vertex);
    expect(vertex.vertexColors).toBe(true);
    expect(vertex.color.getHex()).toBe(0xffffff);
    expect(vertex).toBeInstanceOf(MeshStandardMaterial);
    expect(vertex.metalness).toBe(0);
    expect(vertex.roughness).toBeLessThan(toyVertexMaterial("MATTE").roughness);
    expect(toyMaterial("red")).toBeInstanceOf(MeshToonMaterial);
  });

  it("사람 재질은 장소의 고른 채움 빛을 줄여 받고 가장자리 테두리 빛을 더함", () => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };
    toyVertexMaterial().onBeforeCompile(shader as never, null as never);
    // three가 조각 이름을 바꾸면 교체가 조용히 빠지므로 결과 셰이더로 확인
    expect(shader.fragmentShader).toMatch(/#include <lights_fragment_begin>\nirradiance \*= 0\.\d+;/);
    expect(shader.fragmentShader).toContain("outgoingLight += rimColor");
    expect(shader.uniforms.rimColor).toBeDefined();
  });

  it("불빛(GLOW)은 빛을 받지 않는 재질이고 빛 번짐 문턱을 넘음. 나머지는 부드러운 만화 명암", () => {
    const glow = toyMaterial("yellow", "GLOW");
    expect(glow).toBeInstanceOf(MeshBasicMaterial);
    const { r, g, b } = (glow as MeshBasicMaterial).color;
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(BLOOM.threshold);
    expect(toyMaterial("yellow")).toBeInstanceOf(MeshToonMaterial);
    expect(toyMaterial("yellow", "GLOW")).toBe(glow);
  });

  it("disposeToyMaterials 뒤에는 새 재질을 만듦", () => {
    const before = toyVertexMaterial();
    disposeToyMaterials();
    expect(toyVertexMaterial()).not.toBe(before);
  });
});

describe("재질 무늬", () => {
  const compile = (material: MeshToonMaterial) => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.toon.vertexShader,
      fragmentShader: ShaderLib.toon.fragmentShader,
    };
    material.onBeforeCompile(shader as never, null as never);
    return shader;
  };

  it("벽·바닥·잔디·나무 색은 위치로 읽는 무늬를 한 텍스처에서 같이 쓰고, 셰이더는 하나", () => {
    disposeToyMaterials();
    const kinds = (["white", "plaza", "pathStone", "grass", "trunk"] as const).map((color) => toyMaterial(color, "MATTE") as MeshToonMaterial);
    const shaders = kinds.map(compile);
    for (const [k, shader] of shaders.entries()) {
      expect(shader.vertexShader, kinds[k].name).toContain("vPatternPosition =");
      expect(shader.fragmentShader, kinds[k].name).toContain("diffuseColor.rgb *= 1.0 + patternAmount");
      expect(shader.uniforms.patternMap.value).toBe(shaders[0].uniforms.patternMap.value);
      expect(kinds[k].customProgramCacheKey()).toBe("toy-pattern");
      // 무늬 채널 하나만 읽음. 나머지 채널이 섞이면 평균 밝기가 1에서 벗어남
      expect((shader.uniforms.patternMask.value as Vector4).toArray().sort()).toEqual([0, 0, 0, 1]);
    }
    disposeToyMaterials();
  });

  it("무늬 없는 색과 불빛, 사람 재질은 그대로", () => {
    disposeToyMaterials();
    const plain = toyMaterial("red") as MeshToonMaterial;
    expect(compile(plain).fragmentShader).not.toContain("patternMap");
    expect(toyMaterial("white", "GLOW")).toBeInstanceOf(MeshBasicMaterial);
    const people = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    toyVertexMaterial().onBeforeCompile(people as never, null as never);
    expect(people.fragmentShader).not.toContain("patternMap");
    disposeToyMaterials();
  });
});
