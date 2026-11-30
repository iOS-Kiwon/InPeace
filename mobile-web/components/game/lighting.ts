import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type LightMood = "OUTDOOR" | "INDOOR";

type Mood = {
  environment: number;
  fill: number;
  sun: number;
  // 밝은 바닥에서 되비쳐 천장처럼 아래를 향한 면을 밝히는 빛
  bounce: number;
  // 장소 가운데에서 빛이 오는 쪽. 높이 약 60~70도라 그림자가 물건 가까이 짧게 고임
  from: [number, number, number];
  // 그림자를 받는 범위의 반폭. 장소 바닥과 건물 높이를 덮어야 함
  reach: number;
};

const MOODS: Record<LightMood, Mood> = {
  OUTDOOR: { environment: 0.45, fill: 0.45, sun: 1.7, bounce: 0, from: [-7, 22, 9], reach: 17 },
  INDOOR: { environment: 0.5, fill: 0.45, sun: 1.15, bounce: 1.2, from: [6, 20, 4], reach: 14 },
};

const LIGHT_COLOR = 0xffffff;
const FILL_GROUND = 0xcfd5de;
// 휴대폰 부담 때문에 1024. 한 칸이 약 3cm라 radius로 가장자리를 흐려 거친 계단을 감춤
const SHADOW_MAP_SIZE = 1024;
const SHADOW_RADIUS = 5;
const ENVIRONMENT_BLUR = 0.04;

export type Lighting = { setMood: (mood: LightMood) => void; dispose: () => void };

// 환경광 텍스처를 만드는 데 휴대폰에서 수십 ms가 걸려 무대마다 한 번만 만들고 장소가 바뀌면 세기와 방향만 바꿈
export function createLighting(scene: Scene, renderer: WebGLRenderer): Lighting {
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environmentMap = pmrem.fromScene(room, ENVIRONMENT_BLUR);
  room.dispose();
  pmrem.dispose();
  scene.environment = environmentMap.texture;

  const fill = new HemisphereLight(LIGHT_COLOR, FILL_GROUND);
  const sun = new DirectionalLight(LIGHT_COLOR);
  sun.castShadow = true;
  const { shadow } = sun;
  shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  shadow.radius = SHADOW_RADIUS;
  shadow.bias = -0.0004;
  shadow.normalBias = 0.03;
  // 빛 개수가 바뀌면 셰이더를 다시 만들므로 바깥에서도 세기 0으로 둠
  const bounce = new DirectionalLight(LIGHT_COLOR, 0);
  bounce.position.set(0, -1, 0.4);
  scene.add(fill, sun, sun.target, bounce);

  const setMood = (mood: LightMood) => {
    const { environment, fill: fillStrength, sun: strength, bounce: bounceStrength, from, reach } = MOODS[mood];
    scene.environmentIntensity = environment;
    fill.intensity = fillStrength;
    bounce.intensity = bounceStrength;
    sun.intensity = strength;
    sun.position.set(...from);
    Object.assign(shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: sun.position.length() + reach * 2,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.needsUpdate = true;
  };

  return {
    setMood,
    dispose: () => {
      scene.remove(fill, sun, sun.target, bounce);
      if (scene.environment === environmentMap.texture) scene.environment = null;
      environmentMap.dispose();
      sun.dispose();
      bounce.dispose();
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
