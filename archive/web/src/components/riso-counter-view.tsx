"use client";

import type { FormEvent, RefObject } from "react";
import { useState } from "react";
import { SafeImage } from "@/components/safe-image";
import SelectMenu from "@/components/select-menu";
import { messageClass, type AppMessage } from "@/lib/message";
import { formatMoney, majorToMinor, type PriceTier } from "@/lib/pricing";

export type CounterEventRow = { id: string; name: string; boothNumber: string; currency: string; status?: string; endsOn?: string };
export type CounterListing = {
  listingId: string;
  goodId: string;
  name: string;
  description: string;
  currency: string;
  unitPriceMinor: number;
  priceLabel: string;
  priceTiers: PriceTier[];
  remaining: number;
  isListed: boolean;
  reviewStatus: string;
  reviewNote: string;
  imageURL: string | null;
};
export type CounterBundleComponent = { goodId: string; listingId: string; name: string; quantity: number };
export type CounterBundle = {
  bundleListingId: string;
  bundleId: string;
  name: string;
  description: string;
  currency: string;
  unitPriceMinor: number;
  priceLabel: string;
  priceTiers: PriceTier[];
  remaining: number;
  isListed: boolean;
  reviewStatus: string;
  reviewNote: string;
  components: CounterBundleComponent[];
  imageURL: string | null;
};
export type CounterPayCode = { id: string; name: string; kind: "qr" | "cash"; isDefault: boolean; currency: string | null; imageURL: string };
export type CounterQuoteGroup = { kind: string; name: string; applications: number; totalMinor: number; lines: { name: string; quantity: number }[] };
export type CounterQuote = {
  id: string;
  eventId: string;
  cartVersion: number;
  catalogRevision: number;
  expiresAt: string;
  totalMinor: number;
  baseMinor: number;
  savingsMinor: number;
  itemCount: number;
  groups: CounterQuoteGroup[];
};
export type CounterPaidReceipt = { id: string; number: string; totalMinor: number; currency: string };
export type CounterCatalogFilter = "all" | "good" | "bundle";
export type CounterCartLine = { kind: string; listingId?: string; bundleListingId?: string; qty: number };

type RisoCounterViewProps = {
  events: CounterEventRow[];
  liveEvents: CounterEventRow[];
  eventId: string;
  eventClosed: boolean;
  currency: string;
  boothName: string;
  setBoothName: (value: string) => void;
  switchEvent: (nextId: string) => void;
  listings: CounterListing[];
  bundles: CounterBundle[];
  visibleListings: CounterListing[];
  visibleBundles: CounterBundle[];
  catalogSearch: string;
  setCatalogSearch: (value: string) => void;
  catalogFilter: CounterCatalogFilter;
  setCatalogFilter: (value: CounterCatalogFilter) => void;
  normalizedSearch: string;
  qty: Record<string, number>;
  bundleQty: Record<string, number>;
  bundleUsageByListing: Record<string, number>;
  maxSingleQty: (item: CounterListing) => number;
  maxBundleQty: (bundle: CounterBundle) => number;
  adjust: (item: CounterListing, amount: number) => void;
  adjustBundle: (bundle: CounterBundle, amount: number) => void;
  availability: (item: CounterListing, singleLimit?: number, bundleUsed?: number) => string;
  bundleAvailability: (bundle: CounterBundle, limit?: number) => string;
  cartLines: CounterCartLine[];
  selectedCount: number;
  quote: CounterQuote | null;
  quoteLoading: boolean;
  quoteError: string;
  submitting: boolean;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  place: (event: FormEvent) => void;
  initError: string;
  loadInitial: () => Promise<void>;
  message: AppMessage | null;
  orderId: string;
  orderNumber: string;
  orderPriceLabel: string;
  orderTotalMinor: number;
  orderCurrency: string;
  resumedOrder: boolean;
  reservationExpiresAt: string;
  payOpen: boolean;
  setPayOpen: (open: boolean) => void;
  codes: CounterPayCode[];
  payCodeId: string;
  setPayCodeId: (id: string) => void;
  activePayCode: CounterPayCode | undefined;
  unresolvedPayCommand: unknown;
  confirm: () => Promise<void>;
  unpaid: () => Promise<void>;
  paidReceipt: CounterPaidReceipt | null;
  setPaidReceipt: (receipt: CounterPaidReceipt | null) => void;
  fulfilling: boolean;
  fulfillReceipt: () => Promise<void>;
  catalogNotice: string;
  payDialogRef: RefObject<HTMLDialogElement | null>;
  receiptDialogRef: RefObject<HTMLDialogElement | null>;
};

