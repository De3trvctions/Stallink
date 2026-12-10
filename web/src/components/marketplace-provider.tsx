"use client";

import React, { createContext, Suspense, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import * as api from "@/lib/api";
import { isStorefrontTheme, STOREFRONT_THEME_LABELS } from "@/lib/format";
import type { StorefrontTheme, User } from "@/lib/types";

interface ProfileDraft {
  userId: string;
  displayName: string;
  contact: string;
}

interface MarketplaceContextValue {
  user: User | null;
  loadingUser: boolean;
  backendOnline: boolean;
  refreshUser: () => Promise<void>;
  handleLogout: () => Promise<void>;
  storefrontTheme: StorefrontTheme | null;
  themeStatus: "loading" | "ready" | "error";
  themePreview: boolean;
  profileDraft: ProfileDraft | null;
  setProfileDraft: React.Dispatch<React.SetStateAction<ProfileDraft | null>>;
  toast: string | null;
  showToast: (msg: string) => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

function ThemePreview({ onChange }: { onChange: (theme: StorefrontTheme | null) => void }) {
  const requested = useSearchParams().get("previewTheme");

  useEffect(() => {
    onChange(isStorefrontTheme(requested) ? requested : null);
    return () => onChange(null);
  }, [requested, onChange]);

  return null;
}

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStorefront = pathname === "/" || pathname === "/about" || pathname.startsWith("/shop/");
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [backendOnline, setBackendOnline] = useState(true);
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);
  const [appearance, setAppearance] = useState<{
    pathname: string;
    theme: StorefrontTheme;
    status: "ready" | "error";
  }>({ pathname: "", theme: "classic", status: "ready" });
  const [previewTheme, setPreviewTheme] = useState<StorefrontTheme | null>(null);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft | null>(null);
  const logoutInProgress = useRef(false);
  const canPreview = isStorefront && user?.role === "platform_admin";
  const themePreview = canPreview && previewTheme !== null;

  useEffect(() => {
    if (!isStorefront) return;
    let active = true;

    void api.fetchPlatformAppearance().then(({ theme }) => {
      if (!isStorefrontTheme(theme)) throw new Error("Invalid storefront theme");
      if (active) setAppearance({ pathname, theme, status: "ready" });
    }).catch(() => {
      if (active) setAppearance((current) => ({ ...current, pathname, status: "error" }));
    });

    return () => {
      active = false;
    };
  }, [isStorefront, pathname]);

  const showToast = useCallback((msg: string) => {
    setToast({ message: msg });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshUser = useCallback(async () => {
    setLoadingUser(true);
    try {
      const u = await api.fetchMe();
      setUser(u);
      setProfileDraft((current) => current?.userId === u.id ? current : null);
      setBackendOnline(true);
    } catch (err) {
      setUser(null);
      if (err instanceof api.ApiError && err.status === 401) {
        setProfileDraft(null);
        setBackendOnline(true);
      } else {
        setBackendOnline(false);
      }
    } finally {
      setLoadingUser(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const u = await api.fetchMe();
        if (!active) return;
        setUser(u);
        setBackendOnline(true);
      } catch (err) {
        if (!active) return;
        setUser(null);
        if (err instanceof api.ApiError && err.status === 401) {
          setBackendOnline(true);
        } else {
          setBackendOnline(false);
        }
      } finally {
        if (active) setLoadingUser(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (pathname !== "/me" || !profileDraft) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (logoutInProgress.current) return;
      event.preventDefault();
      event.returnValue = false;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [pathname, profileDraft]);

  const handleLogout = useCallback(async () => {
    if (logoutInProgress.current) return;
    if (profileDraft && !window.confirm("个人资料有未保存的修改。退出登录并放弃这些修改？")) return;
    logoutInProgress.current = true;
    try {
      await api.logout();
    } catch {
      logoutInProgress.current = false;
      setToast({ message: "退出失败，请稍后重试", error: true });
      return;
    }

    const currentPath = window.location.pathname;
    const isStaffWorkspace = ["/merchant", "/counter", "/platform"].includes(currentPath);
    const isStaffProfile = currentPath === "/me" && user && user.role !== "customer";
    const nextPage = isStaffWorkspace || isStaffProfile || currentPath === "/login" ? "/login" : "/";
    window.location.replace(nextPage);
  }, [profileDraft, user]);

  return (
    <MarketplaceContext.Provider
      value={{
        user,
        loadingUser,
        backendOnline,
        refreshUser,
        handleLogout,
        storefrontTheme: isStorefront ? ((canPreview && previewTheme) || appearance.theme) : null,
        themeStatus: appearance.pathname === pathname ? appearance.status : "loading",
        themePreview,
        profileDraft,
        setProfileDraft,
        toast: toast?.message ?? null,
        showToast,
      }}
    >
      {canPreview && (
        <Suspense>
          <ThemePreview onChange={setPreviewTheme} />
        </Suspense>
      )}
      {children}
      {toast && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
          role={toast.error ? "alert" : "status"}
        >
          <div className="px-4 py-2.5 rounded-[var(--mh-radius-inner)] bg-[var(--mh-ink)] text-[#ffffff] text-sm font-medium border border-[var(--mh-border-strong)] flex items-center gap-2 max-w-[calc(100vw-2rem)]">
            {!toast.error && (
              <svg className="w-4 h-4 text-[var(--mh-trust-solid)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <span className="truncate">{toast.message}</span>
          </div>
        </div>
      )}
    </MarketplaceContext.Provider>
  );
}

export function MarketplaceShell({ children }: { children: React.ReactNode }) {
  const { storefrontTheme, themePreview } = useMarketplace();

  return (
    <div id="storefront-shell" className="mh-shell flex flex-col" data-storefront-theme={storefrontTheme ?? undefined}>
      {themePreview && storefrontTheme && (
        <p className="border-b border-[var(--mh-border)] bg-[var(--mh-accent-tint)] px-4 py-2 text-center text-xs font-semibold text-[var(--mh-ink)]">
          主题预览：{STOREFRONT_THEME_LABELS[storefrontTheme]}
        </p>
      )}
      {children}
    </div>
  );
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error("useMarketplace must be used inside MarketplaceProvider");
  }
  return ctx;
}
