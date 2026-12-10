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

type QuoteLine =
  | { kind: "single"; listingId: string; qty: number }
  | { kind: "bundle"; bundleListingId: string; qty: number };

type QuoteResult = {
  eventId: string;
  cartVersion: number;
  lines: QuoteLine[];
  sequence: number;
} & ({ quote: OrderQuote; error?: never } | { quote?: never; error: string });

type CounterConfirmation =
  | { kind: "switchEvent"; nextEventId: string }
  | { kind: "clearCart" }
  | { kind: "cancel" | "refund"; order: StaffOrder };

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

function describeConfirmation(confirmation: CounterConfirmation, events: StaffEvent[]) {
  if (confirmation.kind === "switchEvent") {
    const nextEvent = events.find((event) => event.id === confirmation.nextEventId);
    return {
      title: "切换活动场次？",
      details: `切换到「${nextEvent?.name || "所选活动"}」会清空本场尚未开单的商品和顾客称呼。已创建的订单留在原场次，可从该场次的近期订单继续处理。`,
      action: "放弃草稿并切换",
    };
  }
  if (confirmation.kind === "clearCart") {
    return { title: "清空开单草稿？", details: "将清空已选商品和顾客称呼。", action: "清空草稿" };
  }
  const { order } = confirmation;
  const summary = `订单 #${order.number}，金额 ${formatMoney(order.currency, order.totalMinor)}。`;
  if (confirmation.kind === "refund") {
    return {
      title: "确认线下退款已完成？",
      details: `${summary}请先完成线下退款。确认后会关闭订单并恢复库存。`,
      action: "确认已退款",
    };
  }
  if (order.status === "pending") {
    return {
      title: "取消待付款订单？",
      details: `${summary}取消后将关闭订单，已预留的库存会释放。`,
      action: "确认取消订单",
    };
  }
  return {
    title: order.status === "fulfilled" ? "退货并转为待退款？" : "取消订单并转为待退款？",
    details: `${summary}确认后订单将转为待退款。完成线下退款后，请回到此订单确认退款并恢复库存。`,
    action: "确认转为待退款",
  };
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
  const [quoteResult, setQuoteResult] = useState<QuoteResult | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [activeOrder, setActiveOrder] = useState<StaffOrder | null>(null);
  const [inspectingOrder, setInspectingOrder] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unresolvedCmd, setUnresolvedCmd] = useState<UnresolvedCommand | null>(null);
  const [confirmation, setConfirmation] = useState<CounterConfirmation | null>(null);

  const [recentOrders, setRecentOrders] = useState<StaffOrder[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const quoteReqSeq = useRef(0);
  const catalogReqSeq = useRef(0);
  const ordersReqSeq = useRef(0);
  const inspectReqSeq = useRef(0);
  const inspectingOrderId = useRef("");
  const selectedEventId = useRef("");
  const commandInProgress = useRef(false);
  const checkoutHeading = useRef<HTMLHeadingElement>(null);
  const confirmationDialog = useRef<HTMLDialogElement>(null);
  const confirmationBack = useRef<HTMLButtonElement>(null);
  const isStaff = Boolean(user && (user.role === "shop_admin" || user.role === "sales"));

  const loadEventCatalog = useCallback(
    async (targetEventId: string) => {
      if (!targetEventId || selectedEventId.current !== targetEventId) return;
      const sequence = ++catalogReqSeq.current;
      setCatalogLoading(true);
      try {
        const [lRows, bRows] = await Promise.all([
          api.fetchEventListings(targetEventId),
          api.fetchEventBundles(targetEventId),
        ]);
        if (sequence !== catalogReqSeq.current) return;
        setListings(lRows || []);
        setBundles(bRows || []);
      } catch (err) {
        if (sequence === catalogReqSeq.current) {
          showToast(err instanceof Error ? err.message : "读取场次目录失败");
        }
      } finally {
        if (sequence === catalogReqSeq.current) setCatalogLoading(false);
      }
    },
    [showToast],
  );

  const loadRecentOrders = useCallback(
    async (targetEventId: string, pageNum: number) => {
      if (!targetEventId || selectedEventId.current !== targetEventId) return;
      const sequence = ++ordersReqSeq.current;
      setOrdersLoading(true);
      try {
        const res = await api.fetchStaffOrders({ eventId: targetEventId, page: pageNum, limit: 8 });
        if (sequence !== ordersReqSeq.current) return;
        setRecentOrders(res.items || []);
        setOrdersHasMore(Boolean(res.hasMore));
        setOrdersPage(res.page || pageNum);
      } catch (err) {
        if (sequence === ordersReqSeq.current) {
          showToast(err instanceof Error ? err.message : "读取近期订单失败");
        }
      } finally {
        if (sequence === ordersReqSeq.current) setOrdersLoading(false);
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
        if (!selectedEventId.current && sorted[0]) {
          selectedEventId.current = sorted[0].id;
          setEventId(sorted[0].id);
        }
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
    const timer = window.setTimeout(() => {
      void Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, 1)]);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      catalogReqSeq.current += 1;
      ordersReqSeq.current += 1;
      inspectReqSeq.current += 1;
    };
  }, [isStaff, eventId, loadEventCatalog, loadRecentOrders]);

  const currentEvent = useMemo(() => events.find((e) => e.id === eventId), [events, eventId]);
  const currency = currentEvent?.currency || "MYR";

  const cartLines = useMemo<QuoteLine[]>(() => {
    const sLines = listings
      .filter((item) => (qty[item.listingId] ?? 0) > 0)
      .map((item) => ({ kind: "single" as const, listingId: item.listingId, qty: qty[item.listingId] }));
    const bLines = bundles
      .filter((b) => (bundleQty[b.bundleListingId] ?? 0) > 0)
      .map((b) => ({ kind: "bundle" as const, bundleListingId: b.bundleListingId, qty: bundleQty[b.bundleListingId] }));
    return [...sLines, ...bLines];
  }, [listings, bundles, qty, bundleQty]);

  const cartCount = cartLines.reduce((count, line) => count + line.qty, 0);
  const currentQuoteResult = quoteResult?.eventId === eventId &&
    quoteResult.cartVersion === cartVersion && quoteResult.lines === cartLines
    ? quoteResult
    : null;
  const visibleQuote = currentQuoteResult?.quote;
  const quoteError = currentQuoteResult?.error;
  const quoteLoading = cartCount > 0 && !currentQuoteResult;

  useEffect(() => {
    const seq = ++quoteReqSeq.current;
    if (!eventId || cartLines.length === 0) {
      return;
    }
    const request = { eventId, cartVersion, lines: cartLines, sequence: seq };
    const timer = window.setTimeout(() => {
      if (seq !== quoteReqSeq.current) return;
      void api
        .createOrderQuote({ eventId, cartVersion, lines: cartLines })
        .then((res) => {
          if (seq !== quoteReqSeq.current) return;
          if (res.eventId !== eventId || res.cartVersion !== cartVersion) {
            setQuoteResult({ ...request, error: "收到的报价与当前购物车不一致，请重新计算。" });
            return;
          }
          setQuoteResult({ ...request, quote: res });
          setNowMs(Date.now());
        })
        .catch((err) => {
          if (seq !== quoteReqSeq.current) return;
          setQuoteResult({ ...request, error: err instanceof Error ? err.message : "实时报价失败" });
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      if (quoteReqSeq.current === seq) quoteReqSeq.current += 1;
    };
  }, [eventId, cartVersion, cartLines]);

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
  const currentCreateScope = `order.create:${eventId}:${cartVersion}`;
  const createUnresolved = unresolvedCmd?.retryKind === "create";
  const cartLocked = submitting || createUnresolved;
  const canOperateOrder = activeOrder?.eventId === eventId;

  useEffect(() => {
    const dialog = confirmationDialog.current;
    if (!dialog || !confirmation || dialog.open) return;
    dialog.showModal();
    confirmationBack.current?.focus();
  }, [confirmation]);

  function invalidateQuote() {
    quoteReqSeq.current += 1;
    setQuoteResult(null);
    setCartVersion((v) => v + 1);
  }

  function clearCart() {
    setQty({});
    setBundleQty({});
    setBoothName("");
    invalidateQuote();
  }

  function switchEvent(nextEventId: string) {
    if (commandInProgress.current || createUnresolved) return;
    selectedEventId.current = nextEventId;
    catalogReqSeq.current += 1;
    ordersReqSeq.current += 1;
    inspectReqSeq.current += 1;
    setEventId(nextEventId);
    clearCart();
    setListings([]);
    setBundles([]);
    setRecentOrders([]);
    setCatalogLoading(true);
    setOrdersLoading(true);
    setOrdersHasMore(false);
    setOrdersPage(1);
    inspectingOrderId.current = "";
    setInspectingOrder(false);
    setActiveOrder(null);
    setUnresolvedCmd(null);
  }

  function handleSelectEvent(nextEventId: string) {
    if (nextEventId === selectedEventId.current || commandInProgress.current || createUnresolved) return;
    if (cartCount > 0 || boothName.trim()) {
      setConfirmation({ kind: "switchEvent", nextEventId });
      return;
    }
    switchEvent(nextEventId);
  }

  function refreshQuote() {
    if (!eventId || !cartCount || commandInProgress.current || createUnresolved) return;
    invalidateQuote();
  }

  function adjustSingle(item: StaffListing, delta: number) {
    if (commandInProgress.current || createUnresolved) return;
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
    invalidateQuote();
    setQty((prev) => ({ ...prev, [item.listingId]: nextVal }));
  }

  function adjustBundle(bundle: StaffBundle, delta: number) {
    if (commandInProgress.current || createUnresolved) return;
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
    invalidateQuote();
    setBundleQty((prev) => ({ ...prev, [bundle.bundleListingId]: nextVal }));
  }

  function beginOrderCommand() {
    if (commandInProgress.current || inspectingOrderId.current || selectedEventId.current !== eventId) return false;
    commandInProgress.current = true;
    setSubmitting(true);
    setUnresolvedCmd(null);
    return true;
  }

  function finishOrderCommand() {
    commandInProgress.current = false;
    setSubmitting(false);
  }

  function scrollToCheckout() {
    const heading = checkoutHeading.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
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

  async function handleCreateOrder(submittedAt: number) {
    if (!visibleQuote || !currentQuoteResult || currentQuoteResult.sequence !== quoteReqSeq.current || !eventId) {
      showToast("请等待报价完成或先点选商品");
      return;
    }
    if (Date.parse(visibleQuote.expiresAt) <= submittedAt) {
      showToast(createUnresolved ? "报价已过期，请先核对近期订单" : "报价已过期，正在为您刷新最新报价");
      refreshQuote();
      return;
    }
    const scope = currentCreateScope;
    const existing = pendingOrderCommand<CreateOrderPayload>(scope);
    const payload: CreateOrderPayload = {
      clientOrderId: existing?.body?.clientOrderId || newClientOrderId(),
      quoteId: visibleQuote.id,
      expectedTotalMinor: visibleQuote.totalMinor,
      boothName: (createUnresolved && existing?.body.boothName) || boothName.trim() || "现场顾客",
    };

    if (!beginOrderCommand()) return;
    try {
      const order = await sendOrderCommand(scope, payload, (key, body) =>
        api.createStaffOrder(body, key),
      );
      inspectReqSeq.current += 1;
      setInspectingOrder(false);
      if (order.eventId === eventId) {
        setActiveOrder(order);
        selectCompatiblePayCodeForOrder(order);
      }
      clearCart();
      await Promise.all([loadEventCatalog(eventId), loadRecentOrders(eventId, 1)]);
      showToast(`订单 #${order.number} 已创建，请核收款项`);
    } catch (err) {
      if (err instanceof api.ApiError) {
        if (err.code === "quote_expired" || err.code === "quote_stale") {
          showToast(`${err.message}，正在自动刷新报价`);
          invalidateQuote();
          return;
        }
      }
      if (pendingOrderCommand(scope)) {
        setUnresolvedCmd({ scope, label: "创建订单", retryKind: "create" });
      }
      showToast(err instanceof Error ? err.message : "开单失败");
    } finally {
      finishOrderCommand();
    }
  }

  async function handlePayOrder() {
    if (!activeOrder || !canOperateOrder || activeOrder.status !== "pending" || createUnresolved) return;
    if (!selectedPayCodeId) {
      showToast("请选择收款方式");
      return;
    }
    const chosenCode = payCodes.find((c) => c.id === selectedPayCodeId);
    if (chosenCode?.currency && chosenCode.currency !== activeOrder.currency) {
      showToast(`所选收款方式币种（${chosenCode.currency}）与订单币种（${activeOrder.currency}）不匹配`);
      return;
    }
    const scope = `order.pay:${activeOrder.id}`;
    if (!beginOrderCommand()) return;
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
      finishOrderCommand();
    }
  }

  async function handleReserveOrder() {
    if (!activeOrder || !canOperateOrder || activeOrder.status !== "pending" || createUnresolved) return;
    const scope = `order.reserve:${activeOrder.id}`;
    if (!beginOrderCommand()) return;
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
      finishOrderCommand();
    }
  }

  async function handleFulfillOrder() {
    if (!activeOrder || !canOperateOrder || activeOrder.status !== "paid" || createUnresolved) return;
    const scope = `order.fulfill:${activeOrder.id}`;
    if (!beginOrderCommand()) return;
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
      finishOrderCommand();
    }
  }

  async function handleCancelOrder(order: StaffOrder) {
    if (!activeOrder || !canOperateOrder || createUnresolved || activeOrder.id !== order.id || activeOrder.status !== order.status) return;
    const scope = `order.cancel:${activeOrder.id}`;
    if (!beginOrderCommand()) return;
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
      finishOrderCommand();
    }
  }

  async function handleRefundConfirmOrder(order: StaffOrder) {
    if (!activeOrder || !canOperateOrder || createUnresolved || activeOrder.id !== order.id || activeOrder.status !== "refund_required") return;
    const scope = `order.refund_confirm:${activeOrder.id}`;
    if (!beginOrderCommand()) return;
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
      finishOrderCommand();
    }
  }

  async function handleInspectOrder(orderId: string) {
    if (commandInProgress.current || createUnresolved || selectedEventId.current !== eventId) return;
    const sequence = ++inspectReqSeq.current;
    inspectingOrderId.current = orderId;
    setInspectingOrder(true);
    setActiveOrder(null);
    setUnresolvedCmd(null);
    try {
      const full = await api.fetchStaffOrder(orderId);
      if (sequence !== inspectReqSeq.current) return;
      if (full.eventId !== eventId) {
        showToast("该订单属于其他活动场次");
        return;
      }
      setActiveOrder(full);
      selectCompatiblePayCodeForOrder(full);
      if (window.matchMedia("(max-width: 1023px)").matches) scrollToCheckout();
    } catch (err) {
      if (sequence === inspectReqSeq.current) {
        showToast(err instanceof Error ? err.message : "加载订单详情失败");
      }
    } finally {
      if (sequence === inspectReqSeq.current) {
        inspectingOrderId.current = "";
        setInspectingOrder(false);
      }
    }
  }

  function handleClearAndRetryUnresolved() {
    if (!unresolvedCmd || commandInProgress.current || inspectingOrderId.current) return;
    const retryKind = unresolvedCmd.retryKind;
    if (retryKind === "create") {
      clearPendingOrderCommand(unresolvedCmd.scope);
      setUnresolvedCmd(null);
      invalidateQuote();
      return;
    }
    if (!activeOrder || !canOperateOrder) return;
    clearPendingOrderCommand(unresolvedCmd.scope);
    setUnresolvedCmd(null);
    if (retryKind === "pay") void handlePayOrder();
    else if (retryKind === "reserve") void handleReserveOrder();
    else if (retryKind === "fulfill") void handleFulfillOrder();
    else if (retryKind === "cancel" || retryKind === "refund") {
      setConfirmation({ kind: retryKind, order: activeOrder });
    }
  }

  function confirmAction() {
    if (!confirmation || commandInProgress.current) return;
    confirmationDialog.current?.close();
    setConfirmation(null);
    switch (confirmation.kind) {
      case "switchEvent":
        switchEvent(confirmation.nextEventId);
        break;
      case "clearCart":
        clearCart();
        break;
      case "cancel":
        void handleCancelOrder(confirmation.order);
        break;
      case "refund":
        void handleRefundConfirmOrder(confirmation.order);
        break;
    }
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
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">请登录店铺或销售员账号</h1>
        <Link
          href="/login"
          className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[40px] text-sm font-medium"
        >
          前往登录
        </Link>
      </div>
    );
  }

  if (user.role !== "shop_admin" && user.role !== "sales") {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">需要店铺或销售员权限</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          当前角色为{user.role === "platform_admin" ? "平台管理员" : "顾客"}，请切换账号后访问。
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href={user.role === "platform_admin" ? "/platform" : "/"}
            className="mh-btn-primary mh-focus inline-flex items-center px-4 min-h-[40px] text-sm font-medium"
          >
            {user.role === "platform_admin" ? "前往平台治理" : "返回市集"}
          </Link>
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
  const confirmationCopy = confirmation && describeConfirmation(confirmation, events);
  const orderActionsDisabled = cartLocked || inspectingOrder;
  const mobileSummary = cartCount > 0 || Boolean(activeOrder && canOperateOrder);

  return (
    <div className={`space-y-4 min-w-0 ${mobileSummary ? "pb-20 lg:pb-0" : ""}`}>
      <div className="mh-card sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 p-3.5 min-w-0 lg:static">
        <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
          <h1 className="text-xl font-bold text-[var(--mh-ink)] shrink-0">现场开单</h1>
          <select
            value={eventId}
            onChange={(e) => handleSelectEvent(e.target.value)}
            aria-label="选择当前活动"
            disabled={events.length === 0 || cartLocked}
            className="mh-focus h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm font-medium text-[var(--mh-ink)] w-full sm:w-auto max-w-full min-w-0 truncate disabled:opacity-60"
          >
            {events.length === 0 ? (
              <option value="">暂无可选活动</option>
            ) : (
              events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}（{eventStatusLabel(ev.status)} / {ev.currency}）
                </option>
              ))
            )}
          </select>
        </div>
        {user.role === "shop_admin" && (
          <Link
            href="/merchant"
            className="mh-btn-secondary mh-focus min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center shrink-0"
          >
            返回工作台
          </Link>
        )}
      </div>

      {!initLoading && events.length === 0 ? (
        <div className="mh-card p-8 text-center space-y-3">
          <div className="text-sm font-semibold text-[var(--mh-ink)]">暂无活动场次</div>
          <p className="text-xs text-[var(--mh-muted)]">
            {user.role === "shop_admin"
              ? "请先在商家工作台创建活动并上架商品。"
              : "请联系店主创建活动并上架商品。"}
          </p>
          {user.role === "shop_admin" && (
            <Link
              href="/merchant"
              className="mh-btn-primary mh-focus inline-flex items-center px-4 min-h-[38px] text-xs font-medium"
            >
              前往商家工作台
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <div className="mh-card p-3 flex flex-wrap items-center gap-2.5">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="筛选本场单品或套餐"
                placeholder="搜索单品或套餐"
                className="mh-focus flex-1 min-w-[160px] h-9 px-3 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] text-sm text-[var(--mh-ink)]"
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
                    aria-pressed={kindFilter === t.id}
                    className={`mh-focus px-3 min-h-[36px] rounded-[var(--mh-radius-inner)] text-xs font-medium transition-colors duration-[250ms] ease-out cursor-pointer ${
                      kindFilter === t.id
                        ? "bg-[var(--mh-ink)] text-[#ffffff]"
                        : "bg-[var(--mh-subtle)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {catalogLoading ? (
              <div className="mh-card p-8 text-center text-xs text-[var(--mh-muted)]">
                加载中...
              </div>
            ) : (
              <>
                {kindFilter !== "bundle" && (
                  <div className="space-y-2.5">
                    {filteredListings.length === 0 ? (
                      <div className="mh-card p-6 text-center text-xs text-[var(--mh-muted)]">
                        {listings.length === 0 ? "本场暂无单品" : "无匹配单品"}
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
                                src={resolveGoodImage(item.imageURL, item.images)}
                                alt={item.name}
                                className="w-16 h-16 rounded-[var(--mh-radius-inner)] object-cover bg-[var(--mh-subtle)] shrink-0"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">
                                  {item.name}
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="mh-tabular font-semibold text-[var(--mh-accent-text)]">
                                    {item.priceLabel ||
                                      formatMoney(item.currency, item.unitPriceMinor)}
                                  </span>
                                  <span
                                    className={`mh-tabular px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium ${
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
                                    disabled={cartLocked || count === 0}
                                    className="mh-focus w-9 h-9 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <span className="mh-tabular w-7 text-center text-sm font-semibold">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`增加 ${item.name} 数量`}
                                    onClick={() => adjustSingle(item, 1)}
                                    disabled={cartLocked || !available || count >= item.remaining}
                                    className="mh-focus w-9 h-9 rounded-[var(--mh-radius-inner)] bg-[var(--mh-ink)] text-[#ffffff] text-sm font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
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
                        {bundles.length === 0 ? "本场暂无套餐" : "无匹配套餐"}
                      </div>
                    ) : null
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-[var(--mh-muted)]">组合套餐</div>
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
                                src={resolveGoodImage(b.imageURL, b.images)}
                                alt={b.name}
                                className="w-16 h-16 rounded-[var(--mh-radius-inner)] object-cover bg-[var(--mh-subtle)] shrink-0"
                              />
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">
                                  {b.name}
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="mh-tabular font-semibold text-[var(--mh-accent-text)]">
                                    {b.priceLabel || formatMoney(b.currency, b.unitPriceMinor)}
                                  </span>
                                  <span
                                    className={`mh-tabular px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium ${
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
                                          : `剩 ${b.remaining} 套`}
                                  </span>
                                </div>
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    aria-label={`减少套餐 ${b.name} 数量`}
                                    onClick={() => adjustBundle(b, -1)}
                                    disabled={cartLocked || count === 0}
                                    className="mh-focus w-9 h-9 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <span className="mh-tabular w-7 text-center text-sm font-semibold">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`增加套餐 ${b.name} 数量`}
                                    onClick={() => adjustBundle(b, 1)}
                                    disabled={cartLocked || !available || count >= b.remaining}
                                    className="mh-focus w-9 h-9 rounded-[var(--mh-radius-inner)] bg-[var(--mh-ink)] text-[#ffffff] text-sm font-semibold cursor-pointer disabled:opacity-35 inline-flex items-center justify-center"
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
            <section className="mh-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--mh-ink)]">本场近期订单</h2>
                <button
                  type="button"
                  disabled={ordersLoading || !eventId}
                  onClick={() => void loadRecentOrders(eventId, ordersPage)}
                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {ordersLoading ? "刷新中..." : "刷新"}
                </button>
              </div>

              {ordersLoading && recentOrders.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--mh-muted)]">加载中...</div>
              ) : recentOrders.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--mh-muted)]">
                  本场暂无订单
                </div>
              ) : (
                <div className="space-y-2">
                  {recentOrders.map((ord) => {
                    const isSelected = activeOrder?.id === ord.id;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        disabled={cartLocked}
                        onClick={() => void handleInspectOrder(ord.id)}
                        className={`mh-focus w-full text-left rounded-[var(--mh-radius-inner)] border p-3 transition-colors duration-[250ms] ease-out cursor-pointer ${
                          isSelected
                            ? "border-[var(--mh-accent-border)] bg-[var(--mh-accent-tint)]"
                            : "border-[var(--mh-border)] bg-[var(--mh-surface)] hover:bg-[var(--mh-subtle)]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="mh-tabular text-sm font-semibold text-[var(--mh-ink)]">
                              #{ord.number}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium ${orderStatusBadgeClass(
                                ord.status,
                              )}`}
                            >
                              {orderStatusLabel(ord.status)}
                            </span>
                            <span className="text-xs text-[var(--mh-muted)] truncate">
                              {ord.boothName || "现场顾客"}
                            </span>
                          </div>
                          <span className="mh-tabular text-sm font-semibold text-[var(--mh-accent-text)]">
                            {ord.priceLabel || formatMoney(ord.currency, ord.totalMinor)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mh-muted)]">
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
                    className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] cursor-pointer disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <span className="mh-tabular text-[var(--mh-muted)]">第 {ordersPage} 页</span>
                  <button
                    type="button"
                    disabled={!ordersHasMore || ordersLoading}
                    onClick={() => void loadRecentOrders(eventId, ordersPage + 1)}
                    className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] cursor-pointer disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              )}
            </section>
          </div>

          <aside id="counter-checkout" aria-labelledby="counter-checkout-heading" className="mh-card p-4 space-y-4 lg:sticky lg:top-24 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 ref={checkoutHeading} id="counter-checkout-heading" tabIndex={-1} className="mh-focus scroll-mt-36 text-sm font-semibold text-[var(--mh-ink)]">
                报价与开单
              </h2>
              {cartLines.length > 0 && (
                <button
                  type="button"
                  disabled={cartLocked}
                  onClick={() => setConfirmation({ kind: "clearCart" })}
                  className="mh-focus text-xs text-[var(--mh-muted)] hover:text-[var(--mh-danger)] cursor-pointer min-h-[32px] px-2 disabled:opacity-50"
                >
                  清空
                </button>
              )}
            </div>

            {unresolvedCmd && (
              <div className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-warn-border)] bg-[var(--mh-warn-tint)] p-3 text-xs space-y-2">
                <div className="font-semibold text-[var(--mh-warn)]">
                  「{unresolvedCmd.label}」有未确认的指令
                </div>
                <p className="text-[var(--mh-ink)]">
                  {createUnresolved
                    ? "请先刷新近期订单核对是否已开单。"
                    : "请通过近期订单核对结果后再重试。"}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleClearAndRetryUnresolved}
                    className="mh-btn-primary mh-focus px-3 min-h-[34px] text-xs font-medium cursor-pointer"
                  >
                    {createUnresolved ? "重新报价" : "重试"}
                  </button>
                  {!createUnresolved && (
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingOrderCommand(unresolvedCmd.scope);
                        setUnresolvedCmd(null);
                      }}
                      className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs cursor-pointer"
                    >
                      清除锁定
                    </button>
                  )}
                </div>
              </div>
            )}

            {cartLines.length === 0 ? (
              <p className="text-xs text-[var(--mh-muted)] py-4 text-center">
                暂未选择商品
              </p>
            ) : quoteLoading ? (
              <p className="text-xs text-[var(--mh-muted)] py-4 text-center">
                计算报价中...
              </p>
            ) : quoteError ? (
              <div className="rounded-[var(--mh-radius-inner)] p-3 text-xs bg-[var(--mh-danger-tint)] text-[var(--mh-danger)] space-y-2">
                <div role="alert">{quoteError}</div>
                <button
                  type="button"
                  onClick={refreshQuote}
                  className="mh-btn-secondary mh-focus px-3 min-h-[34px] text-xs font-medium cursor-pointer"
                >
                  重新计算
                </button>
              </div>
            ) : visibleQuote ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] px-3 py-2 text-xs">
                  <span
                    className={`mh-tabular font-medium ${
                      isQuoteExpired ? "text-[var(--mh-danger)]" : "text-[var(--mh-muted)]"
                    }`}
                  >
                    {isQuoteExpired
                      ? createUnresolved ? "报价已过期，请核对订单" : "报价已过期"
                      : quoteRemainingSec !== null
                        ? `有效期 ${quoteRemainingSec} 秒`
                        : "报价有效"}
                  </span>
                  <button
                    type="button"
                    onClick={refreshQuote}
                    disabled={cartLocked}
                    className="mh-focus px-1 text-xs font-medium text-[var(--mh-accent-text)] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    刷新
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {visibleQuote.groups.map((grp, idx) => (
                    <div
                      key={idx}
                      className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-2.5 text-xs space-y-1"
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

                <div className="pt-2.5 border-t border-[var(--mh-border)] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--mh-muted)]">
                    <span>原价合计（{visibleQuote.itemCount} 件）</span>
                    <span className="mh-tabular">{formatMoney(currency, visibleQuote.baseMinor)}</span>
                  </div>
                  {visibleQuote.savingsMinor > 0 && (
                    <div className="flex justify-between text-[var(--mh-trust)] font-medium">
                      <span>优惠立减</span>
                      <span className="mh-tabular">
                        -{formatMoney(currency, visibleQuote.savingsMinor)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline pt-1 text-sm font-semibold text-[var(--mh-ink)]">
                    <span>应收</span>
                    <span className="mh-tabular text-xl font-bold text-[var(--mh-accent-text)]">
                      {formatMoney(currency, visibleQuote.totalMinor)}
                    </span>
                  </div>
                </div>

                <input
                  type="text"
                  maxLength={80}
                  value={boothName}
                  onChange={(e) => setBoothName(e.target.value)}
                  aria-label="顾客称呼或桌号（选填）"
                  placeholder="顾客称呼 / 桌号（选填）"
                  disabled={cartLocked}
                  className="mh-focus w-full h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                />

                <button
                  type="button"
                  disabled={submitting || inspectingOrder || isQuoteExpired}
                  onClick={() => void handleCreateOrder(Date.now())}
                  className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? "开单中..."
                    : isQuoteExpired
                      ? "报价已过期"
                      : createUnresolved
                        ? "重试开单"
                        : `生成订单（${formatMoney(currency, visibleQuote.totalMinor)}）`}
                </button>
              </div>
            ) : null}

            {inspectingOrder && <p className="text-xs text-[var(--mh-muted)]">加载订单详情...</p>}

            {activeOrder && canOperateOrder && (
              <div className="pt-4 border-t border-[var(--mh-border)] space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--mh-ink)]">
                    订单 #{activeOrder.number}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-[var(--mh-radius-control)] font-medium ${orderStatusBadgeClass(
                      activeOrder.status,
                    )}`}
                  >
                    {orderStatusLabel(activeOrder.status)}
                  </span>
                </div>
                <p className="break-words text-xs text-[var(--mh-muted)]">{activeOrder.eventName || currentEvent?.name}</p>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="mh-tabular text-xl font-bold text-[var(--mh-accent-text)]">
                    {activeOrder.priceLabel ||
                      formatMoney(activeOrder.currency, activeOrder.totalMinor)}
                  </span>
                  <span className="text-xs text-[var(--mh-muted)]">
                    {activeOrder.boothName || "现场顾客"} {activeOrder.currency}
                  </span>
                </div>

                {activeOrder.lines && activeOrder.lines.length > 0 && (
                  <div className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-2.5 space-y-1 text-xs">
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
                      <div className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-warn-tint)] p-3 text-xs text-[var(--mh-warn)]">
                        暂无可用收款方式，请先在工作台配置。
                      </div>
                    ) : (
                      <>
                        <select
                          value={selectedPayCodeId}
                          onChange={(e) => setSelectedPayCodeId(e.target.value)}
                          disabled={orderActionsDisabled}
                          aria-label="选择收款方式"
                          className="mh-focus w-full h-9 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-xs"
                        >
                          {payCodes.map((c) => {
                            const compat = !c.currency || c.currency === activeOrder.currency;
                            return (
                              <option key={c.id} value={c.id}>
                                {c.name}（{c.kind === "cash" ? "现金" : "扫码"} /{" "}
                                {c.currency || "全币种"}
                                {!compat ? " / 币种不匹配" : ""}）
                              </option>
                            );
                          })}
                        </select>
                        {payCodeIncompatible && (
                          <div className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-danger-tint)] p-2.5 text-xs text-[var(--mh-danger)]">
                            收款方式币种（{activePayCode?.currency}）与订单（{activeOrder.currency}）不匹配。
                          </div>
                        )}
                        {activePayCode?.kind === "qr" && (
                          <div className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-border)] p-2.5 bg-[var(--mh-surface)] text-center">
                            <SafeImg
                              src={activePayCode.imageURL}
                              alt={activePayCode.name}
                              className="w-36 h-36 mx-auto object-contain"
                              fallbackNode={
                                <div className="py-6 px-3 text-xs text-[var(--mh-muted)]">
                                  收款码图片不可用
                                </div>
                              }
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={
                            orderActionsDisabled || !selectedPayCodeId || payCodeIncompatible
                          }
                          onClick={() => void handlePayOrder()}
                          className="mh-btn-dark mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
                        >
                          {submitting ? "处理中..." : "确认收款"}
                        </button>
                      </>
                    )}

                    {!activeOrder.reservationExpiresAt && (
                      <button
                        type="button"
                        disabled={orderActionsDisabled}
                        onClick={() => void handleReserveOrder()}
                        className="mh-btn-secondary mh-focus w-full min-h-[38px] text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        预留库存
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={orderActionsDisabled}
                      onClick={() => setConfirmation({ kind: "cancel", order: activeOrder })}
                      className="mh-btn-secondary mh-focus w-full min-h-[38px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                    >
                      取消订单
                    </button>
                  </div>
                )}

                {activeOrder.status === "paid" && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={orderActionsDisabled}
                      onClick={() => void handleFulfillOrder()}
                      className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? "处理中..." : "标记交付"}
                    </button>
                    <button
                      type="button"
                      disabled={orderActionsDisabled}
                      onClick={() => setConfirmation({ kind: "cancel", order: activeOrder })}
                      className="mh-btn-secondary mh-focus w-full min-h-[38px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                    >
                      取消订单
                    </button>
                  </div>
                )}

                {activeOrder.status === "fulfilled" && (
                  <button
                    type="button"
                    disabled={orderActionsDisabled}
                    onClick={() => setConfirmation({ kind: "cancel", order: activeOrder })}
                    className="mh-btn-secondary mh-focus w-full min-h-[38px] text-xs font-medium text-[var(--mh-danger)] cursor-pointer disabled:opacity-50"
                  >
                    退货取消
                  </button>
                )}

                {activeOrder.status === "refund_required" && (
                  <button
                    type="button"
                    disabled={orderActionsDisabled}
                    onClick={() => setConfirmation({ kind: "refund", order: activeOrder })}
                    className="mh-btn-dark mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "处理中..." : "确认已退款"}
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {mobileSummary && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--mh-border)] bg-[var(--mh-surface)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:hidden">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <div role="status" className="min-w-0 space-y-0.5">
              <p className="truncate text-xs text-[var(--mh-muted)]">
                {cartCount ? `已选 ${cartCount} 件` : `订单 #${activeOrder?.number}`}
              </p>
              <p className="mh-tabular break-words text-sm font-semibold text-[var(--mh-ink)]">
                {cartCount
                  ? visibleQuote && !isQuoteExpired
                    ? formatMoney(currency, visibleQuote.totalMinor)
                    : quoteError
                      ? "报价失败"
                      : isQuoteExpired ? "报价已过期" : "计算中…"
                  : activeOrder && formatMoney(activeOrder.currency, activeOrder.totalMinor)}
              </p>
            </div>
            <button
              type="button"
              aria-controls="counter-checkout"
              onClick={scrollToCheckout}
              className="mh-btn-primary mh-focus min-h-[40px] shrink-0 px-4 text-sm font-medium cursor-pointer"
            >
              {cartCount ? "去结账" : "查看订单"}
            </button>
          </div>
        </div>
      )}

      <dialog
        ref={confirmationDialog}
        aria-labelledby="counter-confirmation-title"
        aria-describedby="counter-confirmation-description"
        onClose={() => setConfirmation(null)}
        className="mh-card m-auto w-[min(28rem,calc(100%-2rem))] max-h-[calc(100%-2rem)] overflow-auto overscroll-contain p-5 text-[var(--mh-ink)] backdrop:bg-[#1c2024]/45"
      >
        {confirmationCopy && (
          <>
            <h1 id="counter-confirmation-title" className="text-sm font-semibold">{confirmationCopy.title}</h1>
            <p id="counter-confirmation-description" className="mt-2.5 text-xs leading-relaxed text-[var(--mh-muted)]">
              {confirmationCopy.details}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <form method="dialog">
                <button ref={confirmationBack} className="mh-btn-secondary mh-focus min-h-[38px] cursor-pointer px-4 text-xs">
                  返回
                </button>
              </form>
              <button type="button" onClick={confirmAction} className="mh-btn-primary mh-focus min-h-[38px] cursor-pointer px-4 text-xs font-medium">
                {confirmationCopy.action}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
