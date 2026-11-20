import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from "three";

const MAX_PIXEL_RATIO = 2;
const SKY_COLOR = 0xbfe3f2;
const GRASS_COLOR = 0x8fc27a;

export type Stage = {
  dispose: () => void;
};

export function createStage(container: HTMLElement): Stage {
  const scene = new Scene();
  scene.background = new Color(SKY_COLOR);

  const camera = new PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(0, 7, 11);
  camera.lookAt(0, 0.8, 0);

  scene.add(new HemisphereLight(0xfff4dc, 0x6f8f5c, 1.1));
  const sun = new DirectionalLight(0xffe2b0, 2.2);
  sun.position.set(6, 10, 4);
  scene.add(sun);

  const ground = new Mesh(
    new PlaneGeometry(60, 60),
    new MeshStandardMaterial({ color: GRASS_COLOR, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const marker = new Mesh(
    new BoxGeometry(1.2, 1.6, 1.2),
    new MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.8 }),
  );
  marker.position.y = 0.8;
  marker.rotation.y = Math.PI / 5;
  scene.add(marker);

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

  renderer.setAnimationLoop(() => {
    renderer.render(scene, camera);
  });

  return {
    dispose: () => {
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of materials) material.dispose();
      });
      renderer.dispose();
      // 브라우저의 WebGL 컨텍스트 개수 제한 때문에 가비지 컬렉션을 기다리지 않고 바로 반납
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
