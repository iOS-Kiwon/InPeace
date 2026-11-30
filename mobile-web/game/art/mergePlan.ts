// group은 탭·비치기 단위(propId), flags는 그림자처럼 메시마다 다른 그리기 설정
export type MergeSource = { group: string | null; material: string; flags: string };

export type MergeBucket = { group: string | null; members: number[] };

export function planMerge(sources: readonly MergeSource[]): MergeBucket[] {
  const buckets = new Map<string, MergeBucket>();
  sources.forEach(({ group, material, flags }, index) => {
    const key = JSON.stringify([group, material, flags]);
    const bucket = buckets.get(key);
    if (bucket) bucket.members.push(index);
    else buckets.set(key, { group, members: [index] });
  });
  return [...buckets.values()];
}
