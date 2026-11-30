"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { resolveGoodImage, reviewStatusLabel } from "@/lib/format";
import type { PlatformShop, PlatformShopGroup, StorefrontTheme } from "@/lib/types";

type TabId = "shops" | "audit" | "appearance";

const THEME_OPTIONS: { value: StorefrontTheme; name: string; desc: string }[] = [
  { value: "classic", name: "现有风格（纸墨经典）", desc: "纸色背景与编辑式排版，适合多创作者作品日常陈列。" },
  { value: "exhibition", name: "展场海报风格", desc: "展场海报与炭黑深青视觉，凸显活动排期与现场导览感。" },
  { value: "shop", name: "现代店面风格", desc: "白底浮卡与圆角检索布局，突出商品搜索与快速选品。" },
  { value: "riso", name: "孔版油印风格", desc: "冷白印纸搭配钴蓝与珊瑚高亮，贴近独立志与同人印刷物。" },
];

export default function PlatformAdminPage() {
  const { user, loadingUser, showToast } = useMarketplace();
  const [tab, setTab] = useState<TabId>("shops");

  const [shops, setShops] = useState<PlatformShop[]>([]);
  const [shopGroups, setShopGroups] = useState<PlatformShopGroup[]>([]);
  const [statusFilter, setStatusFilter] = useState<"pending" | "all" | "approved" | "rejected">("pending");
  const [kindFilter, setKindFilter] = useState<"all" | "good" | "bundle">("all");
  const [autoApprove, setAutoApprove] = useState(false);
  const [theme, setTheme] = useState<StorefrontTheme>("classic");
  const [rejectTarget, setRejectTarget] = useState<{ kind: "good" | "bundle"; id: string; revision: number } | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [shopForm, setShopForm] = useState({
    name: "",
    slug: "",
    notice: "",
    adminLogin: "",
    adminPassword: "",
  });

  const loadAll = useCallback(async () => {
    try {
      const [shopRows, goodsRows, autoRes, appRes] = await Promise.all([
        api.fetchPlatformShops(),
        api.fetchPlatformGoods(),
        api.fetchAutoApprove(),
        api.fetchPlatformAppearance(),
      ]);
      setShops(shopRows || []);
      setShopGroups(goodsRows || []);
      setAutoApprove(Boolean(autoRes.enabled));
      if (appRes.theme) setTheme(appRes.theme);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "读取平台治理数据失败");
    }
  }, [showToast]);

  useEffect(() => {
    if (loadingUser) return;
    if (!user || user.role !== "platform_admin") return;
    void loadAll();
  }, [loadingUser, user, loadAll]);

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createPlatformShop({
        name: shopForm.name.trim(),
        slug: shopForm.slug.trim().toLowerCase(),
        notice: shopForm.notice.trim(),
        adminLogin: shopForm.adminLogin.trim(),
        adminPassword: shopForm.adminPassword,
      });
      setShopForm({ name: "", slug: "", notice: "", adminLogin: "", adminPassword: "" });
      await loadAll();
      showToast("新店铺与店主账号已创建");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "开设店铺失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleShop(shop: PlatformShop) {
    try {
      await api.togglePlatformShop(shop.id, !shop.isEnabled);
      await loadAll();
      showToast(!shop.isEnabled ? `店铺「${shop.name}」已启用` : `店铺「${shop.name}」已停用`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "切换店铺状态失败");
    }
  }

  async function handleToggleAutoApprove() {
    const next = !autoApprove;
    try {
      const res = await api.setAutoApprove(next);
      setAutoApprove(Boolean(res.enabled));
      showToast(res.enabled ? "已开启商品自动过审" : "已切换为人工平台审核");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "开关保存失败");
    }
  }

  async function handleReview(kind: "good" | "bundle", id: string, revision: number, status: "approved" | "rejected", note = "") {
    setSubmitting(true);
    try {
      if (kind === "good") {
        await api.reviewPlatformGood(id, { status, note, expectedRevision: revision });
      } else {
        await api.reviewPlatformBundle(id, { status, note, expectedRevision: revision });
      }
      setRejectTarget(null);
      setRejectNote("");
      await loadAll();
      showToast(status === "approved" ? "已审核通过并放行上架" : "已退回修改");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "审核操作失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveTheme(nextTheme: StorefrontTheme) {
    setSubmitting(true);
    try {
      const res = await api.updatePlatformAppearance(nextTheme);
      setTheme(res.theme);
      showToast("平台外观主题配置已保存");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存外观失败");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingUser) {
    return <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">正在验证平台管理员权限...</div>;
  }

  if (!user || user.role !== "platform_admin") {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">平台治理后台仅限平台管理员（platform_admin）访问</h1>
        <p className="text-xs text-[var(--mh-muted)]">请使用平台管理员账号（如原库 `platform-admin`）登录后操作。</p>
        <Link href="/login" className="mh-btn-primary mh-focus inline-flex items-center px-6 min-h-[42px] text-sm font-semibold">
          前往登录
        </Link>
      </div>
    );
  }

  const pendingCount = shopGroups.reduce(
    (sum, sg) =>
      sum +
      (sg.goods || []).filter((g) => g.reviewStatus === "pending").length +
      (sg.bundles || []).filter((b) => b.reviewStatus === "pending").length,
    0,
  );

  const filteredGroups = shopGroups
    .map((sg) => ({
      ...sg,
      goods:
        kindFilter === "bundle"
          ? []
          : (sg.goods || []).filter((g) => statusFilter === "all" || g.reviewStatus === statusFilter),
      bundles:
        kindFilter === "good"
          ? []
          : (sg.bundles || []).filter((b) => statusFilter === "all" || b.reviewStatus === statusFilter),
    }))
    .filter((sg) => sg.goods.length > 0 || sg.bundles.length > 0);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="text-xs font-semibold text-[var(--mh-accent)]">平台统一治理后台（P 端）</div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--mh-ink)]">开设店铺、商品与套餐审核及外观设置</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">已开设店铺数</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">{shops.length} 家</div>
        </div>
        <div className="mh-card p-5 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">待审核商品 / 套餐</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-accent)]">{pendingCount} 项</div>
        </div>
        <div className="mh-card p-5 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs text-[var(--mh-muted)]">自动过审开关（Redis）</div>
            <div className="text-sm font-bold text-[var(--mh-ink)]">{autoApprove ? "自动放行" : "人工审核"}</div>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleAutoApprove()}
            className={`mh-focus px-4 min-h-[38px] rounded-full text-xs font-semibold cursor-pointer ${
              autoApprove ? "bg-[var(--mh-trust)] text-white" : "bg-[var(--mh-subtle)] text-[var(--mh-ink)]"
            }`}
          >
            {autoApprove ? "已开启" : "已关闭"}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "shops", label: `店铺开设与管理 (${shops.length})` },
          { id: "audit", label: `上架审核队列 (${pendingCount})` },
          { id: "appearance", label: "平台主题外观" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as TabId)}
            className={`mh-focus min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer ${
              tab === item.id
                ? "bg-[var(--mh-ink)] text-white"
                : "bg-[var(--mh-surface)] border border-[var(--mh-border)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "shops" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreateShop(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">为创作者开设新店铺</h2>
            <input required placeholder="店铺名称（如：木汐手账社）" value={shopForm.name} onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <input required minLength={3} maxLength={40} pattern="[a-z0-9][a-z0-9-]{1,38}[a-z0-9]" placeholder="专属链接标识（小写字母/数字/连字符）" value={shopForm.slug} onChange={(e) => setShopForm({ ...shopForm, slug: e.target.value.toLowerCase() })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <textarea rows={2} placeholder="店铺公告（选填）" value={shopForm.notice} onChange={(e) => setShopForm({ ...shopForm, notice: e.target.value })} className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            <div className="pt-1 text-xs font-semibold text-[var(--mh-muted)]">首位店主管理员账号</div>
            <input required minLength={3} maxLength={32} placeholder="店主登录名" value={shopForm.adminLogin} onChange={(e) => setShopForm({ ...shopForm, adminLogin: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <input required minLength={8} maxLength={72} type="password" placeholder="初始密码（至少 8 位）" value={shopForm.adminPassword} onChange={(e) => setShopForm({ ...shopForm, adminPassword: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <button type="submit" disabled={submitting} className="mh-btn-primary w-full min-h-[42px] text-xs font-semibold cursor-pointer">
              {submitting ? "创建中..." : "创建店铺与店主账号"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {shops.map((s) => (
              <div key={s.id} className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[var(--mh-ink)]">{s.name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                      {s.isEnabled ? "公开中" : "已停用"}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--mh-muted)]">
                    /shop/{s.slug} {s.notice ? `· ${s.notice}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href={`/shop/${encodeURIComponent(s.slug)}`} className="mh-btn-secondary px-3 min-h-[36px] text-xs inline-flex items-center">
                    进店查看
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleToggleShop(s)}
                    className="mh-btn-secondary px-3 min-h-[36px] text-xs cursor-pointer"
                  >
                    {s.isEnabled ? "停用店铺" : "启用店铺"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: "pending", label: "待审核" },
                { id: "all", label: "全部" },
                { id: "approved", label: "已通过" },
                { id: "rejected", label: "已拒绝" },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id as typeof statusFilter)}
                  className={`px-3.5 min-h-[36px] rounded-full text-xs font-medium cursor-pointer ${
                    statusFilter === st.id ? "bg-[var(--mh-ink)] text-white" : "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              {[
                { id: "all", label: "全部类型" },
                { id: "good", label: "仅商品" },
                { id: "bundle", label: "仅套餐" },
              ].map((kd) => (
                <button
                  key={kd.id}
                  type="button"
                  onClick={() => setKindFilter(kd.id as typeof kindFilter)}
                  className={`px-3 min-h-[36px] rounded-full text-xs font-medium cursor-pointer ${
                    kindFilter === kd.id ? "bg-[var(--mh-accent)] text-white" : "bg-[var(--mh-subtle)] text-[var(--mh-muted)]"
                  }`}
                >
                  {kd.label}
                </button>
              ))}
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">当前筛选条件下暂无审核项</div>
          ) : (
            <div className="space-y-4">
              {filteredGroups.map((sg) => (
                <div key={sg.shopId} className="mh-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--mh-border)] pb-2">
                    <span className="font-bold text-sm text-[var(--mh-ink)]">{sg.shopName}</span>
                    <span className="text-xs text-[var(--mh-muted)]">/shop/{sg.shopSlug}</span>
                  </div>

                  {sg.goods.map((g) => (
                    <div key={`good-${g.id}`} className="rounded-[12px] bg-[var(--mh-subtle)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={resolveGoodImage(undefined, g.images, g.id)}
                          alt={g.name}
                          className="w-14 h-14 rounded-[10px] object-cover bg-white shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-[var(--mh-ink)] truncate">{g.name}</span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] bg-white text-[var(--mh-ink)]">
                              {reviewStatusLabel(g.reviewStatus)}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--mh-muted)] truncate">
                            总库存 {g.totalStock} · {g.listings.map((l) => `${l.eventName} ${l.priceLabel}`).join(" / ")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {g.reviewStatus === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleReview("good", g.id, g.revision, "approved")}
                              className="mh-btn-primary px-3.5 min-h-[36px] text-xs font-semibold cursor-pointer"
                            >
                              通过
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => setRejectTarget({ kind: "good", id: g.id, revision: g.revision })}
                              className="mh-btn-secondary px-3.5 min-h-[36px] text-xs cursor-pointer"
                            >
                              拒绝
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}

                  {sg.bundles.map((b) => (
                    <div key={`bundle-${b.bundleId}`} className="rounded-[12px] bg-[var(--mh-subtle)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-accent-tint)] text-[var(--mh-accent)] font-medium">套装</span>
                          <span className="font-bold text-sm text-[var(--mh-ink)] truncate">{b.name}</span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] bg-white text-[var(--mh-ink)]">
                            {reviewStatusLabel(b.reviewStatus)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--mh-muted)]">
                          {b.eventName} · {b.priceLabel} · 含 {b.components.map((c) => `${c.name}×${c.quantity}`).join("、")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {b.reviewStatus === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleReview("bundle", b.bundleId, b.revision, "approved")}
                              className="mh-btn-primary px-3.5 min-h-[36px] text-xs font-semibold cursor-pointer"
                            >
                              通过
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => setRejectTarget({ kind: "bundle", id: b.bundleId, revision: b.revision })}
                              className="mh-btn-secondary px-3.5 min-h-[36px] text-xs cursor-pointer"
                            >
                              拒绝
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {rejectTarget && (
            <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
              <div className="mh-card p-6 w-full max-w-md space-y-4">
                <h3 className="text-base font-bold text-[var(--mh-ink)]">填写拒绝原因</h3>
                <textarea
                  rows={3}
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="请说明需调整的内容（将展示给商家）"
                  className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-sm"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setRejectTarget(null)} className="mh-btn-secondary px-4 min-h-[38px] text-xs cursor-pointer">
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={submitting || !rejectNote.trim()}
                    onClick={() => void handleReview(rejectTarget.kind, rejectTarget.id, rejectTarget.revision, "rejected", rejectNote.trim())}
                    className="mh-btn-primary px-4 min-h-[38px] text-xs font-semibold cursor-pointer"
                  >
                    确认拒绝
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "appearance" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {THEME_OPTIONS.map((opt) => {
            const active = theme === opt.value;
            return (
              <div key={opt.value} className="mh-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[var(--mh-ink)]">{opt.name}</h3>
                    {active && <span className="px-2.5 py-0.5 rounded-full text-xs bg-[var(--mh-trust-tint)] text-[var(--mh-trust)] font-medium">当前启用</span>}
                  </div>
                  <p className="text-xs text-[var(--mh-muted)] leading-relaxed">{opt.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={submitting || active}
                  onClick={() => void handleSaveTheme(opt.value)}
                  className={active ? "mh-btn-secondary px-4 min-h-[40px] text-xs opacity-60" : "mh-btn-primary px-4 min-h-[40px] text-xs font-semibold cursor-pointer"}
                >
                  {active ? "当前正在使用" : "切换并发布该主题"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
