import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import type { CameraView } from "@/game/experienceFlow";
import { WORLD, type PlaceId, type Vec2 } from "@/game/worldMap";
import { createCameraRig, type CameraSubject } from "./cameraRig";
import { createCharacterView } from "./characterView";
import { createPlaceView, type PlaceView } from "./placeView";

const MAX_PIXEL_RATIO = 2;
const MAX_FRAME_SECONDS = 0.1;

export type StageStart = { place: PlaceId; position: Vec2; facing: Vec2 };

export type Stage = {
  showPlace: (place: PlaceId) => void;
  setCharacterPose: (position: Vec2, facing: Vec2) => void;
  setCameraView: (view: CameraView) => void;
  // 장소 전환처럼 캐릭터가 순간 이동했을 때 따라오는 과정 없이 바로 붙임
  snapCamera: () => void;
  dispose: () => void;
};

export function createStage(container: HTMLElement, start: StageStart): Stage {
  const scene = new Scene();
  const background = new Color();
  scene.background = background;

  scene.add(new HemisphereLight(0xfff4dc, 0xb9b29a, 2.1));
  const sun = new DirectionalLight(0xffe2b0, 1.6);
  sun.position.set(5, 12, 7);
  scene.add(sun);

  const camera = new PerspectiveCamera(58, 1, 0.1, 300);
  const cameraRig = createCameraRig(camera);

  const character = createCharacterView();
  scene.add(character.group);
  const subject: CameraSubject = { position: start.position, facing: start.facing };

  let placeView: PlaceView | null = null;
  const showPlace = (place: PlaceId) => {
    placeView?.dispose();
    placeView = createPlaceView(WORLD[place]);
    background.set(placeView.background);
    scene.add(placeView.group);
  };

  const setCharacterPose = (position: Vec2, facing: Vec2) => {
    subject.position = position;
    subject.facing = facing;
    character.setPose(position, facing);
  };

  showPlace(start.place);
  setCharacterPose(start.position, start.facing);
  cameraRig.snap(subject);

  const renderer = new WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  container.appendChild(canvas);

  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();

  // 주소창 접힘처럼 window resize 없이 바뀌는 높이까지 반영
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  // 배율이 다른 모니터로 옮기면 크기는 그대로고 픽셀 비율만 바뀜
  window.addEventListener("resize", resize);

  let lastTime: number | null = null;
  renderer.setAnimationLoop((time) => {
    // 탭이 가려졌다 돌아오면 간격이 길어져 카메라가 튀므로 상한을 둠
    const delta =
      lastTime === null ? 0 : Math.min((time - lastTime) / 1000, MAX_FRAME_SECONDS);
    lastTime = time;
    cameraRig.update(subject, delta);
    renderer.render(scene, camera);
  });

  return {
    showPlace,
    setCharacterPose,
    setCameraView: cameraRig.setView,
    snapCamera: () => cameraRig.snap(subject),
    dispose: () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      placeView?.dispose();
      character.dispose();
      renderer.dispose();
      // 브라우저의 WebGL 컨텍스트 개수 제한 때문에 가비지 컬렉션을 기다리지 않고 바로 반납
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
