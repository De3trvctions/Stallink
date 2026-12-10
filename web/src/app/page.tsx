"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ProductDrawer } from "@/components/product-drawer";
import { SafeImg } from "@/components/safe-img";
import { pushCatalogQuery } from "@/components/site-header";
import * as api from "@/lib/api";
import { formatMoney, publicShopHref, resolveGoodImage } from "@/lib/format";
import type { PublicGood } from "@/lib/types";

interface CatalogState {
  key: string;
  goods: PublicGood[];
  error: string;
}

export default function StorefrontHomePage() {
  return (
    <Suspense fallback={<p role="status" className="text-sm text-[var(--mh-muted)]">正在加载商品目录…</p>}>
      <StorefrontCatalog />
    </Suspense>
  );
}

function StorefrontCatalog() {
  const searchQuery = (useSearchParams().get("q") ?? "").trim();
  const [activeShopSlug, setActiveShopSlug] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("default");
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [catalogState, setCatalogState] = useState<CatalogState>({
    key: "",
    goods: [],
    error: "",
  });
  const [selectedGood, setSelectedGood] = useState<PublicGood | null>(null);

  const requestKey = `${searchQuery}\u0000${sortBy}\u0000${reloadNonce}`;
  const loading = catalogState.key !== requestKey;
  const goods = catalogState.goods;
  const loadError = catalogState.key === requestKey ? catalogState.error : "";

  useEffect(() => {
    let cancelled = false;
    void api
      .fetchPublicCatalog(searchQuery, sortBy)
      .then((res) => {
        if (cancelled) return;
        setCatalogState({
          key: requestKey,
          goods: res.goods || [],
          error: "",
        });
      })
      .catch(() => {
        if (cancelled) return;
        setCatalogState({
          key: requestKey,
          goods: [],
          error: "暂时无法加载商品目录",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [searchQuery, sortBy, requestKey]);

  const shopOptions = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>();
    for (const g of goods) {
      if (!g.shopSlug) continue;
      const existing = map.get(g.shopSlug);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(g.shopSlug, {
          slug: g.shopSlug,
          name: g.shopName || g.shopSlug,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [goods]);

  const effectiveShopSlug = useMemo(() => {
    if (activeShopSlug === "all") return "all";
    return shopOptions.some((s) => s.slug === activeShopSlug) ? activeShopSlug : "all";
  }, [activeShopSlug, shopOptions]);

  const visibleGoods = useMemo(() => {
    if (effectiveShopSlug === "all") return goods;
    return goods.filter((g) => g.shopSlug === effectiveShopSlug);
  }, [goods, effectiveShopSlug]);

  const showSpotlight =
    !loading &&
    !loadError &&
    effectiveShopSlug === "all" &&
    searchQuery === "" &&
    sortBy === "default" &&
    visibleGoods.length >= 2;
  const heroGood = visibleGoods[0];
  const secondaryGood = visibleGoods[1];

  return (
    <div className="space-y-6">
      {!showSpotlight && <h1 className="sr-only">逛市集</h1>}
      {showSpotlight && heroGood && (
        <section aria-label="当季市集主推">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <article className="mh-storefront-feature mh-card mh-card-interactive lg:col-span-2 p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6">
              <div className="flex-1 space-y-3.5">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--mh-accent)]" aria-hidden="true" />
                  <span>{heroGood.eventName}</span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-[var(--mh-ink)] leading-snug">
                  发现创作者摊位与线下市集热款
                </h1>
                {heroGood.description && (
                  <p className="text-sm text-[var(--mh-muted)] leading-relaxed line-clamp-2">
                    {heroGood.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedGood(heroGood)}
                    className="mh-btn-primary mh-focus min-h-[40px] px-4 text-sm font-medium cursor-pointer"
                  >
                    查看详情（{heroGood.priceLabel || formatMoney(heroGood.currency, heroGood.unitPriceMinor)}）
                  </button>
                  <Link
                    href="/about"
                    className="mh-btn-secondary mh-focus min-h-[40px] px-4 text-sm font-medium inline-flex items-center"
                  >
                    了解平台
                  </Link>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGood(heroGood)}
                aria-label={`查看${heroGood.name}详情`}
                className="mh-focus w-full sm:w-[220px] md:w-[250px] aspect-square rounded-[var(--mh-radius-inner)] overflow-hidden bg-[var(--mh-subtle)] shrink-0 cursor-pointer"
              >
                <SafeImg
                  src={resolveGoodImage(heroGood.imageURL, heroGood.images)}
                  alt={heroGood.name}
                  className="w-full h-full object-cover"
                />
              </button>
            </article>

            {secondaryGood && (
              <div className="mh-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--mh-muted)]">
                    <span className="font-semibold text-[var(--mh-ink)]">创作者摊位</span>
                    <span className="mh-tabular">{shopOptions.length} 家店铺</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedGood(secondaryGood)}
                    aria-label={`查看${secondaryGood.name}详情`}
                    className="mh-focus w-full aspect-[16/10] rounded-[var(--mh-radius-inner)] overflow-hidden bg-[var(--mh-subtle)] block cursor-pointer"
                  >
                    <SafeImg
                      src={resolveGoodImage(secondaryGood.imageURL, secondaryGood.images)}
                      alt={secondaryGood.name}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[var(--mh-ink)] line-clamp-1">{secondaryGood.name}</div>
                    <div className="flex items-center justify-between text-xs text-[var(--mh-muted)]">
                      <span>{secondaryGood.shopName || "创作者摊位"}</span>
                      <span className="mh-tabular font-semibold text-[var(--mh-accent-text)]">
                        {secondaryGood.priceLabel || formatMoney(secondaryGood.currency, secondaryGood.unitPriceMinor)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="pt-2.5 border-t border-[var(--mh-border)] flex items-center justify-between text-xs">
                  <Link href="/onboard" className="mh-focus font-medium text-[var(--mh-accent-text)] hover:underline">
                    创作者入驻
                  </Link>
                  {secondaryGood.shopSlug ? (
                    <Link
                      href={publicShopHref(secondaryGood.shopSlug, secondaryGood.eventId, secondaryGood.listingId)}
                      className="mh-focus font-medium text-[var(--mh-ink)] hover:underline"
                    >
                      进店查看
                    </Link>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section aria-label="市集商品筛选与排序" className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 md:pb-0 min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => setActiveShopSlug("all")}
            aria-pressed={effectiveShopSlug === "all"}
            className={`mh-focus min-h-[36px] px-3.5 rounded-[var(--mh-radius-inner)] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-[250ms] ease-out ${
              effectiveShopSlug === "all"
                ? "bg-[var(--mh-ink)] text-[#ffffff]"
                : "bg-[var(--mh-surface)] text-[var(--mh-muted)] border border-[var(--mh-border)] hover:text-[var(--mh-ink)]"
            }`}
          >
            全部摊位（{goods.length}）
          </button>
          {shopOptions.map((shop) => {
            const active = effectiveShopSlug === shop.slug;
            return (
              <button
                key={shop.slug}
                type="button"
                onClick={() => setActiveShopSlug(shop.slug)}
                aria-pressed={active}
                className={`mh-focus min-h-[36px] px-3.5 rounded-[var(--mh-radius-inner)] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-[250ms] ease-out ${
                  active
                    ? "bg-[var(--mh-ink)] text-[#ffffff]"
                    : "bg-[var(--mh-surface)] text-[var(--mh-muted)] border border-[var(--mh-border)] hover:text-[var(--mh-ink)]"
                }`}
              >
                {shop.name}（{shop.count}）
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1 md:shrink-0 max-w-full">
          {[
            { id: "default", label: "默认排期" },
            { id: "newest", label: "最新上架" },
            { id: "price_asc", label: "价格升序" },
            { id: "price_desc", label: "价格降序" },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSortBy(s.id)}
              aria-pressed={sortBy === s.id}
              className={`mh-focus min-h-[34px] px-3 rounded-[var(--mh-radius-inner)] text-xs font-medium whitespace-nowrap cursor-pointer transition-colors duration-[250ms] ease-out ${
                sortBy === s.id
                  ? "bg-[var(--mh-subtle)] text-[var(--mh-ink)] font-semibold"
                  : "text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      <section aria-label="在售市集商品列表" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">
            {searchQuery
              ? `搜索“${searchQuery}”`
              : effectiveShopSlug === "all"
                ? "在售商品"
                : `${shopOptions.find((s) => s.slug === effectiveShopSlug)?.name ?? "店铺"}在售商品`}
          </h2>
          <span className="mh-tabular text-xs text-[var(--mh-muted)]">
            {loading ? "加载中..." : `共 ${visibleGoods.length} 件`}
          </span>
        </div>

        {loading ? (
          <div className="space-y-4" aria-busy="true" aria-label="正在加载公开商品目录">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="mh-card overflow-hidden">
                  <div className="aspect-[4/3] bg-[var(--mh-subtle)]" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-3 w-1/2 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)]" />
                    <div className="h-4 w-4/5 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)]" />
                    <div className="h-4 w-2/3 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)]" />
                    <div className="pt-2 border-t border-[var(--mh-border)] flex items-center justify-between">
                      <div className="h-5 w-16 rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)]" />
                      <div className="h-8 w-16 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="mh-card p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--mh-danger)]">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer"
            >
              重新加载
            </button>
          </div>
        ) : visibleGoods.length === 0 ? (
          <div className="mh-card p-8 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--mh-ink)]">暂无匹配商品</p>
            <button
              type="button"
              onClick={() => {
                setActiveShopSlug("all");
                pushCatalogQuery("");
                setSortBy("default");
              }}
              className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer"
            >
              重置筛选
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleGoods.map((good) => (
              <article key={good.listingId} className="mh-card mh-card-interactive overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => setSelectedGood(good)}
                  aria-label={`查看${good.name}详情`}
                  className="mh-focus aspect-[4/3] bg-[var(--mh-subtle)] overflow-hidden text-left cursor-pointer relative"
                >
                  <SafeImg
                    src={resolveGoodImage(good.imageURL, good.images)}
                    alt={good.name}
                    className="w-full h-full object-cover"
                  />
                  {good.soldOut && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[#1c2024]/80 text-[#ffffff]">
                      售罄
                    </span>
                  )}
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--mh-muted)]">
                      {good.shopSlug ? (
                        <Link
                          href={publicShopHref(good.shopSlug, good.eventId, good.listingId)}
                          className="mh-focus hover:text-[var(--mh-ink)] truncate"
                        >
                          {good.shopName || good.shopSlug}
                        </Link>
                      ) : (
                        <span className="truncate">{good.shopName || "创作者摊位"}</span>
                      )}
                      <span className="shrink-0 truncate max-w-[120px]">{good.eventName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedGood(good)}
                      className="mh-focus text-left text-sm font-semibold text-[var(--mh-ink)] leading-snug line-clamp-2 hover:text-[var(--mh-accent-text)] transition-colors duration-[250ms] ease-out cursor-pointer"
                    >
                      {good.name}
                    </button>
                    {good.priceTiers && good.priceTiers.length > 0 && (
                      <div className="text-xs font-medium text-[var(--mh-trust)]">
                        含 {good.priceTiers.length} 档阶梯优惠
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--mh-border)]">
                    <div>
                      <div className="mh-tabular text-sm font-bold text-[var(--mh-accent-text)]">
                        {good.priceLabel || formatMoney(good.currency, good.unitPriceMinor)}
                      </div>
                      <div className="mh-tabular text-xs text-[var(--mh-muted)]">
                        {good.soldOut ? "无货" : `剩 ${good.remaining} 件`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedGood(good)}
                      className="mh-btn-secondary mh-focus min-h-[34px] px-3 text-xs font-medium cursor-pointer shrink-0"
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

      <ProductDrawer good={selectedGood} onClose={() => setSelectedGood(null)} />
    </div>
  );
}
