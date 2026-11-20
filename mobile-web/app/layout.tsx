import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InPeace · 미사 체험",
  description: "처음 만나는 미사를 천천히 익히는 모바일 체험",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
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
