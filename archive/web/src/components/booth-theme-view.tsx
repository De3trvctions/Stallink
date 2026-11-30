"use client";

import { BoothView } from "@/components/booth-view";
import { RisoBoothStorefront } from "@/components/riso-storefront";
import { useStorefrontTheme } from "@/components/storefront-theme-context";
import type { Booth } from "@/lib/api";

export function BoothThemeView({ booth }: { booth: Booth }) {
  const theme = useStorefrontTheme();
  if (theme === "riso") {
    return <RisoBoothStorefront booth={booth} />;
  }
  return <BoothView booth={booth} />;
}
