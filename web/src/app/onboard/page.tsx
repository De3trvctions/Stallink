"use client";

import React from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import { supportUrl } from "@/lib/support";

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

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="space-y-1.5">
        <h1 className="text-xl font-bold tracking-tight text-[var(--mh-ink)]">
          创作者入驻与开店流程
        </h1>
        <p className="text-sm text-[var(--mh-muted)] leading-relaxed">
          店铺账号由平台管理员统一开通，开通后即可使用专属摊位主页、商家工作台与现场开单功能。
        </p>
      </div>

      {(!user || user.role === "customer") && (
        <section className="mh-card flex flex-wrap items-center justify-between gap-4 p-5" aria-labelledby="apply-to-open">
          <div className="space-y-1">
            <h2 id="apply-to-open" className="text-sm font-semibold text-[var(--mh-ink)]">申请入驻</h2>
            <p className="text-xs text-[var(--mh-muted)]">
              {supportUrl
                ? "请提供店铺名称、参展场次与联系方式，由平台协助开通。"
                : "暂未开放线上自助申请，受邀参展请通过原报名渠道联系主办方。"}
            </p>
          </div>
          {supportUrl && (
            <a href={supportUrl} className="mh-btn-primary mh-focus inline-flex min-h-[38px] items-center px-4 text-sm font-medium">
              联系平台申请
            </a>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-semibold text-[var(--mh-accent-text)]">01 开通店铺</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">分配店铺与店主账号</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            平台管理员为创作者配置店铺名称、专属链接标识与初始店主账号。
          </p>
        </div>
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-semibold text-[var(--mh-accent-text)]">02 上架商品</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">配置活动与定价</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            在商家工作台创建活动场次、上传商品图、设置阶梯价与收款码，审核通过后公开展示。
          </p>
        </div>
        <div className="mh-card p-5 space-y-2">
          <div className="mh-tabular text-xs font-semibold text-[var(--mh-accent-text)]">03 现场开单</div>
          <h2 className="text-sm font-semibold text-[var(--mh-ink)]">收银协同与日报导出</h2>
          <p className="text-xs text-[var(--mh-muted)] leading-relaxed">
            支持多销售员现场点选开单与收款核销，每日自动汇总营业额并导出 CSV。
          </p>
        </div>
      </div>

      <div className="mh-card p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-[var(--mh-ink)]">{ctaTitle}</div>
          <p className="text-xs text-[var(--mh-muted)]">已有账号可直接登录使用。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {user?.role === "platform_admin" ? (
            <Link href="/platform" className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
              前往开设店铺
            </Link>
          ) : user?.role === "shop_admin" ? (
            <Link href="/merchant" className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
              进入商家工作台
            </Link>
          ) : user?.role === "sales" ? (
            <Link href="/counter" className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
              进入现场开单
            </Link>
          ) : user?.role === "customer" ? (
            <>
              <Link href="/" className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
                逛市集
              </Link>
              <Link href="/login" className="mh-btn-secondary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
                切换账号
              </Link>
            </>
          ) : (
            <Link href="/login" className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
              前往登录
            </Link>
          )}
          {user?.role !== "customer" && (
            <Link href="/" className="mh-btn-secondary mh-focus min-h-[38px] px-4 text-sm font-medium inline-flex items-center">
              返回市集
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
