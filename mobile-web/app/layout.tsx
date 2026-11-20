import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InPeace · 미사 체험",
  description: "처음 만나는 미사를 천천히 익히는 모바일 체험",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

// 손가락 조작 게임이라 페이지 확대를 막고, 노치 영역까지 화면을 채운 뒤 HUD가 안전 여백을 직접 둠
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#bfe3f2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">{children}</body>
    </html>
  );
}
