"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import { SafeImg } from "@/components/safe-img";
import { useModalFocus } from "@/components/use-modal-focus";
import * as api from "@/lib/api";
import { formatDateTime, formatMoney, resolveGoodImage, reviewStatusLabel, roleLabel } from "@/lib/format";
import type { GoodImage, PlatformAppearance, PlatformShop, PlatformShopGroup, StorefrontTheme } from "@/lib/types";

type TabId = "shops" | "audit" | "appearance";

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

const THEME_OPTIONS: { value: StorefrontTheme; name: string; desc: string }[] = [
  { value: "classic", name: "现有风格（纸墨经典）", desc: "纸色背景与编辑式排版，适合多创作者作品日常陈列。" },
  { value: "exhibition", name: "展场海报风格", desc: "展场海报与炭黑深青视觉，凸显活动排期与现场导览感。" },
  { value: "shop", name: "现代店面风格", desc: "白底浮卡与圆角检索布局，突出商品搜索与快速选品。" },
  { value: "riso", name: "孔版油印风格", desc: "冷白印纸搭配钴蓝与珊瑚高亮，贴近独立志与同人印刷物。" },
];

function describeError(err: unknown, fallback = "操作失败，请稍后重试"): string {
  if (err instanceof api.ApiError) {
    if (err.code && api.ERROR_MESSAGES[err.code]) {
      return api.ERROR_MESSAGES[err.code];
    }
    return err.message || api.translateError(err.code, err.status);
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function reviewBadgeStyle(status?: string): React.CSSProperties {
  if (status === "approved") {
    return { backgroundColor: "var(--mh-trust-tint)", color: "var(--mh-trust)" };
  }
  if (status === "rejected") {
    return { backgroundColor: "var(--mh-danger-tint)", color: "var(--mh-danger)" };
  }
  return { backgroundColor: "var(--mh-warn-tint)", color: "var(--mh-warn)" };
}

function ReviewDetails({ description, images, name, children }: {
  description: string;
  images: GoodImage[];
  name: string;
  children?: React.ReactNode;
}) {
  return (
    <details className="text-xs text-[var(--mh-ink)]">
      <summary className="mh-focus min-h-9 w-fit cursor-pointer py-2 font-medium">查看完整资料</summary>
      <div className="space-y-3 rounded-[var(--mh-radius-control)] bg-[var(--mh-surface)] p-3">
        <p className="whitespace-pre-wrap break-words">{description || "暂无介绍"}</p>
        {images.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {images.map((image, index) => (
              <a
                key={image.id}
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`在新标签页打开 ${name} 的第 ${index + 1} 张图片`}
                className="mh-focus block rounded-[var(--mh-radius-control)]"
              >
                <SafeImg
                  src={image.url}
                  alt={`${name}，第 ${index + 1} 张图片`}
                  loading="lazy"
                  className="aspect-square w-full rounded-[var(--mh-radius-control)] bg-[var(--mh-subtle)] object-contain"
                />
              </a>
            ))}
          </div>
        ) : <p className="text-[var(--mh-muted)]">暂无图片</p>}
        {children}
      </div>
    </details>
  );
}

