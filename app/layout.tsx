import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "마포 주차 비교",
  description: "마포구 공영주차장의 운영시간과 예상 요금을 비교합니다.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
