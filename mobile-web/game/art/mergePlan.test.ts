import { describe, expect, it } from "vitest";
import { planMerge, type MergeSource } from "./mergePlan";

const source = (group: string | null, material: string, flags = ""): MergeSource => ({ group, material, flags });

describe("planMerge", () => {
  it("같은 묶음, 같은 재질은 하나로 합침", () => {
    const buckets = planMerge([source("tree-1", "leaf"), source("tree-1", "trunk"), source("tree-1", "leaf")]);
    expect(buckets).toEqual([
      { group: "tree-1", members: [0, 2] },
      { group: "tree-1", members: [1] },
    ]);
  });

  it("재질이 같아도 묶음이 다르면 따로 둠", () => {
    const buckets = planMerge([source("tree-1", "leaf"), source("tree-2", "leaf")]);
    expect(buckets).toEqual([
      { group: "tree-1", members: [0] },
      { group: "tree-2", members: [1] },
    ]);
  });

  it("묶음이 없는 것끼리는 재질별로 합침", () => {
    const buckets = planMerge([source(null, "grass"), source(null, "grass"), source(null, "stone")]);
    expect(buckets).toEqual([
      { group: null, members: [0, 1] },
      { group: null, members: [2] },
    ]);
  });

  it("묶음 없는 것과 묶음 있는 것은 섞지 않음", () => {
    const buckets = planMerge([source(null, "leaf"), source("tree-1", "leaf")]);
    expect(buckets.map((bucket) => bucket.group)).toEqual([null, "tree-1"]);
  });

  it("그림자 같은 그리기 설정이 다르면 따로 둠", () => {
    const buckets = planMerge([source("a", "white", "cast"), source("a", "white", "")]);
    expect(buckets).toHaveLength(2);
  });

  it("모든 원본이 정확히 한 번씩 들어감", () => {
    const sources = Array.from({ length: 40 }, (_, k) =>
      source(k % 3 === 0 ? null : `g${k % 4}`, `m${k % 5}`, k % 2 ? "cast" : ""),
    );
    const members = planMerge(sources).flatMap((bucket) => bucket.members);
    expect([...members].sort((a, b) => a - b)).toEqual(sources.map((_, k) => k));
  });

  it("같은 입력은 늘 같은 결과", () => {
    const sources = [source("b", "x"), source("a", "y"), source(null, "x"), source("b", "x")];
    expect(planMerge(sources)).toEqual(planMerge(sources));
  });
});
