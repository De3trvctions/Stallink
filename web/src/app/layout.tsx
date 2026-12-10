import type { Metadata } from "next";
import { MarketplaceProvider, MarketplaceShell } from "@/components/marketplace-provider";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import "./globals.css";
import "./storefront.css";

export const metadata: Metadata = {
  title: "集市坊 JISHIFANG — 漫展与创作者市集",
  description: "连接创作者摊位与线下展会场次，支持商品展示、组合套餐、现场开单与销售日报。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="m-0 p-0 antialiased">
        <MarketplaceProvider>
          <MarketplaceShell>
            <a className="mh-skip-link mh-focus" href="#main-content">跳至主要内容</a>
            <SiteHeader />
            <main id="main-content" tabIndex={-1} className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 min-w-0">
              {children}
            </main>
            <SiteFooter />
          </MarketplaceShell>
        </MarketplaceProvider>
      </body>
    </html>
  );
}
