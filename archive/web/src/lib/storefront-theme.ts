export const appearancePath = "/api/platform/appearance";

export type StorefrontTheme = "classic" | "exhibition" | "shop" | "riso";

export function isStorefrontTheme(value: unknown): value is StorefrontTheme {
  return value === "classic" || value === "exhibition" || value === "shop" || value === "riso";
}
