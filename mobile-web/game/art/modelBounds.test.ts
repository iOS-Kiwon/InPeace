import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readGlb, sceneBounds } from "./glbFile";
import { MODEL_BOUNDS } from "./modelBounds";
import { MODEL_MANIFEST, isCharacter, modelUrl } from "./modelManifest";

const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));

describe("MODEL_BOUNDS", () => {
  it("캐릭터가 아닌 모델마다 하나씩 있음", () => {
    const props = Object.keys(MODEL_MANIFEST).filter((id) => !isCharacter(id));
    expect(Object.keys(MODEL_BOUNDS).sort()).toEqual(props.sort());
  });

  it("GLB 파일의 실제 겉상자와 같음", () => {
    for (const [id, { min, max }] of Object.entries(MODEL_BOUNDS)) {
      const actual = sceneBounds(readGlb(join(PUBLIC_DIR, modelUrl(id))));
      for (let k = 0; k < 3; k++) {
        expect(min[k], `${id} min ${k}`).toBeCloseTo(actual.min[k], 3);
        expect(max[k], `${id} max ${k}`).toBeCloseTo(actual.max[k], 3);
      }
    }
  });
});
