"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { roleLabel } from "@/lib/format";
import { useMarketplace } from "./marketplace-provider";

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, searchQuery, setSearchQuery, handleLogout } = useMarketplace();

  const navLinkClass = (active: boolean) =>
    `mh-focus min-h-[44px] px-3 rounded-full text-sm font-medium whitespace-nowrap inline-flex items-center transition-colors ${
      active
        ? "bg-[var(--mh-subtle)] text-[var(--mh-ink)] font-semibold"
        : "text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)]"
    }`;

  function handleSearchChange(val: string) {
    setSearchQuery(val);
    if (pathname !== "/") {
      router.push("/");
    }
  }

  return (
    <>
      <header className="sticky top-0 z-30 h-[68px] border-b border-[var(--mh-border)] bg-[var(--mh-surface)]">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-5">
          <Link
            href="/"
            onClick={() => setSearchQuery("")}
            className="mh-focus flex items-center gap-2.5 shrink-0 min-h-[44px]"
            aria-label="返回集市坊首页"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="24" height="24" rx="7" stroke="#0F1419" strokeWidth="1.8" />
              <path d="M8 11.5H20L18.8 20H9.2L8 11.5Z" stroke="#E04318" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M11 11.5V9.5C11 7.84315 12.3431 6.5 14 6.5C15.6569 6.5 17 7.84315 17 9.5V11.5" stroke="#0F1419" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight whitespace-nowrap text-[var(--mh-ink)]">集市坊</span>
          </Link>

          <div className="flex-1 max-w-[440px] hidden md:block">
            <div className="relative flex items-center">
              <svg className="w-4 h-4 text-[var(--mh-muted)] absolute left-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20L16.5 16.5" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="搜索市集商品、展会或创作者摊位"
                aria-label="搜索市集商品、展会或创作者摊位"
                className="mh-focus w-full h-10 pl-10 pr-8 text-sm rounded-[10px] bg-[var(--mh-subtle)] border border-transparent text-[var(--mh-ink)] placeholder:text-[var(--mh-muted)] focus:bg-[var(--mh-surface)] focus:border-[var(--mh-border)] transition-colors"
              />
            </div>
          </div>

          <nav className="flex items-center gap-1 sm:gap-1.5 shrink-0" aria-label="主导航">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              逛市集
            </Link>
            <Link href="/about" className={navLinkClass(pathname === "/about")}>
              关于平台
            </Link>

            {user?.role === "platform_admin" && (
              <Link href="/platform" className={navLinkClass(pathname.startsWith("/platform"))}>
                平台治理
              </Link>
            )}

            {user?.role === "shop_admin" && (
              <>
                <Link href="/merchant" className={navLinkClass(pathname.startsWith("/merchant"))}>
                  商家工作台
                </Link>
                <Link href="/counter" className={navLinkClass(pathname.startsWith("/counter"))}>
                  现场开单
                </Link>
              </>
            )}

            {user?.role === "sales" && (
              <Link href="/counter" className={navLinkClass(pathname.startsWith("/counter"))}>
                现场开单
              </Link>
            )}

            {user?.role === "customer" && (
              <Link href="/me" className={navLinkClass(pathname.startsWith("/me"))}>
                个人资料
              </Link>
            )}

            {!user && (
              <Link href="/onboard" className={`${navLinkClass(pathname === "/onboard")} hidden sm:inline-flex`}>
                创作者入驻
              </Link>
            )}

            {user ? (
              <div className="flex items-center gap-1.5 ml-1">
                <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                  {roleLabel(user.role)} · {user.loginName}
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="mh-focus min-h-[40px] px-3 rounded-full border border-[var(--mh-border)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] cursor-pointer whitespace-nowrap"
                >
                  退出
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="mh-btn-dark mh-focus min-h-[40px] px-4 text-xs sm:text-sm font-medium inline-flex items-center whitespace-nowrap"
              >
                登录 / 注册
              </Link>
            )}
          </nav>
        </div>
      </header>

      <div className="md:hidden border-b border-[var(--mh-border)] bg-[var(--mh-surface)] px-4 py-2.5 space-y-2">
        <div className="relative flex items-center">
          <svg className="w-4 h-4 text-[var(--mh-muted)] absolute left-3 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20L16.5 16.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="搜索市集商品、展会或创作者摊位"
            aria-label="搜索市集商品、展会或创作者摊位"
            className="mh-focus w-full h-11 pl-9 pr-3 text-sm rounded-[10px] bg-[var(--mh-subtle)] border border-transparent text-[var(--mh-ink)] placeholder:text-[var(--mh-muted)]"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-[var(--mh-muted)]">
          <div className="flex items-center gap-3">
            <Link href="/onboard" className="font-medium text-[var(--mh-accent)] py-1">
              创作者入驻
            </Link>
            {user?.role === "shop_admin" && (
              <Link href="/merchant" className="font-medium text-[var(--mh-ink)] py-1">
                商家工作台
              </Link>
            )}
            {(user?.role === "shop_admin" || user?.role === "sales") && (
              <Link href="/counter" className="font-medium text-[var(--mh-ink)] py-1">
                现场开单
              </Link>
            )}
            {user?.role === "platform_admin" && (
              <Link href="/platform" className="font-medium text-[var(--mh-ink)] py-1">
                平台治理
              </Link>
            )}
          </div>
          <Link href={user ? "/me" : "/login"} className="font-medium text-[var(--mh-ink)] py-1">
            {user ? user.loginName : "登录 / 注册"}
          </Link>
        </div>
      </div>
    </>
  );
}
