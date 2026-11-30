import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CharacterViewer } from "@/components/game/CharacterViewer";

export const metadata: Metadata = {
  title: "캐릭터 돌려 보기 · 개발용",
  robots: { index: false, follow: false },
};

export default function CharacterViewerPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CharacterViewer />;
}
