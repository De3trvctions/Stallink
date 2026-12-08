"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import * as api from "@/lib/api";
import type { User } from "@/lib/types";

interface MarketplaceContextValue {
  user: User | null;
  loadingUser: boolean;
  backendOnline: boolean;
  refreshUser: () => Promise<void>;
  handleLogout: () => Promise<void>;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  toast: string | null;
  showToast: (msg: string) => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [backendOnline, setBackendOnline] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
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
      setBackendOnline(true);
    } catch (err) {
      setUser(null);
      if (err instanceof api.ApiError && err.status === 401) {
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

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setUser(null);
    showToast("已退出登录");
  }, [showToast]);

  return (
    <MarketplaceContext.Provider
      value={{
        user,
        loadingUser,
        backendOnline,
        refreshUser,
        handleLogout,
        searchQuery,
        setSearchQuery,
        toast,
        showToast,
      }}
    >
      {children}
      {toast && (
        <div
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
          role="status"
          aria-live="polite"
        >
          <div className="px-4 py-2.5 rounded-full bg-[#0F1419] text-[#FFFFFF] text-sm font-medium shadow-lg flex items-center gap-2 max-w-[calc(100vw-2rem)]">
            <svg className="w-4 h-4 text-[#2DD4BF] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="truncate">{toast}</span>
          </div>
        </div>
      )}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error("useMarketplace must be used inside MarketplaceProvider");
  }
  return ctx;
}
