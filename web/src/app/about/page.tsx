"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { SafeImg } from "@/components/safe-img";
import * as api from "@/lib/api";

const THEME_LABELS: Record<string, string> = {
  classic: "纸墨经典风格",
  exhibition: "展场海报风格",
  shop: "现代店面风格",
  riso: "孔版油印风格",
};

export default function AboutPlatformPage() {
  const [stats, setStats] = useState<{
    loading: boolean;
    catalogCount: number | null;
    theme: string;
  }>({
    loading: true,
    catalogCount: null,
    theme: "classic",
  });

  useEffect(() => {
    let active = true;
    void Promise.allSettled([api.fetchPublicCatalog(), api.fetchPlatformAppearance()]).then(([catRes, appRes]) => {
      if (!active) return;
      setStats({
        loading: false,
        catalogCount: catRes.status === "fulfilled" ? catRes.value.total : null,
        theme: appRes.status === "fulfilled" && appRes.value.theme ? appRes.value.theme : "classic",
      });
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-8">
      <section className="mh-card overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch">
          <div className="p-6 sm:p-10 space-y-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)] self-start">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--mh-trust)]" aria-hidden="true" />
              <span>关于集市坊 · Stallink 平台说明</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--mh-ink)] leading-tight">
              让每一家独立摊位，都拥有清晰的目录、报价与现场收银秩序
            </h1>
            <p className="text-sm sm:text-base text-[var(--mh-muted)] leading-relaxed">
              集市坊（Stallink）是专为独立创作者、工作室与线下市集摊位打造的多商户平台：平台统一治理店铺开设与商品审核，商家按展会场次上架作品、配置组合套装与阶梯优惠，现场销售与店主在同一套后台完成开单、收款码核销与每日销售对账。
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/" className="mh-btn-primary mh-focus min-h-[44px] px-6 text-sm font-semibold inline-flex items-center">
                逛公开商品目录
              </Link>
              <Link href="/onboard" className="mh-btn-secondary mh-focus min-h-[44px] px-5 text-sm font-medium inline-flex items-center">
                了解开店流程
              </Link>
            </div>
          </div>
          <div className="min-h-[260px] lg:min-h-[340px] h-[260px] sm:h-[360px] lg:h-full bg-[var(--mh-subtle)]">
            <SafeImg
              src="/images/about-hero.jpg"
              fallbackSrc="/images/prod-lamp.jpg"
              alt="集市坊实体与线上展陈工作台"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="平台实时概览">
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">公开在售商品</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">
            {stats.loading ? "加载中..." : stats.catalogCount == null ? "暂不可用" : `${stats.catalogCount} 件`}
          </div>
        </div>
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">平台当前主题</div>
          <div className="text-xl font-bold text-[var(--mh-ink)]">
            {stats.loading ? "加载中..." : THEME_LABELS[stats.theme] ?? stats.theme}
          </div>
        </div>
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">定价与优惠引擎</div>
          <div className="text-xl font-bold text-[var(--mh-trust)]">阶梯价 + 组合套装</div>
        </div>
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">账务与对账</div>
          <div className="text-xl font-bold text-[var(--mh-ink)]">日报快照 + CSV 导出</div>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="四端协同架构">
        <article className="mh-card p-6 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--mh-accent)]">C 端 · 逛展顾客</div>
          <h2 className="text-lg font-bold text-[var(--mh-ink)]">全场逛好物与店铺专栏</h2>
          <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
            无需登录即可按关键词与价格排序检索所有启用店铺的过审作品，查看多图、余量与阶梯优惠，并进入独立店铺页面浏览各场展会排期与固定组合套装。
          </p>
        </article>
        <article className="mh-card p-6 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--mh-trust)]">B 端 · 店主与现场销售</div>
          <h2 className="text-lg font-bold text-[var(--mh-ink)]">开单收银与活动经营闭环</h2>
          <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
            支持按活动设置场馆与币种（MYR/SGD/CNY）、上传作品多图、现场开单实时最优报价、多方式收款码核销、库存预留与退款回补，以及按日生成并导出 CSV 经营报表。
          </p>
        </article>
        <article className="mh-card p-6 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--mh-ink)]">P 端 · 平台管理员</div>
          <h2 className="text-lg font-bold text-[var(--mh-ink)]">店铺开设、上架审核与全站外观</h2>
          <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
            集中开设认证创作者店铺与店主账号、实时控制新上架商品与组合套装的人工审核/自动过审开关，并管理全站主题风格设置。
          </p>
        </article>
      </section>
    </div>
  );
}
