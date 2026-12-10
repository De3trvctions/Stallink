"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { roleLabel } from "@/lib/format";
import type { User } from "@/lib/types";

interface CustomerProfileFormProps {
  user: User;
  onSaved: () => Promise<void>;
  onLogout: () => Promise<void>;
  showToast: (msg: string) => void;
}

function CustomerProfileForm({ user, onSaved, onLogout, showToast }: CustomerProfileFormProps) {
  const { profileDraft, setProfileDraft } = useMarketplace();
  const savedDisplayName = user.displayName || "";
  const savedContact = user.contact || "";
  const draft = profileDraft?.userId === user.id ? profileDraft : null;
  const displayName = draft?.displayName ?? savedDisplayName;
  const contact = draft?.contact ?? savedContact;
  const dirty = displayName !== savedDisplayName || contact !== savedContact;
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  function updateDraft(nextDisplayName: string, nextContact: string) {
    setProfileDraft(nextDisplayName === savedDisplayName && nextContact === savedContact
      ? null
      : { userId: user.id, displayName: nextDisplayName, contact: nextContact });
    setErrorMsg("");
    setSavedNotice(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setSavedNotice(false);

    const trimmedDisplay = displayName.trim();
    const trimmedContact = contact.trim();

    if (Array.from(trimmedDisplay).length === 0) {
      setErrorMsg("请填写展示称呼");
      return;
    }
    if (Array.from(trimmedDisplay).length > 80) {
      setErrorMsg("展示称呼不能超过 80 个字符");
      return;
    }
    if (Array.from(trimmedContact).length > 120) {
      setErrorMsg("联系方式不能超过 120 个字符");
      return;
    }

    setSaving(true);
    try {
      await api.updateMe({ displayName: trimmedDisplay, contact: trimmedContact });
      setProfileDraft(null);
      await onSaved();
      setSavedNotice(true);
      showToast("个人资料已更新");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => void handleSave(e)} className="mh-card p-6 space-y-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="me-display-name" className="font-medium text-[var(--mh-ink)]">
            展示称呼
          </label>
          <span className="mh-tabular text-[var(--mh-muted)]">{Array.from(displayName).length}/80</span>
        </div>
        <input
          id="me-display-name"
          type="text"
          required
          maxLength={80}
          value={displayName}
          disabled={saving}
          onChange={(e) => updateDraft(e.target.value, contact)}
          placeholder="最多 80 字"
          className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="me-contact" className="font-medium text-[var(--mh-ink)]">
            联系方式（选填）
          </label>
          <span className="mh-tabular text-[var(--mh-muted)]">{Array.from(contact).length}/120</span>
        </div>
        <input
          id="me-contact"
          type="text"
          maxLength={120}
          value={contact}
          disabled={saving}
          onChange={(e) => updateDraft(displayName, e.target.value)}
          placeholder="微信号、邮箱或手机号"
          className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
        />
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[var(--mh-radius-inner)] p-3 text-xs font-medium bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
        >
          {errorMsg}
        </div>
      )}

      {savedNotice && !errorMsg && (
        <div
          role="status"
          className="rounded-[var(--mh-radius-inner)] p-3 text-xs font-medium bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]"
        >
          资料已保存
        </div>
      )}

      {dirty && (
        <p className="text-xs text-[var(--mh-muted)]" role="status">
          有未保存的修改
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="mh-btn-primary mh-focus min-h-[38px] px-4 text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "保存中..." : "保存"}
          </button>
          <Link
            href="/"
            className="mh-btn-secondary mh-focus min-h-[38px] px-4 text-xs font-medium inline-flex items-center"
          >
            返回市集
          </Link>
          {dirty && (
            <button
              type="button"
              disabled={saving}
              onClick={() => updateDraft(savedDisplayName, savedContact)}
              className="mh-btn-secondary mh-focus min-h-[38px] px-4 text-xs font-medium cursor-pointer"
            >
              放弃修改
            </button>
          )}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void onLogout()}
          className="mh-focus min-h-[38px] px-3.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] transition-colors duration-[250ms] ease-out cursor-pointer"
        >
          退出登录
        </button>
      </div>
    </form>
  );
}

