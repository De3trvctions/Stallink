import type { GoodImage, PriceTier, UserRole } from "./types";

export const FALLBACK_GALLERY = [
  "/images/prod-headphones.jpg",
  "/images/prod-keyboard.jpg",
  "/images/prod-kettle.jpg",
  "/images/prod-lamp.jpg",
  "/images/prod-pillow.jpg",
  "/images/prod-bag.jpg",
  "/images/prod-tea.jpg",
];

const CURRENCY_PREFIX: Record<string, string> = {
  MYR: "RM ",
  SGD: "S$ ",
  CNY: "¥ ",
};

export function formatMoney(currency: string, minor: number): string {
  const prefix = CURRENCY_PREFIX[currency] ?? (currency ? `${currency} ` : "¥ ");
  return `${prefix}${(minor / 100).toFixed(2)}`;
}

export function majorToMinor(amount: string | number): number | null {
  const text = String(amount).trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) return null;
  return minor;
}

export function deterministicFallbackImage(seed: string | number = 0): string {
  const text = String(seed);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return FALLBACK_GALLERY[Math.abs(hash) % FALLBACK_GALLERY.length];
}

export function resolveGoodImage(
  imageURL: string | null | undefined,
  images: GoodImage[] | undefined,
  seed: string | number = 0,
): string {
  if (imageURL && imageURL.trim()) return imageURL;
  const first = images?.[0]?.url;
  if (first && first.trim()) return first;
  return deterministicFallbackImage(seed);
}

export function validatePriceTiers(unitPriceMinor: number, tiers: PriceTier[]): string | null {
  if (!Number.isInteger(unitPriceMinor) || unitPriceMinor <= 0) {
    return "单价必须大于 0";
  }
  const seen = new Set<number>();
  for (const tier of tiers) {
    if (!Number.isInteger(tier.quantity) || tier.quantity < 2 || tier.quantity > 100000) {
      return "阶梯件数须为 2 至 100000 的整数";
    }
    if (seen.has(tier.quantity)) {
      return `阶梯件数 ${tier.quantity} 重复，请合并或删除`;
    }
    seen.add(tier.quantity);
    if (!Number.isInteger(tier.totalPriceMinor) || tier.totalPriceMinor <= 0) {
      return `买 ${tier.quantity} 件的总价必须大于 0`;
    }
    if (tier.totalPriceMinor >= unitPriceMinor * tier.quantity) {
      return `买 ${tier.quantity} 件的阶梯总价须严格低于按单价计算的金额`;
    }
  }
  return null;
}

export function eventStatusLabel(status?: string): string {
  const map: Record<string, string> = {
    live: "进行中",
    scheduled: "即将开始",
    ended: "已结束",
  };
  return (status && map[status]) || status || "排期中";
}

export function reviewStatusLabel(status?: string): string {
  const map: Record<string, string> = {
    pending: "待审核",
    approved: "已通过",
    rejected: "已拒绝",
  };
  return (status && map[status]) || status || "待审核";
}

export function orderStatusLabel(status?: string): string {
  const map: Record<string, string> = {
    pending: "待付款",
    paid: "已收款",
    fulfilled: "已交付",
    refund_required: "待退款处理",
    cancelled: "已取消",
    expired: "预留已过期",
  };
  return (status && map[status]) || status || "-";
}

export function roleLabel(role?: UserRole | string): string {
  const map: Record<string, string> = {
    platform_admin: "平台管理员",
    shop_admin: "店铺管理员",
    sales: "现场销售员",
    customer: "顾客",
  };
  return (role && map[role]) || role || "访客";
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
