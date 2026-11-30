"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";

const ROLE_LANDING: Record<string, string> = {
  platform_admin: "/platform",
  shop_admin: "/merchant",
  sales: "/counter",
  customer: "/",
};

export default function LoginPage() {
  const router = useRouter();
  const { refreshUser, showToast } = useMarketplace();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [contact, setContact] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);
    try {
      const user =
        mode === "login"
          ? await api.login(loginName.trim(), password)
          : await api.register({
              loginName: loginName.trim(),
              password,
              displayName: displayName.trim(),
              contact: contact.trim(),
            });
      await refreshUser();
      showToast(mode === "login" ? `欢迎回来，${user.displayName || user.loginName}` : "顾客账号已创建并自动登录");
      router.push(ROLE_LANDING[user.role] ?? "/");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "提交失败，请检查输入");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto py-4">
      <div className="mh-card p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--mh-accent)]">集市坊统一通行证</div>
          <h1 className="text-2xl font-bold text-[var(--mh-ink)]">
            {mode === "login" ? "登录集市坊" : "注册顾客账号"}
          </h1>
          <p className="text-xs text-[var(--mh-muted)]">
            支持顾客、现场销售员、店主与平台管理员按各自权限进入对应工作台。
          </p>
        </div>

        <div className="grid grid-cols-2 p-1 rounded-full bg-[var(--mh-subtle)]">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg("");
            }}
            className={`mh-focus min-h-[38px] rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              mode === "login" ? "bg-[var(--mh-surface)] text-[var(--mh-ink)] shadow-xs" : "text-[var(--mh-muted)]"
            }`}
          >
            账号登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setErrorMsg("");
            }}
            className={`mh-focus min-h-[38px] rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              mode === "register" ? "bg-[var(--mh-surface)] text-[var(--mh-ink)] shadow-xs" : "text-[var(--mh-muted)]"
            }`}
          >
            注册顾客账号
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="auth-login-name" className="text-xs font-medium text-[var(--mh-ink)] block">
              登录账号
            </label>
            <input
              id="auth-login-name"
              type="text"
              required
              minLength={3}
              maxLength={40}
              value={loginName}
              onChange={(e) => setLoginName(e.target.value)}
              placeholder="输入登录名（如 alpha-boss / demo-customer）"
              className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="auth-password" className="text-xs font-medium text-[var(--mh-ink)] block">
              登录密码
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 8 位字符"
              className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
            />
          </div>

          {mode === "register" && (
            <>
              <div className="space-y-1">
                <label htmlFor="auth-display-name" className="text-xs font-medium text-[var(--mh-ink)] block">
                  称呼 / 昵称
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例如：阿晨"
                  className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="auth-contact" className="text-xs font-medium text-[var(--mh-ink)] block">
                  联系方式（选填）
                </label>
                <input
                  id="auth-contact"
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="微信号、邮箱或手机号"
                  className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                />
              </div>
            </>
          )}

          {errorMsg && (
            <div className="rounded-[10px] p-3 text-xs font-medium bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mh-btn-primary mh-focus w-full min-h-[44px] text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? "正在提交..." : mode === "login" ? "登录系统" : "完成注册并登录"}
          </button>
        </form>

        <div className="pt-3 border-t border-[var(--mh-border)] flex items-center justify-between text-xs text-[var(--mh-muted)]">
          <Link href="/" className="mh-focus hover:text-[var(--mh-ink)]">
            返回市集首页
          </Link>
          <Link href="/onboard" className="mh-focus text-[var(--mh-accent)] font-medium hover:underline">
            创作者开店说明 →
          </Link>
        </div>
      </div>
    </div>
  );
}
