export type TreeBlob = { at: [number, number, number]; radius: number; tone: "leaf" | "leafLight" };

// 바깥으로 넘친 잎 덩이 아래로 캐릭터가 지나가도 머리가 잎에 묻히지 않도록 가장 낮은 덩이 밑면이 키보다 높음
export const TOY_TREE = Object.freeze({
  trunk: { radius: 0.17, top: 0.11, height: 1.65 },
  blobs: [
    { at: [0, 2.1, 0], radius: 0.78, tone: "leaf" },
    { at: [-0.42, 1.8, 0.18], radius: 0.55, tone: "leafLight" },
    { at: [0.45, 1.85, -0.1], radius: 0.58, tone: "leaf" },
    { at: [0.05, 2.65, 0.05], radius: 0.55, tone: "leafLight" },
    { at: [0.1, 1.8, 0.45], radius: 0.5, tone: "leaf" },
  ] as readonly TreeBlob[],
});
