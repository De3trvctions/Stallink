"use client";

import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MerchantDailyReport, type DailyReportState } from "@/components/merchant-daily-report";
import { SafeImg } from "@/components/safe-img";
import { useMarketplace } from "@/components/marketplace-provider";
import { useModalFocus } from "@/components/use-modal-focus";
import * as api from "@/lib/api";
import {
  eventStatusLabel,
  formatDateTime,
  formatMoney,
  majorToMinor,
  orderStatusLabel,
  resolveGoodImage,
  reviewStatusLabel,
  validatePriceTiers,
} from "@/lib/format";
import type {
  AuditEntry,
  DailyReport,
  PayCode,
  PriceTier,
  SalesAccount,
  ShopGood,
  ShopSettings,
  StaffBundle,
  StaffEvent,
  StaffOrder,
} from "@/lib/types";

const MERCHANT_SECTIONS = [
  { id: "events", label: "活动场次" },
  { id: "goods", label: "商品与库存" },
  { id: "bundles", label: "组合套餐" },
  { id: "orders", label: "订单记录" },
  { id: "reports", label: "销售日报与导出" },
  { id: "paycodes", label: "收款方式" },
  { id: "sales", label: "销售账号" },
  { id: "settings", label: "店铺资料与操作留痕" },
] as const;

type TabId = (typeof MERCHANT_SECTIONS)[number]["id"];

type TierDraftRow = {
  quantity: string;
  price: string;
};

type GoodListingEditState = {
  listingId: string;
  eventName: string;
  currency: string;
  price: string;
  isListed: boolean;
  tiers: TierDraftRow[];
};

type BundleComponentDraft = {
  goodId: string;
  quantity: string;
};

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BUNDLE_COMPONENT_QUANTITY = 100;
const MAX_BUNDLE_COVER_BYTES = 6 * 1024 * 1024;

function MerchantField({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactElement<{ id?: string }>;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`grid min-w-0 gap-1 text-xs text-[var(--mh-muted)] ${className}`}>
      <label htmlFor={id}>{label}</label>
      {React.cloneElement(children, { id })}
    </div>
  );
}

function bundleGoodsForEvent(goods: ShopGood[], eventId: string) {
  return goods.filter((good) =>
    good.listings.some((listing) => listing.eventId === eventId && listing.isListed),
  );
}

function bundleComponentIssue(
  name: string,
  quantity: number,
  remaining?: number,
  reviewStatus?: string,
  isListed?: boolean,
) {
  if (isListed === false) return `「${name}」未在本场上架`;
  if (reviewStatus && reviewStatus !== "approved") return `「${name}」${reviewStatusLabel(reviewStatus)}`;
  if (remaining !== undefined && remaining < quantity) {
    return `「${name}」可用库存 ${remaining} 件，每套需要 ${quantity} 件`;
  }
  return "";
}

function minorToInputString(minor: number): string {
  return (minor / 100).toFixed(2);
}

function tiersToDraftRows(tiers: PriceTier[] | undefined): TierDraftRow[] {
  return (tiers ?? []).map((t) => ({
    quantity: String(t.quantity),
    price: minorToInputString(t.totalPriceMinor),
  }));
}

function parseTierDraftRows(
  unitPriceMinor: number,
  rows: TierDraftRow[],
): { tiers: PriceTier[]; error: string | null } {
  const parsed: PriceTier[] = [];
  for (const row of rows) {
    const qText = row.quantity.trim();
    const pText = row.price.trim();
    if (!qText && !pText) continue;
    const qty = Number(qText);
    const minor = majorToMinor(pText);
    if (!Number.isInteger(qty) || minor == null) {
      return { tiers: [], error: "阶梯优惠件数须为整数，总价须为最多两位小数的金额" };
    }
    parsed.push({ quantity: qty, totalPriceMinor: minor });
  }
  const err = validatePriceTiers(unitPriceMinor, parsed);
  return { tiers: parsed, error: err };
}

function validateImageFiles(files: File[], maxCount: number): { valid: File[]; error: string | null } {
  if (files.length > maxCount) {
    return { valid: [], error: `最多只能选择 ${maxCount} 张图片` };
  }
  for (const f of files) {
    if (f.type && !ALLOWED_IMAGE_TYPES.has(f.type)) {
      return { valid: [], error: `文件「${f.name}」格式不支持，请上传 JPG/PNG/WebP 图片` };
    }
    if (f.size > 10 * 1024 * 1024) {
      return { valid: [], error: `文件「${f.name}」超过 10MB 限制` };
    }
  }
  return { valid: files, error: null };
}

export default function MerchantConsolePage() {
  return (
    <Suspense fallback={<MerchantLoading />}>
      <MerchantConsole />
    </Suspense>
  );
}

function MerchantLoading() {
  return (
    <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">
      正在加载商家工作台...
    </div>
  );
}