function groupLabel(kind: string) {
  if (kind === "bundle") return "套餐";
  if (kind === "bundle_tier") return "套餐阶梯";
  if (kind === "single_tier") return "数量价";
  return "单品";
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function RisoCounterView(props: RisoCounterViewProps) {
  const {
    events,
    liveEvents,
    eventId,
    eventClosed,
    currency,
    boothName,
    setBoothName,
    switchEvent,
    listings,
    bundles,
    visibleListings,
    visibleBundles,
    catalogSearch,
    setCatalogSearch,
    catalogFilter,
    setCatalogFilter,
    normalizedSearch,
    qty,
    bundleQty,
    bundleUsageByListing,
    maxSingleQty,
    maxBundleQty,
    adjust,
    adjustBundle,
    availability,
    bundleAvailability,
    cartLines,
    selectedCount,
    quote,
    quoteLoading,
    quoteError,
    submitting,
    cartOpen,
    setCartOpen,
    place,
    initError,
    loadInitial,
    message,
    orderId,
    orderNumber,
    orderPriceLabel,
    orderTotalMinor,
    orderCurrency,
    resumedOrder,
    reservationExpiresAt,
    payOpen,
    setPayOpen,
    codes,
    payCodeId,
    setPayCodeId,
    activePayCode,
    unresolvedPayCommand,
    confirm,
    unpaid,
    paidReceipt,
    setPaidReceipt,
    fulfilling,
    fulfillReceipt,
    catalogNotice,
    payDialogRef,
    receiptDialogRef,
  } = props;

  // Store local cash tender text per order+payCode so switching orders/methods resets automatically without effects.
  const [cashTenderMap, setCashTenderMap] = useState<Record<string, string>>({});
  const cashKey = `${orderId}:${payCodeId}`;
  const cashInput = cashTenderMap[cashKey] ?? "";
  const setCashInput = (val: string) => setCashTenderMap((prev) => ({ ...prev, [cashKey]: val }));

  const parsedCashMinor = cashInput.trim() === "" ? null : majorToMinor(cashInput.trim());
  const cashDiffMinor = parsedCashMinor !== null ? parsedCashMinor - orderTotalMinor : null;
  const quickCashBills = [10, 20, 50, 100];

  const selectedSingleItems = listings.filter((item) => (qty[item.listingId] ?? 0) > 0);
  const selectedBundleItems = bundles.filter((bundle) => (bundleQty[bundle.bundleListingId] ?? 0) > 0);
  const selectedEvent = events.find((e) => e.id === eventId);

  return (
    <main className="riso-pos">
      <div className="riso-pos__head">
        <div className="riso-pos__title">
          <h1>现场开单</h1>
          <span className="riso-pos__hint">点图直接加 1，后台自动算好最优数量价与套餐组合</span>
        </div>
        {selectedEvent ? (
          <span className="riso-pos__session riso-mono">
            {selectedEvent.boothNumber ? `摊位 ${selectedEvent.boothNumber} · ` : ""}
            {currency}
          </span>
        ) : null}
      </div>

      {initError ? (
        <p className="counter-quote-error" role="alert">
          {initError}{" "}
          <button type="button" className="riso-text-btn" onClick={() => void loadInitial()}>
            重试
          </button>
        </p>
      ) : null}

      <form className="riso-pos__form" onSubmit={place}>
        <div className="riso-pos__context">
          <div className="riso-pos__event-field">
            <label htmlFor="counter-event">活动场次</label>
            <SelectMenu
              id="counter-event"
              value={eventId}
              placeholder="选择活动"
              options={events.map((event) => ({
                value: event.id,
                label: `${event.name}${event.boothNumber ? ` · ${event.boothNumber}` : ""}${event.status === "live" ? "（进行中）" : event.status === "ended" ? "（已结束）" : ""}`,
              }))}
              onChange={switchEvent}
            />
            {liveEvents.length > 1 ? (
              <div className="riso-pos__chips" role="group" aria-label="进行中的活动">
                {liveEvents.map((event) => (
                  <button
                    type="button"
                    key={event.id}
                    data-active={event.id === eventId}
                    aria-pressed={event.id === eventId}
                    onClick={() => switchEvent(event.id)}
                  >
                    {event.name}
                    {event.boothNumber ? ` · ${event.boothNumber}` : ""}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <label className="riso-pos__caller">
            <span>顾客称呼 / 叫号 <small>选填</small></span>
            <input
              value={boothName}
              onChange={(change) => setBoothName(change.target.value)}
              placeholder="例如：黑帽客人 / A-03"
            />
          </label>
        </div>

        {eventClosed ? (
          <p className="counter-quote-error" role="alert">这场活动已结束，暂时不能加入新订单。</p>
        ) : null}

        <div className="riso-pos__workspace">
          <section className="riso-pos__pad" aria-labelledby="counter-catalog-heading">
            <div className="riso-pos__toolbar">
              <div className="riso-pos__toolbar-left">
                <h2 id="counter-catalog-heading">点选图卡加货</h2>
                <span className="riso-mono riso-pos__count">
                  {listings.length} 单品{bundles.length ? ` · ${bundles.length} 套餐` : ""}
                </span>
              </div>
              <div className="riso-pos__tools">
                <label className="riso-search">
                  <SearchIcon />
                  <span className="sr-only">搜索商品或套餐</span>
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(change) => setCatalogSearch(change.target.value)}
                    placeholder="搜商品名或套餐…"
                  />
                </label>
                <div className="riso-sort-group" role="group" aria-label="商品类型筛选">
                  {(["all", "good", "bundle"] as const).map((filter) => (
                    <button
                      type="button"
                      key={filter}
                      data-active={catalogFilter === filter}
                      aria-pressed={catalogFilter === filter}
                      className={catalogFilter === filter ? "is-active" : undefined}
                      onClick={() => setCatalogFilter(filter)}
                    >
                      {filter === "all" ? "全部" : filter === "good" ? "单品" : "套餐"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {visibleListings.length === 0 && visibleBundles.length === 0 ? (
              <p className="riso-empty">{normalizedSearch ? "没有找到匹配的商品或套餐。" : "该活动暂时没有商品。"}</p>
            ) : null}

            {visibleListings.length > 0 ? (
              <ul className="riso-pos__grid">
                {visibleListings.map((item) => {
                  const disabled = eventClosed || item.reviewStatus !== "approved" || !item.isListed || item.remaining <= 0;
                  const stockout = disabled && item.reviewStatus === "approved" && item.isListed && item.remaining <= 0;
                  const count = qty[item.listingId] ?? 0;
                  const tiers = item.priceTiers?.filter((tier) => tier.quantity <= item.remaining) ?? [];
                  return (
                    <li
                      key={item.listingId}
                      className={`riso-tile${count > 0 ? " is-selected" : ""}${disabled ? " is-unavailable" : ""}`}
                    >
                      <button
                        type="button"
                        className="riso-tile__tap"
                        disabled={disabled}
                        onClick={() => adjust(item, 1)}
                      >
                        <div className="riso-tile__media">
                          {item.imageURL ? (
                            <SafeImage
                              src={item.imageURL}
                              alt=""
                              fill
                              sizes="(max-width: 767px) 46vw, 240px"
                              unoptimized
                              fallback={<div className="riso-tile__placeholder"><span>{item.name}</span></div>}
                            />
                          ) : (
                            <div className="riso-tile__placeholder"><span>{item.name}</span></div>
                          )}
                          {count > 0 ? (
                            <span className="riso-tile__count riso-mono" aria-label={`已选 ${count} 件`}>×{count}</span>
                          ) : null}
                          {stockout ? <span className="riso-stamp riso-stamp--off">售罄</span> : null}
                          {!stockout && tiers[0] ? (
                            <span className="riso-sticker">
                              {tiers[0].quantity}件 {formatMoney(currency, tiers[0].totalPriceMinor)}
                            </span>
                          ) : null}
                        </div>
                        <div className="riso-tile__body">
                          <strong>{item.name}</strong>
                          <small className={disabled ? "is-off" : undefined}>
                            {availability(item, maxSingleQty(item), bundleUsageByListing[item.listingId] ?? 0)}
                          </small>
                          <div className="riso-tile__price-row">
                            <span className="riso-mono">{item.priceLabel}</span>
                            <span className="riso-tile__plus" aria-hidden="true">{disabled ? "停售" : "＋1"}</span>
                          </div>
                        </div>
                      </button>
                      {count > 0 ? (
                        <button
                          type="button"
                          className="riso-tile__minus"
                          aria-label={`减少 ${item.name}`}
                          onClick={() => adjust(item, -1)}
                        >
                          −1
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {visibleBundles.length > 0 ? (
              <section className="riso-pos__bundles" aria-label="固定套餐">
                <div className="riso-pos__subhead">
                  <h2>固定套餐组合</h2>
                  <span className="riso-mono">{visibleBundles.length} 套</span>
                </div>
                <ul className="riso-pos__grid">
                  {visibleBundles.map((bundle) => {
                    const disabled = eventClosed || bundle.reviewStatus !== "approved" || !bundle.isListed || bundle.remaining <= 0;
                    const stockout = disabled && bundle.reviewStatus === "approved" && bundle.isListed && bundle.remaining <= 0;
                    const count = bundleQty[bundle.bundleListingId] ?? 0;
                    return (
                      <li
                        key={bundle.bundleListingId}
                        className={`riso-tile riso-tile--bundle${count > 0 ? " is-selected" : ""}${disabled ? " is-unavailable" : ""}`}
                      >
                        <button
                          type="button"
                          className="riso-tile__tap"
                          disabled={disabled}
                          onClick={() => adjustBundle(bundle, 1)}
                        >
                          <div className="riso-tile__media">
                            {bundle.imageURL ? (
                              <SafeImage
                                src={bundle.imageURL}
                                alt=""
                                fill
                                sizes="(max-width: 767px) 46vw, 240px"
                                unoptimized
                                fallback={<div className="riso-tile__placeholder"><span>{bundle.name}</span></div>}
                              />
                            ) : (
                              <div className="riso-tile__placeholder"><span>{bundle.name}</span></div>
                            )}
                            <span className="riso-sticker">套餐</span>
                            {count > 0 ? (
                              <span className="riso-tile__count riso-mono" aria-label={`已选 ${count} 套`}>×{count}</span>
                            ) : null}
                            {stockout ? <span className="riso-stamp riso-stamp--off">售罄</span> : null}
                          </div>
                          <div className="riso-tile__body">
                            <strong>{bundle.name}</strong>
                            <small className={disabled ? "is-off" : undefined}>
                              {bundleAvailability(bundle, maxBundleQty(bundle))} ·{" "}
                              {bundle.components.map((c) => `${c.name}×${c.quantity}`).join(" / ")}
                            </small>
                            <div className="riso-tile__price-row">
                              <span className="riso-mono">{bundle.priceLabel}</span>
                              <span className="riso-tile__plus" aria-hidden="true">{disabled ? "停售" : "＋1"}</span>
                            </div>
                          </div>
                        </button>
                        {count > 0 ? (
                          <button
                            type="button"
                            className="riso-tile__minus"
                            aria-label={`减少 ${bundle.name}`}
                            onClick={() => adjustBundle(bundle, -1)}
                          >
                            −1
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </section>

          <aside
            id="counter-summary"
            className="riso-pos__slip"
            aria-label="订单实时预览"
            aria-busy={quoteLoading}
            data-open={cartOpen}
          >
            <div className="riso-pos__slip-head">
              <div>
                <h2>当前收银单</h2>
                <span className="riso-mono">{selectedCount} 件已选</span>
              </div>
              <button type="button" className="counter-sheet__close riso-picklist__close" onClick={() => setCartOpen(false)}>
                收起
              </button>
            </div>

            <div className="riso-pos__slip-body">
              {cartLines.length === 0 ? (
                <p className="riso-pos__slip-empty">点击左侧图卡即可快速加入，支持单品数量优惠与固定套餐自动拆算。</p>
              ) : (
                <>
                  <ul className="riso-slip-lines">
                    {selectedSingleItems.map((item) => (
                      <li className="riso-slip-line" key={item.listingId}>
                        <div className="riso-slip-line__info">
                          <strong>{item.name}</strong>
                          <small className="riso-mono">{formatMoney(currency, item.unitPriceMinor)} / 件</small>
                        </div>
                        <div className="riso-stepper">
                          <button type="button" aria-label={`减少 ${item.name}`} onClick={() => adjust(item, -1)}>−</button>
                          <span className="riso-mono" aria-live="polite">{qty[item.listingId]}</span>
                          <button
                            type="button"
                            aria-label={`增加 ${item.name}`}
                            disabled={qty[item.listingId] >= maxSingleQty(item)}
                            onClick={() => adjust(item, 1)}
                          >
                            ＋
                          </button>
                        </div>
                        <strong className="riso-mono riso-slip-line__amt">
                          {formatMoney(currency, item.unitPriceMinor * qty[item.listingId])}
                        </strong>
                      </li>
                    ))}
                    {selectedBundleItems.map((bundle) => (
                      <li className="riso-slip-line" key={bundle.bundleListingId}>
                        <div className="riso-slip-line__info">
                          <strong>{bundle.name}（套餐）</strong>
                          <small className="riso-mono">{formatMoney(currency, bundle.unitPriceMinor)} / 套</small>
                        </div>
                        <div className="riso-stepper">
                          <button type="button" aria-label={`减少 ${bundle.name}`} onClick={() => adjustBundle(bundle, -1)}>−</button>
                          <span className="riso-mono" aria-live="polite">{bundleQty[bundle.bundleListingId]}</span>
                          <button
                            type="button"
                            aria-label={`增加 ${bundle.name}`}
                            disabled={bundleQty[bundle.bundleListingId] >= maxBundleQty(bundle)}
                            onClick={() => adjustBundle(bundle, 1)}
                          >
                            ＋
                          </button>
                        </div>
                        <strong className="riso-mono riso-slip-line__amt">
                          {formatMoney(currency, bundle.unitPriceMinor * bundleQty[bundle.bundleListingId])}
                        </strong>
                      </li>
                    ))}
                  </ul>

                  {quote?.groups.length ? (
                    <div className="riso-slip-breakdown" aria-label="服务器计算的优惠明细">
                      <p>系统优惠分摊</p>
                      {quote.groups.map((group) => (
                        <div className="riso-slip-breakdown__row" key={`${group.kind}-${group.name}-${group.applications}`}>
                          <span>
                            {groupLabel(group.kind)}
                            {group.applications > 1 ? ` × ${group.applications}` : ""} · {group.name}
                          </span>
                          <strong className="riso-mono">{formatMoney(currency, group.totalMinor)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <div className="riso-pos__slip-totals">
              {quote?.savingsMinor ? (
                <div className="riso-picklist__row">
                  <span>商品原价</span>
                  <strong className="riso-mono">{formatMoney(currency, quote.baseMinor)}</strong>
                </div>
              ) : null}
              {quote?.savingsMinor ? (
                <div className="riso-picklist__row riso-picklist__row--save">
                  <span>自动组合优惠</span>
                  <strong className="riso-mono">− {formatMoney(currency, quote.savingsMinor)}</strong>
                </div>
              ) : null}
              <div className="riso-picklist__row riso-picklist__row--total">
                <span>应付总额（{currency}）</span>
                <strong className="riso-mono">
                  {quoteLoading ? "计算中…" : quote ? formatMoney(currency, quote.totalMinor) : "—"}
                </strong>
              </div>
              {quoteError ? <p className="counter-quote-error" role="alert">{quoteError}</p> : null}
            </div>

            <button
              className="riso-btn riso-btn--primary riso-btn--block counter-submit"
              type="submit"
              disabled={submitting || cartLines.length === 0 || !eventId || quoteLoading || !quote || eventClosed}
            >
              {submitting ? "正在生成…" : "生成订单并收款"}
            </button>
          </aside>
        </div>

        <div className="riso-mobile-dock riso-pos-bar">
          <button
            type="button"
            className="riso-mobile-dock__summary"
            aria-controls="counter-summary"
            aria-expanded={cartOpen}
            onClick={() => setCartOpen(true)}
          >
            <span>已选 {selectedCount} 件 · 查看明细</span>
            <strong className="riso-mono">{quoteLoading ? "计价中…" : quote ? formatMoney(currency, quote.totalMinor) : "—"}</strong>
          </button>
          <button
            className="riso-btn riso-btn--primary"
            type="submit"
            disabled={submitting || cartLines.length === 0 || !eventId || quoteLoading || !quote || eventClosed}
          >
            {submitting ? "生成中…" : "生成订单"}
          </button>
        </div>
      </form>

      {message ? <p className={messageClass(message)} role="status">{message.text}</p> : null}

      {orderId && !payOpen && !paidReceipt ? (
        <section className="counter-pending" aria-label="待付款订单">
          <div>
            <strong>待付款 · 订单 {orderNumber}</strong>
            <p className="riso-mono">{orderPriceLabel}</p>
          </div>
          <div className="counter-pending__actions">
            <button className="button button--dark" type="button" onClick={() => setPayOpen(true)}>继续收款</button>
            <button className="button button--outline" type="button" disabled={submitting} onClick={unpaid}>顾客未付</button>
          </div>
        </section>
      ) : null}

      <dialog
        ref={payDialogRef}
        className="pay-dialog"
        aria-labelledby="pay-dialog-title"
        onCancel={(event) => {
          if (submitting) event.preventDefault();
        }}
        onClose={() => setPayOpen(false)}
      >
        <div className="pay-dialog__panel">
          <header className="pay-dialog__head">
            <div>
              <span className="riso-mono riso-dialog__tag">
                {activePayCode?.kind === "cash" ? "现金收款" : "扫码收款"}
              </span>
              <h1 id="pay-dialog-title">订单 {orderNumber}</h1>
            </div>
            <button
              type="button"
              className="pay-dialog__close"
              aria-label="稍后处理这笔订单"
              disabled={submitting}
              onClick={() => payDialogRef.current?.close()}
            >
              ×
            </button>
          </header>

          <strong className="pay-dialog__amount riso-mono">{orderPriceLabel}</strong>
          {resumedOrder ? (
            <p className="counter-reservation-note">收款后当前购物车会保留，请检查其中商品，避免重复开单。</p>
          ) : null}
          {unresolvedPayCommand ? (
            <p className="counter-reservation-note">上次收款结果尚未确认，重试将使用原收款方式和金额。</p>
          ) : null}

          {!activePayCode ? (
            <p className="counter-empty">
              {unresolvedPayCommand
                ? "上次使用的收款方式已不可用，请重试以确认原收款结果。"
                : "本店还没有可用收款方式，请让店铺管理员先配置。"}
            </p>
          ) : activePayCode.kind === "cash" ? (
            <div className="riso-cash-helper">
              <div className="riso-cash-helper__head">
                <strong>现金找零速算</strong>
                <span>确认后按订单金额记入现金流水并扣减库存</span>
              </div>
              <div className="riso-cash-helper__bills" role="group" aria-label="快捷面额">
                <button
                  type="button"
                  onClick={() => setCashInput((orderTotalMinor / 100).toFixed(2))}
                >
                  整额
                </button>
                {quickCashBills.map((bill) => (
                  <button
                    key={bill}
                    type="button"
                    onClick={() => setCashInput(String(bill))}
                  >
                    {orderCurrency} {bill}
                  </button>
                ))}
              </div>
              <div className="riso-cash-helper__row">
                <label htmlFor="riso-cash-tendered">实收金额（{orderCurrency}）</label>
                <input
                  id="riso-cash-tendered"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder={(orderTotalMinor / 100).toFixed(2)}
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                />
              </div>
              {cashDiffMinor !== null ? (
                <div className={`riso-cash-helper__result${cashDiffMinor < 0 ? " is-short" : ""}`}>
                  <span>{cashDiffMinor < 0 ? "尚差金额" : "应找零"}</span>
                  <strong className="riso-mono">
                    {formatMoney(orderCurrency, Math.abs(cashDiffMinor))}
                  </strong>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="pay-dialog__qr">
              <SafeImage
                src={activePayCode.imageURL}
                alt={`${activePayCode.name} 收款码`}
                width={560}
                height={560}
                unoptimized
                fallbackClassName="pay-dialog__qr--fallback"
              />
              <span>
                {activePayCode.name}
                {activePayCode.isDefault ? " · 默认收款方式" : ""}
                {activePayCode.currency ? ` · ${activePayCode.currency}` : ""}
              </span>
            </div>
          )}

          {codes.length > 1 ? (
            <div className="pay-dialog__codes" role="group" aria-label="切换收款方式">
              {codes.map((code) => (
                <button
                  key={code.id}
                  type="button"
                  data-active={code.id === payCodeId}
                  aria-pressed={code.id === payCodeId}
                  disabled={Boolean(unresolvedPayCommand)}
                  onClick={() => setPayCodeId(code.id)}
                >
                  {code.name}
                </button>
              ))}
            </div>
          ) : null}

          {reservationExpiresAt ? (
            <p className="counter-reservation-note">
              库存已预留至 {new Date(reservationExpiresAt).toLocaleString("zh-CN")}。请在此时间前确认收款。
            </p>
          ) : (
            <p className="counter-reservation-note">此订单暂未设置库存预留期限。</p>
          )}

          <div className="pay-dialog__actions">
            <button
              className="button button--dark"
              type="button"
              disabled={submitting || !(activePayCode || unresolvedPayCommand)}
              onClick={confirm}
            >
              {submitting ? "正在确认…" : "顾客已付款，扣减库存"}
            </button>
            <button
              className="button button--outline"
              type="button"
              disabled={submitting}
              onClick={() => payDialogRef.current?.close()}
            >
              稍后处理
            </button>
            <button className="text-link" type="button" disabled={submitting} onClick={unpaid}>
              顾客未付，保留待付款
            </button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={receiptDialogRef}
        className="pay-dialog"
        aria-labelledby="receipt-title"
        onCancel={(event) => {
          if (fulfilling) event.preventDefault();
        }}
        onClose={() => setPaidReceipt(null)}
      >
        {paidReceipt ? (
          <div className="pay-dialog__panel pay-receipt">
            <header className="pay-dialog__head">
              <div>
                <span className="riso-mono riso-dialog__tag">收款成功</span>
                <h1 id="receipt-title">取货凭证</h1>
              </div>
              <button
                type="button"
                className="pay-dialog__close"
                aria-label="关闭凭证"
                disabled={fulfilling}
                onClick={() => receiptDialogRef.current?.close()}
              >
                ×
              </button>
            </header>
            <p className="pay-receipt__hint">请把下面的订单号交给店员核对取货</p>
            <strong className="pay-receipt__number riso-mono">{paidReceipt.number}</strong>
            <p className="pay-receipt__amount riso-mono">{formatMoney(paidReceipt.currency, paidReceipt.totalMinor)}</p>
            <div className="pay-dialog__actions">
              <button
                className="button button--dark"
                type="button"
                disabled={fulfilling}
                onClick={() => void fulfillReceipt()}
              >
                {fulfilling ? "正在交付…" : "当场交付"}
              </button>
              <button
                className="button button--outline"
                type="button"
                disabled={fulfilling}
                onClick={() => receiptDialogRef.current?.close()}
              >
                稍后交付
              </button>
            </div>
          </div>
        ) : (
          <h1 id="receipt-title" className="sr-only">取货凭证</h1>
        )}
      </dialog>

      {catalogNotice ? <p className="counter-toast" role="status">{catalogNotice}</p> : null}
    </main>
  );
}
