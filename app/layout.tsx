import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const wantedSans = localFont({
  src: "./fonts/WantedSansVariable.woff2",
  weight: "400 1000",
  display: "swap",
  variable: "--wanted-sans",
});

export const metadata: Metadata = {
  title: "서울 공영주차 비교",
  description: "마포·성북·동대문·종로·중구 공영주차장의 예상 요금과 목적지까지의 거리를 비교합니다.",
};

export const viewport: Viewport = { themeColor: "#101315" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko" className={wantedSans.variable}><body>{children}</body></html>;
}
