"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import { useModalFocus } from "@/components/use-modal-focus";
import { formatMoney, publicShopHref } from "@/lib/format";
import type { PublicGood } from "@/lib/types";

interface ProductDrawerProps {
  good: PublicGood | null;
  onClose: () => void;
}

export function ProductDrawer({ good, onClose }: ProductDrawerProps) {
  const [selection, setSelection] = useState<{ goodKey: string; idx: number }>({ goodKey: "", idx: 0 });
  const modal = useModalFocus<HTMLDivElement>(good !== null, onClose);
  const titleId = useId();

  if (!good) return null;

  const goodKey = `${good.listingId}:${good.goodId}`;
  const activeImageIdx = selection.goodKey === goodKey ? selection.idx : 0;
  const imageList = Array.from(new Set([good.imageURL, ...(good.images ?? []).map((image) => image.url)]
    .flatMap((url) => url?.trim() || [])));
  const activeImg = imageList[activeImageIdx] || imageList[0];
  const shopName = good.shopName || "认证创作者摊位";
  const shopHref = good.shopSlug ? publicShopHref(good.shopSlug, good.eventId, good.listingId) : null;

  return (
    <div ref={modal} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-[#1c2024]/35" onClick={onClose} aria-hidden="true" />
      <div className="absolute inset-y-0 right-0 w-full max-w-[460px] bg-[var(--mh-surface)] border-l border-[var(--mh-border)] flex flex-col">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[var(--mh-border)] shrink-0">
          <h2 id={titleId} className="text-sm font-semibold text-[var(--mh-ink)]">
            商品详情
          </h2>
          <button
            type="button"
            onClick={onClose}
            data-modal-autofocus
            className="mh-focus w-9 h-9 inline-flex items-center justify-center rounded-[var(--mh-radius-inner)] hover:bg-[var(--mh-subtle)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)] transition-colors duration-[250ms] ease-out cursor-pointer"
            aria-label="关闭商品详情"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="space-y-2.5">
            <div className="rounded-[var(--mh-radius-inner)] overflow-hidden bg-[var(--mh-subtle)] aspect-[4/3]">
              <SafeImg
                src={activeImg}
                alt={good.name}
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
                    aria-pressed={idx === activeImageIdx}
                    className={`mh-focus w-14 h-14 rounded-[var(--mh-radius-control)] overflow-hidden border shrink-0 cursor-pointer ${
                      idx === activeImageIdx ? "border-[var(--mh-accent)]" : "border-[var(--mh-border)]"
                    }`}
                  >
                    <SafeImg
                      src={url}
                      alt={`${good.name} 图 ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="mh-tabular text-xl font-bold text-[var(--mh-accent-text)]">
                {good.priceLabel || formatMoney(good.currency, good.unitPriceMinor)}
              </span>
              <span
                className="text-xs px-2 py-0.5 rounded-[var(--mh-radius-control)] font-medium mh-tabular"
                style={{
                  backgroundColor: good.soldOut ? "var(--mh-danger-tint)" : "var(--mh-trust-tint)",
                  color: good.soldOut ? "var(--mh-danger)" : "var(--mh-trust)",
                }}
              >
                {good.soldOut ? "本场售罄" : `剩余 ${good.remaining} 件`}
              </span>
            </div>
            <h3 className="text-sm font-semibold leading-snug text-[var(--mh-ink)]">{good.name}</h3>
            {good.description && (
              <p className="text-sm text-[var(--mh-muted)] leading-relaxed whitespace-pre-line">{good.description}</p>
            )}
          </div>

          <div className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] border border-[var(--mh-border)] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">参展活动</span>
              <span className="font-semibold text-[var(--mh-ink)]">{good.eventName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">单价</span>
              <span className="mh-tabular font-medium text-[var(--mh-ink)]">
                {formatMoney(good.currency, good.unitPriceMinor)}（{good.currency}）
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">所属摊位</span>
              <span className="font-medium text-[var(--mh-ink)]">{shopName}</span>
            </div>
          </div>

          {good.priceTiers && good.priceTiers.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--mh-ink)]">多件优惠</div>
              <div className="space-y-1.5">
                {good.priceTiers.map((tier) => (
                  <div
                    key={tier.quantity}
                    className="rounded-[var(--mh-radius-control)] border border-[var(--mh-border)] px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-[var(--mh-ink)]">买 {tier.quantity} 件</span>
                    <span className="mh-tabular font-semibold text-[var(--mh-accent-text)]">
                      {formatMoney(good.currency, tier.totalPriceMinor)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--mh-border)] bg-[var(--mh-surface)] shrink-0 flex items-center gap-2">
          {shopHref ? (
            <Link
              href={shopHref}
              onNavigate={onClose}
              className="mh-btn-primary mh-focus flex-1 min-h-[40px] text-sm font-semibold inline-flex items-center justify-center"
            >
              前往摊位
            </Link>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="mh-btn-secondary mh-focus px-4 min-h-[40px] text-sm font-medium cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
