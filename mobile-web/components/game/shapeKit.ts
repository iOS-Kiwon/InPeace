import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
} from "three";

type Disposable = { dispose: () => void };
type Triple = [number, number, number];

export type ShapeKit = ReturnType<typeof createShapeKit>;

// 만든 GPU 자원을 전부 직접 기록해 두고 한꺼번에 해제. 장면을 훑어 찾는 방식은 Mesh가 아닌 것을 놓침
export function createShapeKit() {
  const owned = new Set<Disposable>();
  const track = <T extends Disposable>(item: T): T => {
    owned.add(item);
    return item;
  };

  // 크기 1짜리 도형을 나눠 쓰고 크기는 mesh.scale로 정함
  const unitBox = track(new BoxGeometry(1, 1, 1));
  const unitCylinder = track(new CylinderGeometry(0.5, 0.5, 1, 14));
  const unitSphere = track(new SphereGeometry(0.5, 16, 12));
  const unitPyramid = track(new ConeGeometry(Math.SQRT1_2, 1, 4, 1, false, Math.PI / 4));

  const materials = new Map<string, MeshStandardMaterial>();
  const material = (color: number, opacity = 1) => {
    const key = `${color}/${opacity}`;
    let found = materials.get(key);
    if (!found) {
      found = track(
        new MeshStandardMaterial({
          color,
          roughness: 0.9,
          transparent: opacity < 1,
          opacity,
          depthWrite: opacity === 1,
        }),
      );
      materials.set(key, found);
    }
    return found;
  };

  const shape =
    (geometry: BufferGeometry) =>
    (color: number, size: Triple, position: Triple, opacity = 1) => {
      const mesh = new Mesh(geometry, material(color, opacity));
      mesh.scale.set(...size);
      mesh.position.set(...position);
      return mesh;
    };

  return {
    track,
    box: shape(unitBox),
    cylinder: shape(unitCylinder),
    sphere: shape(unitSphere),
    pyramid: shape(unitPyramid),
    dispose: () => {
      for (const item of owned) item.dispose();
      owned.clear();
      materials.clear();
    },
  };
}
