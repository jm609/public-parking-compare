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
  title: "마포 주차 비교",
  description: "마포구 공영주차장의 운영시간과 예상 요금을 비교합니다.",
};

export const viewport: Viewport = { themeColor: "#101315" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko" className={wantedSans.variable}><body>{children}</body></html>;
}