function MerchantConsole() {
  const { user, loadingUser, showToast } = useMarketplace();
  const requestedTab = useSearchParams().get("tab");
  const tab = MERCHANT_SECTIONS.find(({ id }) => id === requestedTab)?.id ?? "events";
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");

  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [events, setEvents] = useState<StaffEvent[]>([]);
  const [goods, setGoods] = useState<ShopGood[]>([]);
  const [payCodes, setPayCodes] = useState<PayCode[]>([]);
  const [sales, setSales] = useState<SalesAccount[]>([]);

  // Orders (decoupled from loadAll)
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [orderStatus, setOrderStatus] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [debouncedOrderSearch, setDebouncedOrderSearch] = useState("");
  const [orderPage, setOrderPage] = useState(1);
  const [orderHasMore, setOrderHasMore] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderToCancel, setOrderToCancel] = useState<StaffOrder | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState("");
  const cancelOrderModal = useModalFocus<HTMLDivElement>(
    tab === "orders" && Boolean(orderToCancel),
    () => setOrderToCancel(null),
  );

  // Audit (decoupled from loadAll)
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);

  // Reports
  const [reportToday, setReportToday] = useState("");
  const [reportTimezone, setReportTimezone] = useState("");
  const [selectedReportDate, setSelectedReportDate] = useState<string | null>(null);
  const reportDate = selectedReportDate ?? reportToday;
  const [reportState, setReportState] = useState<DailyReportState | null>(null);
  const currentReport = reportState?.date === reportDate ? reportState : null;
  const latestReportRequest = useRef(0);
  const reportGenerations = useRef(new Map<string, Promise<DailyReport>>());

  // Events form
  const [eventForm, setEventForm] = useState({
    name: "",
    startsOn: "",
    endsOn: "",
    city: "",
    venue: "",
    boothNumber: "",
    currency: "MYR",
    status: "scheduled",
  });
  const [editingEventId, setEditingEventId] = useState("");

  // Goods create form & filter
  const [goodEventFilter, setGoodEventFilter] = useState("");
  const [goodForm, setGoodForm] = useState({
    eventId: "",
    name: "",
    description: "",
    price: "25.00",
    totalStock: "50",
  });
  const [goodTiers, setGoodTiers] = useState<TierDraftRow[]>([]);
  const [goodFiles, setGoodFiles] = useState<File[]>([]);

  // Good editor modal
  const [editingGood, setEditingGood] = useState<ShopGood | null>(null);
  const goodEditorModal = useModalFocus<HTMLDivElement>(
    tab === "goods" && Boolean(editingGood),
    () => setEditingGood(null),
  );
  const [editGoodName, setEditGoodName] = useState("");
  const [editGoodDesc, setEditGoodDesc] = useState("");
  const [editGoodStock, setEditGoodStock] = useState("0");
  const [editGoodListings, setEditGoodListings] = useState<GoodListingEditState[]>([]);
  const [editGoodError, setEditGoodError] = useState("");
  const [editGoodFiles, setEditGoodFiles] = useState<File[]>([]);
  const [addListingEventId, setAddListingEventId] = useState("");
  const [addListingPrice, setAddListingPrice] = useState("25.00");
  const [addListingListed, setAddListingListed] = useState(true);
  const [addListingTiers, setAddListingTiers] = useState<TierDraftRow[]>([]);

  // Bundles tab
  const [bundleEventId, setBundleEventId] = useState("");
  const [bundleReload, setBundleReload] = useState(0);
  const [bundleList, setBundleList] = useState<{
    eventId: string;
    reload: number;
    items?: StaffBundle[];
    error?: string;
  } | null>(null);
  const [editingBundle, setEditingBundle] = useState<StaffBundle | null>(null);
  const [bundleForm, setBundleForm] = useState({
    name: "",
    description: "",
    price: "45.00",
    isListed: true,
  });
  const [bundleComponents, setBundleComponents] = useState<BundleComponentDraft[]>([
    { goodId: "", quantity: "1" },
    { goodId: "", quantity: "1" },
  ]);
  const [bundleComponentError, setBundleComponentError] = useState<{
    row: number;
    field: "good" | "quantity";
    message: string;
  } | null>(null);
  const [bundleCoverDraft, setBundleCoverDraft] = useState<{ file: File; preview: string } | null>(null);
  const [clearBundleCover, setClearBundleCover] = useState(false);
  const [bundleCoverError, setBundleCoverError] = useState("");
  const bundleCoverInput = useRef<HTMLInputElement>(null);
  const bundleCoverButton = useRef<HTMLButtonElement>(null);
  const bundleEditorTitle = useRef<HTMLHeadingElement>(null);

  // PayCodes
  const [payForm, setPayForm] = useState({
    name: "",
    kind: "cash" as "cash" | "qr",
    currency: "",
    isDefault: false,
  });
  const [payFile, setPayFile] = useState<File | null>(null);
  const [editingPayCode, setEditingPayCode] = useState<PayCode | null>(null);
  const [editPayForm, setEditPayForm] = useState({
    name: "",
    currency: "",
    isDefault: false,
    isEnabled: true,
  });

  // Sales
  const [salesForm, setSalesForm] = useState({ loginName: "", password: "" });
  const [resetPwdUserId, setResetPwdUserId] = useState("");
  const [resetPwdValue, setResetPwdValue] = useState("");

  // Settings
  const [shopForm, setShopForm] = useState({
    name: "",
    notice: "",
    contact: "",
    boothNumber: "",
    defaultCurrency: "MYR",
  });

  const [submitting, setSubmitting] = useState(false);
  const isShopAdmin = Boolean(user && user.role === "shop_admin");

  const requestReport = useCallback(async (date: string, generate = false) => {
    const pendingGeneration = reportGenerations.current.get(date);
    if (generate && pendingGeneration) return;

    const request = ++latestReportRequest.current;
    const generation = generate ? api.generateDailyReport(date) : pendingGeneration;
    if (generate && generation) reportGenerations.current.set(date, generation);
    setReportState({ date, status: generation ? "generating" : "loading" });
    try {
      const result = await (generation ?? api.fetchDailyReport(date));
      if (request !== latestReportRequest.current) return;
      if (result.date !== date) throw new Error(`${date} 日报的返回日期不一致，请重试。`);
      setReportState({ date, status: "ready", report: result });
      if (generate) showToast(`${date} 日报已生成`);
    } catch (err) {
      if (request !== latestReportRequest.current) return;
      if (!generation && err instanceof api.ApiError && err.status === 404 && err.code === "report_not_generated") {
        setReportState({ date, status: "missing" });
      } else {
        const fallback = generation ? "生成日报失败" : "读取日报失败";
        setReportState({ date, status: "error", message: err instanceof Error ? err.message : fallback });
      }
    } finally {
      if (generate) reportGenerations.current.delete(date);
    }
  }, [showToast]);

  useEffect(() => {
    if (loadingUser || !isShopAdmin || !reportDate) return;
    void requestReport(reportDate);
    return () => {
      latestReportRequest.current += 1;
    };
  }, [loadingUser, isShopAdmin, reportDate, requestReport]);

  const refreshCoreData = useCallback(async () => {
    setWorkspaceError("");
    try {
      const [shopRes, evRes, goodsRes, codeRes, salesRes] = await Promise.all([
        api.fetchAdminShop(),
        api.fetchStaffEvents(),
        api.fetchStaffGoods(),
        api.fetchAdminPayCodes(),
        api.fetchSalesAccounts(),
      ]);
      setShop(shopRes);
      setShopForm({
        name: shopRes.name || "",
        notice: shopRes.notice || "",
        contact: shopRes.contact || "",
        boothNumber: shopRes.boothNumber || "",
        defaultCurrency: shopRes.defaultCurrency || "MYR",
      });
      setEvents(evRes);
      setGoodForm((prev) => ({ ...prev, eventId: prev.eventId || evRes[0]?.id || "" }));
      setBundleEventId((cur) => cur || evRes[0]?.id || "");
      setGoods(goodsRes);
      setEditingGood((cur) => (cur ? goodsRes.find((g) => g.id === cur.id) ?? null : null));
      setPayCodes(codeRes);
      setSales(salesRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "刷新工作台数据失败";
      setWorkspaceError(msg);
      showToast(msg);
    }
  }, [showToast, setShopForm]);

  const refreshOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const res = await api.fetchAdminOrders({
        status: orderStatus,
        q: debouncedOrderSearch,
        date: orderDate,
        page: orderPage,
        limit: 20,
      });
      setOrders(res.items || []);
      setOrderHasMore(Boolean(res.hasMore));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "订单加载失败");
    } finally {
      setOrdersLoading(false);
    }
  }, [orderStatus, debouncedOrderSearch, orderDate, orderPage, showToast]);

  const refreshAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await api.fetchAdminAudit({
        q: debouncedAuditSearch,
        page: auditPage,
        limit: 20,
      });
      setAuditLogs(res.items || []);
      setAuditHasMore(Boolean(res.hasMore));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作日志加载失败");
    } finally {
      setAuditLoading(false);
    }
  }, [debouncedAuditSearch, auditPage, showToast]);

  // Initial load (async IIFE to comply with react-hooks/set-state-in-effect)
  useEffect(() => {
    if (loadingUser || !isShopAdmin) return;
    let active = true;
    void (async () => {
      setWorkspaceLoading(true);
      setWorkspaceError("");
      try {
        const [shopRes, evRes, goodsRes, codeRes, salesRes, todayRes] = await Promise.all([
          api.fetchAdminShop(),
          api.fetchStaffEvents(),
          api.fetchStaffGoods(),
          api.fetchAdminPayCodes(),
          api.fetchSalesAccounts(),
          api.fetchReportToday(),
        ]);
        if (!active) return;
        setShop(shopRes);
        setShopForm({
          name: shopRes.name || "",
          notice: shopRes.notice || "",
          contact: shopRes.contact || "",
          boothNumber: shopRes.boothNumber || "",
          defaultCurrency: shopRes.defaultCurrency || "MYR",
        });
        setEvents(evRes);
        setGoodForm((prev) => ({ ...prev, eventId: prev.eventId || evRes[0]?.id || "" }));
        setBundleEventId((cur) => cur || evRes[0]?.id || "");
        setEventForm((prev) => ({
          ...prev,
          boothNumber: prev.boothNumber || shopRes.boothNumber || "",
          currency: shopRes.defaultCurrency || prev.currency || "MYR",
        }));
        setGoods(goodsRes);
        setPayCodes(codeRes);
        setSales(salesRes);
        setReportToday(todayRes.today || "");
        setReportTimezone(todayRes.timezone || "");
      } catch (err) {
        if (active) {
          const msg = err instanceof Error ? err.message : "加载商家工作台失败";
          setWorkspaceError(msg);
          showToast(msg);
        }
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isShopAdmin, showToast]);

  // Debounce order search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedOrderSearch(orderSearch.trim());
      setOrderPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [orderSearch]);

  // Fetch orders independently of loadAll
  useEffect(() => {
    if (loadingUser || !isShopAdmin) return;
    let active = true;
    void (async () => {
      setOrdersLoading(true);
      try {
        const res = await api.fetchAdminOrders({
          status: orderStatus,
          q: debouncedOrderSearch,
          date: orderDate,
          page: orderPage,
          limit: 20,
        });
        if (!active) return;
        setOrders(res.items || []);
        setOrderHasMore(Boolean(res.hasMore));
      } catch (err) {
        if (active) showToast(err instanceof Error ? err.message : "订单加载失败");
      } finally {
        if (active) setOrdersLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isShopAdmin, orderStatus, debouncedOrderSearch, orderDate, orderPage, showToast]);

  // Debounce audit search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedAuditSearch(auditSearch.trim());
      setAuditPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [auditSearch]);

  // Fetch audit logs independently
  useEffect(() => {
    if (loadingUser || !isShopAdmin) return;
    let active = true;
    void (async () => {
      setAuditLoading(true);
      try {
        const res = await api.fetchAdminAudit({
          q: debouncedAuditSearch,
          page: auditPage,
          limit: 20,
        });
        if (!active) return;
        setAuditLogs(res.items || []);
        setAuditHasMore(Boolean(res.hasMore));
      } catch (err) {
        if (active) showToast(err instanceof Error ? err.message : "操作日志加载失败");
      } finally {
        if (active) setAuditLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isShopAdmin, debouncedAuditSearch, auditPage, showToast]);

  // Fetch bundles when bundleEventId changes
  useEffect(() => {
    if (loadingUser || !isShopAdmin || tab !== "bundles" || !bundleEventId) return;
    let active = true;
    void (async () => {
      try {
        const [items, currentGoods] = await Promise.all([
          api.fetchStaffBundles(bundleEventId),
          api.fetchStaffGoods(),
        ]);
        if (active) {
          setGoods(currentGoods);
          setBundleList({ eventId: bundleEventId, reload: bundleReload, items });
        }
      } catch (err) {
        if (active) {
          setBundleList({
            eventId: bundleEventId,
            reload: bundleReload,
            error: err instanceof Error ? err.message : "加载组合套餐失败",
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isShopAdmin, tab, bundleEventId, bundleReload]);

  useEffect(() => {
    if (bundleCoverDraft) return () => URL.revokeObjectURL(bundleCoverDraft.preview);
  }, [bundleCoverDraft]);

  useEffect(() => {
    function dismissDialogs() {
      setEditingGood(null);
      setOrderToCancel(null);
    }
    window.addEventListener("popstate", dismissDialogs);
    return () => window.removeEventListener("popstate", dismissDialogs);
  }, []);

  function selectTab(nextTab: TabId) {
    if (tab === nextTab) return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", nextTab);
    window.history.pushState(null, "", url);
  }

  function resetEventForm() {
    setEditingEventId("");
    setEventForm({
      name: "",
      startsOn: "",
      endsOn: "",
      city: "",
      venue: "",
      boothNumber: shop?.boothNumber || "",
      currency: shop?.defaultCurrency || "MYR",
      status: "scheduled",
    });
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (editingEventId && !eventForm.currency) {
      showToast("编辑活动时币种不能为空");
      return;
    }
    if (!editingEventId && !eventForm.currency && !shop?.defaultCurrency) {
      showToast("请先在店铺资料中设置默认币种，或为活动选择币种");
      return;
    }
    setSubmitting(true);
    try {
      if (editingEventId) {
        await api.updateStaffEvent(editingEventId, eventForm);
        showToast("活动信息已更新");
      } else {
        await api.createStaffEvent(eventForm);
        showToast("新活动已创建");
      }
      resetEventForm();
      await refreshCoreData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存活动失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFeaturedToggle(eventId: string) {
    const next = shop?.featuredEvent?.id === eventId ? "" : eventId;
    try {
      await api.setFeaturedEvent(next);
      await refreshCoreData();
      showToast(next ? "已设为主推活动" : "已取消主推设置");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失败");
    }
  }

  async function handleCreateGood(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = goodForm.name.trim();
    if (!trimmedName || [...trimmedName].length > 120) {
      showToast("商品名称需为 1–120 个字");
      return;
    }
    const totalStock = Number(goodForm.totalStock);
    if (!Number.isInteger(totalStock) || totalStock < 0) {
      showToast("总库存须为大于等于 0 的整数");
      return;
    }
    const minor = majorToMinor(goodForm.price);
    if (minor == null || minor <= 0) {
      showToast("请输入正确的单价（大于 0，最多两位小数）");
      return;
    }
    const { tiers, error: tierErr } = parseTierDraftRows(minor, goodTiers);
    if (tierErr) {
      showToast(tierErr);
      return;
    }
    if (!goodForm.eventId) {
      showToast("请先创建并选择要上架的活动场次");
      return;
    }
    const imgCheck = validateImageFiles(goodFiles, 8);
    if (imgCheck.error) {
      showToast(imgCheck.error);
      return;
    }
    setSubmitting(true);
    try {
      await api.createStaffGood(
        {
          name: trimmedName,
          description: goodForm.description.trim(),
          totalStock,
          isListed: true,
          unitPriceMinor: minor,
          priceTiers: tiers,
          eventId: goodForm.eventId,
        },
        imgCheck.valid,
      );
      setGoodForm((prev) => ({ ...prev, name: "", description: "" }));
      setGoodTiers([]);
      setGoodFiles([]);
      await refreshCoreData();
      showToast("商品已发布并提交审核");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "发布商品失败");
    } finally {
      setSubmitting(false);
    }
  }

  function openGoodEditor(g: ShopGood) {
    setEditingGood(g);
    setEditGoodName(g.name);
    setEditGoodDesc(g.description || "");
    setEditGoodStock(String(g.totalStock));
    setEditGoodError("");
    setEditGoodFiles([]);
    setEditGoodListings(
      (g.listings || []).map((ls) => ({
        listingId: ls.listingId,
        eventName: ls.eventName,
        currency: ls.currency,
        price: minorToInputString(ls.unitPriceMinor),
        isListed: ls.isListed,
        tiers: tiersToDraftRows(ls.priceTiers),
      })),
    );
    const listedEventIds = new Set((g.listings || []).map((l) => l.eventId));
    const firstAvailableEvent = events.find((ev) => !listedEventIds.has(ev.id));
    setAddListingEventId(firstAvailableEvent?.id || "");
    setAddListingPrice("25.00");
    setAddListingListed(true);
    setAddListingTiers([]);
  }

  async function handleSaveGoodEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingGood) return;
    const trimmedName = editGoodName.trim();
    if (!trimmedName || [...trimmedName].length > 120) {
      setEditGoodError("商品名称需为 1–120 个字");
      return;
    }
    const stockNum = Number(editGoodStock);
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      setEditGoodError("总库存须为大于等于 0 的整数");
      return;
    }
    const listingPayloads: {
      listingId: string;
      unitPriceMinor: number;
      priceTiers: PriceTier[];
      isListed: boolean;
    }[] = [];

    for (const ls of editGoodListings) {
      const minor = majorToMinor(ls.price);
      if (minor == null || minor <= 0) {
        setEditGoodError(`场次「${ls.eventName}」的单价须大于 0`);
        return;
      }
      const { tiers, error } = parseTierDraftRows(minor, ls.tiers);
      if (error) {
        setEditGoodError(`场次「${ls.eventName}」：${error}`);
        return;
      }
      listingPayloads.push({
        listingId: ls.listingId,
        unitPriceMinor: minor,
        priceTiers: tiers,
        isListed: ls.isListed,
      });
    }

    setSubmitting(true);
    setEditGoodError("");
    try {
      await api.updateStaffGood(editingGood.id, {
        name: trimmedName,
        description: editGoodDesc.trim(),
        totalStock: stockNum,
        ...(listingPayloads.length > 0 ? { listings: listingPayloads } : {}),
      });
      await refreshCoreData();
      showToast("商品信息与场次定价已保存");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "保存商品失败";
      setEditGoodError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddListingToGood() {
    if (!editingGood || !addListingEventId) return;
    const minor = majorToMinor(addListingPrice);
    if (minor == null || minor <= 0) {
      setEditGoodError("新增场次单价须大于 0");
      return;
    }
    const { tiers, error } = parseTierDraftRows(minor, addListingTiers);
    if (error) {
      setEditGoodError(error);
      return;
    }
    setSubmitting(true);
    setEditGoodError("");
    try {
      await api.addGoodListing(editingGood.id, {
        eventId: addListingEventId,
        unitPriceMinor: minor,
        priceTiers: tiers,
        isListed: addListingListed,
      });
      const updatedGoods = await api.fetchStaffGoods();
      setGoods(updatedGoods);
      const refreshed = updatedGoods.find((g) => g.id === editingGood.id) || null;
      if (refreshed) openGoodEditor(refreshed);
      showToast("已新增场次上架");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "新增场次失败";
      setEditGoodError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadGoodImages() {
    if (!editingGood || editGoodFiles.length === 0) return;
    const remainingSlots = Math.max(0, 8 - editingGood.images.length);
    const check = validateImageFiles(editGoodFiles, remainingSlots);
    if (check.error) {
      setEditGoodError(
        remainingSlots === 0 ? "每件商品最多 8 张图片，请先删除旧图" : check.error,
      );
      return;
    }
    setSubmitting(true);
    setEditGoodError("");
    try {
      await api.uploadGoodImages(editingGood.id, check.valid);
      setEditGoodFiles([]);
      await refreshCoreData();
      showToast("商品图片已上传");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "上传图片失败";
      setEditGoodError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteGoodImage(imageId: string) {
    if (!editingGood) return;
    setSubmitting(true);
    setEditGoodError("");
    try {
      await api.deleteGoodImage(editingGood.id, imageId);
      await refreshCoreData();
      showToast("图片已删除");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "删除图片失败";
      setEditGoodError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMoveGoodImage(index: number, direction: -1 | 1) {
    if (!editingGood) return;
    const target = index + direction;
    if (target < 0 || target >= editingGood.images.length) return;
    const nextIds = editingGood.images.map((img) => img.id);
    const tmp = nextIds[index];
    nextIds[index] = nextIds[target];
    nextIds[target] = tmp;

    setSubmitting(true);
    setEditGoodError("");
    try {
      await api.reorderGoodImages(editingGood.id, nextIds);
      await refreshCoreData();
      showToast("图片排序已更新");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "调整排序失败";
      setEditGoodError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleListing(
    listingId: string,
    unitPriceMinor: number,
    priceTiers: ShopGood["listings"][number]["priceTiers"],
    currentListed: boolean,
  ) {
    try {
      await api.updateListing(listingId, {
        unitPriceMinor,
        priceTiers,
        isListed: !currentListed,
      });
      await refreshCoreData();
      showToast(!currentListed ? "已恢复本场上架" : "已在本场下架");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "状态修改失败");
    }
  }

  function resetBundleForm() {
    setEditingBundle(null);
    setBundleForm({ name: "", description: "", price: "45.00", isListed: true });
    setBundleComponentError(null);
    setBundleComponents([
      { goodId: "", quantity: "1" },
      { goodId: "", quantity: "1" },
    ]);
    setBundleCoverDraft(null);
    setClearBundleCover(false);
    setBundleCoverError("");
  }

  function updateBundleComponents(update: (components: BundleComponentDraft[]) => BundleComponentDraft[]) {
    setBundleComponentError(null);
    setBundleComponents(update);
  }

  function changeBundleEvent(eventId: string) {
    setBundleEventId(eventId);
    if (editingBundle) {
      resetBundleForm();
      return;
    }
    const listedGoodIds = new Set(bundleGoodsForEvent(goods, eventId).map((good) => good.id));
    updateBundleComponents((components) =>
      components.map((component) =>
        component.goodId && !listedGoodIds.has(component.goodId)
          ? { ...component, goodId: "" }
          : component,
      ),
    );
  }

  function startEditBundle(b: StaffBundle, focusCover = false) {
    setEditingBundle(b);
    setBundleComponentError(null);
    if (b.eventId) setBundleEventId(b.eventId);
    setBundleForm({
      name: b.name,
      description: b.description || "",
      price: minorToInputString(b.unitPriceMinor),
      isListed: b.isListed,
    });
    const mapped = (b.components || []).map((c) => ({
      goodId: c.goodId || "",
      quantity: String(c.quantity),
    }));
    setBundleComponents(
      mapped.length >= 2 ? mapped : [{ goodId: "", quantity: "1" }, { goodId: "", quantity: "1" }],
    );
    setBundleCoverDraft(null);
    setClearBundleCover(false);
    setBundleCoverError("");
    requestAnimationFrame(() => {
      const target = focusCover ? bundleCoverButton.current : bundleEditorTitle.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    });
  }

  function selectBundleCover(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setBundleCoverError("请选择 JPG、PNG 或 WebP 图片。");
      return;
    }
    if (file.size === 0 || file.size > MAX_BUNDLE_COVER_BYTES) {
      setBundleCoverError("请选择一张非空且不超过 6 MB 的图片。");
      return;
    }
    setBundleCoverDraft({ file, preview: URL.createObjectURL(file) });
    setBundleCoverError("");
  }

  async function handleSaveBundle(e: React.FormEvent) {
    e.preventDefault();
    setBundleComponentError(null);
    setBundleCoverError("");
    if (!bundleEventId) {
      showToast("请先选择所属活动场次");
      return;
    }
    const trimmedName = bundleForm.name.trim();
    if (!trimmedName) {
      showToast("请输入组合套餐名称");
      return;
    }
    const minor = majorToMinor(bundleForm.price);
    if (minor == null || minor <= 0) {
      showToast("套餐售价必须大于 0");
      return;
    }
    if (bundleComponents.length < 2 || bundleComponents.length > 20) {
      showToast("套餐需要 2 到 20 种不同的商品");
      return;
    }
    const selectedRows = new Map<string, number>();
    const parsedComponents: { goodId: string; quantity: number }[] = [];
    for (const [index, comp] of bundleComponents.entries()) {
      const row = index + 1;
      if (!comp.goodId) {
        setBundleComponentError({ row, field: "good", message: `请选择第 ${row} 行的商品。` });
        return;
      }
      if (!bundleGoodsById.has(comp.goodId)) {
        setBundleComponentError({
          row,
          field: "good",
          message: `第 ${row} 行的商品没有在这场活动上架，请换一种商品。`,
        });
        return;
      }
      const previousRow = selectedRows.get(comp.goodId);
      if (previousRow !== undefined) {
        setBundleComponentError({
          row,
          field: "good",
          message: `第 ${row} 行和第 ${previousRow} 行选的是同一种商品，请给第 ${row} 行换一种。`,
        });
        return;
      }
      selectedRows.set(comp.goodId, row);
      const q = Number(comp.quantity);
      if (!Number.isInteger(q) || q < 1 || q > MAX_BUNDLE_COMPONENT_QUANTITY) {
        showBundleQuantityError(row);
        return;
      }
      parsedComponents.push({ goodId: comp.goodId, quantity: q });
    }

    setSubmitting(true);
    try {
      const coverFiles = bundleCoverDraft ? [bundleCoverDraft.file] : [];
      if (editingBundle) {
        await api.updateStaffBundle(
          editingBundle.bundleId,
          {
            name: trimmedName,
            description: bundleForm.description.trim(),
            eventId: editingBundle.eventId || bundleEventId,
            components: parsedComponents,
            unitPriceMinor: minor,
            priceTiers: [],
            isListed: bundleForm.isListed,
            expectedRevision: editingBundle.revision ?? 1,
            replaceImages: clearBundleCover || coverFiles.length > 0,
          },
          coverFiles,
        );
        showToast("套餐已更新，审核状态已重置为待审核");
      } else {
        await api.createStaffBundle(
          {
            name: trimmedName,
            description: bundleForm.description.trim(),
            eventId: bundleEventId,
            components: parsedComponents,
            unitPriceMinor: minor,
            priceTiers: [],
            isListed: bundleForm.isListed,
          },
          coverFiles,
        );
        showToast("组合套餐已创建");
      }
      resetBundleForm();
      setBundleReload((current) => current + 1);
    } catch (err) {
      if (bundleCoverDraft && err instanceof api.ApiError && err.code === "image_storage_failed") {
        setBundleCoverError("封面上传暂时不可用。可以稍后重试，或移除新选的图片再保存。");
      } else if (bundleCoverDraft && err instanceof api.ApiError && (err.code === "invalid_image" || err.code === "image_limit")) {
        setBundleCoverError("这张图无法用作封面。请选择不超过 6 MB 的 JPG、PNG 或 WebP 图片。");
      } else {
        showToast(err instanceof Error ? err.message : "保存套餐失败");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function showBundleQuantityError(row: number) {
    setBundleComponentError({
      row,
      field: "quantity",
      message: `第 ${row} 行的数量请填 1 到 ${MAX_BUNDLE_COMPONENT_QUANTITY} 之间的整数。`,
    });
  }

  async function handleOrderAction(orderId: string, action: "fulfill" | "refund") {
    try {
      if (action === "fulfill") await api.fulfillStaffOrder(orderId);
      else await api.refundConfirmStaffOrder(orderId);
      await Promise.all([refreshOrders(), refreshCoreData()]);
      showToast("订单状态已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "订单操作失败");
    }
  }

  async function confirmOrderCancel() {
    if (!orderToCancel || cancellingOrderId) return;
    const orderId = orderToCancel.id;
    setCancellingOrderId(orderId);
    setOrderToCancel(null);
    try {
      const cancelled = await api.cancelStaffOrder(orderId);
      await Promise.all([refreshOrders(), refreshCoreData()]);
      showToast(cancelled.status === "refund_required" ? "订单已转为待退款处理" : "订单已取消");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "取消订单失败");
    } finally {
      setCancellingOrderId("");
    }
  }

  async function handleCreatePayCode(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = payForm.name.trim();
    if (!trimmedName || [...trimmedName].length > 40) {
      showToast("收款方式名称需为 1–40 个字符");
      return;
    }
    if (payForm.kind === "qr") {
      if (!payFile) {
        showToast("请选择收款二维码图片");
        return;
      }
      const check = validateImageFiles([payFile], 1);
      if (check.error) {
        showToast(check.error);
        return;
      }
    }
    setSubmitting(true);
    try {
      if (payForm.kind === "cash") {
        await api.createCashPayCode({
          name: trimmedName,
          isDefault: payForm.isDefault,
        });
      } else if (payFile) {
        const fd = new FormData();
        fd.set("name", trimmedName);
        fd.set("isDefault", String(payForm.isDefault));
        fd.set("currency", payForm.currency);
        fd.append("image", payFile);
        await api.createQrPayCode(fd);
      }
      setPayForm({ name: "", kind: "cash", currency: "", isDefault: false });
      setPayFile(null);
      await refreshCoreData();
      showToast("收款方式已添加");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "添加收款方式失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSavePayCodeEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPayCode) return;
    const trimmed = editPayForm.name.trim();
    if (!trimmed || [...trimmed].length > 40) {
      showToast("收款方式名称需为 1–40 个字符");
      return;
    }
    setSubmitting(true);
    try {
      await api.updatePayCode(editingPayCode.id, {
        name: trimmed,
        isEnabled: editPayForm.isEnabled,
        isDefault: editPayForm.isDefault,
        currency: editPayForm.currency || "",
      });
      setEditingPayCode(null);
      await refreshCoreData();
      showToast("收款方式已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新收款方式失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSales(e: React.FormEvent) {
    e.preventDefault();
    const login = salesForm.loginName.trim();
    const loginLen = [...login].length;
    if (loginLen < 3 || loginLen > 32 || /\s/.test(login)) {
      showToast("登录名需为 3–32 个字符，且不能包含空格");
      return;
    }
    if (salesForm.password.length < 8 || salesForm.password.length > 72) {
      showToast("密码长度须为 8–72 位");
      return;
    }
    setSubmitting(true);
    try {
      await api.createSalesAccount({ loginName: login, password: salesForm.password });
      setSalesForm({ loginName: "", password: "" });
      await refreshCoreData();
      showToast("现场销售员账号已创建");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "创建销售账号失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSalesPassword(userId: string) {
    if (resetPwdValue.length < 8 || resetPwdValue.length > 72) {
      showToast("新密码长度须为 8–72 位");
      return;
    }
    setSubmitting(true);
    try {
      await api.resetSalesPassword(userId, resetPwdValue);
      setResetPwdUserId("");
      setResetPwdValue("");
      showToast("密码已重置，该销售员当前会话已失效");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "重置密码失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveShop(e: React.FormEvent) {
    e.preventDefault();
    if (!shop) return;
    const trimmedName = shopForm.name.trim();
    if (!trimmedName || [...trimmedName].length > 80) {
      showToast("店铺名称需为 1–80 个字符");
      return;
    }
    if (shopForm.boothNumber !== shopForm.boothNumber.trim()) {
      showToast("摊位号首尾不能包含空格");
      return;
    }
    setSubmitting(true);
    try {
      await api.updateAdminShop({
        name: trimmedName,
        notice: shopForm.notice,
        contact: shopForm.contact.trim(),
        boothNumber: shopForm.boothNumber,
        defaultCurrency: shopForm.defaultCurrency || undefined,
        isEnabled: shop.isEnabled,
      });
      await refreshCoreData();
      showToast("店铺资料已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新店铺资料失败");
    } finally {
      setSubmitting(false);
    }
  }

  const availableEventsForEditingGood = useMemo(() => {
    if (!editingGood) return [];
    const existingIds = new Set((editingGood.listings || []).map((l) => l.eventId));
    return events.filter((ev) => !existingIds.has(ev.id));
  }, [editingGood, events]);

  const bundleGoods = bundleGoodsForEvent(goods, bundleEventId);
  const currentBundleList = bundleList?.eventId === bundleEventId && bundleList.reload === bundleReload ? bundleList : null;
  const bundles = currentBundleList?.items ?? [];
  const bundleGoodsById = new Map(bundleGoods.map((good) => [good.id, good]));
  const selectedBundleGoodIds = new Set(bundleComponents.map((component) => component.goodId));
  const bundleEvent = events.find((event) => event.id === bundleEventId);
  const originalBundleCover = editingBundle && resolveGoodImage(editingBundle.imageURL, editingBundle.images);
  const bundleCoverPreview = bundleCoverDraft?.preview || (!clearBundleCover && originalBundleCover) || undefined;
  const sectionCounts: Partial<Record<TabId, number>> = {
    events: events.length,
    goods: goods.length,
    orders: orders.length,
    paycodes: payCodes.length,
    sales: sales.length,
  };

  if (loadingUser) {
    return (
      <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">
        正在验证店主身份...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">请登录店铺管理员账号</h1>
        <Link
          href="/login"
          className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[40px] text-sm font-medium"
        >
          前往登录
        </Link>
      </div>
    );
  }

  if (user.role !== "shop_admin") {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">需要店铺管理员权限</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          {user.role === "sales"
            ? "当前为销售员账号，请前往现场开单。"
            : "请切换为店铺管理员账号后访问。"}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {user.role === "sales" && (
            <Link
              href="/counter"
              className="mh-btn-primary mh-focus inline-flex items-center px-4 min-h-[40px] text-sm font-medium"
            >
              前往现场开单
            </Link>
          )}
          {user.role === "platform_admin" && (
            <Link
              href="/platform"
              className="mh-btn-primary mh-focus inline-flex items-center px-4 min-h-[40px] text-sm font-medium"
            >
              前往平台治理
            </Link>
          )}
          {user.role === "customer" && (
            <Link
              href="/"
              className="mh-btn-primary mh-focus inline-flex items-center px-4 min-h-[40px] text-sm font-medium"
            >
              返回市集
            </Link>
          )}
          <Link
            href="/login"
            className="mh-btn-secondary mh-focus inline-flex items-center px-4 min-h-[40px] text-sm font-medium"
          >
            切换账号
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0">
      {workspaceError && (
        <div
          role="alert"
          className="mh-card p-4 bg-[var(--mh-danger-tint)] border-[var(--mh-danger-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--mh-danger)]"
        >
          <span className="font-medium">工作台数据加载失败：{workspaceError}</span>
          <button
            type="button"
            disabled={workspaceLoading}
            onClick={() => {
              setWorkspaceLoading(true);
              void refreshCoreData().finally(() => setWorkspaceLoading(false));
              void refreshOrders();
              void refreshAudit();
            }}
            className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {workspaceLoading ? "重试中..." : "重试"}
          </button>
        </div>
      )}

      <div className="mh-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[var(--mh-ink)]">
              {shop?.name || (workspaceLoading ? "加载中..." : "商家工作台")}
            </h1>
            {shop && (
              <span
                className={`px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium ${
                  shop.isEnabled
                    ? "bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                    : "bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
                }`}
              >
                {shop.isEnabled ? "营业中" : "已停用"}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--mh-muted)]">
            {shop && <span>/shop/{shop.slug}</span>}
            {shop?.featuredEvent && <span>主推活动：{shop.featuredEvent.name}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/counter"
            className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center"
          >
            现场开单
          </Link>
          {shop?.slug && (
            <Link
              href={`/shop/${encodeURIComponent(shop.slug)}`}
              className="mh-btn-secondary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center"
            >
              查看店铺
            </Link>
          )}
        </div>
      </div>

      {tab !== "reports" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="mh-card p-4 space-y-1">
            <div className="text-xs text-[var(--mh-muted)]">活动场次</div>
            <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">{events.length}</div>
          </div>
          <div className="mh-card p-4 space-y-1">
            <div className="text-xs text-[var(--mh-muted)]">店内商品</div>
            <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">{goods.length}</div>
          </div>
          <div className="mh-card p-4 space-y-1">
            <div className="text-xs text-[var(--mh-muted)]">订单数</div>
            <div className="mh-tabular text-xl font-bold text-[var(--mh-accent-text)]">{orders.length}</div>
          </div>
          <div className="mh-card p-4 space-y-1">
            <div className="text-xs text-[var(--mh-muted)]">收款方式 / 店员</div>
            <div className="mh-tabular text-xl font-bold text-[var(--mh-trust)]">
              {payCodes.length} / {sales.length}
            </div>
          </div>
        </div>
      )}

      <nav aria-label="商家工作台导航">
        <MerchantField label="工作台栏目" className="sm:hidden">
          <select
            value={tab}
            onChange={(e) => selectTab(e.target.value as TabId)}
            className="mh-focus min-h-[40px] w-full rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] px-3 text-sm font-medium text-[var(--mh-ink)]"
          >
            {MERCHANT_SECTIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </MerchantField>
        <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
          {MERCHANT_SECTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => selectTab(id)}
              className={`mh-focus min-h-[36px] px-3.5 rounded-[var(--mh-radius-inner)] text-sm whitespace-nowrap transition-colors duration-[250ms] ease-out cursor-pointer ${
                tab === id
                  ? "bg-[var(--mh-ink)] text-[#ffffff] font-semibold"
                  : "bg-[var(--mh-surface)] border border-[var(--mh-border)] text-[var(--mh-muted)] font-medium hover:text-[var(--mh-ink)] hover:border-[var(--mh-border-hover)]"
              }`}
            >
              {label}{sectionCounts[id] !== undefined && ` (${sectionCounts[id]})`}
            </button>
          ))}
        </div>
      </nav>

      {/* 1. 活动场次 */}
      {tab === "events" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <form onSubmit={(e) => void handleSaveEvent(e)} className="mh-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--mh-ink)]">
              {editingEventId ? "编辑活动" : "新建活动"}
            </h2>
            <MerchantField label="活动名称">
              <input
                required
                value={eventForm.name}
                onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <div className="grid grid-cols-2 gap-2">
              <MerchantField label="开始日期">
                <input
                  type="date"
                  required
                  value={eventForm.startsOn}
                  onChange={(e) => setEventForm({ ...eventForm, startsOn: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-2.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
              <MerchantField label="结束日期">
                <input
                  type="date"
                  required
                  value={eventForm.endsOn}
                  onChange={(e) => setEventForm({ ...eventForm, endsOn: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-2.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MerchantField label="城市">
                <input
                  required
                  value={eventForm.city}
                  onChange={(e) => setEventForm({ ...eventForm, city: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
              <MerchantField label="场馆">
                <input
                  required
                  value={eventForm.venue}
                  onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <MerchantField label="摊位号">
                <input
                  value={eventForm.boothNumber}
                  onChange={(e) => setEventForm({ ...eventForm, boothNumber: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
              <MerchantField label="币种">
                <select
                  value={eventForm.currency}
                  onChange={(e) => setEventForm({ ...eventForm, currency: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-2 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                >
                  {!editingEventId && shop?.defaultCurrency && (
                    <option value="">默认 ({shop.defaultCurrency})</option>
                  )}
                  <option value="MYR">MYR</option>
                  <option value="SGD">SGD</option>
                  <option value="CNY">CNY</option>
                </select>
              </MerchantField>
              <MerchantField label="状态">
                <select
                  value={eventForm.status}
                  onChange={(e) => setEventForm({ ...eventForm, status: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-2 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                >
                  <option value="scheduled">即将开始</option>
                  <option value="live">进行中</option>
                  <option value="ended">已结束</option>
                </select>
              </MerchantField>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="mh-btn-primary mh-focus flex-1 min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : editingEventId ? "保存" : "创建活动"}
              </button>
              {editingEventId && (
                <button
                  type="button"
                  onClick={resetEventForm}
                  className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] text-sm cursor-pointer"
                >
                  取消
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {events.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无活动场次
              </div>
            ) : (
              events.map((ev) => {
                const isFeatured = shop?.featuredEvent?.id === ev.id;
                return (
                  <div
                    key={ev.id}
                    className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--mh-ink)]">{ev.name}</span>
                        <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                          {eventStatusLabel(ev.status)}
                        </span>
                        {isFeatured && (
                          <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-accent-tint)] text-[var(--mh-accent-text)] font-medium">
                            主推
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--mh-muted)]">
                        <span className="mh-tabular">{ev.startsOn} – {ev.endsOn}</span>
                        <span>{ev.city} {ev.venue}</span>
                        <span>摊位 {ev.boothNumber || "-"}</span>
                        <span>{ev.currency}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleFeaturedToggle(ev.id)}
                        className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                      >
                        {isFeatured ? "取消主推" : "设为主推"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEventId(ev.id);
                          setEventForm({
                            name: ev.name,
                            startsOn: ev.startsOn || "",
                            endsOn: ev.endsOn || "",
                            city: ev.city || "",
                            venue: ev.venue || "",
                            boothNumber: ev.boothNumber || "",
                            currency: ev.currency || shop?.defaultCurrency || "MYR",
                            status: ev.status || "scheduled",
                          });
                        }}
                        className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                      >
                        编辑
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 2. 商品与库存 */}
      {tab === "goods" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <form onSubmit={(e) => void handleCreateGood(e)} className="mh-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--mh-ink)]">新建商品</h2>
            <MerchantField label="上架活动">
              <select
                value={goodForm.eventId}
                onChange={(e) => setGoodForm({ ...goodForm, eventId: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              >
                {events.length === 0 ? (
                  <option value="">请先创建活动</option>
                ) : (
                  events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.currency})
                    </option>
                  ))
                )}
              </select>
            </MerchantField>
            <MerchantField label="商品名称">
              <input
                required
                maxLength={120}
                value={goodForm.name}
                onChange={(e) => setGoodForm({ ...goodForm, name: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <MerchantField label="商品说明">
              <textarea
                rows={2}
                maxLength={4000}
                value={goodForm.description}
                onChange={(e) => setGoodForm({ ...goodForm, description: e.target.value })}
                className="mh-focus min-w-0 w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              />
            </MerchantField>
            <div className="grid grid-cols-2 gap-2">
              <MerchantField label="单价">
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={goodForm.price}
                  onChange={(e) => setGoodForm({ ...goodForm, price: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm text-[var(--mh-ink)]"
                />
              </MerchantField>
              <MerchantField label="总库存">
                <input
                  required
                  type="number"
                  min={0}
                  step={1}
                  value={goodForm.totalStock}
                  onChange={(e) => setGoodForm({ ...goodForm, totalStock: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm text-[var(--mh-ink)]"
                />
              </MerchantField>
            </div>

            {/* 阶梯优惠 */}
            <div className="space-y-2 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--mh-ink)]">阶梯优惠（选填）</span>
                <button
                  type="button"
                  onClick={() => setGoodTiers((prev) => [...prev, { quantity: "2", price: "" }])}
                  className="text-xs font-medium text-[var(--mh-accent-text)] cursor-pointer"
                >
                  + 添加阶梯
                </button>
              </div>
              {goodTiers.map((t, idx) => (
                <div key={idx} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 items-end">
                  <MerchantField label="件数">
                    <input
                      type="number"
                      min={2}
                      max={100000}
                      value={t.quantity}
                      onChange={(e) =>
                        setGoodTiers((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                        )
                      }
                      className="mh-focus min-w-0 h-9 px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                    />
                  </MerchantField>
                  <MerchantField label="总价">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={t.price}
                      onChange={(e) =>
                        setGoodTiers((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, price: e.target.value } : r)),
                        )
                      }
                      className="mh-focus min-w-0 h-9 px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                    />
                  </MerchantField>
                  <button
                    type="button"
                    onClick={() => setGoodTiers((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2 h-9 text-xs text-[var(--mh-danger)] cursor-pointer"
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>

            <label className="block space-y-1.5 text-xs text-[var(--mh-muted)]">
              <span>商品图片（选填，最多 8 张）</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  const chosen = Array.from(e.target.files || []);
                  if (chosen.length > 8) {
                    showToast("每件商品最多上传 8 张图片，已截取前 8 张");
                    setGoodFiles(chosen.slice(0, 8));
                  } else {
                    setGoodFiles(chosen);
                  }
                }}
                className="block w-full text-xs"
              />
              {goodFiles.length > 0 && (
                <span className="block text-xs text-[var(--mh-ink)]">
                  已选 {goodFiles.length} 张
                </span>
              )}
            </label>
            <button
              type="submit"
              disabled={submitting || events.length === 0}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {submitting ? "提交中..." : "提交审核"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {(() => {
              const goodCountByEvent = new Map<string, number>();
              for (const g of goods) {
                const seen = new Set<string>();
                for (const ls of g.listings ?? []) {
                  if (!seen.has(ls.eventId)) {
                    seen.add(ls.eventId);
                    goodCountByEvent.set(ls.eventId, (goodCountByEvent.get(ls.eventId) ?? 0) + 1);
                  }
                }
              }
              const activeEventFilter =
                goodEventFilter && events.some((ev) => ev.id === goodEventFilter)
                  ? goodEventFilter
                  : "";
              const filteredGoods = activeEventFilter
                ? goods.filter((g) => (g.listings ?? []).some((ls) => ls.eventId === activeEventFilter))
                : goods;

              return (
                <>
                  <div className="mh-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <label htmlFor="goods-event-filter" className="text-xs font-medium text-[var(--mh-muted)] shrink-0">
                        按活动筛选
                      </label>
                      <select
                        id="goods-event-filter"
                        value={activeEventFilter}
                        onChange={(e) => setGoodEventFilter(e.target.value)}
                        className="mh-focus min-w-0 w-full sm:w-64 h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                      >
                        <option value="">全部活动（{goods.length}）</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name}（{goodCountByEvent.get(ev.id) ?? 0}）
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="mh-tabular text-xs text-[var(--mh-muted)]">
                        共 {filteredGoods.length} 件
                      </span>
                      {activeEventFilter && (
                        <button
                          type="button"
                          onClick={() => setGoodEventFilter("")}
                          className="mh-btn-secondary mh-focus px-3 min-h-[32px] text-xs cursor-pointer"
                        >
                          查看全部
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredGoods.length === 0 ? (
                    <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                      {activeEventFilter ? "该活动暂无商品" : "暂无商品"}
                    </div>
                  ) : (
                    filteredGoods.map((g) => (
                      <div key={g.id} className="mh-card p-4 space-y-3">
                        <div className="flex gap-3.5 items-start">
                          <SafeImg
                            src={resolveGoodImage(g.imageURL, g.images)}
                            alt={g.name}
                            className="w-16 h-16 rounded-[var(--mh-radius-inner)] object-cover bg-[var(--mh-subtle)] shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-[var(--mh-ink)]">{g.name}</h3>
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                                  {reviewStatusLabel(g.reviewStatus)}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.currentTarget.focus({ preventScroll: true });
                                    openGoodEditor(g);
                                  }}
                                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                                >
                                  编辑
                                </button>
                              </div>
                            </div>
                            {g.description && (
                              <p className="text-xs text-[var(--mh-muted)] line-clamp-2">{g.description}</p>
                            )}
                            <div className="mh-tabular flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--mh-muted)]">
                              <span>库存 {g.totalStock}</span>
                              <span>已售 {g.soldQty}</span>
                              <span>预占 {g.reservedQty}</span>
                              <span>可售 {g.availableQty}</span>
                              <span>图片 {g.images?.length || 0}/8</span>
                            </div>
                            {g.reviewNote && (
                              <div className="text-xs text-[var(--mh-danger)]">
                                审核备注：{g.reviewNote}
                              </div>
                            )}
                          </div>
                        </div>
                        {g.listings && g.listings.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-[var(--mh-border)]">
                            {g.listings.map((ls) => (
                              <div
                                key={ls.listingId}
                                className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-2.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="font-semibold truncate text-[var(--mh-ink)]">
                                    {ls.eventName}
                                  </div>
                                  <div className="mh-tabular flex flex-wrap gap-x-2.5 text-[var(--mh-muted)]">
                                    <span>{formatMoney(ls.currency, ls.unitPriceMinor)}</span>
                                    <span>余 {ls.remaining}</span>
                                    {ls.priceTiers?.length > 0 && <span>{ls.priceTiers.length} 档阶梯</span>}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleListing(
                                      ls.listingId,
                                      ls.unitPriceMinor,
                                      ls.priceTiers,
                                      ls.isListed,
                                    )
                                  }
                                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer shrink-0"
                                >
                                  {ls.isListed ? "下架" : "上架"}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 3. 组合套餐 */}
      {tab === "bundles" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="mh-card flex flex-wrap items-center justify-between gap-3 p-4 lg:col-span-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <label htmlFor="bundle-event-select" className="text-xs font-medium text-[var(--mh-muted)] shrink-0">
                所属活动
              </label>
              <select
                id="bundle-event-select"
                value={bundleEventId}
                disabled={Boolean(editingBundle) || submitting || events.length === 0}
                onChange={(e) => changeBundleEvent(e.target.value)}
                className="mh-focus min-w-0 w-full sm:w-64 h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)] disabled:opacity-60"
              >
                {events.length === 0 ? (
                  <option value="">暂无活动</option>
                ) : (
                  events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.currency})
                    </option>
                  ))
                )}
              </select>
              {editingBundle && (
                <span className="text-xs text-[var(--mh-muted)]">编辑中不可切换活动</span>
              )}
            </div>
            <button
              type="button"
              disabled={!bundleEventId || !currentBundleList || submitting}
              onClick={() => setBundleReload((current) => current + 1)}
              className="mh-btn-secondary mh-focus min-h-[36px] px-3.5 text-xs cursor-pointer disabled:opacity-50 shrink-0"
            >
              刷新
            </button>
          </div>

          <form onSubmit={(e) => void handleSaveBundle(e)} className="mh-card p-4 space-y-3">
            <h2 ref={bundleEditorTitle} tabIndex={-1} className="text-sm font-semibold text-[var(--mh-ink)]">
              {editingBundle ? `编辑套餐：${editingBundle.name}` : "新建组合套餐"}
            </h2>
            {editingBundle && (
              <p className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-warn-tint)] p-2.5 text-xs text-[var(--mh-warn)]">
                保存后将重新进入待审核。
              </p>
            )}
            <MerchantField label="套餐名称">
              <input
                required
                maxLength={120}
                value={bundleForm.name}
                onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <MerchantField label="套餐说明">
              <textarea
                rows={2}
                maxLength={4000}
                value={bundleForm.description}
                onChange={(e) => setBundleForm({ ...bundleForm, description: e.target.value })}
                className="mh-focus min-w-0 w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              />
            </MerchantField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <MerchantField label={`一口价${bundleEvent ? `（${bundleEvent.currency}）` : ""}`}>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={bundleForm.price}
                  onChange={(e) => setBundleForm({ ...bundleForm, price: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm text-[var(--mh-ink)]"
                />
              </MerchantField>
              <label className="flex items-center gap-2 h-10 text-xs text-[var(--mh-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bundleForm.isListed}
                  onChange={(e) => setBundleForm({ ...bundleForm, isListed: e.target.checked })}
                />
                <span>审核通过后上架</span>
              </label>
            </div>

            {/* 套餐组成商品 */}
            <div className="space-y-2.5 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--mh-ink)]">
                  包含商品（至少 2 种）
                </span>
                {bundleComponents.length < Math.min(20, bundleGoods.length) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateBundleComponents((prev) => [...prev, { goodId: "", quantity: "1" }])
                    }
                    className="text-xs font-medium text-[var(--mh-accent-text)] cursor-pointer"
                  >
                    + 添加商品
                  </button>
                )}
              </div>
              {bundleGoods.length < 2 && (
                <p id="bundle-goods-hint" className="text-xs text-[var(--mh-warn)]" aria-live="polite">
                  本场已上架商品不足 2 种，请先在「商品与库存」上架商品。
                </p>
              )}
              {bundleComponents.map((comp, idx) => {
                const row = idx + 1;
                const error = bundleComponentError?.row === row ? bundleComponentError : null;
                const errorId = `bundle-component-error-${row}`;
                const good = bundleGoodsById.get(comp.goodId);
                const quantity = Number(comp.quantity);
                const issue = good && quantity >= 1
                  ? bundleComponentIssue(good.name, quantity, good.availableQty, good.reviewStatus)
                  : "";
                return (
                  <div key={idx} className="space-y-1">
                    <div className="grid grid-cols-[minmax(0,1fr)_72px_auto] gap-2 items-end">
                      <MerchantField label={`商品 ${row}`}>
                        <select
                          value={bundleGoodsById.has(comp.goodId) ? comp.goodId : ""}
                          aria-invalid={error?.field === "good"}
                          aria-describedby={error?.field === "good" ? errorId : undefined}
                          onChange={(e) =>
                            updateBundleComponents((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, goodId: e.target.value } : r)),
                            )
                          }
                          className="mh-focus h-9 px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs min-w-0"
                        >
                          <option value="">
                            {comp.goodId && !bundleGoodsById.has(comp.goodId)
                              ? "原商品未上架，请重选"
                              : "选择商品"}
                          </option>
                          {bundleGoods.map((good) => {
                            const alreadySelected = good.id !== comp.goodId && selectedBundleGoodIds.has(good.id);
                            const status = alreadySelected
                              ? "已选"
                              : good.reviewStatus === "approved"
                                ? `余 ${good.availableQty}`
                                : reviewStatusLabel(good.reviewStatus);
                            return (
                              <option key={good.id} value={good.id} disabled={alreadySelected}>
                                {good.name}（{status}）
                              </option>
                            );
                          })}
                        </select>
                      </MerchantField>
                      <label className="grid min-w-0 gap-1 text-xs text-[var(--mh-muted)]">
                        <span>数量</span>
                        <input
                          required
                          type="number"
                          min={1}
                          max={MAX_BUNDLE_COMPONENT_QUANTITY}
                          step={1}
                          value={comp.quantity}
                          aria-label={`商品 ${row} 数量`}
                          aria-invalid={error?.field === "quantity"}
                          aria-describedby={error?.field === "quantity" ? errorId : undefined}
                          onInvalid={(e) => {
                            e.preventDefault();
                            if (e.currentTarget.form?.querySelector(":invalid") === e.currentTarget) {
                              showBundleQuantityError(row);
                              e.currentTarget.focus();
                            }
                          }}
                          onChange={(e) =>
                            updateBundleComponents((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                            )
                          }
                          className="mh-focus h-9 w-full px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                        />
                      </label>
                      {bundleComponents.length > 2 && (
                        <button
                          type="button"
                          onClick={() => updateBundleComponents((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2 h-9 text-xs text-[var(--mh-danger)] cursor-pointer"
                        >
                          移除
                        </button>
                      )}
                    </div>
                    {error && (
                      <p id={errorId} role="alert" className="text-xs text-[var(--mh-danger)]">
                        {error.message}
                      </p>
                    )}
                    {!error && issue && <p className="text-xs text-[var(--mh-warn)]">{issue}</p>}
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-[var(--mh-border)] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--mh-ink)]">套餐封面（选填）</span>
                <span id="bundle-cover-help" className="text-[var(--mh-muted)]">JPG/PNG/WebP，≤ 6 MB</span>
              </div>
              <div className="flex items-center gap-3">
                <SafeImg
                  src={bundleCoverPreview}
                  alt="套餐封面预览"
                  fallbackNode={!bundleCoverPreview
                    ? <span className="grid size-14 shrink-0 place-items-center rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] text-center text-xs text-[var(--mh-muted)]">无封面</span>
                    : undefined}
                  className="size-14 shrink-0 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  {bundleCoverDraft && <p className="break-all text-xs text-[var(--mh-ink)]">{bundleCoverDraft.file.name}（保存后上传）</p>}
                  <input
                    ref={bundleCoverInput}
                    type="file"
                    aria-label="套餐封面文件"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={selectBundleCover}
                    hidden
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      ref={bundleCoverButton}
                      type="button"
                      disabled={submitting}
                      aria-describedby={bundleCoverError ? "bundle-cover-help bundle-cover-error" : "bundle-cover-help"}
                      onClick={() => bundleCoverInput.current?.click()}
                      className="mh-btn-secondary mh-focus min-h-[34px] px-3 text-xs cursor-pointer"
                    >
                      {bundleCoverPreview ? "更换封面" : "选择封面"}
                    </button>
                    {bundleCoverPreview && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          if (bundleCoverDraft) setBundleCoverDraft(null);
                          else setClearBundleCover(true);
                          setBundleCoverError("");
                        }}
                        className="mh-focus min-h-[34px] px-2 text-xs text-[var(--mh-danger)] cursor-pointer"
                      >
                        移除
                      </button>
                    )}
                    {clearBundleCover && !bundleCoverDraft && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setClearBundleCover(false)}
                        className="mh-focus min-h-[34px] px-2 text-xs text-[var(--mh-ink)] cursor-pointer"
                      >
                        恢复原图
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {bundleCoverError && (
                <p id="bundle-cover-error" role="alert" className="text-xs text-[var(--mh-danger)]">{bundleCoverError}</p>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting || !currentBundleList?.items || bundleGoods.length < 2}
                className="mh-btn-primary mh-focus flex-1 min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : editingBundle ? "保存更新" : "创建套餐"}
              </button>
              {editingBundle && (
                <button
                  type="button"
                  onClick={resetBundleForm}
                  disabled={submitting}
                  className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] text-sm cursor-pointer"
                >
                  取消
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 mh-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--mh-border)]">
              <h2 className="text-sm font-semibold text-[var(--mh-ink)]">本场套餐</h2>
              {bundleEvent && (
                <span className="text-xs text-[var(--mh-muted)]">{bundleEvent.name}</span>
              )}
            </div>
            {bundleEventId && !currentBundleList ? (
              <div className="p-8 text-center text-xs text-[var(--mh-muted)]">
                加载中...
              </div>
            ) : currentBundleList?.error ? (
              <p role="alert" className="p-4 text-sm text-[var(--mh-danger)]">
                {currentBundleList.error}
              </p>
            ) : bundles.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--mh-muted)]">
                {bundleEventId ? "本场暂无套餐" : "请先选择活动"}
              </div>
            ) : (
              <div className="divide-y divide-[var(--mh-border)]">
                {bundles.map((b) => {
                  const cover = resolveGoodImage(b.imageURL, b.images);
                  const issues = b.components.map((part) =>
                    bundleComponentIssue(part.name, part.quantity, part.remaining, part.reviewStatus, part.isListed),
                  ).filter(Boolean);
                  const hasStock = b.remaining > 0 && issues.length === 0;
                  const saleStatus = !b.isListed
                    ? "未上架"
                    : b.reviewStatus !== "approved"
                      ? "待审核"
                      : bundleEvent?.status === "ended"
                        ? "已结束"
                        : hasStock
                          ? `可售 ${b.remaining} 套`
                          : "暂不可售";
                  return (
                    <div key={b.bundleListingId} className="p-4 space-y-3">
                      <div className="flex gap-3.5 items-start">
                        <button
                          type="button"
                          disabled={submitting || Boolean(editingBundle)}
                          aria-label={`${cover ? "编辑" : "添加"}「${b.name}」的封面`}
                          onClick={() => startEditBundle(b, true)}
                          className="mh-focus size-16 shrink-0 overflow-hidden rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] cursor-pointer"
                        >
                          {cover ? (
                            <SafeImg src={cover} alt={`${b.name}封面`} className="size-full object-cover" />
                          ) : (
                            <span className="text-xs font-medium text-[var(--mh-muted)]">添加封面</span>
                          )}
                        </button>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[var(--mh-ink)]">{b.name}</h3>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                                {reviewStatusLabel(b.reviewStatus)}
                              </span>
                              <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-subtle)] text-[var(--mh-muted)]">
                                {saleStatus}
                              </span>
                              <button
                                type="button"
                                disabled={submitting || Boolean(editingBundle)}
                                onClick={() => startEditBundle(b)}
                                className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                              >
                                编辑
                              </button>
                            </div>
                          </div>
                          {b.description && (
                            <p className="text-xs text-[var(--mh-muted)] line-clamp-2">{b.description}</p>
                          )}
                          <div className="mh-tabular text-sm text-[var(--mh-accent-text)] font-semibold">
                            {b.priceLabel || formatMoney(b.currency, b.unitPriceMinor)} / 套
                          </div>
                          {issues.length > 0 && (
                            <ul className="space-y-0.5 text-xs text-[var(--mh-warn)]">
                              {issues.map((issue) => <li key={issue}>{issue}</li>)}
                            </ul>
                          )}
                          {b.isListed && b.reviewStatus === "approved" && !hasStock && issues.length === 0 && (
                            <p className="text-xs text-[var(--mh-warn)]">库存不足</p>
                          )}
                          {b.reviewNote && (
                            <div className="text-xs text-[var(--mh-danger)]">
                              审核备注：{b.reviewNote}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-2.5 border-t border-[var(--mh-border)] text-xs">
                        {(b.components || []).map((c, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)] text-[var(--mh-ink)]"
                          >
                            {c.name} × {c.quantity}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. 订单记录 */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-end gap-3">
            <MerchantField label="订单状态">
              <select
                value={orderStatus}
                onChange={(e) => {
                  setOrderStatus(e.target.value);
                  setOrderPage(1);
                }}
                className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              >
                <option value="">全部状态</option>
                <option value="pending">待付款</option>
                <option value="paid">已收款</option>
                <option value="fulfilled">已交付</option>
                <option value="refund_required">待退款</option>
                <option value="cancelled">已取消</option>
                <option value="expired">已过期</option>
              </select>
            </MerchantField>
            <MerchantField label="日期">
              <input
                type="date"
                max={reportToday || undefined}
                value={orderDate}
                onChange={(e) => {
                  setOrderDate(e.target.value);
                  setOrderPage(1);
                }}
                className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              />
            </MerchantField>
            <MerchantField label="搜索" className="flex-[1_1_180px]">
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="订单号 / 活动 / 经手人"
                className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] text-xs"
              />
            </MerchantField>
            {(orderStatus || orderDate || orderSearch) && (
              <button
                type="button"
                onClick={() => {
                  setOrderStatus("");
                  setOrderDate("");
                  setOrderSearch("");
                  setOrderPage(1);
                }}
                className="mh-btn-secondary mh-focus px-3 min-h-[40px] text-xs cursor-pointer"
              >
                清除
              </button>
            )}
            <button
              type="button"
              disabled={ordersLoading}
              onClick={() => void refreshOrders()}
              className="mh-btn-secondary mh-focus px-4 min-h-[40px] text-xs cursor-pointer disabled:opacity-50"
            >
              {ordersLoading ? "加载中..." : "刷新"}
            </button>
          </div>

          {ordersLoading && orders.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              加载中...
            </div>
          ) : orders.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              暂无订单
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const groups = ord.pricingGroups ?? [];
                return (
                  <div key={ord.id} className="mh-card p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mh-tabular font-semibold text-sm text-[var(--mh-ink)]">
                          #{ord.number}
                        </span>
                        <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                          {orderStatusLabel(ord.status)}
                        </span>
                        <span className="text-xs text-[var(--mh-muted)]">{ord.eventName}</span>
                        <span className="text-xs text-[var(--mh-muted)]">{ord.boothName || "现场顾客"}</span>
                      </div>
                      <div className="mh-tabular text-sm font-bold text-[var(--mh-accent-text)]">
                        {ord.priceLabel || formatMoney(ord.currency, ord.totalMinor)}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs text-[var(--mh-muted)]">
                      {ord.lines.map((ln, idx) => (
                        <span key={idx} className="px-2.5 py-1 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                          {ln.goodName} × {ln.qty}
                        </span>
                      ))}
                      {groups.map((grp, gIdx) => (
                        <span
                          key={`g-${gIdx}`}
                          className="px-2.5 py-1 rounded-[var(--mh-radius-control)] bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                        >
                          {grp.name}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--mh-border)] text-xs text-[var(--mh-muted)]">
                      <div className="flex flex-wrap gap-x-3 gap-y-1">
                        <span>开单：{ord.openedByLogin || "-"}</span>
                        <span>收款：{ord.payCodeName || "-"} ({ord.paidByLogin || "-"})</span>
                        <span className="mh-tabular">{formatDateTime(ord.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {ord.status === "paid" && (
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(ord.id, "fulfill")}
                            className="mh-btn-primary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                          >
                            标记交付
                          </button>
                        )}
                        {(ord.status === "pending" ||
                          ord.status === "paid" ||
                          ord.status === "fulfilled") && (
                          <button
                            type="button"
                            aria-disabled={Boolean(cancellingOrderId)}
                            onClick={(e) => {
                              if (cancellingOrderId) return;
                              e.currentTarget.focus({ preventScroll: true });
                              setOrderToCancel(ord);
                            }}
                            className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                          >
                            {cancellingOrderId === ord.id ? "取消中…" : "取消订单"}
                          </button>
                        )}
                        {ord.status === "refund_required" && (
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(ord.id, "refund")}
                            className="mh-btn-dark mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                          >
                            确认退款
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {(orderPage > 1 || orderHasMore) && (
                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    disabled={orderPage <= 1 || ordersLoading}
                    onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                    className="mh-btn-secondary mh-focus px-4 min-h-[36px] cursor-pointer disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <span className="mh-tabular text-[var(--mh-muted)]">第 {orderPage} 页</span>
                  <button
                    type="button"
                    disabled={!orderHasMore || ordersLoading}
                    onClick={() => setOrderPage((p) => p + 1)}
                    className="mh-btn-secondary mh-focus px-4 min-h-[36px] cursor-pointer disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. 销售日报与导出 */}
      {tab === "reports" && (
        <MerchantDailyReport
          date={reportDate}
          today={reportToday}
          timezone={reportTimezone}
          state={currentReport}
          onDateChange={(date) => {
            if (date === reportDate) return;
            latestReportRequest.current += 1;
            setSelectedReportDate(date);
            setReportState(null);
          }}
          onGenerate={() => void requestReport(reportDate, true)}
        />
      )}

      {/* 6. 收款方式 */}
      {tab === "paycodes" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <form onSubmit={(e) => void handleCreatePayCode(e)} className="mh-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--mh-ink)]">添加收款方式</h2>
            <MerchantField label="收款类型">
              <select
                value={payForm.kind}
                onChange={(e) =>
                  setPayForm({
                    ...payForm,
                    kind: e.target.value as "cash" | "qr",
                    currency: e.target.value === "cash" ? "" : payForm.currency,
                  })
                }
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              >
                <option value="cash">现金</option>
                <option value="qr">收款码</option>
              </select>
            </MerchantField>
            <MerchantField label="名称">
              <input
                required
                maxLength={40}
                placeholder="如：现金 / 微信收款码"
                value={payForm.name}
                onChange={(e) => setPayForm({ ...payForm, name: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            {payForm.kind === "qr" && (
              <>
                <MerchantField label="适用币种">
                  <select
                    value={payForm.currency}
                    onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })}
                    className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                  >
                    <option value="">全币种</option>
                    <option value="MYR">MYR</option>
                    <option value="SGD">SGD</option>
                    <option value="CNY">CNY</option>
                  </select>
                </MerchantField>
                <label className="block space-y-1.5 text-xs text-[var(--mh-muted)]">
                  <span>收款码图片（JPG/PNG/WebP）</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setPayFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs"
                  />
                </label>
              </>
            )}
            <label className="flex items-center gap-2 text-xs text-[var(--mh-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={payForm.isDefault}
                onChange={(e) => setPayForm({ ...payForm, isDefault: e.target.checked })}
              />
              <span>设为默认收款方式</span>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {submitting ? "保存中..." : "添加"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {editingPayCode && (
              <form
                onSubmit={(e) => void handleSavePayCodeEdit(e)}
                className="mh-card p-4 space-y-3 border-[var(--mh-accent-border)]"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--mh-ink)]">
                    编辑：{editingPayCode.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingPayCode(null)}
                    className="text-xs text-[var(--mh-muted)] hover:text-[var(--mh-ink)] cursor-pointer"
                  >
                    关闭
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <MerchantField label="名称">
                    <input
                      required
                      maxLength={40}
                      value={editPayForm.name}
                      onChange={(e) => setEditPayForm({ ...editPayForm, name: e.target.value })}
                      className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                    />
                  </MerchantField>
                  <MerchantField label="适用币种">
                    <select
                      value={editPayForm.currency}
                      onChange={(e) => setEditPayForm({ ...editPayForm, currency: e.target.value })}
                      className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                    >
                      <option value="">全币种</option>
                      <option value="MYR">MYR</option>
                      <option value="SGD">SGD</option>
                      <option value="CNY">CNY</option>
                    </select>
                  </MerchantField>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editPayForm.isDefault}
                      onChange={(e) =>
                        setEditPayForm({ ...editPayForm, isDefault: e.target.checked })
                      }
                    />
                    <span>默认</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editPayForm.isEnabled}
                      onChange={(e) =>
                        setEditPayForm({ ...editPayForm, isEnabled: e.target.checked })
                      }
                    />
                    <span>启用</span>
                  </label>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="mh-btn-primary mh-focus px-4 min-h-[34px] text-xs font-medium cursor-pointer ml-auto"
                  >
                    保存
                  </button>
                </div>
              </form>
            )}

            {payCodes.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无收款方式
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {payCodes.map((pc) => (
                  <div
                    key={pc.id}
                    className="mh-card p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {pc.kind === "qr" && (
                        <SafeImg
                          src={pc.imageURL}
                          alt={pc.name}
                          className="w-12 h-12 rounded-[var(--mh-radius-inner)] object-contain border border-[var(--mh-border)] bg-[var(--mh-surface)] shrink-0"
                          fallbackNode={
                            <div className="w-12 h-12 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] border border-[var(--mh-border)] flex items-center justify-center text-xs text-[var(--mh-muted)] text-center px-1 shrink-0">
                              无图
                            </div>
                          }
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm text-[var(--mh-ink)] truncate">
                            {pc.name}
                          </span>
                          {pc.isDefault && (
                            <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-accent-tint)] text-[var(--mh-accent-text)]">
                              默认
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-2.5 text-xs text-[var(--mh-muted)]">
                          <span>{pc.kind === "cash" ? "现金" : "扫码"}</span>
                          <span>{pc.currency || "全币种"}</span>
                          <span>{pc.isEnabled ? "已启用" : "已停用"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPayCode(pc);
                          setEditPayForm({
                            name: pc.name,
                            currency: pc.currency || "",
                            isDefault: pc.isDefault,
                            isEnabled: pc.isEnabled,
                          });
                        }}
                        className="mh-btn-secondary mh-focus px-2.5 min-h-[34px] text-xs cursor-pointer"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void api
                            .updatePayCode(pc.id, {
                              name: pc.name,
                              isEnabled: !pc.isEnabled,
                              isDefault: pc.isDefault,
                              currency: pc.currency,
                            })
                            .then(() => refreshCoreData())
                            .then(() =>
                              showToast(pc.isEnabled ? "收款方式已停用" : "收款方式已启用"),
                            )
                            .catch((err: unknown) =>
                              showToast(err instanceof Error ? err.message : "操作失败"),
                            );
                        }}
                        className="mh-btn-secondary mh-focus px-2.5 min-h-[34px] text-xs cursor-pointer"
                      >
                        {pc.isEnabled ? "停用" : "启用"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. 销售账号 */}
      {tab === "sales" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <form onSubmit={(e) => void handleCreateSales(e)} className="mh-card p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--mh-ink)]">新建销售员账号</h2>
            <MerchantField label="登录账号">
              <input
                required
                minLength={3}
                maxLength={32}
                placeholder="3–32 位，无空格"
                value={salesForm.loginName}
                onChange={(e) => setSalesForm({ ...salesForm, loginName: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <MerchantField label="初始密码">
              <input
                required
                minLength={8}
                maxLength={72}
                type="password"
                placeholder="8–72 位"
                value={salesForm.password}
                onChange={(e) => setSalesForm({ ...salesForm, password: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              创建账号
            </button>
          </form>
          <div className="lg:col-span-2 space-y-3">
            {sales.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无销售员账号
              </div>
            ) : (
              sales.map((person) => (
                <div key={person.id} className="mh-card p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-sm text-[var(--mh-ink)]">{person.loginName}</div>
                      <div className="text-xs text-[var(--mh-muted)]">
                        {person.enabled ? "已启用" : "已停用"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetPwdUserId((cur) => (cur === person.id ? "" : person.id));
                          setResetPwdValue("");
                        }}
                        className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                      >
                        重置密码
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void api
                            .toggleSalesAccount(person.id, !person.enabled)
                            .then(() => refreshCoreData())
                            .then(() =>
                              showToast(person.enabled ? "销售员账号已停用" : "销售员账号已启用"),
                            )
                            .catch((err: unknown) =>
                              showToast(err instanceof Error ? err.message : "操作失败"),
                            );
                        }}
                        className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                      >
                        {person.enabled ? "停用" : "启用"}
                      </button>
                    </div>
                  </div>
                  {resetPwdUserId === person.id && (
                    <div className="flex flex-wrap items-end gap-2 pt-2.5 border-t border-[var(--mh-border)]">
                      <MerchantField label="新密码" className="flex-[1_1_160px]">
                        <input
                          type="password"
                          minLength={8}
                          maxLength={72}
                          placeholder="8–72 位"
                          value={resetPwdValue}
                          onChange={(e) => setResetPwdValue(e.target.value)}
                          className="mh-focus min-w-0 h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                        />
                      </MerchantField>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleResetSalesPassword(person.id)}
                        className="mh-btn-primary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer"
                      >
                        确认重置
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 8. 店铺资料与操作留痕 */}
      {tab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <form onSubmit={(e) => void handleSaveShop(e)} className="mh-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--mh-ink)]">店铺资料</h2>
              {shop && (
                <span
                  className={`px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium ${
                    shop.isEnabled
                      ? "bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                      : "bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
                  }`}
                >
                  {shop.isEnabled ? "营业中" : "已停用"}
                </span>
              )}
            </div>
            <MerchantField label="店铺名称">
              <input
                required
                maxLength={80}
                value={shopForm.name}
                onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
            </MerchantField>
            <MerchantField label="店铺公告">
              <textarea
                rows={3}
                maxLength={2000}
                value={shopForm.notice}
                onChange={(e) => setShopForm({ ...shopForm, notice: e.target.value })}
                className="mh-focus min-w-0 w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              />
            </MerchantField>
            <div className="grid grid-cols-2 gap-2">
              <MerchantField label="联系方式">
                <input
                  maxLength={120}
                  value={shopForm.contact}
                  onChange={(e) => setShopForm({ ...shopForm, contact: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
              <MerchantField label="默认摊位号">
                <input
                  maxLength={40}
                  value={shopForm.boothNumber}
                  onChange={(e) => setShopForm({ ...shopForm, boothNumber: e.target.value })}
                  className="mh-focus min-w-0 h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                />
              </MerchantField>
            </div>
            <MerchantField label="默认币种">
              <select
                value={shopForm.defaultCurrency}
                onChange={(e) => setShopForm({ ...shopForm, defaultCurrency: e.target.value })}
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
              >
                <option value="MYR">MYR (RM)</option>
                <option value="CNY">CNY (¥)</option>
                <option value="SGD">SGD (S$)</option>
              </select>
            </MerchantField>
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              {submitting ? "保存中..." : "保存"}
            </button>
          </form>

          <div className="mh-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--mh-ink)]">操作记录</h2>
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void refreshAudit()}
                className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
              >
                {auditLoading ? "加载中..." : "刷新"}
              </button>
            </div>
            <MerchantField label="搜索">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="操作类型 / 操作人 / 对象"
                className="mh-focus min-w-0 w-full h-10 px-3 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] text-xs"
              />
            </MerchantField>
            {auditLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--mh-muted)]">
                暂无操作记录
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {auditLogs.map((log, i) => (
                  <div
                    key={i}
                    className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-[var(--mh-ink)]">{log.action}</div>
                      <div className="flex flex-wrap gap-x-2 text-[var(--mh-muted)] truncate">
                        <span>{log.actorLogin}</span>
                        <span>{log.subjectLabel || log.subjectId}</span>
                      </div>
                    </div>
                    <span className="mh-tabular text-[var(--mh-muted)] shrink-0">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {(auditPage > 1 || auditHasMore) && (
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--mh-border)] text-xs">
                <button
                  type="button"
                  disabled={auditPage <= 1 || auditLoading}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] cursor-pointer disabled:opacity-40"
                >
                  上一页
                </button>
                <span className="mh-tabular text-[var(--mh-muted)]">第 {auditPage} 页</span>
                <button
                  type="button"
                  disabled={!auditHasMore || auditLoading}
                  onClick={() => setAuditPage((p) => p + 1)}
                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] cursor-pointer disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "orders" && orderToCancel && (
        <div className="fixed inset-0 z-50 bg-[#1c2024]/45 flex items-center justify-center p-4">
          <div
            ref={cancelOrderModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="merchant-cancel-order-title"
            aria-describedby="merchant-cancel-order-amount merchant-cancel-order-consequence"
            className="mh-card w-full max-w-md p-5 space-y-4"
          >
            <h2 id="merchant-cancel-order-title" className="text-sm font-semibold text-[var(--mh-ink)]">
              取消订单 #{orderToCancel.number}？
            </h2>
            <p id="merchant-cancel-order-amount" className="mh-tabular text-sm font-semibold text-[var(--mh-ink)]">
              {orderToCancel.priceLabel || formatMoney(orderToCancel.currency, orderToCancel.totalMinor)}
            </p>
            <p id="merchant-cancel-order-consequence" className="text-xs text-[var(--mh-muted)] leading-relaxed">
              {orderToCancel.status === "pending"
                ? "取消后将释放已预留库存。"
                : "订单将转为待退款。退款完成后请返回列表确认并恢复库存。"}
            </p>
            <div className="flex justify-end flex-wrap gap-2">
              <button
                type="button"
                data-modal-autofocus
                onClick={() => setOrderToCancel(null)}
                className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer"
              >
                保留
              </button>
              <button
                type="button"
                onClick={() => void confirmOrderCancel()}
                className="mh-focus px-4 min-h-[38px] rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] text-[var(--mh-danger)] text-xs font-medium cursor-pointer"
              >
                确认取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 商品编辑器弹窗 */}
      {tab === "goods" && editingGood && (
        <div
          className="fixed inset-0 z-50 bg-[#1c2024]/45 flex items-center justify-center p-4"
          onClick={() => setEditingGood(null)}
        >
          <div
            ref={goodEditorModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="merchant-good-editor-title"
            className="mh-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="merchant-good-editor-title" className="text-sm font-semibold text-[var(--mh-ink)]">
                编辑商品：{editingGood.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingGood(null)}
                className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
              >
                关闭
              </button>
            </div>

            {editGoodError && (
              <div role="alert" className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-danger-tint)] p-3 text-xs text-[var(--mh-danger)]">
                {editGoodError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveGoodEdit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-2 space-y-1 text-xs text-[var(--mh-muted)]">
                  <span>商品名称</span>
                  <input
                    data-modal-autofocus
                    required
                    maxLength={120}
                    value={editGoodName}
                    onChange={(e) => setEditGoodName(e.target.value)}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm text-[var(--mh-ink)]"
                  />
                </label>
                <label className="space-y-1 text-xs text-[var(--mh-muted)]">
                  <span>总库存（预占 {editingGood.reservedQty}）</span>
                  <input
                    required
                    type="number"
                    min={0}
                    step={1}
                    value={editGoodStock}
                    onChange={(e) => setEditGoodStock(e.target.value)}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm text-[var(--mh-ink)]"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs text-[var(--mh-muted)]">
                <span>商品说明</span>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={editGoodDesc}
                  onChange={(e) => setEditGoodDesc(e.target.value)}
                  className="mh-focus w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs text-[var(--mh-ink)]"
                />
              </label>

              {editGoodListings.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[var(--mh-ink)]">各场次定价</div>
                  {editGoodListings.map((ls, idx) => (
                    <div
                      key={ls.listingId}
                      className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--mh-ink)]">
                          {ls.eventName} ({ls.currency})
                        </span>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ls.isListed}
                            onChange={(e) =>
                              setEditGoodListings((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, isListed: e.target.checked } : r,
                                ),
                              )
                            }
                          />
                          <span>在售</span>
                        </label>
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <MerchantField label="单价">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={ls.price}
                            onChange={(e) =>
                              setEditGoodListings((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, price: e.target.value } : r,
                                ),
                              )
                            }
                            className="mh-focus min-w-0 w-32 h-9 px-2.5 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                          />
                        </MerchantField>
                        <button
                          type="button"
                          onClick={() =>
                            setEditGoodListings((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, tiers: [...r.tiers, { quantity: "2", price: "" }] }
                                  : r,
                              ),
                            )
                          }
                          className="h-9 text-xs font-medium text-[var(--mh-accent-text)] cursor-pointer"
                        >
                          + 阶梯价
                        </button>
                      </div>
                      {ls.tiers.map((t, tIdx) => (
                        <div key={tIdx} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 items-end">
                          <MerchantField label="件数">
                            <input
                              type="number"
                              min={2}
                              max={100000}
                              value={t.quantity}
                              onChange={(e) =>
                                setEditGoodListings((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          tiers: r.tiers.map((tr, ti) =>
                                            ti === tIdx ? { ...tr, quantity: e.target.value } : tr,
                                          ),
                                        }
                                      : r,
                                  ),
                                )
                              }
                              className="mh-focus min-w-0 h-8 px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                            />
                          </MerchantField>
                          <MerchantField label="总价">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={t.price}
                              onChange={(e) =>
                                setEditGoodListings((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          tiers: r.tiers.map((tr, ti) =>
                                            ti === tIdx ? { ...tr, price: e.target.value } : tr,
                                          ),
                                        }
                                      : r,
                                  ),
                                )
                              }
                              className="mh-focus min-w-0 h-8 px-2 rounded-[var(--mh-radius-control)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                            />
                          </MerchantField>
                          <button
                            type="button"
                            onClick={() =>
                              setEditGoodListings((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, tiers: r.tiers.filter((_, ti) => ti !== tIdx) }
                                    : r,
                                ),
                              )
                            }
                            className="px-2 h-8 text-xs text-[var(--mh-danger)] cursor-pointer"
                          >
                            移除
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : "保存"}
              </button>
            </form>

            {/* 新增其他活动上架 */}
            {availableEventsForEditingGood.length > 0 && (
              <div className="pt-4 border-t border-[var(--mh-border)] space-y-2.5 text-xs">
                <div className="font-semibold text-[var(--mh-ink)]">上架到其他活动</div>
                <div className="grid grid-cols-1 items-end sm:grid-cols-3 gap-2">
                  <MerchantField label="活动">
                    <select
                      value={addListingEventId}
                      onChange={(e) => setAddListingEventId(e.target.value)}
                      className="mh-focus min-w-0 h-9 px-2.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                    >
                      {availableEventsForEditingGood.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name} ({ev.currency})
                        </option>
                      ))}
                    </select>
                  </MerchantField>
                  <MerchantField label="售价">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={addListingPrice}
                      onChange={(e) => setAddListingPrice(e.target.value)}
                      className="mh-focus min-w-0 h-9 px-2.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                    />
                  </MerchantField>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAddListingToGood()}
                    className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs font-medium cursor-pointer"
                  >
                    + 添加上架
                  </button>
                </div>
              </div>
            )}

            {/* 商品图片管理 */}
            <div className="pt-4 border-t border-[var(--mh-border)] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--mh-ink)]">
                  商品图片（{editingGood.images.length} / 8）
                </span>
              </div>
              {editingGood.images.length === 0 ? (
                <div className="text-xs text-[var(--mh-muted)]">暂无图片</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {editingGood.images.map((img, idx) => (
                    <div
                      key={img.id}
                      className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-border)] p-2 space-y-1.5"
                    >
                      <SafeImg
                        src={img.url}
                        alt={`${editingGood.name} 图${idx + 1}`}
                        className="w-full h-24 rounded-[var(--mh-radius-control)] object-cover bg-[var(--mh-subtle)]"
                      />
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <button
                          type="button"
                          disabled={idx === 0 || submitting}
                          onClick={() => void handleMoveGoodImage(idx, -1)}
                          className="px-1.5 py-0.5 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)] disabled:opacity-35 cursor-pointer"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={idx === editingGood.images.length - 1 || submitting}
                          onClick={() => void handleMoveGoodImage(idx, 1)}
                          className="px-1.5 py-0.5 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)] disabled:opacity-35 cursor-pointer"
                        >
                          →
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleDeleteGoodImage(img.id)}
                          className="px-1.5 py-0.5 rounded-[var(--mh-radius-control)] text-[var(--mh-danger)] hover:bg-[var(--mh-danger-tint)] cursor-pointer"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {editingGood.images.length < 8 && (
                <div className="flex flex-wrap items-end gap-2 text-xs">
                  <MerchantField label="上传新图片" className="flex-[1_1_180px]">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) => setEditGoodFiles(Array.from(e.target.files || []))}
                      className="min-w-0 text-xs"
                    />
                  </MerchantField>
                  <button
                    type="button"
                    disabled={submitting || editGoodFiles.length === 0}
                    onClick={() => void handleUploadGoodImages()}
                    className="mh-btn-secondary mh-focus px-4 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    上传
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
