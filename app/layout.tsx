import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ArrowLeftRight, House, WalletCards } from "lucide-react";
import { AppHeader } from "@/components/app-chrome";
import { ModuleNavigation } from "@/components/module-navigation";
import { Providers } from "@/components/providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Pouch Inspector · 钱包合约功能调试",
  description: "用于调试钱包合约功能。",
};

const navigationItems = [
  { href: "/", label: "首页", icon: <House size={17} aria-hidden="true" /> },
  { href: "/pouch", label: "小荷包", icon: <WalletCards size={17} aria-hidden="true" /> },
  { href: "/settlement", label: "结算合约", icon: <ArrowLeftRight size={17} aria-hidden="true" /> },
];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        <Providers>
          <AppHeader />
          <div className="page-shell">
            <ModuleNavigation items={navigationItems} />
            <main className="feature-content">{children}</main>
          </div>
          <footer>
            <span>Pouch Inspector</span>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
