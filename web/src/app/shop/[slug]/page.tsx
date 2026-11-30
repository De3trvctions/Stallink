"use client";

import React, { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProductDrawer } from "@/components/product-drawer";
import * as api from "@/lib/api";
import { eventStatusLabel, formatMoney, resolveGoodImage } from "@/lib/format";
import type { Booth, BoothEvent, PublicGood } from "@/lib/types";

export default function ShopStorefrontPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [booth, setBooth] = useState<Booth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedEventId, setSelectedEventId] = useState<string>("all");
  const [selectedGood, setSelectedGood] = useState<PublicGood | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api
      .fetchPublicShop(slug)
      .then((data) => {
        if (!active) return;
        setBooth(data);
        setSelectedEventId(data.featuredEventId || "all");
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "店铺加载失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const allEvents: BoothEvent[] = useMemo(() => {
    if (!booth) return [];
    return [...(booth.events.live || []), ...(booth.events.scheduled || []), ...(booth.events.ended || [])];
  }, [booth]);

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
    return <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">正在加载店铺页面...</div>;
  }

  if (error || !booth) {
    return (
      <div className="mh-card p-10 text-center space-y-3">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">{error || "店铺不存在或已停用"}</h1>
        <Link href="/" className="mh-btn-secondary mh-focus inline-flex items-center px-4 min-h-[40px] text-xs font-medium">
          返回市集首页
        </Link>
      </div>
    );
  }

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
              onClick={() => setSelectedEventId("all")}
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
                  onClick={() => setSelectedEventId(ev.id)}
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

      {visibleBundles.length > 0 && (
        <section className="space-y-3" aria-label="店铺组合套装">
          <h2 className="text-base font-bold text-[var(--mh-ink)]">组合优惠套装（{visibleBundles.length}）</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleBundles.map((bundle) => (
              <article key={bundle.bundleListingId} className="mh-card p-4 flex flex-col justify-between gap-3">
                <div className="flex gap-3">
                  <img
                    src={resolveGoodImage(bundle.imageURL, bundle.images, bundle.bundleListingId)}
                    alt={bundle.name}
                    className="w-20 h-20 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                  />
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-[var(--mh-muted)]">{bundle.eventName}</div>
                    <h3 className="text-sm font-bold text-[var(--mh-ink)] line-clamp-2">{bundle.name}</h3>
                    <div className="mh-tabular text-base font-bold text-[var(--mh-accent)]">
                      {bundle.priceLabel || formatMoney(bundle.currency, bundle.unitPriceMinor)}
                    </div>
                  </div>
                </div>
                {bundle.description && (
                  <p className="text-xs text-[var(--mh-muted)] line-clamp-2">{bundle.description}</p>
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
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3" aria-label="店铺在售单品">
        <h2 className="text-base font-bold text-[var(--mh-ink)]">在售作品（{visibleGoods.length}）</h2>
        {visibleGoods.length === 0 ? (
          <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">该场次暂无公开在售单品</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleGoods.map((good) => (
              <article key={good.listingId} className="mh-card mh-card-interactive overflow-hidden flex flex-col">
                <button
                  type="button"
                  onClick={() => setSelectedGood({ ...good, shopName: booth.name, shopSlug: booth.slug })}
                  className="mh-focus aspect-[4/3] bg-[var(--mh-subtle)] overflow-hidden cursor-pointer relative"
                >
                  <img
                    src={resolveGoodImage(good.imageURL, good.images, good.goodId || good.name)}
                    alt={good.name}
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

      <ProductDrawer good={selectedGood} onClose={() => setSelectedGood(null)} />
    </div>
  );
}
