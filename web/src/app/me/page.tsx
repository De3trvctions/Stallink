"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { roleLabel } from "@/lib/format";

export default function MeProfilePage() {
  const { user, loadingUser, refreshUser, showToast } = useMarketplace();
  const [displayName, setDisplayName] = useState("");
  const [contact, setContact] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName || "");
    setContact(user.contact || "");
  }, [user]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateMe({ displayName: displayName.trim(), contact: contact.trim() });
      await refreshUser();
      showToast("个人资料已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loadingUser) {
    return <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">正在验证账号状态...</div>;
  }

  if (!user) {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">请先登录</h1>
        <p className="text-xs text-[var(--mh-muted)]">登录后可查看当前账号角色或修改顾客资料。</p>
        <Link href="/login" className="mh-btn-primary mh-focus inline-flex items-center px-6 min-h-[42px] text-sm font-semibold">
          前往登录
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="space-y-1">
        <div className="text-xs font-semibold text-[var(--mh-accent)]">账号与个人资料</div>
        <h1 className="text-2xl font-bold text-[var(--mh-ink)]">{user.displayName || user.loginName}</h1>
        <p className="text-xs text-[var(--mh-muted)]">
          账号：{user.loginName} · 身份：{roleLabel(user.role)}
          {user.shopSlug ? ` · 所属店铺 /shop/${user.shopSlug}` : ""}
        </p>
      </div>

      {user.role === "customer" ? (
        <form onSubmit={(e) => void handleSave(e)} className="mh-card p-6 space-y-4">
          <div className="space-y-1">
            <label htmlFor="me-display-name" className="text-xs font-medium text-[var(--mh-ink)] block">
              展示称呼
            </label>
            <input
              id="me-display-name"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="me-contact" className="text-xs font-medium text-[var(--mh-ink)] block">
              联系方式
            </label>
            <input
              id="me-contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="mh-btn-primary mh-focus min-h-[42px] px-5 text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存资料"}
          </button>
        </form>
      ) : (
        <div className="mh-card p-6 space-y-3 text-sm">
          <p className="text-[var(--mh-muted)]">当前账号为{roleLabel(user.role)}，请从对应工作台进行日常操作：</p>
          <div className="flex flex-wrap gap-2">
            {user.role === "platform_admin" && (
              <Link href="/platform" className="mh-btn-primary mh-focus px-5 min-h-[40px] inline-flex items-center text-xs font-semibold">
                进入平台治理后台
              </Link>
            )}
            {user.role === "shop_admin" && (
              <Link href="/merchant" className="mh-btn-primary mh-focus px-5 min-h-[40px] inline-flex items-center text-xs font-semibold">
                进入商家工作台
              </Link>
            )}
            {(user.role === "shop_admin" || user.role === "sales") && (
              <Link href="/counter" className="mh-btn-secondary mh-focus px-5 min-h-[40px] inline-flex items-center text-xs font-semibold">
                打开现场开单
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
