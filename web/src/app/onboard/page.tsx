"use client";

import React from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";

export default function CreatorOnboardPage() {
  const { user } = useMarketplace();

  const ctaTitle =
    user?.role === "platform_admin"
      ? "你当前是平台管理员，可直接前往后台开设新店铺"
      : user?.role === "shop_admin"
        ? "你已拥有店主权限，可进入工作台管理本店"
        : user?.role === "sales"
          ? "你当前是现场销售员，可直接进入开单台服务顾客"
          : user?.role === "customer"
            ? "你当前以顾客身份登录，可继续逛市集或切换店主账号"
            : "已有店主、店员或管理员账号？";

  const ctaDesc =
    user?.role === "customer"
      ? "如需入驻开店，请联系平台管理员在「平台治理后台」为你创建独立店铺与店主账号。"
      : "如需开通新店铺，请联系平台管理员在「平台治理后台」创建。";

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[var(--mh-accent)]">创作者入驻与开店说明</div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--mh-ink)]">
          开通你的独立摊位链接与现场收银台
        </h1>
        <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
          本平台采用平台管理员统一审定并开设店铺账号的机制，开店成功后即可获得专属摊位主页、商家管理工作台和现场收银开单能力。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-bold text-[var(--mh-accent)]">01 · 开通店铺</div>
          <h2 className="text-base font-bold text-[var(--mh-ink)]">平台分配店铺与主账号</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            平台管理员在治理后台为创作者设定店铺名称、唯一链接标识（例如「alpha」）与首位店主账号。
          </p>
        </div>
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-bold text-[var(--mh-accent)]">02 · 上架活动与作品</div>
          <h2 className="text-base font-bold text-[var(--mh-ink)]">排期场次与阶梯优惠</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            店主登录商家工作台创建漫展/市集活动、上传多图商品、设置多件优惠包与收款码，经审核后自动对顾客公开。
          </p>
        </div>
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-bold text-[var(--mh-accent)]">03 · 现场开单对账</div>
          <h2 className="text-base font-bold text-[var(--mh-ink)]">多员工协同与日报导出</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            店主可创建多个销售员账号在展位现场手机/平板开单收款，每日自动汇总各币种与收款方式营业额并支持 CSV 导出。
          </p>
        </div>
      </div>

      <div className="mh-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[var(--mh-ink)]">{ctaTitle}</div>
          <p className="text-xs text-[var(--mh-muted)]">{ctaDesc}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user?.role === "platform_admin" ? (
            <Link href="/platform" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold inline-flex items-center">
              前往开设店铺
            </Link>
          ) : user?.role === "shop_admin" ? (
            <Link href="/merchant" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold inline-flex items-center">
              进入商家工作台
            </Link>
          ) : user?.role === "sales" ? (
            <Link href="/counter" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold inline-flex items-center">
              进入现场开单
            </Link>
          ) : user?.role === "customer" ? (
            <>
              <Link href="/" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold inline-flex items-center">
                逛市集好物
              </Link>
              <Link href="/login" className="mh-btn-secondary mh-focus min-h-[42px] px-4 text-sm font-medium inline-flex items-center">
                切换账号登录
              </Link>
            </>
          ) : (
            <Link href="/login" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold inline-flex items-center">
              前往登录
            </Link>
          )}
          {user?.role !== "customer" && (
            <Link href="/" className="mh-btn-secondary mh-focus min-h-[42px] px-4 text-sm font-medium inline-flex items-center">
              返回逛市集
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
