import type {
  AuditEntry,
  Booth,
  BoothEvent,
  BundleOffer,
  DailyReport,
  OrderQuote,
  PayCode,
  PlatformAppearance,
  PlatformShop,
  PlatformShopGroup,
  PriceTier,
  PublicGood,
  SalesAccount,
  ShopGood,
  ShopSettings,
  StaffBundle,
  StaffEvent,
  StaffListing,
  StaffOrder,
  StorefrontTheme,
  User,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "请先登录账号",
  forbidden: "当前账号无权执行该操作",
  invalid_login_name: "账号或密码不正确",
  invalid_credentials: "账号或密码不正确",
  login_taken: "该登录名已被占用",
  slug_taken: "店铺链接标识已被使用",
  slug_readonly: "店铺链接标识不可修改",
  not_enough_stock: "库存不足，请核对可售数量",
  review_conflict: "审核状态已变更，请刷新列表后重试",
  report_not_generated: "该日期尚未生成日报",
  no_booth: "店铺不存在或暂未公开",
  invalid_cart: "购物车商品状态已更新，请重新核对",
  pricing_complexity_exceeded: "组合优惠规则过深，请适当拆分订单",
};

function translateError(code: string, fallbackStatus: number): string {
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code) return `${code}（HTTP ${fallbackStatus}）`;
  return `请求失败（HTTP ${fallbackStatus}）`;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const code = typeof obj.error === "string" ? obj.error : "";
    const msg = typeof obj.message === "string" ? obj.message : translateError(code, res.status);
    throw new ApiError(res.status, code || "request_failed", msg);
  }
  return data as T;
}

// Auth
export const fetchMe = () => apiRequest<User>("/api/auth/me");
export const login = (loginName: string, password: string) =>
  apiRequest<User>("/api/auth/login", { method: "POST", body: JSON.stringify({ loginName, password }) });
export const register = (payload: { loginName: string; password: string; displayName: string; contact: string }) =>
  apiRequest<User>("/api/auth/register", { method: "POST", body: JSON.stringify(payload) });
export const logout = () => apiRequest<{ ok?: boolean }>("/api/auth/logout", { method: "POST" });
export const updateMe = (payload: { displayName: string; contact: string }) =>
  apiRequest<User>("/api/me", { method: "PATCH", body: JSON.stringify(payload) });

// Public Storefront
export const fetchPublicLanding = () => apiRequest<Booth>("/api/public/landing");
export const fetchPublicCatalog = (q = "", sort = "") => {
  const sp = new URLSearchParams();
  if (q.trim()) sp.set("q", q.trim());
  if (sort && sort !== "default") sp.set("sort", sort);
  const qs = sp.toString();
  return apiRequest<{ goods: PublicGood[]; total: number }>(`/api/public/catalog${qs ? `?${qs}` : ""}`);
};
export const fetchPublicShop = (slug: string) =>
  apiRequest<Booth>(`/api/public/shops/${encodeURIComponent(slug)}`);
export const fetchPublicEvent = (slug: string, eventId: string) =>
  apiRequest<{ event: BoothEvent; goods: PublicGood[]; bundles: BundleOffer[] }>(
    `/api/public/shops/${encodeURIComponent(slug)}/events/${encodeURIComponent(eventId)}`,
  );

// Staff & Counter
export const fetchStaffEvents = () => apiRequest<StaffEvent[]>("/api/staff/events");
export const createStaffEvent = (payload: {
  name: string;
  startsOn: string;
  endsOn: string;
  city: string;
  venue: string;
  boothNumber: string;
  currency: string;
  status: string;
}) => apiRequest<StaffEvent>("/api/staff/events", { method: "POST", body: JSON.stringify(payload) });

