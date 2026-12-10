"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { STOREFRONT_THEME_LABELS } from "@/lib/format";

export default function AboutPlatformPage() {
  const { storefrontTheme, themeStatus, themePreview } = useMarketplace();
  const [catalogCount, setCatalogCount] = useState<number | null | undefined>(undefined);
  const themeLabel = STOREFRONT_THEME_LABELS[storefrontTheme ?? "classic"];

  useEffect(() => {
    let active = true;
    void api.fetchPublicCatalog().then(({ total }) => {
      if (active) setCatalogCount(total ?? null);
    }).catch(() => {
      if (active) setCatalogCount(null);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <section className="mh-storefront-feature mh-card overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch">
          <div className="p-6 sm:p-8 space-y-4 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)] self-start">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--mh-trust)]" aria-hidden="true" />
              <span>关于集市坊（Stallink）</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--mh-ink)] leading-snug">
              为独立创作者摊位提供清晰的商品目录、组合定价与现场收银
            </h1>
            <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
              集市坊面向独立创作者与线下市集摊位：平台统一管理开店与上架审核，商家按活动场次维护商品、阶梯价与组合套餐，现场完成开单、收款核销与每日对账。
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link href="/" className="mh-btn-primary mh-focus min-h-[40px] px-5 text-sm font-medium inline-flex items-center">
                逛市集
              </Link>
              <Link href="/onboard" className="mh-btn-secondary mh-focus min-h-[40px] px-4 text-sm font-medium inline-flex items-center">
                创作者入驻
              </Link>
            </div>
          </div>
          <div className="min-h-[240px] lg:min-h-[300px] h-[240px] sm:h-[300px] lg:h-full bg-[var(--mh-subtle)]">
            <SafeImg
              src="/images/about-hero.jpg"
              alt="陈列陶器与设计作品的展览空间"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" aria-label="平台实时概览">
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">公开在售商品</div>
          <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">
            {catalogCount === undefined ? "加载中…" : catalogCount === null ? "暂不可用" : `${catalogCount} 件`}
          </div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">{themePreview ? "预览主题" : "当前主题"}</div>
          <div className="text-xl font-bold text-[var(--mh-ink)]">
            {themeStatus === "loading" && !themePreview ? "加载中…" : themeLabel}
          </div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">定价能力</div>
          <div className="text-xl font-bold text-[var(--mh-trust)]">阶梯价 / 组合套餐</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">经营对账</div>
          <div className="text-xl font-bold text-[var(--mh-ink)]">日报与 CSV 导出</div>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="角色分工">
        <article className="mh-card p-5 space-y-2">
          <div className="text-xs font-semibold text-[var(--mh-accent-text)]">逛展顾客</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">全场检索与店铺专栏</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            无需登录即可按关键词和价格浏览全部过审商品，查看多图、库存余量、阶梯优惠及各场次组合套餐。
          </p>
        </article>
        <article className="mh-card p-5 space-y-2">
          <div className="text-xs font-semibold text-[var(--mh-trust)]">店主与现场销售</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">场次管理与现场收银</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            支持按活动配置币种与商品，现场开单自动计算最优优惠，支持多方式收款核销、库存预留与每日报表导出。
          </p>
        </article>
        <article className="mh-card p-5 space-y-2">
          <div className="text-xs font-semibold text-[var(--mh-ink)]">平台管理员</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">开店、审核与主题配置</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            统一开设创作者店铺与店主账号，审核新上架商品与套餐，并管理公开市集的前台主题风格。
          </p>
        </article>
      </section>
    </div>
  );
}
