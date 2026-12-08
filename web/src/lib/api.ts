import type {
  AuditEntry,
  Booth,
  BoothEvent,
  BundleComponentInput,
  BundleOffer,
  CreateBundleResult,
  CreateCashPayCodeResult,
  CreateGoodResult,
  CreatePlatformShopResult,
  CreateQrPayCodeResult,
  DailyReport,
  IdResult,
  OkResult,
  OrderQuote,
  PayCode,
  PlatformAppearance,
  PlatformShop,
  PlatformShopGroup,
  PriceTier,
  PublicGood,
  SalesAccount,
  SetFeaturedEventResult,
  ShopGood,
  ShopSettings,
  StaffBundle,
  StaffEvent,
  StaffListing,
  StaffOrder,
  StorefrontTheme,
  UploadedGoodImagesResult,
  User,
} from "./types";

export function apiOrigin(): string {
  return (process.env.API_ORIGIN || "http://127.0.0.1:8080").replace(/\/+$/, "");
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export class NetworkError extends Error {
  constructor(message = "无法连接服务，请检查网络或确认服务已启动") {
    super(message);
    this.name = "NetworkError";
  }
}

export const ERROR_MESSAGES: Record<string, string> = {
  // Auth & Profile
  unauthorized: "请先登录账号",
  forbidden: "当前账号无权执行该操作",
  login_failed: "账号或密码不正确，或账号已被停用",
  invalid_credentials: "账号或密码不正确，或账号已被停用",
  login_taken: "该登录名已被占用",
  invalid_login_name: "登录名需 3–32 个字符，且不能包含空格",
  invalid_profile: "账号、密码（8–72 位）或个人资料格式有误，请检查后重试",

  // Shop & Event
  no_booth: "店铺不存在或暂未公开",
  invalid_shop: "店铺资料填写有误（名称 1–80 字、摊位号首尾不能有空格）",
  slug_taken: "店铺链接标识已被使用",
  slug_readonly: "店铺链接标识由平台分配，不可修改",
  invalid_event: "活动名称、日期、币种或状态有误，请检查后重试",
  event_required: "请选择或新建活动场次",
  event_currency_required: "请先在店铺资料中设置默认币种，或为活动选择币种",
  event_not_open: "当前活动场次暂未开放开单",
  event_not_found: "未找到指定的活动场次",

  // Catalog, Tiers, Bundles & Images
  invalid_good: "商品名称（1–120 字）、简介或库存数量有误",
  invalid_listing: "上架价格或活动信息有误",
  invalid_price_tiers: "阶梯优惠须满足件数大于 1 且总价严格低于按单价计算的金额",
  stock_exceeded: "总库存不能低于当前已预占的待付款数量",
  not_enough_stock: "库存不足，请核对可售数量",
  not_listed: "商品已下架或尚未通过审核，暂不可售",
  invalid_bundle: "组合套餐至少包含 2 种商品、售价大于 0，且不可额外设置阶梯价",
  bundle_components_not_eligible: "套餐内所有商品均须审核通过且保持上架状态，才可放行套餐",
  image_limit: "图片数量或单张大小超出限制（每件商品最多 8 张）",
  invalid_image: "图片格式或大小不符合要求，请上传 JPG/PNG/WebP 图片",
  pay_code_image_limit: "收款码图片压缩后仍超出大小限制，请更换图片",
  image_storage_failed: "图片存储服务暂不可用，请稍后重试",

  // Pay Codes, Quotes & Order Commands
  invalid_name: "名称格式或长度有误，请检查后重试",
  invalid_pay_code_name: "收款方式名称需为 1–40 个字符",
  invalid_pay_code_currency: "收款码币种仅支持 MYR、SGD 或 CNY",
  pay_code_required: "请先选择或配置可用的收款方式",
  pay_code_currency_mismatch: "所选收款码币种与当前订单币种不一致，请更换收款方式",
  reservations_disabled: "当前系统未开启库存预留功能",
  reservation_expired: "订单库存预留已过期，请重新开单",
  quote_expired: "实时报价已过期，请重新计算价格",
  quote_stale: "店铺商品或价格刚发生变更，请刷新报价后重试",
  quote_invalid: "当前报价已失效或已被使用，请重新计价",
  invalid_cart: "购物车商品状态或数量有误，请核对后再试",
  pricing_complexity_exceeded: "组合优惠规则过深，请适当拆分订单",
  invalid_order: "订单请求参数有误",
  invalid_client_order_id: "客户端订单流水号格式无效",
  idempotency_key_required: "缺少幂等请求标识，请刷新后重试",
  invalid_idempotency_key: "幂等请求标识格式无效",
  idempotency_conflict: "重复的幂等标识被用于不同操作，请刷新确认当前订单状态",
  checkout_conflict: "该笔结账流水号已绑定其他订单，请重新开单",
  command_in_progress: "上一笔订单操作仍在处理中，请稍候再试",
  command_payload_unresolved: "上一笔操作仍待确认，请重试或清空待处理状态",
  command_storage_unavailable: "浏览器本地存储暂不可用，请重试或检查浏览器设置",
  invalid_status: "当前订单状态不支持此操作，请刷新订单状态",

  // Platform, Reports & Common
  invalid_review: "拒绝审核必须填写不超过 500 字的原因",
  review_conflict: "审核状态已变更，请刷新列表后重试",
  invalid_theme: "不支持的主题风格",
  review_switch_unavailable: "自动审核开关服务（Redis）暂不可用",
  invalid_date: "所选日期无效或超出当前营业日",
  invalid_currency: "不支持的导出币种",
  report_not_generated: "该日期尚未生成日报",
  invalid_pagination: "分页或搜索参数无效",
  invalid_id: "无效的数据编号",
  invalid_json: "请求数据格式有误，请刷新后重试",
  conflict: "数据已被更新或存在重复记录，请刷新后重试",
  not_found: "未找到目标数据",
  internal: "服务器处理失败，请稍后重试",
  backend_unavailable: "无法连接后端服务（:8080），请确认后端已启动",
};

export function translateError(code: string, fallbackStatus: number): string {
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (code) return `${code}（HTTP ${fallbackStatus}）`;
  return `请求失败（HTTP ${fallbackStatus}）`;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new NetworkError();
  }

  if (res.status === 204 || res.status === 304) {
    return {} as T;
  }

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
export const fetchPublicListing = (slug: string, listingId: string) =>
  apiRequest<PublicGood>(
    `/api/public/shops/${encodeURIComponent(slug)}/listings/${encodeURIComponent(listingId)}`,
  );
export const fetchPublicBundle = (slug: string, bundleListingId: string) =>
  apiRequest<BundleOffer>(
    `/api/public/shops/${encodeURIComponent(slug)}/bundles/${encodeURIComponent(bundleListingId)}`,
  );

// Staff Events & Catalog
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
}) => apiRequest<IdResult>("/api/staff/events", { method: "POST", body: JSON.stringify(payload) });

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
) => apiRequest<OkResult>(`/api/staff/events/${encodeURIComponent(eventId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchStaffGoods = () => apiRequest<ShopGood[]>("/api/staff/goods");
export const fetchEventListings = (eventId: string) =>
  apiRequest<StaffListing[]>(`/api/staff/events/${encodeURIComponent(eventId)}/listings`);
export const fetchEventBundles = (eventId: string) =>
  apiRequest<StaffBundle[]>(`/api/staff/events/${encodeURIComponent(eventId)}/bundles`);
export const fetchStaffBundles = fetchEventBundles;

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
  return apiRequest<CreateGoodResult>("/api/staff/goods", { method: "POST", body: form });
};

export const updateStaffGood = (
  goodId: string,
  payload: {
    name: string;
    description: string;
    totalStock: number;
    listings?: { listingId: string; unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean }[];
  },
) => apiRequest<OkResult>(`/api/staff/goods/${encodeURIComponent(goodId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const uploadGoodImages = (goodId: string, imageFiles: File[]) => {
  const form = new FormData();
  imageFiles.forEach((f) => form.append("images", f));
  return apiRequest<UploadedGoodImagesResult>(`/api/staff/goods/${encodeURIComponent(goodId)}/images`, {
    method: "POST",
    body: form,
  });
};

export const deleteGoodImage = (goodId: string, imageId: string) =>
  apiRequest<OkResult>(`/api/staff/goods/${encodeURIComponent(goodId)}/images/${encodeURIComponent(imageId)}`, {
    method: "DELETE",
  });

export const reorderGoodImages = (goodId: string, imageIds: string[]) =>
  apiRequest<OkResult>(`/api/staff/goods/${encodeURIComponent(goodId)}/images`, {
    method: "PATCH",
    body: JSON.stringify({ imageIds }),
  });

export const addGoodListing = (
  goodId: string,
  payload: { eventId: string; unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean },
) => apiRequest<IdResult>(`/api/staff/goods/${encodeURIComponent(goodId)}/listings`, { method: "POST", body: JSON.stringify(payload) });

export const updateListing = (
  listingId: string,
  payload: { unitPriceMinor: number; priceTiers: PriceTier[]; isListed: boolean },
) => apiRequest<OkResult>(`/api/staff/listings/${encodeURIComponent(listingId)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const createStaffBundle = (
  bundle: {
    name: string;
    description: string;
    eventId?: string;
    event?: Record<string, string>;
    components: BundleComponentInput[];
    unitPriceMinor: number;
    priceTiers: PriceTier[];
    isListed: boolean;
  },
  bundleImages: File[] = [],
  componentImages: Record<string, File[]> = {},
) => {
  const hasComponentFiles = Object.values(componentImages).some((list) => list.length > 0);
  if (bundleImages.length > 0 || hasComponentFiles) {
    const form = new FormData();
    form.set("bundle", JSON.stringify(bundle));
    bundleImages.forEach((f) => form.append("bundleImages", f));
    for (const [draftKey, files] of Object.entries(componentImages)) {
      files.forEach((f) => form.append(`componentImages.${draftKey}`, f));
    }
    return apiRequest<CreateBundleResult>("/api/staff/bundles", { method: "POST", body: form });
  }
  return apiRequest<CreateBundleResult>("/api/staff/bundles", {
    method: "POST",
    body: JSON.stringify(bundle),
  });
};

export const updateStaffBundle = (
  bundleId: string,
  bundle: {
    name: string;
    description: string;
    eventId: string;
    components: BundleComponentInput[];
    unitPriceMinor: number;
    priceTiers: PriceTier[];
    isListed: boolean;
    expectedRevision: number;
    replaceImages: boolean;
  },
  bundleImages: File[] = [],
  componentImages: Record<string, File[]> = {},
) => {
  const hasComponentFiles = Object.values(componentImages).some((list) => list.length > 0);
  if (bundleImages.length > 0 || hasComponentFiles) {
    const form = new FormData();
    form.set("bundle", JSON.stringify(bundle));
    bundleImages.forEach((f) => form.append("bundleImages", f));
    for (const [draftKey, files] of Object.entries(componentImages)) {
      files.forEach((f) => form.append(`componentImages.${draftKey}`, f));
    }
    return apiRequest<OkResult>(`/api/staff/bundles/${encodeURIComponent(bundleId)}`, {
      method: "PATCH",
      body: form,
    });
  }
  return apiRequest<OkResult>(`/api/staff/bundles/${encodeURIComponent(bundleId)}`, {
    method: "PATCH",
    body: JSON.stringify(bundle),
  });
};

// Staff Pay Codes & POS Orders
export const fetchStaffPayCodes = () => apiRequest<PayCode[]>("/api/staff/pay-codes");

export const createOrderQuote = (payload: {
  eventId: string;
  cartVersion: number;
  lines: ({ kind: "single"; listingId: string; qty: number } | { kind: "bundle"; bundleListingId: string; qty: number })[];
}) => apiRequest<OrderQuote>("/api/staff/order-quotes", { method: "POST", body: JSON.stringify(payload) });

export const fetchStaffOrders = (
  params: { page?: number; limit?: number; q?: string; search?: string; eventId?: string; status?: string } = {},
) => {
  const sp = new URLSearchParams();
  if (params.page) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  const qVal = (params.q ?? params.search ?? "").trim();
  if (qVal) sp.set("q", qVal);
  if (params.eventId) sp.set("eventId", params.eventId);
  if (params.status) sp.set("status", params.status);
  const qs = sp.toString();
  return apiRequest<{ items: StaffOrder[]; page: number; hasMore: boolean }>(`/api/staff/orders${qs ? `?${qs}` : ""}`);
};

export const fetchStaffOrder = (orderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}`);

export const fetchStaffCheckout = (clientOrderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/checkouts/${encodeURIComponent(clientOrderId)}`);

export const createStaffOrder = (
  payload: {
    clientOrderId: string;
    quoteId: string;
    expectedTotalMinor: number;
    boothName: string;
  },
  idempotencyKey?: string,
) =>
  apiRequest<StaffOrder>("/api/staff/orders", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify(payload),
  });

export const payStaffOrder = (orderId: string, payCodeId: string, idempotencyKey?: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/pay`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify({ payCodeId }),
  });

export const reserveStaffOrder = (orderId: string, idempotencyKey?: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/reserve`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify({}),
  });

export const unpaidStaffOrder = (orderId: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/unpaid`, {
    method: "POST",
  });

export const fulfillStaffOrder = (orderId: string, idempotencyKey?: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/fulfill`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify({}),
  });

export const cancelStaffOrder = (orderId: string, idempotencyKey?: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify({}),
  });

export const refundConfirmStaffOrder = (orderId: string, idempotencyKey?: string) =>
  apiRequest<StaffOrder>(`/api/staff/orders/${encodeURIComponent(orderId)}/refund-confirm`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
    body: JSON.stringify({}),
  });

// Shop Admin
export const fetchAdminShop = () => apiRequest<ShopSettings>("/api/admin/shop");
export const updateAdminShop = (payload: {
  name: string;
  notice: string;
  slug?: string;
  isEnabled: boolean;
  contact: string;
  boothNumber: string;
  defaultCurrency?: string;
}) => apiRequest<ShopSettings>("/api/admin/shop", { method: "PATCH", body: JSON.stringify(payload) });

export const setFeaturedEvent = (eventId: string) =>
  apiRequest<SetFeaturedEventResult>("/api/admin/shop/featured-event", {
    method: "PATCH",
    body: JSON.stringify({ eventId }),
  });

export const fetchAdminOrders = (
  params: { status?: string; q?: string; search?: string; date?: string; page?: number; limit?: number } = {},
) => {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  const qVal = (params.q ?? params.search ?? "").trim();
  if (qVal) sp.set("q", qVal);
  if (params.date) sp.set("date", params.date);
  if (params.page) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  const qs = sp.toString();
  return apiRequest<{ items: StaffOrder[]; page: number; hasMore: boolean }>(`/api/admin/orders${qs ? `?${qs}` : ""}`);
};

export const fetchAdminPayCodes = () => apiRequest<PayCode[]>("/api/admin/pay-codes");
export const createCashPayCode = (payload: { name: string; isDefault: boolean; currency?: string }) =>
  apiRequest<CreateCashPayCodeResult>("/api/admin/pay-codes/cash", { method: "POST", body: JSON.stringify(payload) });
export const createQrPayCode = (form: FormData) =>
  apiRequest<CreateQrPayCodeResult>("/api/admin/pay-codes", { method: "POST", body: form });
export const updatePayCode = (
  id: string,
  payload: { name: string; isEnabled: boolean; isDefault: boolean; currency?: string | null },
) => apiRequest<OkResult>(`/api/admin/pay-codes/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchSalesAccounts = () => apiRequest<SalesAccount[]>("/api/admin/sales");
export const createSalesAccount = (payload: { loginName: string; password: string }) =>
  apiRequest<IdResult>("/api/admin/sales", { method: "POST", body: JSON.stringify(payload) });
export const toggleSalesAccount = (id: string, enable: boolean) =>
  apiRequest<OkResult>(`/api/admin/sales/${encodeURIComponent(id)}/${enable ? "enable" : "disable"}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
export const resetSalesPassword = (id: string, password: string) =>
  apiRequest<OkResult>(`/api/admin/sales/${encodeURIComponent(id)}/password`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });

export const fetchReportToday = () => apiRequest<{ today: string; timezone: string }>("/api/admin/daily-reports/today");
export const fetchDailyReport = (date: string) =>
  apiRequest<DailyReport>(`/api/admin/daily-reports?date=${encodeURIComponent(date)}`);
export const fetchAdminDailyReport = fetchDailyReport;
export const generateDailyReport = (date: string) =>
  apiRequest<DailyReport>("/api/admin/daily-reports", { method: "POST", body: JSON.stringify({ date }) });
export const exportDailyReportCsvUrl = (date: string, currency = "") => {
  const sp = new URLSearchParams({ date });
  if (currency) sp.set("currency", currency);
  return `/api/admin/daily-reports/export?${sp.toString()}`;
};
export const dailyReportExportUrl = exportDailyReportCsvUrl;

export const fetchAdminAudit = (params: { page?: number; limit?: number; q?: string; search?: string } = {}) => {
  const sp = new URLSearchParams();
  if (params.page) sp.set("page", String(params.page));
  if (params.limit) sp.set("limit", String(params.limit));
  const qVal = (params.q ?? params.search ?? "").trim();
  if (qVal) sp.set("q", qVal);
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
}) => apiRequest<CreatePlatformShopResult>("/api/platform/shops", { method: "POST", body: JSON.stringify(payload) });
export const togglePlatformShop = (shopId: string, isEnabled: boolean) =>
  apiRequest<OkResult>(`/api/platform/shops/${encodeURIComponent(shopId)}`, {
    method: "PATCH",
    body: JSON.stringify({ isEnabled }),
  });

export const fetchPlatformGoods = () => apiRequest<PlatformShopGroup[]>("/api/platform/goods");
export const reviewPlatformGood = (
  goodId: string,
  payload: { status: "approved" | "rejected"; note: string; expectedRevision: number },
) => apiRequest<OkResult>(`/api/platform/goods/${encodeURIComponent(goodId)}/review`, { method: "PATCH", body: JSON.stringify(payload) });

export const reviewPlatformBundle = (
  bundleId: string,
  payload: { status: "approved" | "rejected"; note: string; expectedRevision: number },
) => apiRequest<OkResult>(`/api/platform/bundles/${encodeURIComponent(bundleId)}/review`, { method: "PATCH", body: JSON.stringify(payload) });

export const fetchAutoApprove = () => apiRequest<{ enabled: boolean }>("/api/platform/review/auto-approve");
export const setAutoApprove = (enabled: boolean) =>
  apiRequest<{ enabled: boolean }>("/api/platform/review/auto-approve", { method: "PATCH", body: JSON.stringify({ enabled }) });

export const fetchPlatformAppearance = () => apiRequest<PlatformAppearance>("/api/platform/appearance");
export const updatePlatformAppearance = (theme: StorefrontTheme) =>
  apiRequest<PlatformAppearance>("/api/platform/appearance", { method: "PUT", body: JSON.stringify({ theme }) });
