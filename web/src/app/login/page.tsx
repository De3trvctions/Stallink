"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import { roleLabel } from "@/lib/format";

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
      router.push(ROLE_LANDING[loggedInUser.role] ?? "/");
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
          className="mh-card p-4 sm:p-5 border-[var(--mh-trust)]/35 bg-[var(--mh-surface)] space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-[var(--mh-trust)]">当前已登录会话</div>
              <div className="text-sm font-bold text-[var(--mh-ink)] truncate">
                {user.displayName || user.loginName}
                <span className="ml-2 font-normal text-xs text-[var(--mh-muted)]">
                  （{roleLabel(user.role)} · {user.loginName}）
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={currentLanding}
              className="mh-btn-primary mh-focus min-h-[38px] px-4 text-xs font-semibold inline-flex items-center"
            >
              {currentCtaLabel}
            </Link>
            <Link
              href="/me"
              className="mh-btn-secondary mh-focus min-h-[38px] px-3.5 text-xs font-medium inline-flex items-center"
            >
              账号资料
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mh-focus min-h-[38px] px-3.5 rounded-full border border-[var(--mh-border)] text-xs font-medium text-[var(--mh-muted)] hover:text-[var(--mh-ink)] hover:bg-[var(--mh-subtle)] cursor-pointer"
            >
              退出当前账号
            </button>
          </div>
        </section>
      )}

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

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="auth-login-name" className="text-xs font-medium text-[var(--mh-ink)] block">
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
              placeholder="3–32 位字符，不含空格（如 alpha-boss）"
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
              maxLength={72}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="8–72 位密码"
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
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="例如：阿晨（最多 80 字）"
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
                  maxLength={120}
                  value={contact}
                  onChange={(e) => {
                    setContact(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="微信号、邮箱或手机号（最多 120 字）"
                  className="mh-focus w-full h-11 px-3 rounded-[10px] border border-[var(--mh-border)] bg-[var(--mh-surface)] text-sm text-[var(--mh-ink)]"
                />
              </div>
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-[10px] p-3 text-xs font-medium bg-[var(--mh-danger-tint)] text-[var(--mh-danger)]"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mh-btn-primary mh-focus w-full min-h-[44px] text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