export const updateStaffEvent = (
  eventId: string,
  payload: {
    name: string;
    startsOn: string;
    endsOn: string;
    city: string;
    venue: string;
    boothNumber: string;
    currency: string;
    status: string;
  },
) => apiRequest<StaffEvent>(`/api/staff/events/${encodeURIComponent(eventId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchStaffGoods = () => apiRequest<ShopGood[]>("/api/staff/goods");
export const fetchEventListings = (eventId: string) =>
  apiRequest<StaffListing[]>(`/api/staff/events/${encodeURIComponent(eventId)}/listings`);
export const fetchEventBundles = (eventId: string) =>
  apiRequest<StaffBundle[]>(`/api/staff/events/${encodeURIComponent(eventId)}/bundles`);

export const createStaffGood = (
  product: {
    name: string;
    description: string;
    totalStock: number;
    isListed: boolean;
    unitPriceMinor: number;
    priceTiers: PriceTier[];
    eventId?: string;
    event?: Record<string, string>;
  },
  imageFiles: File[] = [],
) => {
  const form = new FormData();
  form.set("product", JSON.stringify(product));
  imageFiles.forEach((f) => form.append("images", f));
  return apiRequest<ShopGood>("/api/staff/goods", { method: "POST", body: form });
};

export const updateStaffGood = (
  goodId: string,
  payload: {
    name: string;
    description: string;
    totalStock: number;
    listings: { listingId: string; unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean }[];
  },
) => apiRequest<ShopGood>(`/api/staff/goods/${encodeURIComponent(goodId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const addGoodListing = (
  goodId: string,
  payload: { eventId: string; unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean },
) => apiRequest<StaffListing>(`/api/staff/goods/${encodeURIComponent(goodId)}/listings`, { method: "POST", body: JSON.stringify(payload) });

export const updateListing = (
  listingId: string,
  payload: { unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean },
) => apiRequest<{ ok?: boolean }>(`/api/staff/listings/${encodeURIComponent(listingId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchStaffPayCodes = () => apiRequest<PayCode[]>("/api/staff/pay-codes");

export const createOrderQuote = (payload: {
  eventId: string;
  cartVersion: number;
  lines: ({ kind: "single"; listingId: string; qty: number } | { kind: "bundle"; bundleListingId: string; qty: number })[];
}) => apiRequest<OrderQuote>("/api/staff/order-quotes", { method: "POST", body: JSON.stringify(payload) });

export const createStaffOrder = (payload: {
  clientOrderId: string;
  quoteId: string;
  expectedTotalMinor: number;
  boothName: string;
}) =>
  apiRequest<StaffOrder>("/api/staff/orders", {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(payload),
  });

export const payStaffOrder = (orderId: string, payCodeId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/pay`, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ payCodeId }),
  });

export const fulfillStaffOrder = (orderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/fulfill`, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({}),
  });

export const cancelStaffOrder = (orderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({}),
  });

export const refundConfirmStaffOrder = (orderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/refund-confirm`, {
    method: "POST",
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({}),
  });

// Shop Admin
export const fetchAdminShop = () => apiRequest<ShopSettings>("/api/admin/shop");
export const updateAdminShop = (payload: {
  name: string;
  notice: string;
  isEnabled: boolean;
  contact: string;
  boothNumber: string;
  defaultCurrency?: string;
}) => apiRequest<ShopSettings>("/api/admin/shop", { method: "PATCH", body: JSON.stringify(payload) });

export const setFeaturedEvent = (eventId: string) =>
  apiRequest<{ ok?: boolean }>("/api/admin/shop/featured-event", { method: "PATCH", body: JSON.stringify({ eventId }) });

export const fetchAdminOrders = (params: { status?: string; search?: string; page?: number; limit?: number } = {}) => {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  if (params.search) sp.set("search", params.search);
  if (params.page) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return apiRequest<{ items: StaffOrder[]; page: number; hasMore: boolean }>(`/api/admin/orders${qs ? `?${qs}` : ""}`);
};

export const fetchAdminPayCodes = () => apiRequest<PayCode[]>("/api/admin/pay-codes");
export const createCashPayCode = (payload: { name: string; isDefault: boolean; currency?: string }) =>
  apiRequest<PayCode>("/api/admin/pay-codes/cash", { method: "POST", body: JSON.stringify(payload) });
export const createQrPayCode = (form: FormData) =>
  apiRequest<PayCode>("/api/admin/pay-codes", { method: "POST", body: form });
