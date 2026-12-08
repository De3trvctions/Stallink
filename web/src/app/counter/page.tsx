"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import {
  eventStatusLabel,
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  resolveGoodImage,
  reviewStatusLabel,
} from "@/lib/format";
import {
  clearPendingOrderCommand,
  newClientOrderId,
  pendingOrderCommand,
  sendOrderCommand,
} from "@/lib/order-command";
import type {
  OrderQuote,
  PayCode,
  StaffBundle,
  StaffEvent,
  StaffListing,
  StaffOrder,
} from "@/lib/types";

type CreateOrderPayload = {
  clientOrderId: string;
  quoteId: string;
  expectedTotalMinor: number;
  boothName: string;
};

type UnresolvedCommand = {
  scope: string;
  label: string;
  retryKind: "create" | "pay" | "reserve" | "fulfill" | "cancel" | "refund";
};

function orderStatusBadgeClass(status: string): string {
  switch (status) {
    case "paid":
    case "fulfilled":
      return "bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]";
    case "refund_required":
    case "cancelled":
    case "expired":
      return "bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]";
    default:
      return "bg-[var(--mh-warn-tint)] text-[var(--mh-warn)]";
  }
}

export default function CounterPage() {
  const { user, loadingUser, showToast } = useMarketplace();
  const [events, setEvents] = useState<StaffEvent[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [initLoading, setInitLoading] = useState(false);
  const [eventId, setEventId] = useState("");
  const [listings, setListings] = useState<StaffListing[]>([]);
  const [bundles, setBundles] = useState<StaffBundle[]>([]);
  const [payCodes, setPayCodes] = useState<PayCode[]>([]);
  const [selectedPayCodeId, setSelectedPayCodeId] = useState("");
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "good" | "bundle">("all");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [bundleQty, setBundleQty] = useState<Record<string, number>>({});
  const [cartVersion, setCartVersion] = useState(1);
  const [boothName, setBoothName] = useState("");
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoteRefreshNonce, setQuoteRefreshNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeOrder, setActiveOrder] = useState<StaffOrder | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [unresolvedCmd, setUnresolvedCmd] = useState<UnresolvedCommand | null>(null);

  const [recentOrders, setRecentOrders] = useState<StaffOrder[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const quoteReqSeq = useRef(0);
  const isStaff = Boolean(user && (user.role === "shop_admin" || user.role === "sales"));

  const loadEventCatalog = useCallback(
    async (targetEventId: string) => {
      if (!targetEventId) return;
      setCatalogLoading(true);
      try {
        const [lRows, bRows] = await Promise.all([
          api.fetchEventListings(targetEventId),
          api.fetchEventBundles(targetEventId),
        ]);
        setListings(lRows || []);
        setBundles(bRows || []);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "读取场次目录失败");
      } finally {
        setCatalogLoading(false);
      }
    },
    [showToast],
  );

  const loadRecentOrders = useCallback(
    async (targetEventId: string, pageNum: number) => {
      if (!targetEventId) return;
      setOrdersLoading(true);
      try {
        const res = await api.fetchStaffOrders({ eventId: targetEventId, page: pageNum, limit: 8 });
        setRecentOrders(res.items || []);
        setOrdersHasMore(Boolean(res.hasMore));
        setOrdersPage(res.page || pageNum);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "读取近期订单失败");
      } finally {
        setOrdersLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (loadingUser || !isStaff) return;
    let active = true;
    void (async () => {
      setInitLoading(true);
      try {
        const [evRows, codeRows] = await Promise.all([
          api.fetchStaffEvents(),
          api.fetchStaffPayCodes(),
        ]);
        if (!active) return;
        const sorted = [
          ...evRows.filter((e) => e.status === "live"),
          ...evRows.filter((e) => e.status !== "live"),
        ];
        setEvents(sorted);
        setEventId((cur) => cur || sorted[0]?.id || "");
        const enabledCodes = codeRows.filter((c) => c.isEnabled);
        setPayCodes(enabledCodes);
        setSelectedPayCodeId((cur) => {
          if (cur && enabledCodes.some((c) => c.id === cur)) return cur;
          return enabledCodes.find((c) => c.isDefault)?.id || enabledCodes[0]?.id || "";
        });
      } catch (err) {
        if (active) {
          showToast(err instanceof Error ? err.message : "收银台初始化失败");
        }
      } finally {
        if (active) setInitLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadingUser, isStaff, showToast]);

  useEffect(() => {
    if (!isStaff || !eventId) return;
    let active = true;
    void (async () => {
      setCatalogLoading(true);
      setOrdersLoading(true);
      try {
        const [lRows, bRows, oRes] = await Promise.all([
          api.fetchEventListings(eventId),
          api.fetchEventBundles(eventId),
          api.fetchStaffOrders({ eventId, page: 1, limit: 8 }),
        ]);
        if (!active) return;
        setListings(lRows || []);
        setBundles(bRows || []);
        setRecentOrders(oRes.items || []);
        setOrdersHasMore(Boolean(oRes.hasMore));
        setOrdersPage(oRes.page || 1);
      } catch (err) {
        if (active) {
          showToast(err instanceof Error ? err.message : "读取场次数据失败");
        }
      } finally {
        if (active) {
          setCatalogLoading(false);
          setOrdersLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [isStaff, eventId, showToast]);

  const currentEvent = useMemo(() => events.find((e) => e.id === eventId), [events, eventId]);
  const currency = currentEvent?.currency || "MYR";

  const cartLines = useMemo(() => {
    const sLines = listings
      .filter((item) => (qty[item.listingId] ?? 0) > 0)
      .map((item) => ({ kind: "single" as const, listingId: item.listingId, qty: qty[item.listingId] }));
    const bLines = bundles
      .filter((b) => (bundleQty[b.bundleListingId] ?? 0) > 0)
      .map((b) => ({ kind: "bundle" as const, bundleListingId: b.bundleListingId, qty: bundleQty[b.bundleListingId] }));
    return [...sLines, ...bLines];
  }, [listings, bundles, qty, bundleQty]);

  const visibleQuote = cartLines.length === 0 ? null : quote;

  useEffect(() => {
    const seq = ++quoteReqSeq.current;
    if (!eventId || cartLines.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      setQuoteLoading(true);
      setQuoteError("");
      void api
        .createOrderQuote({ eventId, cartVersion, lines: cartLines })
        .then((res) => {
          if (seq !== quoteReqSeq.current) return;
          if (res.cartVersion === cartVersion) {
            setQuote(res);
            setNowMs(Date.now());
          }
        })
        .catch((err) => {
          if (seq !== quoteReqSeq.current) return;
          setQuote(null);
          setQuoteError(err instanceof Error ? err.message : "实时报价失败");
        })
        .finally(() => {
          if (seq === quoteReqSeq.current) setQuoteLoading(false);
        });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [eventId, cartVersion, cartLines, quoteRefreshNonce]);

  useEffect(() => {
    if (!visibleQuote) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [visibleQuote]);

  const quoteRemainingSec = useMemo(() => {
    if (!visibleQuote?.expiresAt) return null;
    const exp = Date.parse(visibleQuote.expiresAt);
    if (Number.isNaN(exp)) return null;
    return Math.ceil((exp - nowMs) / 1000);
  }, [visibleQuote, nowMs]);

  const isQuoteExpired = quoteRemainingSec !== null && quoteRemainingSec <= 0;

  const currentCreateScope = useMemo(
    () => (eventId ? `order.create:${eventId}:${cartVersion}` : ""),
    [eventId, cartVersion],
  );

  function clearStaleCreateScope() {
    if (currentCreateScope) {
      clearPendingOrderCommand(currentCreateScope);
    }
    setUnresolvedCmd((prev) => (prev?.retryKind === "create" ? null : prev));
  }

  function handleSelectEvent(nextEventId: string) {
    clearStaleCreateScope();
    setEventId(nextEventId);
    setQty({});
    setBundleQty({});
    setQuote(null);
    setQuoteError("");
    setQuoteLoading(false);
    setCartVersion((v) => v + 1);
    setOrdersPage(1);
  }

  function clearCart() {
    clearStaleCreateScope();
    setQty({});
    setBundleQty({});
    setQuote(null);
    setQuoteError("");
    setQuoteLoading(false);
    setCartVersion((v) => v + 1);
  }

  function refreshQuote() {
    if (!eventId || cartLines.length === 0) return;
    clearStaleCreateScope();
    setQuoteError("");
    setQuoteRefreshNonce((n) => n + 1);
  }

  function adjustSingle(item: StaffListing, delta: number) {
    if (delta > 0) {
      if (item.reviewStatus !== "approved") {
        showToast(`「${item.name}」当前状态为${reviewStatusLabel(item.reviewStatus)}，暂不可开单`);
        return;
      }
      if (!item.isListed || item.remaining <= 0) {
        showToast(`「${item.name}」已下架或无库存`);
        return;
      }
    }
    const current = qty[item.listingId] ?? 0;
    const nextVal = Math.max(0, Math.min(item.remaining, current + delta));
    if (nextVal === current) return;
    clearStaleCreateScope();
    setQty((prev) => ({ ...prev, [item.listingId]: nextVal }));
    setCartVersion((v) => v + 1);
  }

  function adjustBundle(bundle: StaffBundle, delta: number) {
    if (delta > 0) {
      if (bundle.reviewStatus !== "approved") {
        showToast(`套餐「${bundle.name}」当前状态为${reviewStatusLabel(bundle.reviewStatus)}，暂不可开单`);
        return;
      }
      if (!bundle.isListed || bundle.remaining <= 0) {
        showToast(`套餐「${bundle.name}」已下架或无库存`);
        return;
      }
    }
    const current = bundleQty[bundle.bundleListingId] ?? 0;
    const nextVal = Math.max(0, Math.min(bundle.remaining, current + delta));
    if (nextVal === current) return;
    clearStaleCreateScope();
    setBundleQty((prev) => ({ ...prev, [bundle.bundleListingId]: nextVal }));
    setCartVersion((v) => v + 1);
  }

  function selectCompatiblePayCodeForOrder(order: StaffOrder) {
    const isCompat = (c: PayCode) => !c.currency || c.currency === order.currency;
    const current = payCodes.find((c) => c.id === selectedPayCodeId);
    if (current && isCompat(current)) return;
    const next =
      payCodes.find((c) => c.isDefault && isCompat(c)) ||
      payCodes.find((c) => isCompat(c)) ||
      payCodes[0];
    if (next) setSelectedPayCodeId(next.id);
  }

  async function handleCreateOrder() {
    if (!visibleQuote || !eventId) {
      showToast("请等待报价完成或先点选商品");
      return;
    }
    if (isQuoteExpired) {
      showToast("报价已过期，正在为您刷新最新报价");
      refreshQuote();
      return;
    }
    const scope = `order.create:${eventId}:${cartVersion}`;
    const existing = pendingOrderCommand<CreateOrderPayload>(scope);
    const payload: CreateOrderPayload = {
      clientOrderId: existing?.body?.clientOrderId || newClientOrderId(),
      quoteId: visibleQuote.id,
      expectedTotalMinor: visibleQuote.totalMinor,
      boothName: boothName.trim() || "现场顾客",
    };

    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const order = await sendOrderCommand(scope, payload, (key, body) =>
        api.createStaffOrder(body, key),
      );
      setActiveOrder(order);
      selectCompatiblePayCodeForOrder(order);
      setQty({});
      setBundleQty({});
      setQuote(null);
      setQuoteError("");
      setBoothName("");
      setCartVersion((v) => v + 1);
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, 1)]);
      showToast(`订单 #${order.number} 已创建，请核收款项`);
    } catch (err) {
      if (err instanceof api.ApiError) {
        if (err.code === "quote_expired" || err.code === "quote_stale") {
          showToast(`${err.message}，正在自动刷新报价`);
          refreshQuote();
          return;
        }
        if (err.code === "command_payload_unresolved") {
          setUnresolvedCmd({ scope, label: "创建订单", retryKind: "create" });
          showToast(err.message);
          return;
        }
      }
      showToast(err instanceof Error ? err.message : "开单失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayOrder() {
    if (!activeOrder || !selectedPayCodeId) {
      showToast("请选择收款方式");
      return;
    }
    const chosenCode = payCodes.find((c) => c.id === selectedPayCodeId);
    if (chosenCode?.currency && chosenCode.currency !== activeOrder.currency) {
      showToast(`所选收款方式币种（${chosenCode.currency}）与订单币种（${activeOrder.currency}）不匹配`);
      return;
    }
    const scope = `order.pay:${activeOrder.id}`;
    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const paid = await sendOrderCommand(scope, { payCodeId: selectedPayCodeId }, (key, body) =>
        api.payStaffOrder(activeOrder.id, body.payCodeId, key),
      );
      setActiveOrder(paid);
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, ordersPage)]);
      showToast(`订单 #${paid.number} 已确认收款`);
    } catch (err) {
      if (err instanceof api.ApiError && err.code === "command_payload_unresolved") {
        setUnresolvedCmd({ scope, label: "确认收款", retryKind: "pay" });
      }
      showToast(err instanceof Error ? err.message : "确认收款失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReserveOrder() {
    if (!activeOrder) return;
    const scope = `order.reserve:${activeOrder.id}`;
    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const reserved = await sendOrderCommand(scope, {}, (key) =>
        api.reserveStaffOrder(activeOrder.id, key),
      );
      setActiveOrder(reserved);
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, ordersPage)]);
      showToast(`订单 #${reserved.number} 已预留库存`);
    } catch (err) {
      if (err instanceof api.ApiError && err.code === "command_payload_unresolved") {
        setUnresolvedCmd({ scope, label: "预留库存", retryKind: "reserve" });
      }
      showToast(err instanceof Error ? err.message : "预留库存失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFulfillOrder() {
    if (!activeOrder) return;
    const scope = `order.fulfill:${activeOrder.id}`;
    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const fulfilled = await sendOrderCommand(scope, {}, (key) =>
        api.fulfillStaffOrder(activeOrder.id, key),
      );
      setActiveOrder(fulfilled);
      await loadRecentOrders(eventId, ordersPage);
      showToast(`订单 #${fulfilled.number} 已标记交付`);
    } catch (err) {
      if (err instanceof api.ApiError && err.code === "command_payload_unresolved") {
        setUnresolvedCmd({ scope, label: "标记交付", retryKind: "fulfill" });
      }
      showToast(err instanceof Error ? err.message : "标记交付失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelOrder() {
    if (!activeOrder) return;
    const scope = `order.cancel:${activeOrder.id}`;
    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const cancelled = await sendOrderCommand(scope, {}, (key) =>
        api.cancelStaffOrder(activeOrder.id, key),
      );
      setActiveOrder(cancelled);
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, ordersPage)]);
      showToast(
        cancelled.status === "refund_required"
          ? `订单 #${cancelled.number} 已转为待退款处理`
          : `订单 #${cancelled.number} 已取消并释放库存`,
      );
    } catch (err) {
      if (err instanceof api.ApiError && err.code === "command_payload_unresolved") {
        setUnresolvedCmd({ scope, label: "取消订单", retryKind: "cancel" });
      }
      showToast(err instanceof Error ? err.message : "取消订单失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefundConfirmOrder() {
    if (!activeOrder) return;
    const scope = `order.refund_confirm:${activeOrder.id}`;
    setSubmitting(true);
    setUnresolvedCmd(null);
    try {
      const refunded = await sendOrderCommand(scope, {}, (key) =>
        api.refundConfirmStaffOrder(activeOrder.id, key),
      );
      setActiveOrder(refunded);
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, ordersPage)]);
      showToast(`订单 #${refunded.number} 已确认退款并关闭`);
    } catch (err) {
      if (err instanceof api.ApiError && err.code === "command_payload_unresolved") {
        setUnresolvedCmd({ scope, label: "确认退款", retryKind: "refund" });
      }
      showToast(err instanceof Error ? err.message : "确认退款失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInspectOrder(orderId: string) {
    try {
      const full = await api.fetchStaffOrder(orderId);
      setActiveOrder(full);
      selectCompatiblePayCodeForOrder(full);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "加载订单详情失败");
    }
  }

  function handleClearAndRetryUnresolved() {
    if (!unresolvedCmd) return;
    const retryKind = unresolvedCmd.retryKind;
    clearPendingOrderCommand(unresolvedCmd.scope);
    setUnresolvedCmd(null);
    if (retryKind === "create") void handleCreateOrder();
    else if (retryKind === "pay") void handlePayOrder();
    else if (retryKind === "reserve") void handleReserveOrder();
    else if (retryKind === "fulfill") void handleFulfillOrder();
    else if (retryKind === "cancel") void handleCancelOrder();
    else if (retryKind === "refund") void handleRefundConfirmOrder();
  }

  if (loadingUser) {
    return (
      <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">
        正在验证收银台权限...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">请先登录店铺或销售员账号</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          现场开单（POS）仅限店铺管理员（shop_admin）或现场销售员（sales）使用。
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

  if (user.role !== "shop_admin" && user.role !== "sales") {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">当前账号无权访问现场收银台</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          您的当前角色为「{user.role === "platform_admin" ? "平台管理员" : "顾客"}」，现场开单仅限店主或销售员账号。
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href={user.role === "platform_admin" ? "/platform" : "/"}
            className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-sm font-semibold"
          >
            {user.role === "platform_admin" ? "前往平台治理台" : "返回市集首页"}
          </Link>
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

  const qLower = search.trim().toLowerCase();
  const filteredListings = listings.filter((item) =>
    !qLower ? true : `${item.name} ${item.description}`.toLowerCase().includes(qLower),
  );
  const filteredBundles = bundles.filter((b) =>
    !qLower ? true : `${b.name} ${b.description}`.toLowerCase().includes(qLower),
  );

  const activePayCode = payCodes.find((c) => c.id === selectedPayCodeId);
  const payCodeIncompatible = Boolean(
    activeOrder && activePayCode?.currency && activePayCode.currency !== activeOrder.currency,
  );
  const compatiblePayCodes = activeOrder
    ? payCodes.filter((c) => !c.currency || c.currency === activeOrder.currency)
    : payCodes;

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 min-w-0">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-semibold text-[var(--mh-accent)]">现场收银开单（POS）</div>
          <h1 className="text-2xl font-bold text-[var(--mh-ink)]">摊位点选开单与收款核销</h1>
          <p className="text-xs text-[var(--mh-muted)]">
            点选单品或固定套餐后，系统自动计算最优阶梯价与套餐凑套立减。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
          <select
            value={eventId}
            onChange={(e) => handleSelectEvent(e.target.value)}
            aria-label="选择当前活动场次"
            disabled={events.length === 0}
            className="mh-focus h-11 px-3.5 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm font-medium text-[var(--mh-ink)] w-full sm:w-auto max-w-full min-w-0"
          >
            {events.length === 0 ? (
              <option value="">暂无可选活动场次</option>
            ) : (
              events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}（{eventStatusLabel(ev.status)} · {ev.currency}）
                </option>
              ))
            )}
          </select>
          {user.role === "shop_admin" && (
            <Link
              href="/merchant"
              className="mh-btn-secondary mh-focus min-h-[44px] px-4 text-xs font-medium inline-flex items-center shrink-0"
            >
              返回工作台
            </Link>
          )}
        </div>
      </div>

      {!initLoading && events.length === 0 ? (
        <div className="mh-card p-10 text-center space-y-3">
          <div className="text-base font-bold text-[var(--mh-ink)]">暂无活动场次</div>
          <p className="text-xs text-[var(--mh-muted)]">
            {user.role === "shop_admin"
              ? "请先在商家工作台新建活动场次并上架商品后再开始开单。"
              : "请联系店主在商家工作台新建活动场次并上架商品。"}
          </p>
          {user.role === "shop_admin" && (
            <Link
              href="/merchant"
              className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-xs font-semibold"
            >
              前往商家工作台新建活动
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="lg:col-span-2 space-y-5 min-w-0">
            <div className="mh-card p-3.5 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="筛选本场单品或套餐名称..."
                className="mh-focus flex-1 min-w-[160px] h-10 px-3 rounded-[10px] bg-[var(--mh-subtle)] text-sm text-[var(--mh-ink)]"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: "全部" },
                  { id: "good", label: `单品 (${listings.length})` },
                  { id: "bundle", label: `套餐 (${bundles.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setKindFilter(t.id as "all" | "good" | "bundle")}
                    className={`mh-focus px-3.5 min-h-[40px] rounded-full text-xs font-medium cursor-pointer ${
                      kindFilter === t.id
                        ? "bg-[var(--mh-ink)] text-white"
                        : "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {catalogLoading ? (
              <div className="mh-card p-8 text-center text-xs text-[var(--mh-muted)]">
                正在读取本场商品目录...
              </div>
            ) : (
              <>
                {kindFilter !== "bundle" && (
                  <div className="space-y-2.5">
                    {filteredListings.length === 0 ? (
                      <div className="mh-card p-6 text-center text-xs text-[var(--mh-muted)]">
                        {listings.length === 0 ? "本场次暂未上架单品" : "没有符合筛选条件的单品"}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {filteredListings.map((item) => {
                          const count = qty[item.listingId] ?? 0;
                          const available =
                            item.reviewStatus === "approved" && item.isListed && item.remaining > 0;
                          return (
                            <div
                              key={item.listingId}
                              className="mh-card p-3.5 flex gap-3 items-center min-w-0"
                            >
                              <SafeImg
                                src={resolveGoodImage(
                                  item.imageURL,
                                  item.images,
                                  item.goodId || item.name,
                                )}
                                fallbackSeed={item.goodId || item.name}
                                alt={item.name}
                                className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">
                                  {item.name}
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="mh-tabular font-bold text-[var(--mh-accent)]">
                                    {item.priceLabel ||
                                      formatMoney(item.currency, item.unitPriceMinor)}
                                  </span>
                                  <span
                                    className={`mh-tabular px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                      available
                                        ? "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                                        : "bg-[var(--mh-warn-tint)] text-[var(--mh-warn)]"
                                    }`}
                                  >
                                    {item.reviewStatus !== "approved"
                                      ? reviewStatusLabel(item.reviewStatus)
                                      : !item.isListed
                                        ? "已下架"
                                        : item.remaining <= 0
                                          ? "售罄"
                                          : `剩 ${item.remaining}`}
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    aria-label={`减少 ${item.name} 数量`}
                                    onClick={() => adjustSingle(item, -1)}
                                    disabled={count === 0}
                                    className="mh-focus w-10 h-10 rounded-full border border-[var(--mh-border)] text-base font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <span className="mh-tabular w-7 text-center text-sm font-bold">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`增加 ${item.name} 数量`}
                                    onClick={() => adjustSingle(item, 1)}
                                    disabled={!available || count >= item.remaining}
                                    className="mh-focus w-10 h-10 rounded-full bg-[var(--mh-ink)] text-white text-base font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {kindFilter !== "good" &&
                  (filteredBundles.length === 0 ? (
                    kindFilter === "bundle" ? (
                      <div className="mh-card p-6 text-center text-xs text-[var(--mh-muted)]">
                        {bundles.length === 0 ? "本场次暂未配置组合套餐" : "没有符合筛选条件的组合套餐"}
                      </div>
                    ) : null
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-[var(--mh-muted)]">固定组合套餐</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {filteredBundles.map((b) => {
                          const count = bundleQty[b.bundleListingId] ?? 0;
                          const available =
                            b.reviewStatus === "approved" && b.isListed && b.remaining > 0;
                          return (
                            <div
                              key={b.bundleListingId}
                              className="mh-card p-3.5 flex gap-3 items-center min-w-0"
                            >
                              <SafeImg
                                src={resolveGoodImage(b.imageURL, b.images, b.bundleListingId)}
                                fallbackSeed={b.bundleListingId}
                                alt={b.name}
                                className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">
                                  {b.name}
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="mh-tabular font-bold text-[var(--mh-accent)]">
                                    {b.priceLabel || formatMoney(b.currency, b.unitPriceMinor)}
                                  </span>
                                  <span
                                    className={`mh-tabular px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                      available
                                        ? "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                                        : "bg-[var(--mh-warn-tint)] text-[var(--mh-warn)]"
                                    }`}
                                  >
                                    {b.reviewStatus !== "approved"
                                      ? reviewStatusLabel(b.reviewStatus)
                                      : !b.isListed
                                        ? "已下架"
                                        : b.remaining <= 0
                                          ? "售罄"
                                          : `最多 ${b.remaining} 套`}
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    aria-label={`减少套餐 ${b.name} 数量`}
                                    onClick={() => adjustBundle(b, -1)}
                                    disabled={count === 0}
                                    className="mh-focus w-10 h-10 rounded-full border border-[var(--mh-border)] text-base font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <span className="mh-tabular w-7 text-center text-sm font-bold">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`增加套餐 ${b.name} 数量`}
                                    onClick={() => adjustBundle(b, 1)}
                                    disabled={!available || count >= b.remaining}
                                    className="mh-focus w-10 h-10 rounded-full bg-[var(--mh-ink)] text-white text-base font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </>
            )}

            {/* 本场近期订单 */}
            <section className="mh-card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[var(--mh-ink)]">本场近期订单</h2>
                  <p className="text-xs text-[var(--mh-muted)]">
                    点击订单可在右侧继续收款、预留库存、交付、取消或确认退款。
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ordersLoading || !eventId}
                  onClick={() => void loadRecentOrders(eventId, ordersPage)}
                  className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {ordersLoading ? "刷新中..." : "刷新订单"}
                </button>
              </div>

              {ordersLoading && recentOrders.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--mh-muted)]">正在加载近期订单...</div>
              ) : recentOrders.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--mh-muted)]">
                  本场暂无历史订单记录
                </div>
              ) : (
                <div className="space-y-2">
                  {recentOrders.map((ord) => {
                    const isSelected = activeOrder?.id === ord.id;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => void handleInspectOrder(ord.id)}
                        className={`mh-focus w-full text-left rounded-[10px] border p-3 transition-colors cursor-pointer ${
                          isSelected
                            ? "border-[var(--mh-accent)] bg-[var(--mh-accent-tint)]"
                            : "border-[var(--mh-border)] bg-[var(--mh-surface)] hover:bg-[var(--mh-subtle)]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="mh-tabular text-sm font-bold text-[var(--mh-ink)]">
                              #{ord.number}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${orderStatusBadgeClass(
                                ord.status,
                              )}`}
                            >
                              {orderStatusLabel(ord.status)}
                            </span>
                            <span className="text-xs text-[var(--mh-muted)] truncate">
                              {ord.boothName || "现场顾客"}
                            </span>
                          </div>
                          <span className="mh-tabular text-sm font-bold text-[var(--mh-accent)]">
                            {ord.priceLabel || formatMoney(ord.currency, ord.totalMinor)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mh-muted)]">
                          <span className="truncate">
                            {ord.lines.map((ln) => `${ln.goodName}×${ln.qty}`).join("、")}
                          </span>
                          <span className="mh-tabular shrink-0">{formatDateTime(ord.createdAt)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {(ordersPage > 1 || ordersHasMore) && (
                <div className="flex items-center justify-between pt-2 border-t border-[var(--mh-border)] text-xs">
                  <button
                    type="button"
                    disabled={ordersPage <= 1 || ordersLoading}
                    onClick={() => void loadRecentOrders(eventId, ordersPage - 1)}
                    className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] cursor-pointer disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <span className="mh-tabular text-[var(--mh-muted)]">第 {ordersPage} 页</span>
                  <button
                    type="button"
                    disabled={!ordersHasMore || ordersLoading}
                    onClick={() => void loadRecentOrders(eventId, ordersPage + 1)}
                    className="mh-btn-secondary mh-focus px-3.5 min-h-[40px] cursor-pointer disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}
            </section>
          </div>

          <aside className="mh-card p-5 space-y-4 lg:sticky lg:top-24 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--mh-ink)]">实时报价单与开单</h2>
              {cartLines.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs text-[var(--mh-muted)] hover:text-[var(--mh-danger)] cursor-pointer min-h-[36px] px-2"
                >
                  清空重选
                </button>
              )}
            </div>

            {unresolvedCmd && (
              <div className="rounded-[10px] border border-[var(--mh-warn)] bg-[var(--mh-warn-tint)] p-3 text-xs space-y-2">
                <div className="font-semibold text-[var(--mh-warn)]">
                  「{unresolvedCmd.label}」存在未确认的本地待处理指令
                </div>
                <p className="text-[var(--mh-ink)]">
                  如网络异常后修改了操作内容，请清空待处理状态后重试，或保持原操作重试。
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleClearAndRetryUnresolved}
                    className="mh-btn-primary mh-focus px-3 min-h-[36px] text-xs font-semibold cursor-pointer"
                  >
                    清空状态并重试
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingOrderCommand(unresolvedCmd.scope);
                      setUnresolvedCmd(null);
                    }}
                    className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                  >
                    仅清除锁定
                  </button>
                </div>
              </div>
            )}

            {cartLines.length === 0 ? (
              <p className="text-xs text-[var(--mh-muted)] py-4 text-center">
                请在左侧点击“+”加入本场在售商品
              </p>
            ) : quoteLoading ? (
              <p className="text-xs text-[var(--mh-muted)] py-4 text-center">
                正在计算最优报价...
              </p>
            ) : quoteError ? (
              <div className="rounded-[10px] p-3 text-xs bg-[var(--mh-danger-tint)] text-[var(--mh-danger)] space-y-2">
                <div>{quoteError}</div>
                <button
                  type="button"
                  onClick={refreshQuote}
                  className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs font-medium cursor-pointer"
                >
                  重新计算报价
                </button>
              </div>
            ) : visibleQuote ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--mh-subtle)] px-3 py-2 text-xs">
                  <span
                    className={`mh-tabular font-medium ${
                      isQuoteExpired ? "text-[var(--mh-danger)]" : "text-[var(--mh-muted)]"
                    }`}
                  >
                    {isQuoteExpired
                      ? "报价已过期，请刷新"
                      : quoteRemainingSec !== null
                        ? `报价有效期剩余 ${quoteRemainingSec} 秒`
                        : "报价有效"}
                  </span>
                  <button
                    type="button"
                    onClick={refreshQuote}
                    className="text-xs font-semibold text-[var(--mh-accent)] hover:underline cursor-pointer"
                  >
                    刷新报价
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {visibleQuote.groups.map((grp, idx) => (
                    <div
                      key={idx}
                      className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-semibold text-[var(--mh-ink)]">
                        <span>{grp.name}</span>
                        <span className="mh-tabular">{formatMoney(currency, grp.totalMinor)}</span>
                      </div>
                      {grp.lines.map((ln, lIdx) => (
                        <div key={lIdx} className="text-[var(--mh-muted)] flex justify-between">
                          <span>{ln.name}</span>
                          <span className="mh-tabular">× {ln.quantity}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[var(--mh-border)] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--mh-muted)]">
                    <span>共 {visibleQuote.itemCount} 件 · 原价合计</span>
                    <span className="mh-tabular">{formatMoney(currency, visibleQuote.baseMinor)}</span>
                  </div>
                  {visibleQuote.savingsMinor > 0 && (
                    <div className="flex justify-between text-[var(--mh-trust)] font-medium">
                      <span>阶梯 / 套装立减</span>
                      <span className="mh-tabular">
                        -{formatMoney(currency, visibleQuote.savingsMinor)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-1 text-sm font-bold text-[var(--mh-ink)]">
                    <span>应收总计</span>
                    <span className="mh-tabular text-xl text-[var(--mh-accent)]">
                      {formatMoney(currency, visibleQuote.totalMinor)}
                    </span>
                  </div>
                </div>

                <input
                  type="text"
                  maxLength={80}
                  value={boothName}
                  onChange={(e) => setBoothName(e.target.value)}
                  placeholder="顾客称呼 / 桌号（选填）"
                  className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-xs"
                />

                <button
                  type="button"
                  disabled={submitting || isQuoteExpired}
                  onClick={() => void handleCreateOrder()}
                  className="mh-btn-primary mh-focus w-full min-h-[44px] text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? "正在开单..."
                    : isQuoteExpired
                      ? "报价已过期，请先刷新报价"
                      : `生成待付款订单 · ${formatMoney(currency, visibleQuote.totalMinor)}`}
                </button>
              </div>
            ) : null}

            {activeOrder && (
              <div className="pt-4 border-t border-[var(--mh-border)] space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--mh-ink)]">
                    当前订单 #{activeOrder.number}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-medium ${orderStatusBadgeClass(
                      activeOrder.status,
                    )}`}
                  >
                    {orderStatusLabel(activeOrder.status)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="mh-tabular text-lg font-bold text-[var(--mh-accent)]">
                    {activeOrder.priceLabel ||
                      formatMoney(activeOrder.currency, activeOrder.totalMinor)}
                  </span>
                  <span className="text-[11px] text-[var(--mh-muted)]">
                    {activeOrder.boothName || "现场顾客"} · {activeOrder.currency}
                  </span>
                </div>

                {activeOrder.lines && activeOrder.lines.length > 0 && (
                  <div className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 space-y-1 text-xs">
                    {activeOrder.lines.map((ln, idx) => (
                      <div key={idx} className="flex justify-between gap-2 text-[var(--mh-ink)]">
                        <span className="truncate">
                          {ln.goodName} × {ln.qty}
                        </span>
                        <span className="mh-tabular shrink-0">
                          {formatMoney(activeOrder.currency, ln.lineTotalMinor)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activeOrder.status === "pending" && (
                  <div className="space-y-2.5">
                    {payCodes.length === 0 ? (
                      <div className="rounded-[10px] bg-[var(--mh-warn-tint)] p-3 text-xs text-[var(--mh-warn)]">
                        暂无可用的收款方式，请联系店主在商家工作台配置后收款。
                      </div>
                    ) : (
                      <>
                        <select
                          value={selectedPayCodeId}
                          onChange={(e) => setSelectedPayCodeId(e.target.value)}
                          aria-label="选择收款方式"
                          className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-xs"
                        >
                          {payCodes.map((c) => {
                            const compat = !c.currency || c.currency === activeOrder.currency;
                            return (
                              <option key={c.id} value={c.id}>
                                {c.name}（{c.kind === "cash" ? "现金" : "扫码"} ·{" "}
                                {c.currency || "全币种"}
                                {!compat ? " · 币种不匹配" : ""}）
                              </option>
                            );
                          })}
                        </select>
                        {payCodeIncompatible && (
                          <div className="rounded-[10px] bg-[var(--mh-danger-tint)] p-2.5 text-xs text-[var(--mh-danger)]">
                            当前收款方式币种（{activePayCode?.currency}）与订单币种（
                            {activeOrder.currency}）不一致，
                            {compatiblePayCodes.length > 0
                              ? "请切换为兼容收款方式。"
                              : "当前暂无兼容该币种的收款方式。"}
                          </div>
                        )}
                        {activePayCode?.kind === "qr" && (
                          <div className="rounded-[10px] border border-[var(--mh-border)] p-2.5 bg-white text-center">
                            <SafeImg
                              src={activePayCode.imageURL}
                              alt={activePayCode.name}
                              className="w-36 h-36 mx-auto object-contain"
                              fallbackNode={
                                <div className="py-6 px-3 text-xs text-[var(--mh-muted)]">
                                  收款码图片暂不可用，请核对方式名称后收款
                                </div>
                              }
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={
                            submitting || !selectedPayCodeId || payCodeIncompatible
                          }
                          onClick={() => void handlePayOrder()}
                          className="mh-btn-dark mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {submitting ? "处理中..." : "确认已收款"}
                        </button>
                      </>
                    )}

                    {!activeOrder.reservationExpiresAt && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReserveOrder()}
                        className="mh-btn-secondary mh-focus w-full min-h-[40px] text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        预留本单库存
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleCancelOrder()}
                      className="mh-btn-secondary mh-focus w-full min-h-[40px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                    >
                      取消待付款订单
                    </button>
                  </div>
                )}

                {activeOrder.status === "paid" && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleFulfillOrder()}
                      className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? "处理中..." : "标记当场交付完成"}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleCancelOrder()}
                      className="mh-btn-secondary mh-focus w-full min-h-[40px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                    >
                      取消订单（转待退款）
                    </button>
                  </div>
                )}

                {activeOrder.status === "fulfilled" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCancelOrder()}
                    className="mh-btn-secondary mh-focus w-full min-h-[40px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                  >
                    退货取消（转待退款）
                  </button>
                )}

                {activeOrder.status === "refund_required" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRefundConfirmOrder()}
                    className="mh-btn-dark mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "处理中..." : "确认线下已退款（恢复库存）"}
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
