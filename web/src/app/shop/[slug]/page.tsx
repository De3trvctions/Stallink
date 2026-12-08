"use client";

import React, { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProductDrawer } from "@/components/product-drawer";
import { SafeImg } from "@/components/safe-img";
import * as api from "@/lib/api";
import { eventStatusLabel, formatMoney, resolveGoodImage } from "@/lib/format";
import type { Booth, BoothEvent, PublicGood } from "@/lib/types";

interface ShopState {
  key: string;
  booth: Booth | null;
  error: string;
  errorCode: string;
}

export default function ShopStorefrontPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [shopState, setShopState] = useState<ShopState>({
    key: "",
    booth: null,
    error: "",
    errorCode: "",
  });
  const [eventChoice, setEventChoice] = useState<{ slug: string; eventId: string }>({
    slug: "",
    eventId: "",
  });
  const [selectedGood, setSelectedGood] = useState<PublicGood | null>(null);

  const requestKey = `${slug}\u0000${reloadNonce}`;
  const loading = shopState.key !== requestKey;
  const booth = shopState.key === requestKey ? shopState.booth : null;
  const error = shopState.key === requestKey ? shopState.error : "";
  const errorCode = shopState.key === requestKey ? shopState.errorCode : "";

  useEffect(() => {
    let active = true;
    void api
      .fetchPublicShop(slug)
      .then((data) => {
        if (!active) return;
        setShopState({
          key: requestKey,
          booth: data,
          error: "",
          errorCode: "",
        });
      })
      .catch((err) => {
        if (!active) return;
        setShopState({
          key: requestKey,
          booth: null,
          error: err instanceof Error ? err.message : "店铺加载失败",
          errorCode: err instanceof api.ApiError ? err.code : "",
        });
      });
    return () => {
      active = false;
    };
  }, [slug, requestKey]);

  const allEvents: BoothEvent[] = useMemo(() => {
    if (!booth) return [];
    return [...(booth.events.live || []), ...(booth.events.scheduled || []), ...(booth.events.ended || [])];
  }, [booth]);

  const selectedEventId = useMemo(() => {
    if (!booth) return "all";
    if (
      eventChoice.slug === slug &&
      (eventChoice.eventId === "all" || allEvents.some((ev) => ev.id === eventChoice.eventId))
    ) {
      return eventChoice.eventId;
    }

    const goodsList = booth.goods || [];
    const bundlesList = booth.bundles || [];
    const hasItems = (eventId: string) =>
      goodsList.some((g) => g.eventId === eventId) || bundlesList.some((b) => b.eventId === eventId);
    const totalPublicItems = goodsList.length + bundlesList.length;

    const featured = booth.featuredEventId || "";
    if (featured && allEvents.some((ev) => ev.id === featured)) {
      if (hasItems(featured) || totalPublicItems === 0) {
        return featured;
      }
    }

    if (totalPublicItems > 0) {
      const nonEmptyEvent = allEvents.find((ev) => hasItems(ev.id));
      if (nonEmptyEvent) return nonEmptyEvent.id;
    }

    return "all";
  }, [booth, allEvents, eventChoice, slug]);

  const visibleGoods = useMemo(() => {
    if (!booth) return [];
    const list = booth.goods || [];
    if (selectedEventId === "all") return list;
    return list.filter((g) => g.eventId === selectedEventId);
  }, [booth, selectedEventId]);

  const visibleBundles = useMemo(() => {
    if (!booth) return [];
    const list = booth.bundles || [];
    if (selectedEventId === "all") return list;
    return list.filter((b) => b.eventId === selectedEventId);
  }, [booth, selectedEventId]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="正在加载店铺页面">
        <div className="mh-card p-6 sm:p-8 animate-pulse space-y-3">
          <div className="h-5 w-32 rounded-full bg-[var(--mh-subtle)]" />
          <div className="h-8 w-56 rounded bg-[var(--mh-subtle)]" />
          <div className="h-4 w-80 max-w-full rounded bg-[var(--mh-subtle)]" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="mh-card overflow-hidden animate-pulse">
              <div className="aspect-[4/3] bg-[var(--mh-subtle)]" />
              <div className="p-4 space-y-2">
                <div className="h-4 w-3/4 rounded bg-[var(--mh-subtle)]" />
                <div className="h-5 w-1/3 rounded bg-[var(--mh-subtle)]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !booth) {
    const isNotFound = errorCode === "no_booth" || errorCode === "not_found";
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]">
          {isNotFound ? "404 · 未找到摊位" : "加载受阻"}
        </div>
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">{error || "店铺不存在或暂未公开"}</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          {isNotFound
            ? `标识为「${slug}」的创作者摊位可能尚未开通、已下线或链接有误。`
            : "请确认网络与后端服务状态后重试。"}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Link href="/" className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[42px] text-xs font-semibold">
            返回市集首页
          </Link>
          {!isNotFound && (
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="mh-btn-secondary mh-focus inline-flex items-center px-4 min-h-[42px] text-xs font-medium cursor-pointer"
            >
              重新加载
            </button>
          )}
        </div>
      </div>
    );
  }

  const totalPublicItems = (booth.goods?.length ?? 0) + (booth.bundles?.length ?? 0);

  return (
    <div className="space-y-6">
      <section className="mh-card p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]">
              认证创作者店铺
            </span>
            <span className="mh-tabular text-xs text-[var(--mh-muted)]">/shop/{booth.slug}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--mh-ink)]">{booth.name}</h1>
          <p className="text-sm text-[var(--mh-muted)] leading-relaxed whitespace-pre-line">
            {booth.notice || "欢迎光临本店，选择下方展会场次查看在售单品与优惠套装。"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0 text-xs">
          <div className="rounded-[12px] bg-[var(--mh-subtle)] px-4 py-3 text-center min-w-[92px]">
            <div className="mh-tabular text-lg font-bold text-[var(--mh-ink)]">{allEvents.length}</div>
            <div className="text-[var(--mh-muted)]">参展场次</div>
          </div>
          <div className="rounded-[12px] bg-[var(--mh-subtle)] px-4 py-3 text-center min-w-[92px]">
            <div className="mh-tabular text-lg font-bold text-[var(--mh-ink)]">{booth.goods?.length ?? 0}</div>
            <div className="text-[var(--mh-muted)]">公开单品</div>
          </div>
          <div className="rounded-[12px] bg-[var(--mh-subtle)] px-4 py-3 text-center min-w-[92px]">
            <div className="mh-tabular text-lg font-bold text-[var(--mh-accent)]">{booth.bundles?.length ?? 0}</div>
            <div className="text-[var(--mh-muted)]">优惠套装</div>
          </div>
        </div>
      </section>

      {allEvents.length > 0 && (
        <section className="space-y-3" aria-label="活动场次筛选">
          <h2 className="text-sm font-bold text-[var(--mh-ink)]">按展会 / 市集场次查看</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEventChoice({ slug, eventId: "all" })}
              className={`mh-focus min-h-[40px] px-4 rounded-full text-xs font-medium cursor-pointer ${
                selectedEventId === "all"
                  ? "bg-[var(--mh-ink)] text-[#FFFFFF]"
                  : "bg-[var(--mh-surface)] text-[var(--mh-muted)] border border-[var(--mh-border)]"
              }`}
            >
              全部场次
            </button>
            {allEvents.map((ev) => {
              const active = selectedEventId === ev.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setEventChoice({ slug, eventId: ev.id })}
                  className={`mh-focus min-h-[40px] px-4 rounded-full text-xs font-medium cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? "bg-[var(--mh-ink)] text-[#FFFFFF]"
                      : "bg-[var(--mh-surface)] text-[var(--mh-muted)] border border-[var(--mh-border)]"
                  }`}
                >
                  <span>{ev.name}</span>
                  <span className="opacity-75">· {eventStatusLabel(ev.status)}</span>
                </button>
              );
            })}
          </div>
          {selectedEventId !== "all" && (() => {
            const ev = allEvents.find((item) => item.id === selectedEventId);
            if (!ev) return null;
            return (
              <div className="mh-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--mh-ink)]">{ev.name}</div>
                  <div className="text-[var(--mh-muted)]">
                    {ev.startsOn} ~ {ev.endsOn} · {ev.city} {ev.venue}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {(ev.displayBoothNumber || ev.boothNumber) && (
                    <span className="px-2.5 py-1 rounded-full bg-[var(--mh-subtle)] font-medium text-[var(--mh-ink)]">
                      摊位号 {ev.displayBoothNumber || ev.boothNumber}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-full bg-[var(--mh-trust-tint)] font-medium text-[var(--mh-trust)]">
                    {eventStatusLabel(ev.status)}
                  </span>
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {totalPublicItems === 0 ? (
        <section className="mh-card p-10 text-center space-y-3" aria-label="店铺在售状态">
          <h2 className="text-base font-bold text-[var(--mh-ink)]">该店铺当前暂无在售场次商品</h2>
          <p className="text-xs text-[var(--mh-muted)] max-w-md mx-auto leading-relaxed">
            {allEvents.length > 0
              ? "当前展示的活动场次已结束或商品尚未上架过审，你可以切换上方场次查看排期，或先逛逛其他认证摊位。"
              : "店主尚未发布公开在售的展会活动与商品，欢迎稍后再来或先逛逛市集首页。"}
          </p>
          <div className="pt-1">
            <Link href="/" className="mh-btn-secondary mh-focus inline-flex items-center px-5 min-h-[40px] text-xs font-medium">
              返回逛市集好物
            </Link>
          </div>
        </section>
      ) : (
        <>
          {visibleBundles.length > 0 && (
            <section className="space-y-3" aria-label="店铺组合套装">
              <h2 className="text-base font-bold text-[var(--mh-ink)]">组合优惠套装（{visibleBundles.length}）</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleBundles.map((bundle) => {
                  const soldOut = bundle.remaining <= 0;
                  return (
                    <article key={bundle.bundleListingId} className="mh-card p-4 flex flex-col justify-between gap-3">
                      <div className="flex gap-3">
                        <SafeImg
                          src={resolveGoodImage(bundle.imageURL, bundle.images, bundle.bundleListingId)}
                          alt={bundle.name}
                          fallbackSeed={bundle.bundleListingId}
                          className="w-20 h-20 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                        />
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[var(--mh-muted)] truncate">{bundle.eventName}</span>
                            <span
                              className="mh-tabular px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0"
                              style={{
                                backgroundColor: soldOut ? "var(--mh-danger-tint)" : "var(--mh-trust-tint)",
                                color: soldOut ? "var(--mh-danger)" : "var(--mh-trust)",
                              }}
                            >
                              {soldOut ? "已售罄" : `余 ${bundle.remaining} 套`}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-[var(--mh-ink)] line-clamp-2">{bundle.name}</h3>
                          <div className="mh-tabular text-base font-bold text-[var(--mh-accent)]">
                            {bundle.priceLabel || formatMoney(bundle.currency, bundle.unitPriceMinor)}
                          </div>
                        </div>
                      </div>
                      {bundle.description && (
                        <p className="text-xs text-[var(--mh-muted)] line-clamp-2">{bundle.description}</p>
                      )}
                      {bundle.priceTiers && bundle.priceTiers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {bundle.priceTiers.map((tier) => (
                            <span
                              key={tier.quantity}
                              className="mh-tabular px-2 py-0.5 rounded-full bg-[var(--mh-accent-tint)] text-[var(--mh-accent)] font-medium"
                            >
                              买 {tier.quantity} 套共 {formatMoney(bundle.currency, tier.totalPriceMinor)}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 space-y-1 text-xs">
                        <div className="font-medium text-[var(--mh-ink)]">套装包含：</div>
                        {bundle.components.map((c, idx) => (
                          <div key={`${c.name}-${idx}`} className="flex items-center justify-between text-[var(--mh-muted)]">
                            <span className="truncate">{c.name}</span>
                            <span className="mh-tabular shrink-0">× {c.quantity}</span>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="space-y-3" aria-label="店铺在售单品">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">在售作品（{visibleGoods.length}）</h2>
            {visibleGoods.length === 0 ? (
              <div className="mh-card p-8 text-center space-y-3">
                <p className="text-sm text-[var(--mh-muted)]">当前所选场次暂无公开在售单品</p>
                {selectedEventId !== "all" && (
                  <button
                    type="button"
                    onClick={() => setEventChoice({ slug, eventId: "all" })}
                    className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer"
                  >
                    查看全部场次商品
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {visibleGoods.map((good) => (
                  <article key={good.listingId} className="mh-card mh-card-interactive overflow-hidden flex flex-col">
                    <button
                      type="button"
                      onClick={() => setSelectedGood({ ...good, shopName: booth.name, shopSlug: booth.slug })}
                      className="mh-focus aspect-[4/3] bg-[var(--mh-subtle)] overflow-hidden cursor-pointer relative"
                    >
                      <SafeImg
                        src={resolveGoodImage(good.imageURL, good.images, good.goodId || good.name)}
                        alt={good.name}
                        fallbackSeed={good.goodId || good.name}
                        className="mh-prod-img w-full h-full object-cover"
                      />
                      {good.soldOut && (
                        <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-black/75 text-white">
                          售罄
                        </span>
                      )}
                    </button>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1">
                        <div className="text-xs text-[var(--mh-muted)]">{good.eventName}</div>
                        <h3 className="text-sm font-semibold text-[var(--mh-ink)] line-clamp-2">{good.name}</h3>
                        {good.priceTiers && good.priceTiers.length > 0 && (
                          <div className="text-[11px] font-medium text-[var(--mh-trust)]">
                            含 {good.priceTiers.length} 档多件阶梯优惠
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[var(--mh-border)]/70">
                        <div>
                          <div className="mh-tabular text-base font-bold text-[var(--mh-accent)]">
                            {good.priceLabel || formatMoney(good.currency, good.unitPriceMinor)}
                          </div>
                          <div className="mh-tabular text-[11px] text-[var(--mh-muted)]">
                            {good.soldOut ? "暂时无货" : `余 ${good.remaining} 件`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedGood({ ...good, shopName: booth.name, shopSlug: booth.slug })}
                          className="mh-btn-secondary mh-focus min-h-[38px] px-3.5 text-xs font-medium cursor-pointer"
                        >
                          详情
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <ProductDrawer good={selectedGood} onClose={() => setSelectedGood(null)} />
    </div>
  );
}