export const updatePayCode = (
  id: string,
  payload: { name: string; isEnabled: boolean; isDefault: boolean; currency?: string | null },
) => apiRequest<PayCode>(`/api/admin/pay-codes/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchSalesAccounts = () => apiRequest<SalesAccount[]>("/api/admin/sales");
export const createSalesAccount = (payload: { loginName: string; password: string }) =>
  apiRequest<SalesAccount>("/api/admin/sales", { method: "POST", body: JSON.stringify(payload) });
export const toggleSalesAccount = (id: string, enable: boolean) =>
  apiRequest<{ ok?: boolean }>(`/api/admin/sales/${encodeURIComponent(id)}/${enable ? "enable" : "disable"}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
export const resetSalesPassword = (id: string, password: string) =>
  apiRequest<{ ok?: boolean }>(`/api/admin/sales/${encodeURIComponent(id)}/password`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });

export const fetchReportToday = () => apiRequest<{ today: string; timezone: string }>("/api/admin/daily-reports/today");
export const fetchDailyReport = (date: string) =>
  apiRequest<DailyReport>(`/api/admin/daily-reports?date=${encodeURIComponent(date)}`);
export const generateDailyReport = (date: string) =>
  apiRequest<DailyReport>("/api/admin/daily-reports", { method: "POST", body: JSON.stringify({ date }) });
export const exportDailyReportCsvUrl = (date: string, currency = "") => {
  const sp = new URLSearchParams({ date });
  if (currency) sp.set("currency", currency);
  return `/api/admin/daily-reports/export?${sp.toString()}`;
};

export const fetchAdminAudit = (params: { page?: number; search?: string } = {}) => {
  const sp = new URLSearchParams();
  if (params.page) sp.set("page", String(params.page));
  if (params.search) sp.set("search", params.search);
  const qs = sp.toString();
  return apiRequest<{ items: AuditEntry[]; page: number; hasMore: boolean }>(`/api/admin/audit${qs ? `?${qs}` : ""}`);
};

// Platform Governance
export const fetchPlatformShops = () => apiRequest<PlatformShop[]>("/api/platform/shops");
export const createPlatformShop = (payload: {
  name: string;
  slug: string;
  notice: string;
  adminLogin: string;
  adminPassword: string;
}) => apiRequest<PlatformShop>("/api/platform/shops", { method: "POST", body: JSON.stringify(payload) });
export const togglePlatformShop = (shopId: string, isEnabled: boolean) =>
  apiRequest<PlatformShop>(`/api/platform/shops/${encodeURIComponent(shopId)}`, {
    method: "PATCH",
    body: JSON.stringify({ isEnabled }),
  });

export const fetchPlatformGoods = () => apiRequest<PlatformShopGroup[]>("/api/platform/goods");
export const reviewPlatformGood = (
  goodId: string,
  payload: { status: "approved" | "rejected"; note: string; expectedRevision: number },
) => apiRequest<{ ok?: boolean }>(`/api/platform/goods/${encodeURIComponent(goodId)}/review`, { method: "PATCH", body: JSON.stringify(payload) });

export const reviewPlatformBundle = (
  bundleId: string,
  payload: { status: "approved" | "rejected"; note: string; expectedRevision: number },
) => apiRequest<{ ok?: boolean }>(`/api/platform/bundles/${encodeURIComponent(bundleId)}/review`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchAutoApprove = () => apiRequest<{ enabled: boolean }>("/api/platform/review/auto-approve");
export const setAutoApprove = (enabled: boolean) =>
  apiRequest<{ enabled: boolean }>("/api/platform/review/auto-approve", { method: "PATCH", body: JSON.stringify({ enabled }) });

export const fetchPlatformAppearance = () => apiRequest<PlatformAppearance>("/api/platform/appearance");
export const updatePlatformAppearance = (theme: StorefrontTheme) =>
  apiRequest<PlatformAppearance>("/api/platform/appearance", { method: "PUT", body: JSON.stringify({ theme }) });
