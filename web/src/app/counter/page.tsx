"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { eventStatusLabel, formatMoney, resolveGoodImage, reviewStatusLabel } from "@/lib/format";
import type { OrderQuote, PayCode, StaffBundle, StaffEvent, StaffListing, StaffOrder } from "@/lib/types";

export default function CounterPage() {
  const { user, loadingUser, showToast } = useMarketplace();
  const [events, setEvents] = useState<StaffEvent[]>([]);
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
  const [activeOrder, setActiveOrder] = useState<StaffOrder | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const quoteReqSeq = useRef(0);

  const loadInitial = useCallback(async () => {
    try {
      const [evRows, codeRows] = await Promise.all([api.fetchStaffEvents(), api.fetchStaffPayCodes()]);
      const sorted = [...evRows.filter((e) => e.status === "live"), ...evRows.filter((e) => e.status !== "live")];
      setEvents(sorted);
      setEventId((cur) => cur || sorted[0]?.id || "");
      const enabledCodes = codeRows.filter((c) => c.isEnabled);
      setPayCodes(enabledCodes);
      setSelectedPayCodeId((cur) => cur || enabledCodes.find((c) => c.isDefault)?.id || enabledCodes[0]?.id || "");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "收银台初始化失败");
    }
  }, [showToast]);

  const loadEventCatalog = useCallback(async (targetEventId: string) => {
    if (!targetEventId) return;
    try {
      const [lRows, bRows] = await Promise.all([api.fetchEventListings(targetEventId), api.fetchEventBundles(targetEventId)]);
      setListings(lRows || []);
      setBundles(bRows || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "读取场次目录失败");
    }
  }, [showToast]);

  useEffect(() => {
    if (loadingUser) return;
    if (!user || (user.role !== "shop_admin" && user.role !== "sales")) return;
    void loadInitial();
  }, [loadingUser, user, loadInitial]);

  useEffect(() => {
    if (!eventId) return;
    setQty({});
    setBundleQty({});
    setQuote(null);
    setQuoteError("");
    void loadEventCatalog(eventId);
  }, [eventId, loadEventCatalog]);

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

  useEffect(() => {
    const seq = ++quoteReqSeq.current;
    if (!eventId || cartLines.length === 0) {
      setQuote(null);
      setQuoteError("");
      setQuoteLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setQuoteLoading(true);
      setQuoteError("");
      void api
        .createOrderQuote({ eventId, cartVersion, lines: cartLines })
        .then((res) => {
          if (seq !== quoteReqSeq.current) return;
          if (res.cartVersion === cartVersion) setQuote(res);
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
  }, [eventId, cartVersion, cartLines]);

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
    setQty((prev) => ({ ...prev, [item.listingId]: nextVal }));
    setCartVersion((v) => v + 1);
  }

  function adjustBundle(bundle: StaffBundle, delta: number) {
    if (delta > 0) {
      if (bundle.reviewStatus !== "approved") {
        showToast(`套餐「${bundle.name}」当前状态为${reviewStatusLabel(bundle.reviewStatus)}`);
        return;
      }
      if (!bundle.isListed || bundle.remaining <= 0) {
        showToast(`套餐「${bundle.name}」已下架或无库存`);
        return;
      }
    }
    const current = bundleQty[bundle.bundleListingId] ?? 0;
    const nextVal = Math.max(0, Math.min(bundle.remaining, current + delta));
    setBundleQty((prev) => ({ ...prev, [bundle.bundleListingId]: nextVal }));
    setCartVersion((v) => v + 1);
  }

  async function handleCreateOrder() {
    if (!quote) {
      showToast("请等待报价完成或先点选商品");
      return;
    }
    setSubmitting(true);
    try {
      const order = await api.createStaffOrder({
        clientOrderId: crypto.randomUUID(),
        quoteId: quote.id,
        expectedTotalMinor: quote.totalMinor,
        boothName: boothName.trim() || "现场顾客",
      });
      setActiveOrder(order);
      setQty({});
      setBundleQty({});
      setBoothName("");
      setCartVersion((v) => v + 1);
      await loadEventCatalog(eventId);
      showToast(`订单 #${order.number} 已创建，请核收款项`);
    } catch (err) {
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
    setSubmitting(true);
    try {
      const paid = await api.payStaffOrder(activeOrder.id, selectedPayCodeId);
      setActiveOrder(paid);
      await loadEventCatalog(eventId);
      showToast(`订单 #${paid.number} 已确认收款`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "确认收款失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFulfillOrder() {
    if (!activeOrder) return;
    setSubmitting(true);
    try {
      const fulfilled = await api.fulfillStaffOrder(activeOrder.id);
      setActiveOrder(fulfilled);
      showToast(`订单 #${fulfilled.number} 已标记交付`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "标记交付失败");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingUser) {
    return <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">正在验证收银台权限...</div>;
  }

  if (!user || (user.role !== "shop_admin" && user.role !== "sales")) {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">现场开单仅限店主或销售员使用</h1>
        <p className="text-xs text-[var(--mh-muted)]">请使用店铺管理员（shop_admin）或现场销售员（sales）账号登录。</p>
        <Link href="/login" className="mh-btn-primary mh-focus inline-flex items-center px-6 min-h-[42px] text-sm font-semibold">
          前往登录
        </Link>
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[var(--mh-accent)]">现场收银开单（POS）</div>
          <h1 className="text-2xl font-bold text-[var(--mh-ink)]">摊位点选开单与收款核销</h1>
          <p className="text-xs text-[var(--mh-muted)]">点选单品或固定套餐后，系统自动计算最优阶梯价与套餐凑套立减。</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            aria-label="选择当前活动场次"
            className="mh-focus h-11 px-3.5 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm font-medium text-[var(--mh-ink)]"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}（{eventStatusLabel(ev.status)} · {ev.currency}）
              </option>
            ))}
          </select>
          {user.role === "shop_admin" && (
            <Link href="/merchant" className="mh-btn-secondary mh-focus min-h-[44px] px-4 text-xs font-medium inline-flex items-center">
              返回工作台
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-4">
          <div className="mh-card p-3.5 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="筛选本场单品或套餐名称..."
              className="mh-focus flex-1 min-w-[180px] h-10 px-3 rounded-[10px] bg-[var(--mh-subtle)] text-sm text-[var(--mh-ink)]"
            />
            <div className="flex items-center gap-1.5">
              {[
                { id: "all", label: "全部" },
                { id: "good", label: `单品 (${listings.length})` },
                { id: "bundle", label: `套餐 (${bundles.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setKindFilter(t.id as "all" | "good" | "bundle")}
                  className={`mh-focus px-3 min-h-[36px] rounded-full text-xs font-medium cursor-pointer ${
                    kindFilter === t.id ? "bg-[var(--mh-ink)] text-white" : "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {kindFilter !== "bundle" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredListings.map((item) => {
                const count = qty[item.listingId] ?? 0;
                const available = item.reviewStatus === "approved" && item.isListed && item.remaining > 0;
                return (
                  <div key={item.listingId} className="mh-card p-3.5 flex gap-3 items-center">
                    <img
                      src={resolveGoodImage(item.imageURL, undefined, item.goodId || item.name)}
                      alt={item.name}
                      className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">{item.name}</div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="mh-tabular font-bold text-[var(--mh-accent)]">
                          {item.priceLabel || formatMoney(item.currency, item.unitPriceMinor)}
                        </span>
                        <span className="mh-tabular text-[var(--mh-muted)]">
                          {item.reviewStatus !== "approved"
                            ? reviewStatusLabel(item.reviewStatus)
                            : !item.isListed
                              ? "已下架"
                              : `剩 ${item.remaining}`}
                        </span>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => adjustSingle(item, -1)}
                          disabled={count === 0}
                          className="mh-focus w-8 h-8 rounded-full border border-[var(--mh-border)] text-sm font-semibold cursor-pointer disabled:opacity-35"
                        >
                          -
                        </button>
                        <span className="mh-tabular w-7 text-center text-sm font-bold">{count}</span>
                        <button
                          type="button"
                          onClick={() => adjustSingle(item, 1)}
                          disabled={!available || count >= item.remaining}
                          className="mh-focus w-8 h-8 rounded-full bg-[var(--mh-ink)] text-white text-sm font-semibold cursor-pointer disabled:opacity-35"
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

          {kindFilter !== "good" && filteredBundles.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[var(--mh-muted)]">固定组合套餐</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredBundles.map((b) => {
                  const count = bundleQty[b.bundleListingId] ?? 0;
                  const available = b.reviewStatus === "approved" && b.isListed && b.remaining > 0;
                  return (
                    <div key={b.bundleListingId} className="mh-card p-3.5 flex gap-3 items-center">
                      <img
                        src={resolveGoodImage(b.imageURL, undefined, b.bundleListingId)}
                        alt={b.name}
                        className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">{b.name}</div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="mh-tabular font-bold text-[var(--mh-accent)]">
                            {b.priceLabel || formatMoney(b.currency, b.unitPriceMinor)}
                          </span>
                          <span className="mh-tabular text-[var(--mh-muted)]">最多 {b.remaining} 套</span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => adjustBundle(b, -1)}
                            disabled={count === 0}
                            className="mh-focus w-8 h-8 rounded-full border border-[var(--mh-border)] text-sm font-semibold cursor-pointer disabled:opacity-35"
                          >
                            -
                          </button>
                          <span className="mh-tabular w-7 text-center text-sm font-bold">{count}</span>
                          <button
                            type="button"
                            onClick={() => adjustBundle(b, 1)}
                            disabled={!available || count >= b.remaining}
                            className="mh-focus w-8 h-8 rounded-full bg-[var(--mh-ink)] text-white text-sm font-semibold cursor-pointer disabled:opacity-35"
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
          )}
        </div>

        <aside className="mh-card p-5 space-y-4 lg:sticky lg:top-24">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">实时报价单与开单</h2>
            {cartLines.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQty({});
                  setBundleQty({});
                  setCartVersion((v) => v + 1);
                }}
                className="text-xs text-[var(--mh-muted)] hover:text-[var(--mh-danger)] cursor-pointer"
              >
                清空重选
              </button>
            )}
          </div>

          {cartLines.length === 0 ? (
            <p className="text-xs text-[var(--mh-muted)] py-4 text-center">请在左侧点击“+”加入本场在售商品</p>
          ) : quoteLoading ? (
            <p className="text-xs text-[var(--mh-muted)] py-4 text-center">正在计算最优报价...</p>
          ) : quoteError ? (
            <div className="rounded-[10px] p-3 text-xs bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]">{quoteError}</div>
          ) : quote ? (
            <div className="space-y-3">
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {quote.groups.map((grp, idx) => (
                  <div key={idx} className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 text-xs space-y-1">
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
                  <span>共 {quote.itemCount} 件 · 原价合计</span>
                  <span className="mh-tabular">{formatMoney(currency, quote.baseMinor)}</span>
                </div>
                {quote.savingsMinor > 0 && (
                  <div className="flex justify-between text-[var(--mh-trust)] font-medium">
                    <span>阶梯 / 套装立减</span>
                    <span className="mh-tabular">-{formatMoney(currency, quote.savingsMinor)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1 text-sm font-bold text-[var(--mh-ink)]">
                  <span>应收总计</span>
                  <span className="mh-tabular text-xl text-[var(--mh-accent)]">{formatMoney(currency, quote.totalMinor)}</span>
                </div>
              </div>

              <input
                type="text"
                value={boothName}
                onChange={(e) => setBoothName(e.target.value)}
                placeholder="顾客称呼 / 桌号（选填）"
                className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-xs"
              />

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreateOrder()}
                className="mh-btn-primary mh-focus w-full min-h-[44px] text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? "正在开单..." : `生成待付款订单 · ${formatMoney(currency, quote.totalMinor)}`}
              </button>
            </div>
          ) : null}

          {activeOrder && (
            <div className="pt-4 border-t border-[var(--mh-border)] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--mh-ink)]">当前订单 #{activeOrder.number}</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--mh-warn-tint)] text-[var(--mh-warn)] font-medium">
                  {activeOrder.status === "pending"
                    ? "待付款"
                    : activeOrder.status === "paid"
                      ? "已收款"
                      : activeOrder.status === "fulfilled"
                        ? "已交付"
                        : activeOrder.status}
                </span>
              </div>
              <div className="mh-tabular text-lg font-bold text-[var(--mh-accent)]">
                {activeOrder.priceLabel || formatMoney(activeOrder.currency, activeOrder.totalMinor)}
              </div>

              {activeOrder.status === "pending" && (
                <div className="space-y-2.5">
                  <select
                    value={selectedPayCodeId}
                    onChange={(e) => setSelectedPayCodeId(e.target.value)}
                    className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-xs"
                  >
                    {payCodes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}（{c.kind === "cash" ? "现金" : "扫码"}）
                      </option>
                    ))}
                  </select>
                  {activePayCode?.kind === "qr" && activePayCode.imageURL && (
                    <div className="rounded-[10px] border border-[var(--mh-border)] p-2 bg-white text-center">
                      <img src={activePayCode.imageURL} alt={activePayCode.name} className="w-36 h-36 mx-auto object-contain" />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={submitting || !selectedPayCodeId}
                    onClick={() => void handlePayOrder()}
                    className="mh-btn-dark mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    确认已收款
                  </button>
                </div>
              )}

              {activeOrder.status === "paid" && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleFulfillOrder()}
                  className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  标记当场交付完成
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