export default function MeProfilePage() {
  const { user, loadingUser, refreshUser, handleLogout, showToast } = useMarketplace();

  if (loadingUser) {
    return (
      <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)] max-w-xl mx-auto" aria-busy="true">
        正在验证账号状态...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mh-card p-8 text-center space-y-4 max-w-md mx-auto">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">请先登录</h1>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link href="/login?next=/me" className="mh-btn-primary mh-focus inline-flex items-center px-5 min-h-[40px] text-sm font-medium">
            前往登录
          </Link>
          <Link href="/" className="mh-btn-secondary mh-focus inline-flex items-center px-4 min-h-[40px] text-xs font-medium">
            返回市集
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">{user.displayName || user.loginName}</h1>
        <div className="text-xs text-[var(--mh-muted)] flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>账号：{user.loginName}</span>
          <span>身份：{roleLabel(user.role)}</span>
          {user.shopSlug && (
            <span>
              店铺：
              <Link
                href={`/shop/${encodeURIComponent(user.shopSlug)}`}
                className="mh-focus text-[var(--mh-accent-text)] font-medium hover:underline"
              >
                /shop/{user.shopSlug}
              </Link>
            </span>
          )}
        </div>
      </div>

      {user.role === "customer" ? (
        <CustomerProfileForm
          key={`${user.id}:${user.displayName}:${user.contact}`}
          user={user}
          onSaved={refreshUser}
          onLogout={handleLogout}
          showToast={showToast}
        />
      ) : (
        <div className="mh-card p-5 space-y-4">
          <div className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">登录账号</span>
              <span className="font-semibold text-[var(--mh-ink)]">{user.loginName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">账号身份</span>
              <span className="font-semibold text-[var(--mh-ink)]">{roleLabel(user.role)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--mh-muted)]">展示称呼</span>
              <span className="font-medium text-[var(--mh-ink)]">{user.displayName || "-"}</span>
            </div>
            {user.contact && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--mh-muted)]">联系方式</span>
                <span className="font-medium text-[var(--mh-ink)]">{user.contact}</span>
              </div>
            )}
            {user.shopSlug && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--mh-muted)]">绑定摊位</span>
                <Link
                  href={`/shop/${encodeURIComponent(user.shopSlug)}`}
                  className="mh-focus font-medium text-[var(--mh-accent-text)] hover:underline"
                >
                  /shop/{user.shopSlug}
                </Link>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-2">
              {user.role === "platform_admin" && (
                <Link href="/platform" className="mh-btn-primary mh-focus px-4 min-h-[38px] inline-flex items-center text-xs font-medium">
                  平台治理
                </Link>
              )}
              {user.role === "shop_admin" && (
                <Link href="/merchant" className="mh-btn-primary mh-focus px-4 min-h-[38px] inline-flex items-center text-xs font-medium">
                  商家工作台
                </Link>
              )}
              {(user.role === "shop_admin" || user.role === "sales") && (
                <Link
                  href="/counter"
                  className={`${
                    user.role === "sales" ? "mh-btn-primary" : "mh-btn-secondary"
                  } mh-focus px-4 min-h-[38px] inline-flex items-center text-xs font-medium`}
                >
                  现场开单
                </Link>
              )}
              {user.shopSlug && (
                <Link
                  href={`/shop/${encodeURIComponent(user.shopSlug)}`}
                  className="mh-btn-secondary mh-focus px-4 min-h-[38px] inline-flex items-center text-xs font-medium"
                >
                  查看店铺
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mh-focus min-h-[38px] px-3.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] transition-colors duration-[250ms] ease-out cursor-pointer"
            >
              退出登录
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
