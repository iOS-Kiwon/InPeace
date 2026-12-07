import {
  Color,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from "three";
import { BODY_LANDMARKS, CHARACTER_HEIGHT, HEAD_HEIGHT, SEATED_EYE_HEIGHT } from "@/game/bodyScale";
import type { CameraView } from "@/game/experienceFlow";
import { FOLLOW_FOV_DEGREES } from "@/game/followCamera";
import type { ActorPose, GestureCamera, GestureMotion } from "@/game/massStaging";
import type { Gait } from "@/game/session";
import type { TapHit } from "@/game/tapTarget";
import { WORLD, type PlaceId, type Vec2 } from "@/game/worldMap";
import { createCameraRig, type CameraSubject } from "./cameraRig";
import { PLAYER_LOOK } from "@/game/art/looks";
import { createCharacterView } from "./characterView";
import { createCrowdView, type HandReach } from "./crowdView";
import { createChurchAmbience, type ChurchAmbience } from "./churchAmbience";
import { createLighting } from "./lighting";
import type { ModelLibrary } from "./modelLibrary";
import { PALETTE } from "./palette";
import { createPlaceView, type PlaceView } from "./placeView";
import { disposeToyMaterials } from "./toyKit";
import { createPostEffects } from "./postEffects";
import { effectsFor, holdWatch, initialQuality, startWatch, watchFrame, type Effects } from "@/game/renderQuality";

const MAX_FRAME_SECONDS = 0.1;
// 카메라가 머리 가까이 있는 동안은 머리가 화면 아래를 크게 덮으므로 숨김
const HIDE_BODY_FROM = 0.3;
const SHOW_BODY_FROM = 0.7;
// 시연 카메라는 내 캐릭터 가까이에서 출발하므로 더 일찍 숨김
const HIDE_BODY_FROM_DEMO = 0.2;

export type Stage = {
  // 걸어오거나 도는 과정 없이 바로 세움. 장소가 바뀌면 원점이 달라지므로 카메라도 바로 붙임
  placeCharacter: (place: PlaceId, position: Vec2, facing: Vec2) => void;
  setCharacterPose: (
    position: Vec2,
    facing: Vec2,
    gait: Gait,
    sit: number,
    gesture: GestureMotion | null,
  ) => void;
  setCrowd: (poses: ActorPose[], gesture: GestureMotion | null) => void;
  setGoalMarker: (goal: Vec2 | null) => void;
  setCameraView: (
    view: CameraView,
    framing: {
      gaze: Vec2 | null;
      eyeHeight: number;
      gestureCamera: GestureCamera | null;
      followRange: { minX: number; maxX: number };
    },
  ) => void;
  // 그리기 부담 확인용. 직전 프레임의 장면 그리기 호출 수와 후처리 호출 수, 삼각형 수, 최근 프레임 간격 평균,
  // 그리기를 끝까지 기다려 잰 한 프레임 일 시간(measure를 켰을 때), 화질 단계, 만든 셰이더 수, GPU 자원 수
  stats: () => {
    calls: number;
    postCalls: number;
    triangles: number;
    frameMs: number;
    workMs: number;
    quality: number;
    programs: number;
    memory: { geometries: number; textures: number };
  };
  // 측정용. 화질 단계를 고정하고(null이면 자동), 켜면 매 프레임 그리기가 끝날 때까지 기다려 일 시간을 잼
  tune: (options: { quality?: number | null; measure?: boolean }) => void;
  // 동작 확인용. 손을 쓰는 사람마다 오른손과 짚을 곳의 월드 좌표. 내 캐릭터의 id는 "player"
  handReaches: () => HandReach[];
  onFrame: (callback: (deltaSeconds: number) => void) => void;
  // 화면 좌표는 브라우저 창 기준 CSS 픽셀
  pickGround: (clientX: number, clientY: number) => TapHit | null;
  // 넘겨받은 모델 라이브러리까지 해제
  dispose: () => void;
};

function propIdOf(object: Object3D | null): string | null {
  for (let node = object; node; node = node.parent) {
    if (typeof node.userData.propId === "string") return node.userData.propId;
  }
  return null;
}

// WebGL을 못 쓰는 기기에서는 여기서 예외가 남. 그 전에 다른 자원을 만들지 않음
export function createStage(container: HTMLElement, library: ModelLibrary): Stage {
  // 가장자리는 후처리에서 매끄럽게 하므로 화면 버퍼 자체의 다중 표본은 끔
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.info.autoReset = false;
  const scene = new Scene();
  const background = new Color();
  scene.background = background;

  const camera = new PerspectiveCamera(FOLLOW_FOV_DEGREES, 1, 0.1, 300);
  const cameraRig = createCameraRig(camera);

  const character = createCharacterView(PLAYER_LOOK);
  scene.add(character.group);
  const crowd = createCrowdView();
  scene.add(crowd.group);
  const subject: CameraSubject = {
    position: { x: 0, z: 0 },
    facing: { x: 0, z: -1 },
    gaze: null,
    eyeHeight: SEATED_EYE_HEIGHT,
    gestureCamera: null,
    followRange: { minX: 0, maxX: 0 },
    aspect: 1,
  };

  const markerGeometry = new RingGeometry(0.2, 0.32, 24);
  markerGeometry.rotateX(-Math.PI / 2);
  const markerMaterial = new MeshBasicMaterial({
    color: PALETTE.goalMarker,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const marker = new Mesh(markerGeometry, markerMaterial);
  marker.position.y = 0.05;
  marker.visible = false;
  scene.add(marker);

  const lighting = createLighting(scene, renderer);
  const gl = renderer.getContext();
  const maxPointPixels = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
  const post = createPostEffects(renderer, scene, camera);
  let watch = startWatch(
    initialQuality({
      mobile: matchMedia("(pointer: coarse)").matches,
      cores: navigator.hardwareConcurrency ?? 0,
      memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0,
    }),
  );
  let fixedQuality: number | null = null;
  let measure = false;
  let shownEffects: Effects | null = null;
  let placeView: PlaceView | null = null;
  let ambience: ChurchAmbience | null = null;
  let shownPlace: PlaceId | null = null;
  let viewHeight = 1;

  const placeCharacter = (place: PlaceId, position: Vec2, facing: Vec2) => {
    subject.position = position;
    subject.facing = facing;
    character.snapPose(position, facing);
    if (place === shownPlace) return;

    placeView?.dispose();
    ambience?.dispose();
    placeView = createPlaceView(WORLD[place]);
    ambience = WORLD[place].walled ? createChurchAmbience(WORLD[place], lighting.candle, maxPointPixels) : null;
    if (ambience) {
      if (shownEffects) ambience.apply(shownEffects);
      ambience.setViewHeight(viewHeight);
      scene.add(ambience.group);
    }
    watch = holdWatch(watch);
    lighting.setMood(WORLD[place].walled ? "INDOOR" : "OUTDOOR");
    shownPlace = place;
    background.set(placeView.background);
    scene.add(placeView.group);
    cameraRig.snap(subject);
    placeView.prewarm(() => renderer.compile(scene, camera));
  };

  const setCharacterPose: Stage["setCharacterPose"] = (position, facing, gait, sit, gesture) => {
    subject.position = position;
    subject.facing = facing;
    character.setPose(position, facing, gait, sit, gesture);
  };

  const setCameraView: Stage["setCameraView"] = (view, framing) => {
    subject.gaze = framing.gaze;
    subject.eyeHeight = framing.eyeHeight;
    subject.gestureCamera = framing.gestureCamera;
    subject.followRange = framing.followRange;
    cameraRig.setView(view);
  };

  const setGoalMarker = (goal: Vec2 | null) => {
    marker.visible = goal !== null;
    if (goal) marker.position.set(goal.x, marker.position.y, goal.z);
  };

  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  container.appendChild(canvas);

  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    const pixelRatio = Math.min(window.devicePixelRatio, shownEffects?.pixelRatio ?? 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    post.setSize(width, height, pixelRatio);
    viewHeight = height * pixelRatio;
    ambience?.setViewHeight(viewHeight);
    camera.aspect = width / height;
    subject.aspect = camera.aspect;
    camera.updateProjectionMatrix();
  };

  // 카메라 보기와 화질 단계에 맞는 효과를 켬. 픽셀 비율 상한이 바뀌면 버퍼 크기도 다시 잡음
  const applyEffects = () => {
    const next = effectsFor(fixedQuality ?? watch.level, cameraRig.progress().view);
    const same = shownEffects && Object.keys(next).every((key) => next[key as keyof Effects] === shownEffects![key as keyof Effects]);
    if (same) return;
    const ratioChanged = shownEffects?.pixelRatio !== next.pixelRatio;
    shownEffects = next;
    post.apply(next);
    ambience?.apply(next);
    if (ratioChanged) resize();
  };
  applyEffects();
  resize();

  // 주소창 접힘처럼 window resize 없이 바뀌는 높이까지 반영
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  // 배율이 다른 모니터로 옮기면 크기는 그대로고 픽셀 비율만 바뀜
  window.addEventListener("resize", resize);

  // 카메라에서 캐릭터 가슴·머리로 가는 선을 가리는 소품은 비쳐 보이게 함
  const sightRay = new Raycaster();
  const sightTargets = [BODY_LANDMARKS.CHEST[1], CHARACTER_HEIGHT - HEAD_HEIGHT / 2];
  const sightPoint = new Vector3();
  const covering = new Set<string>();
  const revealCharacter = () => {
    if (!placeView) return;
    covering.clear();
    const candidates = placeView.seeThroughCandidates;
    const following = cameraRig.progress().view === "THIRD_PERSON_FOLLOW";
    for (const height of following && candidates.length > 0 ? sightTargets : []) {
      sightPoint.set(subject.position.x, height, subject.position.z);
      const toCharacter = sightPoint.sub(camera.position);
      sightRay.far = toCharacter.length();
      sightRay.set(camera.position, toCharacter.normalize());
      for (const hit of sightRay.intersectObjects(candidates, false)) {
        const propId = propIdOf(hit.object);
        if (propId) covering.add(propId);
      }
    }
    placeView.setSeeThrough(covering);
  };

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  const onGround = new Vector3();

  const pickGround = (clientX: number, clientY: number): TapHit | null => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);

    // 비쳐 보이는 소품은 뒤의 바닥이 보이므로 그 너머를 맞힌 것으로 침
    const hit = placeView
      ? raycaster
          .intersectObject(placeView.group, true)
          .find((candidate) => !covering.has(propIdOf(candidate.object) ?? ""))
      : undefined;
    if (hit) {
      return { point: { x: hit.point.x, z: hit.point.z }, height: hit.point.y, propId: propIdOf(hit.object) };
    }
    // 성당 안 벽 너머처럼 아무것도 안 맞으면 바닥 높이 평면과 만나는 점
    if (!raycaster.ray.intersectPlane(groundPlane, onGround)) return null;
    return { point: { x: onGround.x, z: onGround.z }, height: 0, propId: null };
  };

  const frameCallbacks: Array<(deltaSeconds: number) => void> = [];
  let lastTime: number | null = null;
  let frameMs = 0;
  let workMs = 0;
  const drawn = { calls: 0, postCalls: 0, triangles: 0 };
  const frame = (time: number) => {
    // 탭이 가려졌다 돌아오면 간격이 길어져 카메라가 튀므로 상한을 둠
    const interval = lastTime === null ? 0 : (time - lastTime) / 1000;
    const delta = Math.min(interval, MAX_FRAME_SECONDS);
    if (lastTime !== null) frameMs += (time - lastTime - frameMs) * 0.1;
    lastTime = time;
    for (const callback of frameCallbacks) callback(delta);
    character.animate(delta);
    crowd.animate(delta);
    ambience?.animate(delta);
    cameraRig.update(subject, delta);
    const seen = cameraRig.progress();
    const hideFrom = seen.from === "GESTURE_THIRD_PERSON" ? HIDE_BODY_FROM_DEMO : HIDE_BODY_FROM;
    const goingIn = seen.view === "FIRST_PERSON" && seen.amount >= hideFrom;
    const comingOut =
      seen.from === "FIRST_PERSON" && seen.view !== "FIRST_PERSON" && seen.amount < SHOW_BODY_FROM;
    character.group.visible = !goingIn && !comingOut;
    revealCharacter();
    applyEffects();
    const started = performance.now();
    renderer.info.reset();
    post.render();
    if (measure) {
      renderer.getContext().finish();
      workMs += (performance.now() - started - workMs) * 0.1;
    }
    drawn.calls = post.sceneCalls();
    drawn.postCalls = renderer.info.render.calls - drawn.calls;
    drawn.triangles = renderer.info.render.triangles;

    // 느린 기기면 효과를 하나씩 끔
    if (fixedQuality === null && interval > 0) watch = watchFrame(watch, interval);
  };
  renderer.setAnimationLoop(frame);

  // 화면이 안 보이는 동안은 그리지 않고, 돌아오면 멈춘 동안의 시간을 건너뜀
  const onVisibility = () => {
    lastTime = null;
    watch = holdWatch(watch);
    renderer.setAnimationLoop(document.hidden ? null : frame);
  };
  document.addEventListener("visibilitychange", onVisibility);

  return {
    placeCharacter,
    setCharacterPose,
    setGoalMarker,
    setCameraView,
    setCrowd: crowd.setPoses,
    onFrame: (callback) => {
      frameCallbacks.push(callback);
    },
    pickGround,
    tune: (options) => {
      if (options.quality !== undefined) fixedQuality = options.quality;
      if (options.measure !== undefined) measure = options.measure;
    },
    stats: () => ({
      ...drawn,
      frameMs,
      workMs,
      quality: fixedQuality ?? watch.level,
      programs: renderer.info.programs?.length ?? 0,
      memory: { ...renderer.info.memory },
    }),
    handReaches: () => {
      const mine = character.handReach();
      return [...(mine ? [{ id: "player", ...mine }] : []), ...crowd.handReaches()];
    },
    dispose: () => {
      renderer.setAnimationLoop(null);
      document.removeEventListener("visibilitychange", onVisibility);
      frameCallbacks.length = 0;
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      placeView?.dispose();
      ambience?.dispose();
      post.dispose();
      lighting.dispose();
      character.dispose();
      crowd.dispose();
      markerGeometry.dispose();
      markerMaterial.dispose();
      library.dispose();
      disposeToyMaterials();
      renderer.dispose();
      // 브라우저의 WebGL 컨텍스트 개수 제한 때문에 가비지 컬렉션을 기다리지 않고 바로 반납
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
