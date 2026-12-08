"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import { useMarketplace } from "@/components/marketplace-provider";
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

type TabId =
  | "events"
  | "goods"
  | "bundles"
  | "orders"
  | "reports"
  | "paycodes"
  | "sales"
  | "settings";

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
  const { user, loadingUser, showToast } = useMarketplace();
  const [tab, setTab] = useState<TabId>("events");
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
  const [reportDate, setReportDate] = useState("");
  const [report, setReport] = useState<DailyReport | null>(null);
  const [reportNotGenerated, setReportNotGenerated] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportLoading, setReportLoading] = useState(false);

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

  // Goods create form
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
  const [bundles, setBundles] = useState<StaffBundle[]>([]);
  const [bundlesLoading, setBundlesLoading] = useState(false);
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
  const [bundleImageMode, setBundleImageMode] = useState<"keep" | "replace" | "clear">("keep");
  const [bundleFile, setBundleFile] = useState<File | null>(null);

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

  const loadReportForDate = useCallback(async (date: string) => {
    if (!date) return;
    setReportLoading(true);
    setReportError("");
    setReportNotGenerated(false);
    try {
      const rep = await api.fetchDailyReport(date);
      setReport(rep);
    } catch (err) {
      setReport(null);
      if (err instanceof api.ApiError && err.status === 404 && err.code === "report_not_generated") {
        setReportNotGenerated(true);
      } else {
        setReportError(err instanceof Error ? err.message : "读取日报失败");
      }
    } finally {
      setReportLoading(false);
    }
  }, []);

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
  }, [showToast]);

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

  const refreshBundles = useCallback(
    async (targetEventId: string) => {
      if (!targetEventId) {
        setBundles([]);
        return;
      }
      setBundlesLoading(true);
      try {
        const res = await api.fetchStaffBundles(targetEventId);
        setBundles(res || []);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "加载组合套餐失败");
      } finally {
        setBundlesLoading(false);
      }
    },
    [showToast],
  );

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
        if (todayRes.today) {
          setReportDate((cur) => cur || todayRes.today);
          try {
            const rep = await api.fetchDailyReport(todayRes.today);
            if (active) {
              setReport(rep);
              setReportNotGenerated(false);
              setReportError("");
            }
          } catch (repErr) {
            if (!active) return;
            setReport(null);
            if (
              repErr instanceof api.ApiError &&
              repErr.status === 404 &&
              repErr.code === "report_not_generated"
            ) {
              setReportNotGenerated(true);
            } else {
              setReportError(repErr instanceof Error ? repErr.message : "读取日报失败");
            }
          }
        }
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
    if (loadingUser || !isShopAdmin || !bundleEventId) return;
    let active = true;
    void (async () => {
      setBundlesLoading(true);
      try {
        const res = await api.fetchStaffBundles(bundleEventId);
        if (active) setBundles(res || []);
      } catch (err) {
        if (active) showToast(err instanceof Error ? err.message : "加载组合套餐失败");
      } finally {
        if (active) setBundlesLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isShopAdmin, bundleEventId, showToast]);

  // Escape key closes Good Editor modal
  useEffect(() => {
    if (!editingGood) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditingGood(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingGood]);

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
    setBundleComponents([
      { goodId: goods[0]?.id || "", quantity: "1" },
      { goodId: goods[1]?.id || goods[0]?.id || "", quantity: "1" },
    ]);
    setBundleImageMode("keep");
    setBundleFile(null);
  }

  function startEditBundle(b: StaffBundle) {
    setEditingBundle(b);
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
    setBundleImageMode("keep");
    setBundleFile(null);
  }

  async function handleSaveBundle(e: React.FormEvent) {
    e.preventDefault();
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
      showToast("组合套餐须包含 2 至 20 种单品");
      return;
    }
    const seenGoods = new Set<string>();
    const parsedComponents: { goodId: string; quantity: number }[] = [];
    for (const comp of bundleComponents) {
      if (!comp.goodId) {
        showToast("请为每行套餐组成选择对应商品");
        return;
      }
      if (seenGoods.has(comp.goodId)) {
        showToast("套餐内同一商品请合并为一行并调整数量");
        return;
      }
      seenGoods.add(comp.goodId);
      const q = Number(comp.quantity);
      if (!Number.isInteger(q) || q < 1) {
        showToast("套餐内每种商品数量须为大于等于 1 的整数");
        return;
      }
      parsedComponents.push({ goodId: comp.goodId, quantity: q });
    }

    if (bundleFile) {
      const check = validateImageFiles([bundleFile], 1);
      if (check.error) {
        showToast(check.error);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (editingBundle) {
        const replaceImages = bundleImageMode !== "keep";
        if (bundleImageMode === "replace" && !bundleFile) {
          showToast("请选择要替换的封面图片，或选择“保持原图 / 清空封面图”");
          setSubmitting(false);
          return;
        }
        const filesToSend = bundleImageMode === "replace" && bundleFile ? [bundleFile] : [];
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
            replaceImages,
          },
          filesToSend,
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
          bundleFile ? [bundleFile] : [],
        );
        showToast("组合套餐已创建");
      }
      resetBundleForm();
      await refreshBundles(bundleEventId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存套餐失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOrderAction(orderId: string, action: "fulfill" | "cancel" | "refund") {
    try {
      if (action === "fulfill") await api.fulfillStaffOrder(orderId);
      else if (action === "cancel") await api.cancelStaffOrder(orderId);
      else await api.refundConfirmStaffOrder(orderId);
      await Promise.all([refreshOrders(), refreshCoreData()]);
      showToast("订单状态已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "订单操作失败");
    }
  }

  async function handleGenerateReport() {
    if (!reportDate) return;
    setReportLoading(true);
    setReportError("");
    setReportNotGenerated(false);
    try {
      const rep = await api.generateDailyReport(reportDate);
      setReport(rep);
      showToast(`${reportDate} 日报已生成`);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "生成日报失败");
      showToast(err instanceof Error ? err.message : "生成日报失败");
    } finally {
      setReportLoading(false);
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

  if (loadingUser) {
    return (
      <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">
        正在验证店主身份...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">请先登录店铺管理员账号</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          商家经营工作台仅限店铺管理员（shop_admin）访问。
        </p>
        <Link
          href="/login"
          className="mh-btn-primary mh-focus inline-flex items-center px-6 min-h-[42px] text-sm font-semibold"
        >
          前往登录
        </Link>
      </div>
    );
  }

  if (user.role !== "shop_admin") {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">
          商家工作台仅限店铺管理员（shop_admin）访问
        </h1>
        <p className="text-xs text-[var(--mh-muted)]">
          {user.role === "sales"
            ? "您当前是现场销售员账号，请前往「现场开单 POS」进行点选开单与收款核销。"
            : "当前账号权限不足，如需管理店铺请使用店主账号登录。"}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {user.role === "sales" && (
            <Link
              href="/counter"
              className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-sm font-semibold"
            >
              前往现场开单 (/counter)
            </Link>
          )}
          {user.role === "platform_admin" && (
            <Link
              href="/platform"
              className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-sm font-semibold"
            >
              前往平台治理台 (/platform)
            </Link>
          )}
          {user.role === "customer" && (
            <Link
              href="/"
              className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-sm font-semibold"
            >
              返回市集首页
            </Link>
          )}
          <Link
            href="/login"
            className="mh-btn-secondary mh-focus inline-flex items-center px-5 min-h-[42px] text-sm font-medium"
          >
            切换账号
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0">
      {workspaceError && (
        <div
          role="alert"
          className="mh-card p-4 bg-[var(--mh-danger-tint)] border-[var(--mh-danger)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--mh-danger)]"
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
            className="mh-btn-secondary mh-focus px-4 min-h-[36px] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {workspaceLoading ? "重试中..." : "重试加载"}
          </button>
        </div>
      )}

      <div className="mh-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]">
              商家经营工作台
            </span>
            {shop && (
              <>
                <span className="text-xs text-[var(--mh-muted)]">/shop/{shop.slug}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    shop.isEnabled
                      ? "bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                      : "bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
                  }`}
                >
                  {shop.isEnabled ? "店铺正常营业" : "店铺已被停用"}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold text-[var(--mh-ink)]">
            {shop?.name || (workspaceLoading ? "加载店铺资料..." : "店铺管理中心")}
          </h1>
          <p className="text-xs text-[var(--mh-muted)]">
            {shop?.featuredEvent
              ? `当前主推活动：${shop.featuredEvent.name}`
              : "按进行中的活动排期展示在售商品"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link
            href="/counter"
            className="mh-btn-primary mh-focus min-h-[42px] px-5 text-xs font-semibold inline-flex items-center"
          >
            打开现场收银开单 →
          </Link>
          {shop?.slug && (
            <Link
              href={`/shop/${encodeURIComponent(shop.slug)}`}
              className="mh-btn-secondary mh-focus min-h-[42px] px-4 text-xs font-medium inline-flex items-center"
            >
              查看公开店铺主页
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">活动场次</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">{events.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">店内商品 SKU / SPU</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">{goods.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">当前列表订单</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-accent)]">{orders.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">收款方式 / 店员数</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-trust)]">
            {payCodes.length} / {sales.length}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "events", label: `活动场次 (${events.length})` },
          { id: "goods", label: `商品与库存 (${goods.length})` },
          { id: "bundles", label: "组合套餐" },
          { id: "orders", label: `订单记录 (${orders.length})` },
          { id: "reports", label: "销售日报与导出" },
          { id: "paycodes", label: `收款方式 (${payCodes.length})` },
          { id: "sales", label: `销售账号 (${sales.length})` },
          { id: "settings", label: "店铺资料与操作留痕" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as TabId)}
            className={`mh-focus min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === item.id
                ? "bg-[var(--mh-ink)] text-white"
                : "bg-[var(--mh-surface)] border border-[var(--mh-border)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 1. 活动场次 */}
      {tab === "events" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleSaveEvent(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">
              {editingEventId ? "编辑活动" : "新建活动场次"}
            </h2>
            <input
              required
              placeholder="活动名称"
              value={eventForm.name}
              onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                aria-label="开始日期"
                value={eventForm.startsOn}
                onChange={(e) => setEventForm({ ...eventForm, startsOn: e.target.value })}
                className="mh-focus h-10 px-2.5 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
              <input
                type="date"
                required
                aria-label="结束日期"
                value={eventForm.endsOn}
                onChange={(e) => setEventForm({ ...eventForm, endsOn: e.target.value })}
                className="mh-focus h-10 px-2.5 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="城市"
                value={eventForm.city}
                onChange={(e) => setEventForm({ ...eventForm, city: e.target.value })}
                className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
              <input
                required
                placeholder="场馆"
                value={eventForm.venue}
                onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })}
                className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="摊位号"
                value={eventForm.boothNumber}
                onChange={(e) => setEventForm({ ...eventForm, boothNumber: e.target.value })}
                className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
              <select
                value={eventForm.currency}
                onChange={(e) => setEventForm({ ...eventForm, currency: e.target.value })}
                aria-label="活动币种"
                className="mh-focus h-10 px-2 rounded-[10px] border border-[var(--mh-border)] text-xs"
              >
                {!editingEventId && shop?.defaultCurrency && (
                  <option value="">跟随默认 ({shop.defaultCurrency})</option>
                )}
                <option value="MYR">MYR</option>
                <option value="SGD">SGD</option>
                <option value="CNY">CNY</option>
              </select>
              <select
                value={eventForm.status}
                onChange={(e) => setEventForm({ ...eventForm, status: e.target.value })}
                aria-label="活动状态"
                className="mh-focus h-10 px-2 rounded-[10px] border border-[var(--mh-border)] text-xs"
              >
                <option value="scheduled">即将开始</option>
                <option value="live">进行中</option>
                <option value="ended">已结束</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="mh-btn-primary mh-focus flex-1 min-h-[40px] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : editingEventId ? "保存更新" : "创建活动"}
              </button>
              {editingEventId && (
                <button
                  type="button"
                  onClick={resetEventForm}
                  className="mh-btn-secondary mh-focus px-3 min-h-[40px] text-xs cursor-pointer"
                >
                  取消
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {events.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无活动场次，请在左侧表单创建第一个活动场次。
              </div>
            ) : (
              events.map((ev) => {
                const isFeatured = shop?.featuredEvent?.id === ev.id;
                return (
                  <div
                    key={ev.id}
                    className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[var(--mh-ink)]">{ev.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                          {eventStatusLabel(ev.status)}
                        </span>
                        {isFeatured && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-accent-tint)] text-[var(--mh-accent)] font-medium">
                            主推中
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--mh-muted)]">
                        {ev.startsOn} ~ {ev.endsOn} · {ev.city} {ev.venue} · 摊位{" "}
                        {ev.boothNumber || "-"} · {ev.currency}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleFeaturedToggle(ev.id)}
                        className="mh-btn-secondary mh-focus px-3 min-h-[40px] text-xs cursor-pointer"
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
                        className="mh-btn-secondary mh-focus px-3 min-h-[40px] text-xs cursor-pointer"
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreateGood(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">发布新商品到活动</h2>
            <select
              value={goodForm.eventId}
              onChange={(e) => setGoodForm({ ...goodForm, eventId: e.target.value })}
              aria-label="选择上架活动"
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            >
              {events.length === 0 ? (
                <option value="">请先创建活动场次</option>
              ) : (
                events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({ev.currency})
                  </option>
                ))
              )}
            </select>
            <input
              required
              maxLength={120}
              placeholder="商品标题（1–120 字）"
              value={goodForm.name}
              onChange={(e) => setGoodForm({ ...goodForm, name: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <textarea
              rows={2}
              maxLength={4000}
              placeholder="商品描述与材质规格"
              value={goodForm.description}
              onChange={(e) => setGoodForm({ ...goodForm, description: e.target.value })}
              className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] text-[var(--mh-muted)]">
                <span>单价</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="单价"
                  value={goodForm.price}
                  onChange={(e) => setGoodForm({ ...goodForm, price: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs text-[var(--mh-ink)]"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[var(--mh-muted)]">
                <span>总库存（可为 0）</span>
                <input
                  required
                  type="number"
                  min={0}
                  step={1}
                  placeholder="总库存"
                  value={goodForm.totalStock}
                  onChange={(e) => setGoodForm({ ...goodForm, totalStock: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs text-[var(--mh-ink)]"
                />
              </label>
            </div>

            {/* 阶梯优惠 */}
            <div className="space-y-2 rounded-[10px] bg-[var(--mh-subtle)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--mh-ink)]">多件阶梯优惠（选填）</span>
                <button
                  type="button"
                  onClick={() => setGoodTiers((prev) => [...prev, { quantity: "2", price: "" }])}
                  className="text-xs font-semibold text-[var(--mh-accent)] cursor-pointer"
                >
                  + 添加阶梯
                </button>
              </div>
              {goodTiers.map((t, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                  <input
                    type="number"
                    min={2}
                    max={100000}
                    placeholder="件数(>=2)"
                    value={t.quantity}
                    onChange={(e) =>
                      setGoodTiers((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                      )
                    }
                    className="mh-focus h-9 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="总价"
                    value={t.price}
                    onChange={(e) =>
                      setGoodTiers((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, price: e.target.value } : r)),
                      )
                    }
                    className="mh-focus h-9 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setGoodTiers((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2 h-9 text-xs text-[var(--mh-danger)] cursor-pointer"
                  >
                    删除
                  </button>
                </div>
              ))}
            </div>

            <label className="block text-xs text-[var(--mh-muted)]">
              <span>上传商品图（选填，最多 8 张，JPG/PNG/WebP）</span>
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
                className="mt-1 block w-full text-xs"
              />
              {goodFiles.length > 0 && (
                <span className="mt-1 block text-[11px] text-[var(--mh-ink)]">
                  已选 {goodFiles.length} 张图片
                </span>
              )}
            </label>
            <button
              type="submit"
              disabled={submitting || events.length === 0}
              className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "提交中..." : "发布商品并提交审核"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {goods.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无商品记录，请在左侧发布第一个商品。
              </div>
            ) : (
              goods.map((g) => (
                <div key={g.id} className="mh-card p-4 space-y-3">
                  <div className="flex gap-3.5 items-start">
                    <SafeImg
                      src={resolveGoodImage(g.imageURL, g.images, g.id)}
                      fallbackSeed={g.id}
                      alt={g.name}
                      className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--mh-ink)]">{g.name}</h3>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                            {reviewStatusLabel(g.reviewStatus)}
                          </span>
                          <button
                            type="button"
                            onClick={() => openGoodEditor(g)}
                            className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                          >
                            编辑商品与图片
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--mh-muted)] line-clamp-2">
                        {g.description || "暂无简介"}
                      </p>
                      <div className="mh-tabular text-xs text-[var(--mh-muted)]">
                        总库存 {g.totalStock} · 已售 {g.soldQty} · 预占 {g.reservedQty} · 可售{" "}
                        {g.availableQty} · 图片 {g.images?.length || 0}/8
                      </div>
                      {g.reviewNote && (
                        <div className="text-xs text-[var(--mh-danger)]">
                          审核备注：{g.reviewNote}
                        </div>
                      )}
                    </div>
                  </div>
                  {g.listings && g.listings.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--mh-border)]">
                      {g.listings.map((ls) => (
                        <div
                          key={ls.listingId}
                          className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate text-[var(--mh-ink)]">
                              {ls.eventName}
                            </div>
                            <div className="mh-tabular text-[var(--mh-muted)]">
                              {formatMoney(ls.currency, ls.unitPriceMinor)} · 余 {ls.remaining}
                              {ls.priceTiers?.length > 0 && ` · ${ls.priceTiers.length} 档阶梯`}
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
                            className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer shrink-0"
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
          </div>
        </div>
      )}

      {/* 3. 组合套餐 */}
      {tab === "bundles" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleSaveBundle(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">
              {editingBundle ? `编辑组合套餐：${editingBundle.name}` : "新建固定组合套餐"}
            </h2>
            {editingBundle && (
              <div className="rounded-[10px] bg-[var(--mh-warn-tint)] p-2.5 text-xs text-[var(--mh-warn)]">
                注意：修改并保存组合套餐后，其审核状态将重置为「待审核」，需平台管理员重新审核放行后才可售卖。
              </div>
            )}
            <select
              value={bundleEventId}
              disabled={Boolean(editingBundle)}
              onChange={(e) => setBundleEventId(e.target.value)}
              aria-label="选择套餐所属活动"
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs disabled:opacity-60"
            >
              {events.length === 0 ? (
                <option value="">暂无活动场次</option>
              ) : (
                events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} ({ev.currency})
                  </option>
                ))
              )}
            </select>
            <input
              required
              maxLength={120}
              placeholder="套餐名称"
              value={bundleForm.name}
              onChange={(e) => setBundleForm({ ...bundleForm, name: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <textarea
              rows={2}
              maxLength={4000}
              placeholder="套餐简介与包含说明"
              value={bundleForm.description}
              onChange={(e) => setBundleForm({ ...bundleForm, description: e.target.value })}
              className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            <div className="grid grid-cols-2 gap-2 items-center">
              <label className="space-y-1 text-[11px] text-[var(--mh-muted)]">
                <span>套餐一口价</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={bundleForm.price}
                  onChange={(e) => setBundleForm({ ...bundleForm, price: e.target.value })}
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs text-[var(--mh-ink)]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs pt-4">
                <input
                  type="checkbox"
                  checked={bundleForm.isListed}
                  onChange={(e) => setBundleForm({ ...bundleForm, isListed: e.target.checked })}
                />
                <span>在本场上架</span>
              </label>
            </div>
            <p className="text-[11px] text-[var(--mh-muted)]">
              组合套餐使用固定售价，不可额外设置阶梯优惠。
            </p>

            {/* 套餐组成商品 */}
            <div className="space-y-2 rounded-[10px] bg-[var(--mh-subtle)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--mh-ink)]">
                  套餐组成（2–20 种商品）
                </span>
                {bundleComponents.length < 20 && (
                  <button
                    type="button"
                    onClick={() =>
                      setBundleComponents((prev) => [...prev, { goodId: "", quantity: "1" }])
                    }
                    className="text-xs font-semibold text-[var(--mh-accent)] cursor-pointer"
                  >
                    + 添加组成
                  </button>
                )}
              </div>
              {bundleComponents.map((comp, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_72px_auto] gap-1.5 items-center">
                  <select
                    value={comp.goodId}
                    onChange={(e) =>
                      setBundleComponents((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, goodId: e.target.value } : r)),
                      )
                    }
                    className="mh-focus h-9 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs min-w-0"
                  >
                    <option value="">选择商品...</option>
                    {goods.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} (可售 {g.availableQty})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={comp.quantity}
                    onChange={(e) =>
                      setBundleComponents((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                      )
                    }
                    className="mh-focus h-9 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                  />
                  {bundleComponents.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setBundleComponents((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="px-2 h-9 text-xs text-[var(--mh-danger)] cursor-pointer"
                    >
                      删
                    </button>
                  )}
                </div>
              ))}
            </div>

            {editingBundle ? (
              <div className="space-y-2 text-xs">
                <span className="block font-medium text-[var(--mh-ink)]">封面图片处理</span>
                <select
                  value={bundleImageMode}
                  onChange={(e) => {
                    const mode = e.target.value as "keep" | "replace" | "clear";
                    setBundleImageMode(mode);
                    if (mode !== "replace") setBundleFile(null);
                  }}
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
                >
                  <option value="keep">保留现有封面图片</option>
                  <option value="replace">上传新封面图片（替换旧图）</option>
                  <option value="clear">清空现有封面图片</option>
                </select>
                {bundleImageMode === "replace" && (
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setBundleFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs"
                  />
                )}
              </div>
            ) : (
              <label className="block text-xs text-[var(--mh-muted)]">
                <span>套餐封面图（选填，最多 1 张）</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setBundleFile(e.target.files?.[0] || null)}
                  className="mt-1 block w-full text-xs"
                />
              </label>
            )}

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting || events.length === 0 || goods.length < 2}
                className="mh-btn-primary mh-focus flex-1 min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : editingBundle ? "保存套餐更新" : "创建组合套餐"}
              </button>
              {editingBundle && (
                <button
                  type="button"
                  onClick={resetBundleForm}
                  className="mh-btn-secondary mh-focus px-3 min-h-[42px] text-xs cursor-pointer"
                >
                  取消
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 space-y-3">
            <div className="mh-card p-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--mh-ink)]">按活动场次查看套餐</span>
              <div className="flex items-center gap-2">
                <select
                  value={bundleEventId}
                  onChange={(e) => {
                    setBundleEventId(e.target.value);
                    if (editingBundle) resetBundleForm();
                  }}
                  aria-label="筛选活动场次套餐"
                  className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
                >
                  {events.length === 0 ? (
                    <option value="">暂无活动场次</option>
                  ) : (
                    events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.currency})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void refreshBundles(bundleEventId)}
                  className="mh-btn-secondary mh-focus px-3 min-h-[40px] text-xs cursor-pointer"
                >
                  刷新
                </button>
              </div>
            </div>

            {bundlesLoading ? (
              <div className="mh-card p-8 text-center text-xs text-[var(--mh-muted)]">
                正在加载组合套餐...
              </div>
            ) : bundles.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                该活动场次暂无组合套餐，可在左侧创建。
              </div>
            ) : (
              bundles.map((b) => (
                <div key={b.bundleListingId} className="mh-card p-4 space-y-2.5">
                  <div className="flex gap-3.5 items-start">
                    <SafeImg
                      src={resolveGoodImage(b.imageURL, b.images, b.bundleListingId)}
                      fallbackSeed={b.bundleListingId}
                      alt={b.name}
                      className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--mh-ink)]">{b.name}</h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                            {reviewStatusLabel(b.reviewStatus)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-subtle)] text-[var(--mh-muted)]">
                            {b.isListed ? "已上架" : "已下架"}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditBundle(b)}
                            className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                          >
                            编辑
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--mh-muted)] line-clamp-2">
                        {b.description || "暂无简介"}
                      </p>
                      <div className="mh-tabular text-xs text-[var(--mh-accent)] font-bold">
                        {b.priceLabel || formatMoney(b.currency, b.unitPriceMinor)} · 最多可售{" "}
                        {b.remaining} 套
                      </div>
                      {b.reviewNote && (
                        <div className="text-xs text-[var(--mh-danger)]">
                          审核备注：{b.reviewNote}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--mh-border)] text-xs">
                    {(b.components || []).map((c, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-[8px] bg-[var(--mh-subtle)] text-[var(--mh-ink)]"
                      >
                        {c.name} × {c.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 4. 订单记录 */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-center gap-3">
            <select
              value={orderStatus}
              onChange={(e) => {
                setOrderStatus(e.target.value);
                setOrderPage(1);
              }}
              aria-label="按订单状态筛选"
              className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            >
              <option value="">全部状态</option>
              <option value="pending">待付款</option>
              <option value="paid">已收款</option>
              <option value="fulfilled">已交付</option>
              <option value="refund_required">待退款处理</option>
              <option value="cancelled">已取消</option>
              <option value="expired">预留已过期</option>
            </select>
            <input
              type="date"
              max={reportToday || undefined}
              value={orderDate}
              onChange={(e) => {
                setOrderDate(e.target.value);
                setOrderPage(1);
              }}
              aria-label="按订单日期筛选"
              className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="搜索订单号 / 活动 / 经手人..."
              className="mh-focus flex-1 min-w-[180px] h-10 px-3 rounded-[10px] bg-[var(--mh-subtle)] text-xs"
            />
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
                清除筛选
              </button>
            )}
            <button
              type="button"
              disabled={ordersLoading}
              onClick={() => void refreshOrders()}
              className="mh-btn-secondary mh-focus px-4 min-h-[40px] text-xs cursor-pointer disabled:opacity-50"
            >
              {ordersLoading ? "加载中..." : "刷新列表"}
            </button>
          </div>

          {ordersLoading && orders.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              正在查询订单列表...
            </div>
          ) : orders.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              暂无匹配的订单记录
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const groups = ord.pricingGroups ?? [];
                return (
                  <div key={ord.id} className="mh-card p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mh-tabular font-bold text-sm text-[var(--mh-ink)]">
                          #{ord.number}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                          {orderStatusLabel(ord.status)}
                        </span>
                        <span className="text-xs text-[var(--mh-muted)]">
                          {ord.eventName} · {ord.boothName || "现场顾客"}
                        </span>
                      </div>
                      <div className="mh-tabular text-base font-bold text-[var(--mh-accent)]">
                        {ord.priceLabel || formatMoney(ord.currency, ord.totalMinor)}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-[var(--mh-muted)]">
                      {ord.lines.map((ln, idx) => (
                        <span key={idx} className="px-2.5 py-1 rounded-[8px] bg-[var(--mh-subtle)]">
                          {ln.goodName} × {ln.qty}
                        </span>
                      ))}
                      {groups.map((grp, gIdx) => (
                        <span
                          key={`g-${gIdx}`}
                          className="px-2.5 py-1 rounded-[8px] bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                        >
                          {grp.name}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--mh-border)] text-xs text-[var(--mh-muted)]">
                      <span>
                        开单：{ord.openedByLogin || "-"} · 收款：{ord.payCodeName || "-"} (
                        {ord.paidByLogin || "-"}) · {formatDateTime(ord.createdAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        {ord.status === "paid" && (
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(ord.id, "fulfill")}
                            className="mh-btn-primary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                          >
                            标记交付
                          </button>
                        )}
                        {(ord.status === "pending" ||
                          ord.status === "paid" ||
                          ord.status === "fulfilled") && (
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(ord.id, "cancel")}
                            className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                          >
                            取消订单
                          </button>
                        )}
                        {ord.status === "refund_required" && (
                          <button
                            type="button"
                            onClick={() => void handleOrderAction(ord.id, "refund")}
                            className="mh-btn-dark mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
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
                    className="mh-btn-secondary mh-focus px-4 min-h-[40px] cursor-pointer disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <span className="mh-tabular text-[var(--mh-muted)]">第 {orderPage} 页</span>
                  <button
                    type="button"
                    disabled={!orderHasMore || ordersLoading}
                    onClick={() => setOrderPage((p) => p + 1)}
                    className="mh-btn-secondary mh-focus px-4 min-h-[40px] cursor-pointer disabled:opacity-40"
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
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-center gap-3">
            <input
              type="date"
              max={reportToday || undefined}
              value={reportDate}
              onChange={(e) => {
                setReportDate(e.target.value);
                void loadReportForDate(e.target.value);
              }}
              aria-label="选择日报日期"
              className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            {reportTimezone && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--mh-subtle)] text-[11px] text-[var(--mh-muted)]">
                营业时区：{reportTimezone}
                {reportToday ? `（今日 ${reportToday}）` : ""}
              </span>
            )}
            <button
              type="button"
              disabled={reportLoading || !reportDate}
              onClick={() => void handleGenerateReport()}
              className="mh-btn-primary mh-focus px-4 min-h-[40px] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {reportLoading ? "计算中..." : "生成 / 刷新当日日报"}
            </button>
            {report && (
              <div className="flex flex-wrap gap-2">
                {(report.currencies && report.currencies.length > 0
                  ? report.currencies.map((c) => c.currency)
                  : [report.currency]
                ).map((cur) => (
                  <a
                    key={cur}
                    href={api.exportDailyReportCsvUrl(report.date, cur)}
                    className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] text-xs font-medium inline-flex items-center"
                  >
                    导出 {cur} CSV
                  </a>
                ))}
              </div>
            )}
          </div>

          {reportError ? (
            <div className="mh-card p-6 bg-[var(--mh-danger-tint)] text-[var(--mh-danger)] text-sm">
              {reportError}
            </div>
          ) : report ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">净营业额 ({report.currency})</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-accent)]">
                    {formatMoney(report.currency, report.revenueMinor)}
                  </div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">已付款订单 / 售出件数</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">
                    {report.paidOrders} 单 / {report.itemsSold} 件
                  </div>
                  <div className="text-[11px] text-[var(--mh-muted)] mt-0.5">
                    总单 {report.orders} · 待付 {report.pendingOrders} · 退款 {report.refundOrders}
                  </div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">优惠立减</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-trust)]">
                    {formatMoney(report.currency, report.discountMinor)}
                  </div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">客单均价 / 待退金额</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">
                    {formatMoney(report.currency, report.averageMinor)} /{" "}
                    {formatMoney(report.currency, report.refundMinor)}
                  </div>
                  {(report.cashTenderedOrders ?? 0) > 0 && (
                    <div className="text-[11px] text-[var(--mh-muted)] mt-0.5">
                      现金实收 {report.cashTenderedOrders} 单 · 溢短款{" "}
                      {formatMoney(report.currency, report.cashOverShortMinor)}
                    </div>
                  )}
                </div>
              </div>

              {report.currencies && report.currencies.length > 0 && (
                <div className="mh-card p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">分币种营业汇总</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    {report.currencies.map((c) => (
                      <div key={c.currency} className="rounded-[10px] bg-[var(--mh-subtle)] p-3 space-y-1">
                        <div className="flex justify-between font-bold text-[var(--mh-ink)]">
                          <span>{c.currency}</span>
                          <span className="mh-tabular">
                            {formatMoney(c.currency, c.revenueMinor)}
                          </span>
                        </div>
                        <div className="mh-tabular text-[var(--mh-muted)]">
                          总单 {c.orders} · 已付 {c.paidOrders} · 优惠{" "}
                          {formatMoney(c.currency, c.discountMinor)}
                        </div>
                        <div className="mh-tabular text-[var(--mh-muted)]">
                          退款 {formatMoney(c.currency, c.refundMinor)}
                          {(c.cashTenderedOrders ?? 0) > 0 &&
                            ` · 现金找零单 ${c.cashTenderedOrders} (溢短 ${formatMoney(c.currency, c.cashOverShortMinor)})`}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {report.events && report.events.length > 0 && (
                <div className="mh-card p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">按活动场次汇总</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {report.events.map((ev) => (
                      <div
                        key={`${ev.eventId}-${ev.currency}`}
                        className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-[var(--mh-ink)]">{ev.name}</div>
                          <div className="text-[var(--mh-muted)]">
                            {ev.orders} 单 · 优惠 {formatMoney(ev.currency, ev.discountMinor)}
                          </div>
                        </div>
                        <span className="mh-tabular font-bold text-[var(--mh-accent)]">
                          {formatMoney(ev.currency, ev.revenueMinor)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {report.topGoods && report.topGoods.length > 0 && (
                <div className="mh-card p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">热销商品排行</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {report.topGoods.map((tg, i) => (
                      <div
                        key={i}
                        className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex justify-between gap-2"
                      >
                        <span className="truncate font-medium text-[var(--mh-ink)]">
                          {tg.name}（{tg.quantity} 件）
                        </span>
                        <span className="mh-tabular font-bold shrink-0">
                          {formatMoney(tg.currency, tg.revenueMinor)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {report.payCodes && report.payCodes.length > 0 && (
                <div className="mh-card p-5 space-y-2.5">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">收款方式汇总</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    {report.payCodes.map((pc, i) => (
                      <div key={i} className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex justify-between">
                        <span>
                          {pc.name}（{pc.orders} 单）
                        </span>
                        <span className="mh-tabular font-bold">
                          {formatMoney(pc.currency, pc.revenueMinor)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              {reportNotGenerated
                ? "该日期尚未生成日报，点击上方“生成 / 刷新当日日报”即可生成快照。"
                : "请选择日期并加载日报。"}
            </div>
          )}
        </div>
      )}

      {/* 6. 收款方式 */}
      {tab === "paycodes" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreatePayCode(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">添加收款方式</h2>
            <select
              value={payForm.kind}
              onChange={(e) =>
                setPayForm({
                  ...payForm,
                  kind: e.target.value as "cash" | "qr",
                  currency: e.target.value === "cash" ? "" : payForm.currency,
                })
              }
              aria-label="收款类型"
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            >
              <option value="cash">现金收款</option>
              <option value="qr">收款码图片</option>
            </select>
            <input
              required
              maxLength={40}
              placeholder="方式名称（如 现金 / 微信收款码）"
              value={payForm.name}
              onChange={(e) => setPayForm({ ...payForm, name: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            {payForm.kind === "cash" ? (
              <p className="text-[11px] text-[var(--mh-muted)] rounded-[8px] bg-[var(--mh-subtle)] px-3 py-2">
                现金方式创建时默认适用全币种；如需限定单一币种，请在创建后点击“编辑”修改。
              </p>
            ) : (
              <>
                <select
                  value={payForm.currency}
                  onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })}
                  aria-label="收款码适用币种"
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
                >
                  <option value="">通用币种（全币种适用）</option>
                  <option value="MYR">MYR</option>
                  <option value="SGD">SGD</option>
                  <option value="CNY">CNY</option>
                </select>
                <label className="block text-xs text-[var(--mh-muted)]">
                  <span>选择二维码图片（JPG/PNG/WebP）</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setPayFile(e.target.files?.[0] || null)}
                    className="mt-1 block w-full text-xs"
                  />
                </label>
              </>
            )}
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={payForm.isDefault}
                onChange={(e) => setPayForm({ ...payForm, isDefault: e.target.checked })}
              />
              <span>设为收银台默认方式</span>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "保存中..." : "添加收款方式"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {editingPayCode && (
              <form
                onSubmit={(e) => void handleSavePayCodeEdit(e)}
                className="mh-card p-4 space-y-3 border-[var(--mh-accent)]"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">
                    编辑收款方式：{editingPayCode.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingPayCode(null)}
                    className="text-xs text-[var(--mh-muted)] cursor-pointer"
                  >
                    关闭
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    required
                    maxLength={40}
                    value={editPayForm.name}
                    onChange={(e) => setEditPayForm({ ...editPayForm, name: e.target.value })}
                    className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
                  />
                  <select
                    value={editPayForm.currency}
                    onChange={(e) => setEditPayForm({ ...editPayForm, currency: e.target.value })}
                    className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
                  >
                    <option value="">全币种适用</option>
                    <option value="MYR">MYR</option>
                    <option value="SGD">SGD</option>
                    <option value="CNY">CNY</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editPayForm.isDefault}
                      onChange={(e) =>
                        setEditPayForm({ ...editPayForm, isDefault: e.target.checked })
                      }
                    />
                    <span>默认方式</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editPayForm.isEnabled}
                      onChange={(e) =>
                        setEditPayForm({ ...editPayForm, isEnabled: e.target.checked })
                      }
                    />
                    <span>已启用</span>
                  </label>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="mh-btn-primary mh-focus px-4 min-h-[36px] text-xs font-semibold cursor-pointer ml-auto"
                  >
                    保存修改
                  </button>
                </div>
              </form>
            )}

            {payCodes.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无收款方式，请在左侧添加现金或二维码收款方式。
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
                          className="w-12 h-12 rounded-[8px] object-contain border border-[var(--mh-border)] bg-white shrink-0"
                          fallbackNode={
                            <div className="w-12 h-12 rounded-[8px] bg-[var(--mh-subtle)] border border-[var(--mh-border)] flex items-center justify-center text-[10px] text-[var(--mh-muted)] text-center px-1 shrink-0">
                              码图不可用
                            </div>
                          }
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-[var(--mh-ink)] truncate">
                            {pc.name}
                          </span>
                          {pc.isDefault && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-accent-tint)] text-[var(--mh-accent)]">
                              默认
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--mh-muted)]">
                          {pc.kind === "cash" ? "现金" : "扫码"} · {pc.currency || "全币种"} ·{" "}
                          {pc.isEnabled ? "已启用" : "已停用"}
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
                        className="mh-btn-secondary mh-focus px-2.5 min-h-[36px] text-xs cursor-pointer"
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
                        className="mh-btn-secondary mh-focus px-2.5 min-h-[36px] text-xs cursor-pointer"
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreateSales(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">新建现场销售员账号</h2>
            <input
              required
              minLength={3}
              maxLength={32}
              placeholder="登录账号（3–32 位，无空格）"
              value={salesForm.loginName}
              onChange={(e) => setSalesForm({ ...salesForm, loginName: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <input
              required
              minLength={8}
              maxLength={72}
              type="password"
              placeholder="初始密码（8–72 位）"
              value={salesForm.password}
              onChange={(e) => setSalesForm({ ...salesForm, password: e.target.value })}
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[40px] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              创建销售员账号
            </button>
          </form>
          <div className="lg:col-span-2 space-y-2.5">
            {sales.length === 0 ? (
              <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
                暂无现场销售员账号，店主本人也可直接使用 /counter 开单。
              </div>
            ) : (
              sales.map((person) => (
                <div key={person.id} className="mh-card p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-[var(--mh-ink)]">{person.loginName}</div>
                      <div className="text-xs text-[var(--mh-muted)]">
                        {person.enabled ? "已启用（可登录 /counter 开单）" : "已停用"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetPwdUserId((cur) => (cur === person.id ? "" : person.id));
                          setResetPwdValue("");
                        }}
                        className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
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
                        className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs cursor-pointer"
                      >
                        {person.enabled ? "停用账号" : "重新启用"}
                      </button>
                    </div>
                  </div>
                  {resetPwdUserId === person.id && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--mh-border)]">
                      <input
                        type="password"
                        minLength={8}
                        maxLength={72}
                        placeholder="输入新密码（8–72 位）"
                        value={resetPwdValue}
                        onChange={(e) => setResetPwdValue(e.target.value)}
                        className="mh-focus flex-1 min-w-[160px] h-9 px-3 rounded-[8px] border border-[var(--mh-border)] text-xs"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleResetSalesPassword(person.id)}
                        className="mh-btn-primary mh-focus px-3 min-h-[36px] text-xs font-semibold cursor-pointer"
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <form onSubmit={(e) => void handleSaveShop(e)} className="mh-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--mh-ink)]">店铺公开资料</h2>
              {shop && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                    shop.isEnabled
                      ? "bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
                      : "bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
                  }`}
                >
                  状态（只读）：{shop.isEnabled ? "正常营业" : "已被平台停用"}
                </span>
              )}
            </div>
            <input
              required
              maxLength={80}
              value={shopForm.name}
              onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })}
              placeholder="店铺名称（1–80 字）"
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
            />
            <textarea
              rows={3}
              maxLength={2000}
              value={shopForm.notice}
              onChange={(e) => setShopForm({ ...shopForm, notice: e.target.value })}
              placeholder="店铺公告"
              className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                maxLength={120}
                value={shopForm.contact}
                onChange={(e) => setShopForm({ ...shopForm, contact: e.target.value })}
                placeholder="联系方式"
                className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
              <input
                maxLength={40}
                value={shopForm.boothNumber}
                onChange={(e) => setShopForm({ ...shopForm, boothNumber: e.target.value })}
                placeholder="默认摊位号（首尾勿留空格）"
                className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
              />
            </div>
            <select
              value={shopForm.defaultCurrency}
              onChange={(e) => setShopForm({ ...shopForm, defaultCurrency: e.target.value })}
              aria-label="店铺默认币种"
              className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            >
              <option value="MYR">默认币种 MYR (RM)</option>
              <option value="CNY">默认币种 CNY (¥)</option>
              <option value="SGD">默认币种 SGD (S$)</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? "保存中..." : "保存店铺资料"}
            </button>
          </form>

          <div className="mh-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--mh-ink)]">近期店铺操作留痕</h2>
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => void refreshAudit()}
                className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
              >
                {auditLoading ? "加载中..." : "刷新"}
              </button>
            </div>
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="搜索操作类型 / 操作人 / 对象..."
              className="mh-focus w-full h-10 px-3 rounded-[10px] bg-[var(--mh-subtle)] text-xs"
            />
            {auditLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--mh-muted)]">
                暂无匹配的操作留痕记录
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {auditLogs.map((log, i) => (
                  <div
                    key={i}
                    className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--mh-ink)]">{log.action}</div>
                      <div className="text-[var(--mh-muted)] truncate">
                        {log.actorLogin} · {log.subjectLabel || log.subjectId}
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
              <div className="flex items-center justify-between pt-2 border-t border-[var(--mh-border)] text-xs">
                <button
                  type="button"
                  disabled={auditPage <= 1 || auditLoading}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="mh-btn-secondary mh-focus px-3 min-h-[36px] cursor-pointer disabled:opacity-40"
                >
                  上一页
                </button>
                <span className="mh-tabular text-[var(--mh-muted)]">第 {auditPage} 页</span>
                <button
                  type="button"
                  disabled={!auditHasMore || auditLoading}
                  onClick={() => setAuditPage((p) => p + 1)}
                  className="mh-btn-secondary mh-focus px-3 min-h-[36px] cursor-pointer disabled:opacity-40"
                >
                  下一页
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 商品编辑器弹窗 */}
      {editingGood && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setEditingGood(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`编辑商品 ${editingGood.name}`}
            className="mh-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--mh-ink)]">
                编辑商品：{editingGood.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingGood(null)}
                className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
              >
                关闭
              </button>
            </div>

            {editGoodError && (
              <div className="rounded-[10px] bg-[var(--mh-danger-tint)] p-3 text-xs text-[var(--mh-danger)]">
                {editGoodError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveGoodEdit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-2 space-y-1 text-xs text-[var(--mh-muted)]">
                  <span>商品名称</span>
                  <input
                    required
                    maxLength={120}
                    value={editGoodName}
                    onChange={(e) => setEditGoodName(e.target.value)}
                    className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm text-[var(--mh-ink)]"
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
                    className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm text-[var(--mh-ink)]"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs text-[var(--mh-muted)]">
                <span>商品描述</span>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={editGoodDesc}
                  onChange={(e) => setEditGoodDesc(e.target.value)}
                  className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs text-[var(--mh-ink)]"
                />
              </label>

              {editGoodListings.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[var(--mh-ink)]">各场次价格与阶梯优惠</div>
                  {editGoodListings.map((ls, idx) => (
                    <div
                      key={ls.listingId}
                      className="rounded-[10px] bg-[var(--mh-subtle)] p-3 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[var(--mh-ink)]">
                          {ls.eventName} ({ls.currency})
                        </span>
                        <label className="flex items-center gap-1.5">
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
                      <div className="flex flex-wrap items-center gap-2">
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
                          className="mh-focus w-32 h-9 px-2.5 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                        />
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
                          className="text-xs font-semibold text-[var(--mh-accent)] cursor-pointer"
                        >
                          + 阶梯价
                        </button>
                      </div>
                      {ls.tiers.map((t, tIdx) => (
                        <div key={tIdx} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                          <input
                            type="number"
                            min={2}
                            max={100000}
                            placeholder="件数"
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
                            className="mh-focus h-8 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            placeholder="总价"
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
                            className="mh-focus h-8 px-2 rounded-[8px] border border-[var(--mh-border)] bg-white text-xs"
                          />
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
                            className="px-2 text-xs text-[var(--mh-danger)] cursor-pointer"
                          >
                            删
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
                className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "保存中..." : "保存商品基础信息与定价"}
              </button>
            </form>

            {/* 新增其他活动上架 */}
            {availableEventsForEditingGood.length > 0 && (
              <div className="pt-4 border-t border-[var(--mh-border)] space-y-2.5 text-xs">
                <div className="font-bold text-[var(--mh-ink)]">将该商品上架到其他活动场次</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={addListingEventId}
                    onChange={(e) => setAddListingEventId(e.target.value)}
                    className="mh-focus h-9 px-2.5 rounded-[8px] border border-[var(--mh-border)] text-xs"
                  >
                    {availableEventsForEditingGood.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name} ({ev.currency})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="售价"
                    value={addListingPrice}
                    onChange={(e) => setAddListingPrice(e.target.value)}
                    className="mh-focus h-9 px-2.5 rounded-[8px] border border-[var(--mh-border)] text-xs"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAddListingToGood()}
                    className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs font-medium cursor-pointer"
                  >
                    + 添加场次上架
                  </button>
                </div>
              </div>
            )}

            {/* 商品图片管理 */}
            <div className="pt-4 border-t border-[var(--mh-border)] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--mh-ink)]">
                  商品图片管理（{editingGood.images.length} / 8）
                </span>
              </div>
              {editingGood.images.length === 0 ? (
                <div className="text-xs text-[var(--mh-muted)]">暂无上传图片</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {editingGood.images.map((img, idx) => (
                    <div
                      key={img.id}
                      className="rounded-[10px] border border-[var(--mh-border)] p-2 space-y-1.5"
                    >
                      <SafeImg
                        src={img.url}
                        fallbackSeed={`${editingGood.id}-${img.id}`}
                        alt={`${editingGood.name} 图${idx + 1}`}
                        className="w-full h-24 rounded-[8px] object-cover bg-[var(--mh-subtle)]"
                      />
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <button
                          type="button"
                          disabled={idx === 0 || submitting}
                          onClick={() => void handleMoveGoodImage(idx, -1)}
                          className="px-1.5 py-1 rounded bg-[var(--mh-subtle)] disabled:opacity-35 cursor-pointer"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={idx === editingGood.images.length - 1 || submitting}
                          onClick={() => void handleMoveGoodImage(idx, 1)}
                          className="px-1.5 py-1 rounded bg-[var(--mh-subtle)] disabled:opacity-35 cursor-pointer"
                        >
                          →
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleDeleteGoodImage(img.id)}
                          className="px-1.5 py-1 rounded text-[var(--mh-danger)] hover:bg-[var(--mh-danger-tint)] cursor-pointer"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {editingGood.images.length < 8 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => setEditGoodFiles(Array.from(e.target.files || []))}
                    className="flex-1 min-w-[180px] text-xs"
                  />
                  <button
                    type="button"
                    disabled={submitting || editGoodFiles.length === 0}
                    onClick={() => void handleUploadGoodImages()}
                    className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    上传所选图片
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
