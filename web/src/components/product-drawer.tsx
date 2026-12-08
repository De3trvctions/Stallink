"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import { formatMoney, resolveGoodImage } from "@/lib/format";
import type { PublicGood } from "@/lib/types";

interface ProductDrawerProps {
  good: PublicGood | null;
  onClose: () => void;
}

export function ProductDrawer({ good, onClose }: ProductDrawerProps) {
  const [selection, setSelection] = useState<{ goodKey: string; idx: number }>({ goodKey: "", idx: 0 });

  useEffect(() => {
    if (!good) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [good, onClose]);

  if (!good) return null;

  const goodKey = `${good.listingId}:${good.goodId}`;
  const activeImageIdx = selection.goodKey === goodKey ? selection.idx : 0;
  const fallbackSeed = good.goodId || good.name;
  const imageList =
    good.images && good.images.length > 0
      ? good.images.map((img) => img.url)
      : [resolveGoodImage(good.imageURL, good.images, fallbackSeed)];
  const activeImg = imageList[activeImageIdx] || imageList[0];
  const shopName = good.shopName || "认证创作者摊位";
  const shopSlug = good.shopSlug;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/35" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-drawer-title"
        className="fixed top-0 right-0 z-50 h-full w-full max-w-[460px] bg-[var(--mh-surface)] border-l border-[var(--mh-border)] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-[var(--mh-border)] shrink-0">
          <h2 id="product-drawer-title" className="text-base font-semibold text-[var(--mh-ink)]">
            作品详情与活动场次
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="mh-focus w-11 h-11 inline-flex items-center justify-center rounded-full hover:bg-[var(--mh-subtle)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)] cursor-pointer"
            aria-label="关闭商品详情"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2.5">
            <div className="rounded-[14px] overflow-hidden bg-[var(--mh-subtle)] aspect-[4/3]">
              <SafeImg
                src={activeImg}
                alt={good.name}
                fallbackSeed={fallbackSeed}
                className="w-full h-full object-cover"
              />
            </div>
            {imageList.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {imageList.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setSelection({ goodKey, idx })}
                    aria-label={`查看第 ${idx + 1} 张图片`}
                    className={`mh-focus w-14 h-14 rounded-[10px] overflow-hidden border shrink-0 cursor-pointer ${
                      idx === activeImageIdx ? "border-[var(--mh-accent)] ring-2 ring-[var(--mh-accent)]/20" : "border-[var(--mh-border)]"
                    }`}
                  >
                    <SafeImg
                      src={url}
                      alt={`${good.name} 图 ${idx + 1}`}
                      fallbackSeed={`${fallbackSeed}-${idx}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="mh-tabular text-2xl font-bold text-[var(--mh-accent)]">
                {good.priceLabel || formatMoney(good.currency, good.unitPriceMinor)}
              </span>
              <span
                className="text-xs px-2.5 py-1 rounded-full font-medium mh-tabular"
                style={{
                  backgroundColor: good.soldOut ? "var(--mh-danger-tint)" : "var(--mh-trust-tint)",
                  color: good.soldOut ? "var(--mh-danger)" : "var(--mh-trust)",
                }}
              >
                {good.soldOut ? "本场已售罄" : `本场剩余 ${good.remaining} 件`}
              </span>
            </div>
            <h3 className="text-lg font-bold leading-snug text-[var(--mh-ink)]">{good.name}</h3>
            {good.description && (
              <p className="text-sm text-[var(--mh-muted)] leading-relaxed whitespace-pre-line">{good.description}</p>
            )}
          </div>

          <div className="rounded-[12px] bg-[var(--mh-subtle)] border border-[var(--mh-border)] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">参展活动</span>
              <span className="font-semibold text-[var(--mh-ink)]">{good.eventName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">单价币种</span>
              <span className="mh-tabular font-medium text-[var(--mh-ink)]">
                {formatMoney(good.currency, good.unitPriceMinor)}（{good.currency}）
              </span>
            </div>
          </div>

          {good.priceTiers && good.priceTiers.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-semibold text-[var(--mh-ink)]">多件阶梯优惠价</div>
              <div className="space-y-1.5">
                {good.priceTiers.map((tier) => (
                  <div
                    key={tier.quantity}
                    className="rounded-[10px] border border-[var(--mh-border)] px-3.5 py-2 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-[var(--mh-ink)]">买 {tier.quantity} 件</span>
                    <span className="mh-tabular font-semibold text-[var(--mh-accent)]">
                      共 {formatMoney(good.currency, tier.totalPriceMinor)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {shopSlug ? (
            <Link
              href={`/shop/${encodeURIComponent(shopSlug)}`}
              onClick={onClose}
              className="mh-focus rounded-[12px] bg-[var(--mh-surface)] border border-[var(--mh-border)] p-3.5 flex items-center justify-between gap-3 hover:border-[#B8C2CF] transition-colors"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-[var(--mh-ink)] truncate">{shopName}</div>
                <div className="text-xs text-[var(--mh-muted)]">查看该店铺全部活动场次、组合套餐与公开商品</div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full font-medium shrink-0 bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                进店 →
              </span>
            </Link>
          ) : (
            <div className="rounded-[12px] bg-[var(--mh-subtle)] p-3.5 text-xs text-[var(--mh-muted)]">
              所属店铺：{shopName}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--mh-border)] bg-[var(--mh-surface)] shrink-0 flex items-center gap-2">
          {shopSlug ? (
            <Link
              href={`/shop/${encodeURIComponent(shopSlug)}`}
              onClick={onClose}
              className="mh-btn-primary mh-focus flex-1 min-h-[44px] text-sm font-semibold inline-flex items-center justify-center"
            >
              前往店铺摊位页
            </Link>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="mh-btn-secondary mh-focus px-5 min-h-[44px] text-sm font-medium cursor-pointer"
          >
            关闭
          </button>
        </div>
      </aside>
    </>
  );
}