export default function PlatformAdminPage() {
  const { user, loadingUser, showToast } = useMarketplace();
  const [tab, setTab] = useState<TabId>("shops");

  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [shops, setShops] = useState<PlatformShop[]>([]);
  const [shopSearch, setShopSearch] = useState("");
  const [shopFormError, setShopFormError] = useState<string | null>(null);
  const [shopActionNotice, setShopActionNotice] = useState<string | null>(null);
  const [shopActionError, setShopActionError] = useState<string | null>(null);
  const [togglingShopId, setTogglingShopId] = useState<string | null>(null);
  const [disableTarget, setDisableTarget] = useState<PlatformShop | null>(null);

  const [shopGroups, setShopGroups] = useState<PlatformShopGroup[]>([]);
  const [statusFilter, setStatusFilter] = useState<"pending" | "all" | "approved" | "rejected">("pending");
  const [kindFilter, setKindFilter] = useState<"all" | "good" | "bundle">("all");
  const [auditError, setAuditError] = useState<string | null>(null);

  const [autoApprove, setAutoApprove] = useState(false);
  const [togglingAutoApprove, setTogglingAutoApprove] = useState(false);
  const [autoApproveError, setAutoApproveError] = useState<string | null>(null);

  const [appearance, setAppearance] = useState<PlatformAppearance | null>(null);
  const [theme, setTheme] = useState<StorefrontTheme>("classic");
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<{
    kind: "good" | "bundle";
    id: string;
    name: string;
    revision: number;
  } | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [shopForm, setShopForm] = useState({
    name: "",
    slug: "",
    notice: "",
    adminLogin: "",
    adminPassword: "",
  });

  const applyLoadedPayload = useCallback(
    (
      shopRows: PlatformShop[],
      goodsRows: PlatformShopGroup[],
      autoRes: { enabled: boolean },
      appRes: PlatformAppearance,
    ) => {
      setShops(shopRows || []);
      setShopGroups(goodsRows || []);
      setAutoApprove(Boolean(autoRes.enabled));
      setAppearance(appRes);
      if (appRes.theme) setTheme(appRes.theme);
      setLoadError(null);
    },
    [],
  );

  const reloadAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [shopRows, goodsRows, autoRes, appRes] = await Promise.all([
        api.fetchPlatformShops(),
        api.fetchPlatformGoods(),
        api.fetchAutoApprove(),
        api.fetchPlatformAppearance(),
      ]);
      applyLoadedPayload(shopRows, goodsRows, autoRes, appRes);
    } catch (err) {
      const msg = describeError(err, "读取平台治理数据失败");
      setLoadError(msg);
      showToast(msg);
    } finally {
      setLoadingData(false);
    }
  }, [applyLoadedPayload, showToast]);

  useEffect(() => {
    if (loadingUser) return;
    if (!user || user.role !== "platform_admin") return;

    let active = true;
    void (async () => {
      try {
        const [shopRows, goodsRows, autoRes, appRes] = await Promise.all([
          api.fetchPlatformShops(),
          api.fetchPlatformGoods(),
          api.fetchAutoApprove(),
          api.fetchPlatformAppearance(),
        ]);
        if (!active) return;
        applyLoadedPayload(shopRows, goodsRows, autoRes, appRes);
      } catch (err) {
        if (!active) return;
        const msg = describeError(err, "读取平台治理数据失败");
        setLoadError(msg);
        showToast(msg);
      } finally {
        if (active) setLoadingData(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadingUser, user, applyLoadedPayload, showToast]);

  const rejectDialog = useModalFocus<HTMLDivElement>(Boolean(rejectTarget), () => {
    if (!submitting) {
      setRejectTarget(null);
      setRejectError(null);
    }
  });
  const disableDialog = useModalFocus<HTMLDivElement>(Boolean(disableTarget), () => {
    if (!togglingShopId) setDisableTarget(null);
  });

  function validateShopForm(): string | null {
    const trimmedName = shopForm.name.trim();
    const nameLen = Array.from(trimmedName).length;
    if (nameLen < 1 || nameLen > 80) {
      return "店铺名称需为 1–80 个字符";
    }

    const normalizedSlug = shopForm.slug.trim().toLowerCase();
    if (!SLUG_REGEX.test(normalizedSlug)) {
      return "专属链接标识需为 3–40 位小写字母、数字或连字符，且首尾不能为连字符";
    }

    if (/\s/.test(shopForm.adminLogin)) {
      return "店主登录名不能包含空格或空白字符";
    }
    const loginLen = Array.from(shopForm.adminLogin).length;
    if (loginLen < 3 || loginLen > 32) {
      return "店主登录名需为 3–32 个字符";
    }

    const passwordBytes = new TextEncoder().encode(shopForm.adminPassword).length;
    if (passwordBytes < 8 || passwordBytes > 72) {
      return "初始密码长度需为 8–72 字节";
    }

    return null;
  }

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    setShopFormError(null);
    setShopActionError(null);

    const validationError = validateShopForm();
    if (validationError) {
      setShopFormError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createPlatformShop({
        name: shopForm.name.trim(),
        slug: shopForm.slug.trim().toLowerCase(),
        notice: shopForm.notice.trim(),
        adminLogin: shopForm.adminLogin,
        adminPassword: shopForm.adminPassword,
      });
      setShopForm({ name: "", slug: "", notice: "", adminLogin: "", adminPassword: "" });
      await reloadAll();
      const successMsg = `新店铺「${created.slug}」与店主账号「${created.adminLogin}」已创建`;
      setShopActionNotice(successMsg);
      showToast("新店铺与店主账号已创建");
    } catch (err) {
      const msg = describeError(err, "开设店铺失败");
      setShopFormError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function executeToggleShop(shop: PlatformShop, nextEnabled: boolean) {
    setTogglingShopId(shop.id);
    setShopActionError(null);
    setShopActionNotice(null);
    try {
      await api.togglePlatformShop(shop.id, nextEnabled);
      setDisableTarget(null);
      await reloadAll();
      const msg = nextEnabled
        ? `店铺「${shop.name}」已启用，公开展示页与店铺账号已恢复可用`
        : `店铺「${shop.name}」已停用，该店铺关联账号的登录会话已吊销`;
      setShopActionNotice(msg);
      showToast(msg);
    } catch (err) {
      const msg = describeError(err, "切换店铺状态失败");
      setShopActionError(msg);
      showToast(msg);
    } finally {
      setTogglingShopId(null);
    }
  }

  function handleToggleShopClick(shop: PlatformShop) {
    if (shop.isEnabled) {
      setShopActionError(null);
      setDisableTarget(shop);
      return;
    }
    void executeToggleShop(shop, true);
  }

  async function handleToggleAutoApprove() {
    const next = !autoApprove;
    setTogglingAutoApprove(true);
    setAutoApproveError(null);
    try {
      const res = await api.setAutoApprove(next);
      setAutoApprove(Boolean(res.enabled));
      showToast(res.enabled ? "已开启商品自动过审" : "已切换为人工平台审核");
    } catch (err) {
      const msg = describeError(err, "开关保存失败");
      setAutoApproveError(msg);
      showToast(msg);
    } finally {
      setTogglingAutoApprove(false);
    }
  }

  async function handleReview(
    kind: "good" | "bundle",
    id: string,
    revision: number,
    status: "approved" | "rejected",
    note = "",
  ) {
    setAuditError(null);
    if (status === "rejected") {
      setRejectError(null);
      const trimmed = note.trim();
      const len = Array.from(trimmed).length;
      if (len === 0) {
        setRejectError("请填写拒绝原因（不超过 500 字）");
        return;
      }
      if (len > 500) {
        setRejectError("拒绝原因不能超过 500 字");
        return;
      }
    }

    setSubmitting(true);
    try {
      const cleanNote = status === "rejected" ? note.trim() : "";
      if (kind === "good") {
        await api.reviewPlatformGood(id, { status, note: cleanNote, expectedRevision: revision });
      } else {
        await api.reviewPlatformBundle(id, { status, note: cleanNote, expectedRevision: revision });
      }
      setRejectTarget(null);
      setRejectNote("");
      setRejectError(null);
      await reloadAll();
      showToast(status === "approved" ? "审核已通过" : "已退回修改");
    } catch (err) {
      const msg = describeError(err, "审核操作失败");
      if (status === "rejected") {
        setRejectError(msg);
      } else {
        setAuditError(msg);
      }
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveTheme(nextTheme: StorefrontTheme) {
    setSubmitting(true);
    setAppearanceError(null);
    try {
      const res = await api.updatePlatformAppearance(nextTheme);
      setAppearance(res);
      setTheme(res.theme);
      showToast("平台外观主题配置已保存");
    } catch (err) {
      const msg = describeError(err, "保存外观失败");
      setAppearanceError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingUser) {
    return (
      <div className="mh-card p-10 text-center space-y-2 max-w-lg mx-auto">
        <div className="text-sm font-medium text-[var(--mh-ink)]">正在验证平台管理员权限...</div>
        <div className="text-xs text-[var(--mh-muted)]">正在同步当前登录会话状态</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">请登录平台管理员账号</h1>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Link
            href="/login"
            className="mh-btn-primary mh-focus inline-flex items-center justify-center px-5 min-h-[40px] text-sm font-medium"
          >
            前往登录
          </Link>
          <Link
            href="/"
            className="mh-btn-secondary mh-focus inline-flex items-center justify-center px-4 min-h-[40px] text-sm font-medium"
          >
            返回市集
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== "platform_admin") {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <div className="inline-flex px-2.5 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium bg-[var(--mh-warn-tint)] text-[var(--mh-warn)]">
          当前角色：{roleLabel(user.role)}（{user.loginName}）
        </div>
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">需要平台管理员权限</h1>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Link
            href="/"
            className="mh-btn-primary mh-focus inline-flex items-center justify-center px-5 min-h-[40px] text-sm font-medium"
          >
            返回市集
          </Link>
          <Link
            href="/login"
            className="mh-btn-secondary mh-focus inline-flex items-center justify-center px-4 min-h-[40px] text-sm font-medium"
          >
            切换账号
          </Link>
        </div>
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

  const normalizedShopSearch = shopSearch.trim().toLowerCase();
  const filteredShops = shops.filter((s) => {
    if (!normalizedShopSearch) return true;
    return (
      s.name.toLowerCase().includes(normalizedShopSearch) ||
      s.slug.toLowerCase().includes(normalizedShopSearch) ||
      (s.notice || "").toLowerCase().includes(normalizedShopSearch)
    );
  });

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

  const activeThemeMeta = THEME_OPTIONS.find((opt) => opt.value === theme);
  const rejectNoteLength = Array.from(rejectNote).length;

  const statusEmptyLabels: Record<typeof statusFilter, string> = {
    pending: "待审核",
    approved: "已通过",
    rejected: "已拒绝",
    all: "全部状态",
  };

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-[var(--mh-ink)]">平台治理</h1>

      {loadError && (
        <div
          role="alert"
          className="rounded-[var(--mh-radius-card)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--mh-danger)]"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadingData(true);
              void reloadAll();
            }}
            className="mh-btn-secondary mh-focus px-4 min-h-[36px] text-xs font-medium text-[var(--mh-ink)] cursor-pointer shrink-0"
          >
            重试
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">已开设店铺</div>
          <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">
            {loadingData ? "—" : `${shops.length} 家`}
          </div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">待审核项目</div>
          <div className="mh-tabular text-xl font-bold text-[var(--mh-accent-text)]">
            {loadingData ? "—" : `${pendingCount} 项`}
          </div>
        </div>
        <div className="mh-card p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs text-[var(--mh-muted)]">自动过审</div>
              <div className="text-sm font-semibold text-[var(--mh-ink)]">
                {loadingData ? "读取中..." : autoApprove ? "自动放行" : "人工审核"}
              </div>
            </div>
            <button
              type="button"
              disabled={loadingData || togglingAutoApprove}
              onClick={() => void handleToggleAutoApprove()}
              className={`mh-focus px-3.5 min-h-[36px] rounded-[var(--mh-radius-inner)] text-xs font-medium transition-colors duration-[250ms] ease-out shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                autoApprove ? "bg-[var(--mh-trust)] text-[#ffffff]" : "bg-[var(--mh-subtle)] text-[var(--mh-ink)]"
              }`}
            >
              {togglingAutoApprove ? "切换中..." : autoApprove ? "已开启" : "已关闭"}
            </button>
          </div>
          {autoApproveError && (
            <div role="alert" className="text-xs text-[var(--mh-danger)] leading-snug">
              {autoApproveError}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "shops", label: `店铺管理 (${shops.length})` },
          { id: "audit", label: `上架审核 (${pendingCount})` },
          { id: "appearance", label: "前台主题" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id as TabId)}
            className={`mh-focus min-h-[36px] px-3.5 rounded-[var(--mh-radius-inner)] text-sm font-medium whitespace-nowrap transition-colors duration-[250ms] ease-out cursor-pointer shrink-0 ${
              tab === item.id
                ? "bg-[var(--mh-ink)] text-[#ffffff] font-semibold"
                : "bg-[var(--mh-surface)] border border-[var(--mh-border)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:border-[var(--mh-border-hover)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loadingData ? (
        <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">加载中...</div>
      ) : (
        <>
          {tab === "shops" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
              <form noValidate onSubmit={(e) => void handleCreateShop(e)} className="mh-card p-4 space-y-3">
                <h2 className="text-sm font-semibold text-[var(--mh-ink)]">开设新店铺</h2>

                {shopFormError && (
                  <div
                    role="alert"
                    className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] px-3 py-2.5 text-xs text-[var(--mh-danger)] leading-relaxed"
                  >
                    {shopFormError}
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="shop-name" className="block text-xs font-medium text-[var(--mh-muted)]">
                    店铺名称
                  </label>
                  <input
                    id="shop-name"
                    required
                    maxLength={80}
                    placeholder="如：木汐手账社"
                    value={shopForm.name}
                    onChange={(e) => {
                      setShopFormError(null);
                      setShopForm({ ...shopForm, name: e.target.value });
                    }}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="shop-slug" className="block text-xs font-medium text-[var(--mh-muted)]">
                    店铺标识（Slug）
                  </label>
                  <input
                    id="shop-slug"
                    required
                    minLength={3}
                    maxLength={40}
                    placeholder="小写字母/数字/连字符，如 muxi-press"
                    value={shopForm.slug}
                    onChange={(e) => {
                      setShopFormError(null);
                      setShopForm({ ...shopForm, slug: e.target.value.toLowerCase() });
                    }}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="shop-notice" className="block text-xs font-medium text-[var(--mh-muted)]">
                    店铺公告（选填）
                  </label>
                  <textarea
                    id="shop-notice"
                    rows={2}
                    maxLength={2000}
                    placeholder="摊位说明或预售公告"
                    value={shopForm.notice}
                    onChange={(e) => {
                      setShopFormError(null);
                      setShopForm({ ...shopForm, notice: e.target.value });
                    }}
                    className="mh-focus w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs"
                  />
                </div>

                <div className="pt-1 text-xs font-semibold text-[var(--mh-ink)]">店主账号</div>

                <div className="space-y-1">
                  <label htmlFor="shop-admin-login" className="block text-xs font-medium text-[var(--mh-muted)]">
                    登录名
                  </label>
                  <input
                    id="shop-admin-login"
                    required
                    minLength={3}
                    maxLength={32}
                    placeholder="3–32 位，无空格"
                    value={shopForm.adminLogin}
                    onChange={(e) => {
                      setShopFormError(null);
                      setShopForm({ ...shopForm, adminLogin: e.target.value });
                    }}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="shop-admin-password" className="block text-xs font-medium text-[var(--mh-muted)]">
                    初始密码
                  </label>
                  <input
                    id="shop-admin-password"
                    required
                    minLength={8}
                    maxLength={72}
                    type="password"
                    placeholder="至少 8 位"
                    value={shopForm.adminPassword}
                    onChange={(e) => {
                      setShopFormError(null);
                      setShopForm({ ...shopForm, adminPassword: e.target.value });
                    }}
                    className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? "创建中..." : "创建店铺"}
                </button>
              </form>

              <div className="lg:col-span-2 space-y-3 min-w-0">
                <div className="mh-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--mh-muted)] shrink-0">
                    <span>
                      共 <span className="mh-tabular font-semibold text-[var(--mh-ink)]">{shops.length}</span> 家店铺
                    </span>
                    {normalizedShopSearch && (
                      <span className="mh-tabular">匹配 {filteredShops.length} 家</span>
                    )}
                  </div>
                  <input
                    type="search"
                    value={shopSearch}
                    onChange={(e) => setShopSearch(e.target.value)}
                    placeholder="搜索店铺名称、标识或公告"
                    aria-label="搜索店铺名称、标识或公告"
                    className="mh-focus w-full sm:w-64 h-9 px-3 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] border border-transparent text-xs text-[var(--mh-ink)] placeholder:text-[var(--mh-muted)] focus:bg-[var(--mh-surface)] focus:border-[var(--mh-border-strong)]"
                  />
                </div>

                {shopActionNotice && (
                  <div
                    role="status"
                    className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-trust-border)] bg-[var(--mh-trust-tint)] px-4 py-3 text-xs font-medium text-[var(--mh-trust)]"
                  >
                    {shopActionNotice}
                  </div>
                )}

                {shopActionError && (
                  <div
                    role="alert"
                    className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] px-4 py-3 text-xs font-medium text-[var(--mh-danger)]"
                  >
                    {shopActionError}
                  </div>
                )}

                {filteredShops.length === 0 ? (
                  <div className="mh-card p-8 text-center space-y-2">
                    <div className="text-sm font-semibold text-[var(--mh-ink)]">
                      {shops.length === 0 ? "暂无店铺" : "无匹配店铺"}
                    </div>
                    {normalizedShopSearch && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setShopSearch("")}
                          className="mh-btn-secondary mh-focus px-4 min-h-[36px] text-xs font-medium cursor-pointer"
                        >
                          清除搜索
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  filteredShops.map((s) => {
                    const isToggling = togglingShopId === s.id;
                    return (
                      <div
                        key={s.id}
                        className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[var(--mh-ink)] break-words">{s.name}</span>
                            <span
                              className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium shrink-0"
                              style={{
                                backgroundColor: s.isEnabled ? "var(--mh-trust-tint)" : "var(--mh-danger-tint)",
                                color: s.isEnabled ? "var(--mh-trust)" : "var(--mh-danger)",
                              }}
                            >
                              {s.isEnabled ? "营业中" : "已停用"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--mh-muted)] break-words">
                            <span>/shop/{s.slug}</span>
                            {s.notice && <span>{s.notice}</span>}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Link
                            href={`/shop/${encodeURIComponent(s.slug)}`}
                            className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs font-medium inline-flex items-center justify-center"
                          >
                            查看店铺
                          </Link>
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleShopClick(s)}
                            className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {isToggling ? "处理中..." : s.isEnabled ? "停用" : "启用"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {tab === "audit" && (
            <div className="space-y-4">
              <div className="mh-card p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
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
                      className={`mh-focus px-3.5 min-h-[36px] rounded-[var(--mh-radius-inner)] text-xs font-medium transition-colors duration-[250ms] ease-out cursor-pointer ${
                        statusFilter === st.id
                          ? "bg-[var(--mh-ink)] text-[#ffffff]"
                          : "bg-[var(--mh-subtle)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "all", label: "全部类型" },
                    { id: "good", label: "仅商品" },
                    { id: "bundle", label: "仅套餐" },
                  ].map((kd) => (
                    <button
                      key={kd.id}
                      type="button"
                      onClick={() => setKindFilter(kd.id as typeof kindFilter)}
                      className={`mh-focus px-3.5 min-h-[36px] rounded-[var(--mh-radius-inner)] text-xs font-medium transition-colors duration-[250ms] ease-out cursor-pointer ${
                        kindFilter === kd.id
                          ? "bg-[var(--mh-accent)] text-[#ffffff]"
                          : "bg-[var(--mh-subtle)] text-[var(--mh-muted)] hover:text-[var(--mh-ink)]"
                      }`}
                    >
                      {kd.label}
                    </button>
                  ))}
                </div>
              </div>

              {auditError && (
                <div
                  role="alert"
                  className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] px-4 py-3 text-xs font-medium text-[var(--mh-danger)]"
                >
                  {auditError}
                </div>
              )}

              {filteredGroups.length === 0 ? (
                <div className="mh-card p-8 text-center space-y-3">
                  <div className="text-sm font-semibold text-[var(--mh-ink)]">
                    暂无{statusEmptyLabels[statusFilter]}记录
                  </div>
                  {(statusFilter !== "all" || kindFilter !== "all") && (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("all");
                          setKindFilter("all");
                        }}
                        className="mh-btn-secondary mh-focus px-4 min-h-[36px] text-xs font-medium cursor-pointer"
                      >
                        查看全部
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredGroups.map((sg) => (
                    <div key={sg.shopId} className="mh-card p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mh-border)] pb-2.5">
                        <span className="font-semibold text-sm text-[var(--mh-ink)] break-words">{sg.shopName}</span>
                        <span className="text-xs text-[var(--mh-muted)]">/shop/{sg.shopSlug}</span>
                      </div>

                      {sg.goods.map((g) => (
                        <div
                          key={`good-${g.id}`}
                          className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <SafeImg
                              src={resolveGoodImage(g.imageURL, g.images)}
                              alt={g.name}
                              className="w-14 h-14 rounded-[var(--mh-radius-control)] object-cover bg-[var(--mh-surface)] shrink-0 border border-[var(--mh-border)]"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm text-[var(--mh-ink)] break-words">{g.name}</span>
                                <span
                                  className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium shrink-0"
                                  style={reviewBadgeStyle(g.reviewStatus)}
                                >
                                  {reviewStatusLabel(g.reviewStatus)}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--mh-muted)] break-words">
                                <span>库存 <span className="mh-tabular">{g.totalStock}</span></span>
                                {g.listings.length > 0 && (
                                  <span>{g.listings.map((l) => `${l.eventName} ${l.priceLabel}`).join(" / ")}</span>
                                )}
                              </div>
                              {g.reviewStatus === "rejected" && g.reviewNote && (
                                <div className="text-xs text-[var(--mh-danger)] bg-[var(--mh-surface)] border border-[var(--mh-danger-border)] rounded-[var(--mh-radius-control)] px-2.5 py-1.5 break-words">
                                  拒绝原因：{g.reviewNote}
                                </div>
                              )}
                              <ReviewDetails description={g.description} images={g.images} name={g.name}>
                                {g.listings.length > 0 && (
                                  <ul className="space-y-2 border-t border-[var(--mh-border)] pt-2">
                                    {g.listings.map((listing) => (
                                      <li key={listing.listingId} className="break-words">
                                        <div className="flex flex-wrap gap-x-2.5">
                                          <span>{listing.eventName}</span>
                                          <span className="mh-tabular">{listing.priceLabel}</span>
                                          <span>{listing.isListed ? "已上架" : "未上架"}</span>
                                        </div>
                                        {listing.priceTiers.map((tier) => (
                                          <div key={tier.quantity} className="text-[var(--mh-muted)]">
                                            {tier.quantity} 件合计 {formatMoney(listing.currency, tier.totalPriceMinor)}
                                          </div>
                                        ))}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </ReviewDetails>
                            </div>
                          </div>
                          {g.reviewStatus === "pending" && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => void handleReview("good", g.id, g.revision, "approved")}
                                className="mh-btn-primary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                通过
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setRejectNote("");
                                  setRejectError(null);
                                  setAuditError(null);
                                  setRejectTarget({ kind: "good", id: g.id, name: g.name, revision: g.revision });
                                }}
                                className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                拒绝
                              </button>
                            </div>
                          )}
                        </div>
                      ))}

                      {sg.bundles.map((b) => {
                        const blockers = b.components.filter((component) =>
                          component.isListed === false || (component.reviewStatus && component.reviewStatus !== "approved"),
                        );
                        const blocked = b.components.length === 0 || blockers.length > 0;
                        const blockerId = `bundle-review-blockers-${b.bundleListingId}`;
                        return (
                          <div
                            key={`bundle-${b.bundleListingId}`}
                            className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <SafeImg
                                src={resolveGoodImage(b.imageURL, b.images)}
                                alt={b.name}
                                className="w-14 h-14 rounded-[var(--mh-radius-control)] object-cover bg-[var(--mh-surface)] shrink-0 border border-[var(--mh-border)]"
                              />
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-accent-tint)] text-[var(--mh-accent-text)] font-medium shrink-0">
                                    套餐
                                  </span>
                                  <span className="font-semibold text-sm text-[var(--mh-ink)] break-words">{b.name}</span>
                                  <span
                                    className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs font-medium shrink-0"
                                    style={reviewBadgeStyle(b.reviewStatus)}
                                  >
                                    {reviewStatusLabel(b.reviewStatus)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--mh-muted)] break-words">
                                  <span>{b.eventName}</span>
                                  <span className="mh-tabular">{b.priceLabel}</span>
                                  <span>含 {b.components.map((c) => `${c.name}×${c.quantity}`).join("、")}</span>
                                </div>
                                {b.reviewStatus === "rejected" && b.reviewNote && (
                                  <div className="text-xs text-[var(--mh-danger)] bg-[var(--mh-surface)] border border-[var(--mh-danger-border)] rounded-[var(--mh-radius-control)] px-2.5 py-1.5 break-words">
                                    拒绝原因：{b.reviewNote}
                                  </div>
                                )}
                                {b.reviewStatus === "pending" && blocked && (
                                  <div id={blockerId} className="space-y-1 rounded-[var(--mh-radius-control)] bg-[var(--mh-surface)] p-2 text-xs text-[var(--mh-danger)]">
                                    <p className="font-medium">
                                      {b.components.length === 0 ? "套餐未包含商品，无法通过。" : "以下商品尚未满足条件："}
                                    </p>
                                    <ul className="space-y-1">
                                      {blockers.map((component) => (
                                        <li key={component.goodId || component.name} className="break-words">
                                          {component.name}（{[
                                            component.reviewStatus && component.reviewStatus !== "approved"
                                              ? reviewStatusLabel(component.reviewStatus)
                                              : "",
                                            component.isListed === false ? "本场未上架" : "",
                                          ].filter(Boolean).join(" / ")}）
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                <ReviewDetails description={b.description} images={b.images} name={b.name}>
                                  <ul className="space-y-1">
                                    {b.components.map((component) => (
                                      <li key={component.goodId || component.name} className="break-words">
                                        {component.name} × {component.quantity}
                                        {component.reviewStatus && `（${reviewStatusLabel(component.reviewStatus)}`}
                                        {component.isListed !== undefined && `${component.reviewStatus ? " / " : "（"}${component.isListed ? "已上架" : "未上架"}`}
                                        {(component.reviewStatus || component.isListed !== undefined) && "）"}
                                      </li>
                                    ))}
                                  </ul>
                                </ReviewDetails>
                              </div>
                            </div>
                            {b.reviewStatus === "pending" && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={submitting || blocked}
                                  aria-describedby={blocked ? blockerId : undefined}
                                  onClick={() => void handleReview("bundle", b.bundleId, b.revision, "approved")}
                                  className="mh-btn-primary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  通过
                                </button>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    setRejectNote("");
                                    setRejectError(null);
                                    setAuditError(null);
                                    setRejectTarget({
                                      kind: "bundle",
                                      id: b.bundleId,
                                      name: b.name,
                                      revision: b.revision,
                                    });
                                  }}
                                  className="mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  拒绝
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "appearance" && (
            <div className="space-y-4">
              <div className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs text-[var(--mh-muted)]">当前前台主题</div>
                  <div className="text-sm font-semibold text-[var(--mh-ink)]">
                    {activeThemeMeta ? activeThemeMeta.name : theme}
                  </div>
                </div>
                {(appearance?.updatedAt || appearance?.updatedBy?.name) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--mh-muted)]">
                    {appearance.updatedAt && (
                      <span>
                        更新时间：
                        <span className="mh-tabular font-medium text-[var(--mh-ink)]">
                          {formatDateTime(appearance.updatedAt)}
                        </span>
                      </span>
                    )}
                    {appearance.updatedBy?.name && (
                      <span>
                        操作人：
                        <span className="font-medium text-[var(--mh-ink)]">{appearance.updatedBy.name}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {appearanceError && (
                <div
                  role="alert"
                  className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] px-4 py-3 text-xs font-medium text-[var(--mh-danger)]"
                >
                  {appearanceError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {THEME_OPTIONS.map((opt) => {
                  const active = theme === opt.value;
                  return (
                    <div key={opt.value} className="mh-card p-4 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[var(--mh-ink)]">{opt.name}</h3>
                          {active && (
                            <span className="px-2 py-0.5 rounded-[var(--mh-radius-control)] text-xs bg-[var(--mh-trust-tint)] text-[var(--mh-trust)] font-medium shrink-0">
                              使用中
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--mh-muted)] leading-relaxed">{opt.desc}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/?previewTheme=${opt.value}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mh-btn-secondary mh-focus inline-flex min-h-[36px] items-center px-3.5 text-xs font-medium"
                        >
                          预览
                        </Link>
                        <button
                          type="button"
                          disabled={submitting || active}
                          onClick={() => void handleSaveTheme(opt.value)}
                          className={
                            active
                              ? "mh-btn-secondary mh-focus px-3.5 min-h-[36px] text-xs opacity-60 cursor-not-allowed"
                              : "mh-btn-primary mh-focus px-3.5 min-h-[36px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          }
                        >
                          {active ? "当前主题" : submitting ? "发布中..." : "启用主题"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#1c2024]/40 flex items-center justify-center p-4"
          onClick={() => {
            if (!submitting) {
              setRejectTarget(null);
              setRejectError(null);
            }
          }}
        >
          <div
            ref={rejectDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="mh-card p-5 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4"
          >
            <div className="space-y-1">
              <h3 id="reject-modal-title" className="text-sm font-semibold text-[var(--mh-ink)]">
                拒绝原因
              </h3>
              <p className="text-xs text-[var(--mh-muted)] break-words">
                {rejectTarget.kind === "bundle" ? "套餐" : "商品"}：{rejectTarget.name}
              </p>
            </div>

            {rejectError && (
              <div
                role="alert"
                className="rounded-[var(--mh-radius-inner)] border border-[var(--mh-danger-border)] bg-[var(--mh-danger-tint)] px-3 py-2 text-xs text-[var(--mh-danger)] leading-relaxed"
              >
                {rejectError}
              </div>
            )}

            <div className="space-y-1.5">
              <textarea
                rows={4}
                maxLength={500}
                value={rejectNote}
                onChange={(e) => {
                  setRejectNote(e.target.value);
                  setRejectError(null);
                }}
                placeholder="填写需调整的内容（将展示给商家）"
                aria-label="拒绝原因"
                data-modal-autofocus
                className="mh-focus w-full p-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-sm"
              />
              <div className="flex justify-end text-xs text-[var(--mh-muted)]">
                <span className="mh-tabular">{rejectNoteLength} / 500</span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setRejectTarget(null);
                  setRejectError(null);
                }}
                className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  void handleReview(
                    rejectTarget.kind,
                    rejectTarget.id,
                    rejectTarget.revision,
                    "rejected",
                    rejectNote,
                  )
                }
                className="mh-btn-primary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting ? "提交中..." : "确认拒绝"}
              </button>
            </div>
          </div>
        </div>
      )}

      {disableTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#1c2024]/40 flex items-center justify-center p-4"
          onClick={() => {
            if (!togglingShopId) setDisableTarget(null);
          }}
        >
          <div
            ref={disableDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="disable-shop-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="mh-card p-5 w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain space-y-4"
          >
            <h3 id="disable-shop-modal-title" className="text-sm font-semibold text-[var(--mh-ink)]">
              停用店铺「{disableTarget.name}」？
            </h3>
            <p className="text-xs text-[var(--mh-muted)] leading-relaxed break-words">
              停用后，/shop/{disableTarget.slug} 将不可访问，且该店铺所有账号会话将立即失效。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={togglingShopId === disableTarget.id}
                onClick={() => setDisableTarget(null)}
                className="mh-btn-secondary mh-focus px-4 min-h-[38px] text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="button"
                disabled={togglingShopId === disableTarget.id}
                onClick={() => void executeToggleShop(disableTarget, false)}
                className="mh-focus px-4 min-h-[38px] rounded-[var(--mh-radius-inner)] text-xs font-medium bg-[var(--mh-danger-solid)] text-[#ffffff] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {togglingShopId === disableTarget.id ? "停用中..." : "确认停用"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
