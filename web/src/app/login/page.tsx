"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { roleLabel } from "@/lib/format";
import { supportUrl } from "@/lib/support";

const ROLE_LANDING: Record<string, string> = {
  platform_admin: "/platform",
  shop_admin: "/merchant",
  sales: "/counter",
  customer: "/",
};

const ROLE_CTA_LABEL: Record<string, string> = {
  platform_admin: "进入平台治理后台",
  shop_admin: "进入商家工作台",
  sales: "进入现场开单台",
  customer: "前往市集首页",
};

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loadingUser, refreshUser, handleLogout, showToast } = useMarketplace();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [contact, setContact] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function validateForm(): string | null {
    const trimmedLogin = loginName.trim();
    const loginRunes = Array.from(trimmedLogin).length;
    if (loginRunes < 3 || loginRunes > 32 || /\s/.test(trimmedLogin)) {
      return "登录账号需为 3–32 个字符，且不能包含任何空格";
    }

    const pwBytes = utf8ByteLength(password);
    if (pwBytes < 8 || pwBytes > 72) {
      return "登录密码长度需为 8–72 字节（常见英文/数字为 8–72 位）";
    }

    if (mode === "register") {
      const trimmedDisplay = displayName.trim();
      const displayRunes = Array.from(trimmedDisplay).length;
      if (displayRunes === 0) {
        return "请填写称呼 / 昵称";
      }
      if (displayRunes > 80) {
        return "称呼 / 昵称不能超过 80 个字符";
      }
      const trimmedContact = contact.trim();
      if (Array.from(trimmedContact).length > 120) {
        return "联系方式不能超过 120 个字符";
      }
    }

    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");

    const validationError = validateForm();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser =
        mode === "login"
          ? await api.login(loginName.trim(), password)
          : await api.register({
              loginName: loginName.trim(),
              password,
              displayName: displayName.trim(),
              contact: contact.trim(),
            });
      await refreshUser();
      showToast(
        mode === "login"
          ? `欢迎回来，${loggedInUser.displayName || loggedInUser.loginName}`
          : "顾客账号已创建并自动登录",
      );
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next === "/me" ? "/me" : (ROLE_LANDING[loggedInUser.role] ?? "/"));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "提交失败，请检查输入");
    } finally {
      setSubmitting(false);
    }
  }

  const currentLanding = user ? ROLE_LANDING[user.role] ?? "/" : "/";
  const currentCtaLabel = user ? ROLE_CTA_LABEL[user.role] ?? "前往首页" : "前往首页";

  return (
    <div className="max-w-md mx-auto py-4 space-y-4">
      {!loadingUser && user && (
        <section
          aria-label="当前登录状态"
          className="mh-card p-4 border-[var(--mh-trust-border)] bg-[var(--mh-surface)] space-y-3"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-medium text-[var(--mh-trust)]">当前已登录</div>
            <div className="flex flex-wrap items-baseline gap-2 text-sm font-semibold text-[var(--mh-ink)]">
              <span className="truncate">{user.displayName || user.loginName}</span>
              <span className="font-normal text-xs text-[var(--mh-muted)]">
                {roleLabel(user.role)}（{user.loginName}）
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={currentLanding}
              className="mh-btn-primary mh-focus min-h-[36px] px-4 text-xs font-medium inline-flex items-center"
            >
              {currentCtaLabel}
            </Link>
            <Link
              href="/me"
              className="mh-btn-secondary mh-focus min-h-[36px] px-3.5 text-xs font-medium inline-flex items-center"
            >
              账号资料
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mh-focus min-h-[36px] px-3.5 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] transition-colors duration-[250ms] ease-out cursor-pointer"
            >
              退出
            </button>
          </div>
        </section>
      )}

      <div className="mh-card p-6 space-y-5">
        <h1 className="text-xl font-bold text-[var(--mh-ink)]">
          {mode === "login" ? "登录" : "注册顾客账号"}
        </h1>

        <div className="grid grid-cols-2 p-1 rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)]">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg("");
            }}
            className={`mh-focus min-h-[36px] rounded-[var(--mh-radius-control)] text-xs font-semibold cursor-pointer transition-colors duration-[250ms] ease-out ${
              mode === "login" ? "bg-[var(--mh-surface)] text-[var(--mh-ink)] border border-[var(--mh-border)]" : "text-[var(--mh-muted)]"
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
            className={`mh-focus min-h-[36px] rounded-[var(--mh-radius-control)] text-xs font-semibold cursor-pointer transition-colors duration-[250ms] ease-out ${
              mode === "register" ? "bg-[var(--mh-surface)] text-[var(--mh-ink)] border border-[var(--mh-border)]" : "text-[var(--mh-muted)]"
            }`}
          >
            注册账号
          </button>
        </div>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="auth-login-name" className="text-xs font-medium text-[var(--mh-muted)] block">
              登录账号
            </label>
            <input
              id="auth-login-name"
              type="text"
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              value={loginName}
              onChange={(e) => {
                setLoginName(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="3–32 位字符，不含空格"
              className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="auth-password" className="text-xs font-medium text-[var(--mh-muted)] block">
              登录密码
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="8–72 位密码"
              className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
            />
          </div>

          {mode === "register" && (
            <>
              <div className="space-y-1">
                <label htmlFor="auth-display-name" className="text-xs font-medium text-[var(--mh-muted)] block">
                  昵称
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="最多 80 字"
                  className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="auth-contact" className="text-xs font-medium text-[var(--mh-muted)] block">
                  联系方式（选填）
                </label>
                <input
                  id="auth-contact"
                  type="text"
                  maxLength={120}
                  value={contact}
                  onChange={(e) => {
                    setContact(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="微信号、邮箱或手机号"
                  className="mh-focus w-full h-10 px-3 rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                />
              </div>
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[var(--mh-radius-inner)] p-3 text-xs font-medium bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mh-btn-primary mh-focus w-full min-h-[40px] text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? "提交中..." : mode === "login" ? "登录" : "注册并登录"}
          </button>
        </form>

        {mode === "login" && (
          <details className="rounded-[var(--mh-radius-inner)] bg-[var(--mh-subtle)] px-3 text-xs text-[var(--mh-ink)]">
            <summary className="mh-focus min-h-[38px] cursor-pointer py-2.5 font-medium">忘记密码？</summary>
            <div className="space-y-2 pb-3 text-xs leading-relaxed text-[var(--mh-muted)]">
              <p>销售员请联系店主在「商家工作台 → 销售账号」重置密码。</p>
              <p>
                {supportUrl
                  ? "顾客或店主请联系平台支持，告知登录账号或店铺名称（请勿发送密码）。"
                  : "通过活动主办方领取账号的用户，请联系原报名渠道协助处理。"}
              </p>
              {supportUrl && (
                <a href={supportUrl} className="mh-focus inline-flex items-center font-medium text-[var(--mh-accent-text)] underline">
                  联系平台支持
                </a>
              )}
            </div>
          </details>
        )}

        <div className="pt-3 border-t border-[var(--mh-border)] flex items-center justify-between text-xs text-[var(--mh-muted)]">
          <Link href="/" className="mh-focus hover:text-[var(--mh-ink)]">
            返回市集
          </Link>
          <Link href="/onboard" className="mh-focus text-[var(--mh-accent-text)] font-medium hover:underline">
            创作者入驻
          </Link>
        </div>
      </div>
    </div>
  );
}
