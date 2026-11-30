"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { StorefrontTheme } from "@/lib/storefront-theme";

const StorefrontThemeContext = createContext<StorefrontTheme>("classic");

export function StorefrontThemeProvider({ theme, children }: { theme: StorefrontTheme; children: ReactNode }) {
  return <StorefrontThemeContext.Provider value={theme}>{children}</StorefrontThemeContext.Provider>;
}

export function useStorefrontTheme(): StorefrontTheme {
  return useContext(StorefrontThemeContext);
}
