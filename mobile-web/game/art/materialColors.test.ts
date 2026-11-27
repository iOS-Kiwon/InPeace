import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PALETTE } from "@/components/game/palette";
import { readGlb } from "./glbFile";
import { MATERIAL_COLOR, materialColor } from "./materialColors";

const MODELS_DIR = fileURLToPath(new URL("../../public/models", import.meta.url));

// 색표 그림 없이 재질 이름과 색 값으로 칠한 재질 이름들
function namedMaterials(): Set<string> {
  const names = new Set<string>();
  for (const pack of readdirSync(MODELS_DIR, { withFileTypes: true })) {
    if (!pack.isDirectory()) continue;
    for (const file of readdirSync(join(MODELS_DIR, pack.name))) {
      if (!file.endsWith(".glb")) continue;
      for (const material of readGlb(join(MODELS_DIR, pack.name, file)).json.materials ?? []) {
        if (material.pbrMetallicRoughness?.baseColorTexture) continue;
        names.add(material.name ?? "");
      }
    }
  }
  return names;
}

function hue(hex: number): number {
  const [r, g, b] = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((value) => value / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

describe("재질 이름별 색", () => {
  it("넣어 둔 모델의 이름 붙은 재질은 모두 색표 색이 정해져 있음", () => {
    const names = namedMaterials();
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) expect(materialColor(name), name).not.toBeNull();
  });

  it("모든 색은 색표 PALETTE에 있는 색", () => {
    for (const [name, key] of Object.entries(MATERIAL_COLOR)) {
      expect(PALETTE, name).toHaveProperty(key);
      expect(materialColor(name)).toBe(PALETTE[key]);
    }
  });

  it("같은 이름은 늘 같은 색, 모르는 이름은 null", () => {
    expect(materialColor("leafsGreen")).toBe(materialColor("leafsGreen"));
    expect(materialColor("없는재질")).toBeNull();
  });

  it("풀과 나뭇잎은 청록이 아니라 노란 쪽으로 기운 따뜻한 초록", () => {
    for (const name of ["grass", "leafsGreen", "leafsDark"]) {
      const h = hue(materialColor(name)!);
      expect(h, name).toBeGreaterThan(75);
      expect(h, name).toBeLessThan(125);
    }
  });
});
