"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { roleLabel } from "@/lib/format";
import { useMarketplace } from "./marketplace-provider";

export function SiteHeader() {
  return (
    <Suspense fallback={<header className="h-[68px] border-b border-[var(--mh-border)] bg-[var(--mh-surface)]" />}>
      <SiteHeaderContent />
    </Suspense>
  );
}

export function pushCatalogQuery(query: string) {
  if (window.location.pathname !== "/") return;
  const url = new URL(window.location.href);
  const trimmed = query.trim();
  if (trimmed) url.searchParams.set("q", trimmed);
  else url.searchParams.delete("q");
  if (url.href !== window.location.href) window.history.pushState(null, "", url);
}

function SiteHeaderContent() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const committedQuery = pathname === "/" ? params.get("q") ?? "" : "";
  const searchKey = `${pathname}\u0000${committedQuery}`;
  const [draft, setDraft] = useState({ key: searchKey, value: committedQuery });
  const searchQuery = draft.key === searchKey ? draft.value : committedQuery;
  if (draft.key !== searchKey) setDraft({ key: searchKey, value: committedQuery });

  useEffect(() => {
    if (pathname !== "/" || searchQuery.trim() === committedQuery) return;
    const timeout = window.setTimeout(() => {
      const currentQuery = new URLSearchParams(window.location.search).get("q") ?? "";
      if (currentQuery === committedQuery) pushCatalogQuery(searchQuery);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [pathname, searchQuery, committedQuery]);

  const { user, loadingUser, backendOnline, refreshUser, handleLogout } =
    useMarketplace();

  const navLinkClass = (active: boolean) =>
    `mh-focus min-h-[36px] md:px-2.5 lg:px-3 rounded-[var(--mh-radius-inner)] text-sm font-medium whitespace-nowrap hidden md:inline-flex items-center transition-colors duration-[250ms] ease-out ${
      active
        ? "bg-[var(--mh-subtle)] text-[var(--mh-ink)] font-semibold"
        : "text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)]"
    }`;

  const mobileStripLinkClass = (active: boolean) =>
    `mh-focus min-h-[36px] px-2.5 rounded-[var(--mh-radius-inner)] text-xs font-medium whitespace-nowrap inline-flex items-center shrink-0 transition-colors duration-[250ms] ease-out ${
      active
        ? "bg-[var(--mh-subtle)] text-[var(--mh-ink)] font-semibold"
        : "text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
    }`;

  function handleSearchChange(val: string) {
    setDraft({ key: searchKey, value: val });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pathname === "/") {
      pushCatalogQuery(searchQuery);
      return;
    }
    const query = searchQuery.trim();
    router.push(query ? `/?${new URLSearchParams({ q: query })}` : "/");
  }

  return (
    <>
      <header className="mh-site-header sticky top-0 z-30 h-[68px] border-b border-[var(--mh-border)] bg-[var(--mh-surface)]">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-2 md:gap-3 lg:gap-5">
          <Link
            href="/"
            className="mh-focus flex items-center gap-2.5 shrink-0 min-h-[44px]"
            aria-label="返回集市坊首页"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="24" height="24" rx="7" stroke="var(--mh-ink)" strokeWidth="1.8" />
              <path d="M8 11.5H20L18.8 20H9.2L8 11.5Z" stroke="var(--mh-accent)" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M11 11.5V9.5C11 7.84315 12.3431 6.5 14 6.5C15.6569 6.5 17 7.84315 17 9.5V11.5" stroke="var(--mh-ink)" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span className="text-sm font-bold tracking-tight whitespace-nowrap text-[var(--mh-ink)]">集市坊</span>
          </Link>

          <form role="search" onSubmit={handleSearchSubmit} className="flex-1 min-w-[140px] max-w-[240px] lg:max-w-[440px] hidden md:block">
            <div className="relative flex items-center">
              <svg className="w-4 h-4 text-[var(--mh-muted)] absolute left-3.5 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20L16.5 16.5" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={pathname === "/" ? "搜索商品、活动或摊位" : "搜索关键词"}
                aria-label="搜索商品、活动或摊位"
                className="mh-search-input mh-focus w-full h-9 pl-9 pr-3 text-sm rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] border border-transparent text-[var(--mh-ink)] placeholder:text-[var(--mh-muted)] focus:bg-[var(--mh-surface)] focus:border-[var(--mh-border-strong)] transition-colors duration-[250ms] ease-out"
              />
            </div>
          </form>

          <nav className="flex items-center gap-1 lg:gap-1.5 shrink-0" aria-label="主导航">
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className={navLinkClass(pathname === "/")}>
              逛市集
            </Link>
            <Link href="/about" aria-current={pathname === "/about" ? "page" : undefined} className={navLinkClass(pathname === "/about")}>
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

            {(!user || user.role === "customer") && (
              <Link href="/onboard" className={navLinkClass(pathname === "/onboard")}>
                创作者入驻
              </Link>
            )}

            {user ? (
              <div className="flex items-center gap-1.5 md:ml-1">
                <Link
                  href="/me"
                  title="账号与个人资料"
                  className="mh-focus hidden md:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 lg:px-3 rounded-[var(--mh-radius-inner)] text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)] hover:bg-[var(--mh-subtle-hover)] transition-colors duration-[250ms] ease-out max-w-[160px] lg:max-w-[220px]"
                >
                  <span className="hidden lg:inline text-[var(--mh-muted)] shrink-0">{roleLabel(user.role)}</span>
                  <span className="truncate font-semibold">{user.loginName}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="mh-focus min-h-[36px] px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] transition-colors duration-[250ms] ease-out cursor-pointer whitespace-nowrap"
                >
                  退出
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="mh-btn-dark mh-focus min-h-[36px] px-3.5 text-xs sm:text-sm font-medium inline-flex items-center whitespace-nowrap"
              >
                登录 / 注册
              </Link>
            )}
          </nav>
        </div>
      </header>

      <div className="md:hidden border-b border-[var(--mh-border)] bg-[var(--mh-surface)] px-4 py-2.5 space-y-2">
        <form role="search" onSubmit={handleSearchSubmit} className="relative flex items-center gap-2">
          <div className="relative flex-1 flex items-center">
            <svg className="w-4 h-4 text-[var(--mh-muted)] absolute left-3 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20L16.5 16.5" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={pathname === "/" ? "搜索商品、活动或摊位" : "搜索关键词"}
              aria-label="搜索商品、活动或摊位"
              className="mh-search-input mh-focus w-full h-10 pl-9 pr-3 text-sm rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] border border-transparent text-[var(--mh-ink)] placeholder:text-[var(--mh-muted)]"
            />
          </div>
          {pathname !== "/" && (
            <button
              type="submit"
              className="mh-btn-secondary mh-focus min-h-[44px] px-3.5 text-xs font-medium shrink-0 cursor-pointer"
            >
              搜索
            </button>
          )}
        </form>
        <div className="flex items-center justify-between gap-2">
          <nav className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0" aria-label="移动导航">
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className={mobileStripLinkClass(pathname === "/")}>
              逛市集
            </Link>
            <Link href="/about" aria-current={pathname === "/about" ? "page" : undefined} className={mobileStripLinkClass(pathname === "/about")}>
              关于平台
            </Link>
            {(!user || user.role === "customer") && (
              <Link
                href="/onboard"
                className={`mh-focus min-h-[36px] px-2.5 rounded-[var(--mh-radius-inner)] text-xs font-medium whitespace-nowrap inline-flex items-center shrink-0 ${
                  pathname === "/onboard" ? "bg-[var(--mh-accent-tint)] text-[var(--mh-accent-text)] font-semibold" : "text-[var(--mh-accent-text)]"
                }`}
              >
                创作者入驻
              </Link>
            )}
            {user?.role === "shop_admin" && (
              <Link href="/merchant" className={mobileStripLinkClass(pathname.startsWith("/merchant"))}>
                商家工作台
              </Link>
            )}
            {(user?.role === "shop_admin" || user?.role === "sales") && (
              <Link href="/counter" className={mobileStripLinkClass(pathname.startsWith("/counter"))}>
                现场开单
              </Link>
            )}
            {user?.role === "platform_admin" && (
              <Link href="/platform" className={mobileStripLinkClass(pathname.startsWith("/platform"))}>
                平台治理
              </Link>
            )}
          </nav>
          {user && (
            <Link
              href="/me"
              className="mh-focus min-h-[36px] px-2.5 rounded-[var(--mh-radius-inner)] text-xs font-medium text-[var(--mh-ink)] bg-[var(--mh-subtle)] inline-flex items-center shrink-0 max-w-[120px]"
            >
              <span className="truncate">{user.loginName}</span>
            </Link>
          )}
        </div>
      </div>

      {!loadingUser && !backendOnline && (
        <div role="status" className="border-b border-[var(--mh-warn-border)] bg-[var(--mh-warn-tint)] text-[var(--mh-warn)]">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
            <span>暂时无法连接服务，部分功能不可用。</span>
            <button
              type="button"
              onClick={() => void refreshUser()}
              className="mh-focus min-h-[32px] px-3 rounded-[var(--mh-radius-control)] bg-[var(--mh-surface)] border border-[var(--mh-border-strong)] text-[var(--mh-ink)] cursor-pointer shrink-0"
            >
              重新检测
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function SiteFooter() {
  const { user } = useMarketplace();
  const linkClass = "mh-focus hover:text-[var(--mh-ink)]";

  return (
    <footer className="border-t border-[var(--mh-border)] bg-[var(--mh-surface)] mt-12">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--mh-muted)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-[var(--mh-ink)]">集市坊 JISHIFANG</span>
          <span>独立创作者与线下市集</span>
        </div>
        <nav aria-label="页脚导航" className="flex flex-wrap items-center gap-4">
          <Link href="/" className={linkClass}>逛市集</Link>
          <Link href="/about" className={linkClass}>关于平台</Link>
          {(!user || user.role === "customer") && <Link href="/onboard" className={linkClass}>创作者入驻</Link>}
          {user?.role === "shop_admin" && <Link href="/merchant" className={linkClass}>商家工作台</Link>}
          {(user?.role === "shop_admin" || user?.role === "sales") && <Link href="/counter" className={linkClass}>现场开单</Link>}
          {user?.role === "platform_admin" && <Link href="/platform" className={linkClass}>平台治理</Link>}
        </nav>
      </div>
    </footer>
  );
}
