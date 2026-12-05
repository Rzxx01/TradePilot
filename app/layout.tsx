import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { MainContent } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TradePilot 贸航", template: "%s | TradePilot 贸航" },
  icons: { icon: "/assets/tradepilot.png" },
  description: "面向美线货代的询盘、航线资源与履约工作台。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        <AppHeader />
        <MainContent>{children}</MainContent>
      </body>
    </html>
  );
}
