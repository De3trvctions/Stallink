import type { Metadata } from "next";
import Link from "next/link";
import { MarketplaceProvider } from "@/components/marketplace-provider";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: "集市坊 JISHIFANG · 多商户漫展与创作者精选市集",
  description: "连接独立创作者摊位与精选线下展会场次，支持多图展示、阶梯优惠与组合套装、现场收银开单与经营日报。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="m-0 p-0 antialiased">
        <MarketplaceProvider>
          <div className="mh-shell flex flex-col">
            <SiteHeader />
            <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 min-w-0">
              {children}
            </main>
            <footer className="border-t border-[var(--mh-border)] bg-[var(--mh-surface)] mt-12">
              <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--mh-muted)]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-semibold text-[var(--mh-ink)]">集市坊 JISHIFANG</span>
                  <span>多创作者市集与摊位收银平台</span>
                  <span>展会目录 · 组合优惠 · 经营日报</span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <Link href="/" className="mh-focus hover:text-[var(--mh-ink)]">逛市集</Link>
                  <Link href="/about" className="mh-focus hover:text-[var(--mh-ink)]">关于平台</Link>
                  <Link href="/onboard" className="mh-focus hover:text-[var(--mh-ink)]">创作者入驻</Link>
                  <Link href="/merchant" className="mh-focus hover:text-[var(--mh-ink)]">商家工作台</Link>
                  <Link href="/counter" className="mh-focus hover:text-[var(--mh-ink)]">现场开单</Link>
                  <Link href="/platform" className="mh-focus hover:text-[var(--mh-ink)]">平台治理</Link>
                </div>
              </div>
            </footer>
          </div>
        </MarketplaceProvider>
      </body>
    </html>
  );
}
