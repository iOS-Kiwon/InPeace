import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

export type LightMood = "OUTDOOR" | "INDOOR";

type Mood = {
  sky: number;
  ground: number;
  ambient: number;
  sunColor: number;
  sun: number;
  // 장소 가운데에서 빛이 오는 쪽
  from: [number, number, number];
  // 그림자를 받는 범위의 반폭. 장소 바닥과 건물 높이를 덮어야 함
  reach: number;
};

const MOODS: Record<LightMood, Mood> = {
  OUTDOOR: {
    sky: 0xfff1d8,
    ground: 0xb4b98e,
    ambient: 1.8,
    sunColor: 0xffdcae,
    sun: 2,
    from: [-7, 13, 9],
    reach: 16,
  },
  INDOOR: {
    sky: 0xfff0dc,
    ground: 0xc0a688,
    ambient: 2,
    sunColor: 0xffcf96,
    sun: 1.3,
    from: [9, 10, 3],
    reach: 14,
  },
};

// 넓은 앞마당에서 한 칸 약 3cm라 radius로 가장자리 흐림
const SHADOW_MAP_SIZE = 1024;
const SHADOW_RADIUS = 3;

export function applyLighting(
  scene: Scene,
  renderer: WebGLRenderer,
  mood: LightMood,
): { dispose: () => void } {
  const { sky, ground, ambient, sunColor, sun: strength, from, reach } = MOODS[mood];
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const fill = new HemisphereLight(sky, ground, ambient);
  const sun = new DirectionalLight(sunColor, strength);
  sun.position.set(...from).multiplyScalar(2);
  sun.castShadow = true;
  const { shadow } = sun;
  shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  shadow.radius = SHADOW_RADIUS;
  shadow.bias = -0.0005;
  shadow.normalBias = 0.03;
  Object.assign(shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: sun.position.length() + reach * 2,
  });
  shadow.camera.updateProjectionMatrix();
  scene.add(fill, sun, sun.target);

  return {
    dispose: () => {
      scene.remove(fill, sun, sun.target);
      sun.dispose();
      fill.dispose();
    },
  };
}

export function castShadows(object: Object3D): void {
  object.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });
}

export function receiveShadows(object: Object3D): void {
  object.traverse((node) => {
    if (node instanceof Mesh) node.receiveShadow = true;
  });
}
