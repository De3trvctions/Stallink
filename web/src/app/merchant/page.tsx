"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useMarketplace } from "@/components/marketplace-provider";
import * as api from "@/lib/api";
import {
  eventStatusLabel,
  formatDateTime,
  formatMoney,
  majorToMinor,
  orderStatusLabel,
  resolveGoodImage,
  reviewStatusLabel,
} from "@/lib/format";
import type {
  AuditEntry,
  DailyReport,
  PayCode,
  SalesAccount,
  ShopGood,
  ShopSettings,
  StaffEvent,
  StaffOrder,
} from "@/lib/types";

type TabId = "events" | "goods" | "orders" | "reports" | "paycodes" | "sales" | "settings";

export default function MerchantConsolePage() {
  const { user, loadingUser, showToast } = useMarketplace();
  const [tab, setTab] = useState<TabId>("events");

  const [shop, setShop] = useState<ShopSettings | null>(null);
  const [events, setEvents] = useState<StaffEvent[]>([]);
  const [goods, setGoods] = useState<ShopGood[]>([]);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [orderStatus, setOrderStatus] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [payCodes, setPayCodes] = useState<PayCode[]>([]);
  const [sales, setSales] = useState<SalesAccount[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);

  const [reportDate, setReportDate] = useState("");
  const [report, setReport] = useState<DailyReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const [eventForm, setEventForm] = useState({
    name: "",
    startsOn: "",
    endsOn: "",
    city: "",
    venue: "",
    boothNumber: "",
    currency: "MYR",
    status: "scheduled",
  });
  const [editingEventId, setEditingEventId] = useState("");

  const [goodForm, setGoodForm] = useState({
    eventId: "",
    name: "",
    description: "",
    price: "25.00",
    totalStock: 50,
  });
  const [goodFiles, setGoodFiles] = useState<File[]>([]);

  const [payForm, setPayForm] = useState({
    name: "",
    kind: "cash" as "cash" | "qr",
    currency: "",
    isDefault: false,
  });
  const [payFile, setPayFile] = useState<File | null>(null);

  const [salesForm, setSalesForm] = useState({ loginName: "", password: "" });
  const [shopForm, setShopForm] = useState({
    name: "",
    notice: "",
    contact: "",
    boothNumber: "",
    defaultCurrency: "MYR",
    isEnabled: true,
  });

  const [submitting, setSubmitting] = useState(false);

  const loadReportForDate = useCallback(async (date: string) => {
    if (!date) return;
    setReportLoading(true);
    try {
      const rep = await api.fetchDailyReport(date);
      setReport(rep);
    } catch {
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [shopRes, evRes, goodsRes, ordersRes, codeRes, salesRes, auditRes, todayRes] = await Promise.all([
        api.fetchAdminShop(),
        api.fetchStaffEvents(),
        api.fetchStaffGoods(),
        api.fetchAdminOrders({ status: orderStatus, search: orderSearch }),
        api.fetchAdminPayCodes(),
        api.fetchSalesAccounts(),
        api.fetchAdminAudit(),
        api.fetchReportToday(),
      ]);
      setShop(shopRes);
      setShopForm({
        name: shopRes.name || "",
        notice: shopRes.notice || "",
        contact: shopRes.contact || "",
        boothNumber: shopRes.boothNumber || "",
        defaultCurrency: shopRes.defaultCurrency || "MYR",
        isEnabled: shopRes.isEnabled,
      });
      setEvents(evRes);
      setGoodForm((prev) => ({ ...prev, eventId: prev.eventId || evRes[0]?.id || "" }));
      setEventForm((prev) => ({
        ...prev,
        boothNumber: prev.boothNumber || shopRes.boothNumber || "",
        currency: shopRes.defaultCurrency || prev.currency || "MYR",
      }));
      setGoods(goodsRes);
      setOrders(ordersRes.items || []);
      setPayCodes(codeRes);
      setSales(salesRes);
      setAuditLogs(auditRes.items || []);
      if (todayRes.today) {
        setReportDate((cur) => cur || todayRes.today);
        await loadReportForDate(todayRes.today);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "加载商家工作台失败");
    }
  }, [orderStatus, orderSearch, showToast, loadReportForDate]);

  useEffect(() => {
    if (loadingUser) return;
    if (!user || user.role !== "shop_admin") return;
    void loadAll();
  }, [loadingUser, user, loadAll]);

  async function refreshOrders() {
    try {
      const res = await api.fetchAdminOrders({ status: orderStatus, search: orderSearch });
      setOrders(res.items || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "订单加载失败");
    }
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingEventId) {
        await api.updateStaffEvent(editingEventId, eventForm);
        showToast("活动信息已更新");
      } else {
        await api.createStaffEvent(eventForm);
        showToast("新活动已创建");
      }
      setEditingEventId("");
      setEventForm({
        name: "",
        startsOn: "",
        endsOn: "",
        city: "",
        venue: "",
        boothNumber: shop?.boothNumber || "",
        currency: shop?.defaultCurrency || "MYR",
        status: "scheduled",
      });
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存活动失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFeaturedToggle(eventId: string) {
    const next = shop?.featuredEvent?.id === eventId ? "" : eventId;
    try {
      await api.setFeaturedEvent(next);
      await loadAll();
      showToast(next ? "已设为主推活动" : "已取消主推设置");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失败");
    }
  }

  async function handleCreateGood(e: React.FormEvent) {
    e.preventDefault();
    const minor = majorToMinor(goodForm.price);
    if (minor == null || minor <= 0) {
      showToast("请输入正确的单价（最多两位小数）");
      return;
    }
    if (!goodForm.eventId) {
      showToast("请先创建并选择要上架的活动场次");
      return;
    }
    setSubmitting(true);
    try {
      await api.createStaffGood(
        {
          name: goodForm.name.trim(),
          description: goodForm.description.trim(),
          totalStock: Number(goodForm.totalStock),
          isListed: true,
          unitPriceMinor: minor,
          priceTiers: [],
          eventId: goodForm.eventId,
        },
        goodFiles,
      );
      setGoodForm((prev) => ({ ...prev, name: "", description: "" }));
      setGoodFiles([]);
      await loadAll();
      showToast("商品已发布并提交审核");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "发布商品失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleListing(listingId: string, unitPriceMinor: number, priceTiers: ShopGood["listings"][number]["priceTiers"], currentListed: boolean) {
    try {
      await api.updateListing(listingId, { unitPriceMinor, priceTiers, isListed: !currentListed });
      await loadAll();
      showToast(!currentListed ? "已恢复本场上架" : "已在本场下架");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "状态修改失败");
    }
  }

  async function handleOrderAction(orderId: string, action: "fulfill" | "cancel" | "refund") {
    try {
      if (action === "fulfill") await api.fulfillStaffOrder(orderId);
      else if (action === "cancel") await api.cancelStaffOrder(orderId);
      else await api.refundConfirmStaffOrder(orderId);
      await refreshOrders();
      showToast("订单状态已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "订单操作失败");
    }
  }

  async function handleGenerateReport() {
    if (!reportDate) return;
    setReportLoading(true);
    try {
      const rep = await api.generateDailyReport(reportDate);
      setReport(rep);
      showToast(`${reportDate} 日报已生成`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "生成日报失败");
    } finally {
      setReportLoading(false);
    }
  }

  async function handleCreatePayCode(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (payForm.kind === "cash") {
        await api.createCashPayCode({
          name: payForm.name.trim(),
          isDefault: payForm.isDefault,
          ...(payForm.currency ? { currency: payForm.currency } : {}),
        });
      } else {
        if (!payFile) {
          showToast("请选择收款二维码图片");
          setSubmitting(false);
          return;
        }
        const fd = new FormData();
        fd.set("name", payForm.name.trim());
        fd.set("isDefault", String(payForm.isDefault));
        fd.set("currency", payForm.currency);
        fd.append("image", payFile);
        await api.createQrPayCode(fd);
      }
      setPayForm({ name: "", kind: "cash", currency: "", isDefault: false });
      setPayFile(null);
      await loadAll();
      showToast("收款方式已添加");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "添加收款方式失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateSales(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createSalesAccount({ loginName: salesForm.loginName.trim(), password: salesForm.password });
      setSalesForm({ loginName: "", password: "" });
      await loadAll();
      showToast("现场销售员账号已创建");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "创建销售账号失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveShop(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.updateAdminShop({
        name: shopForm.name.trim(),
        notice: shopForm.notice,
        contact: shopForm.contact.trim(),
        boothNumber: shopForm.boothNumber.trim(),
        defaultCurrency: shopForm.defaultCurrency || undefined,
        isEnabled: shopForm.isEnabled,
      });
      await loadAll();
      showToast("店铺资料已更新");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新店铺资料失败");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingUser) {
    return <div className="mh-card p-10 text-center text-sm text-[var(--mh-muted)]">正在验证店主身份...</div>;
  }

  if (!user || user.role !== "shop_admin") {
    return (
      <div className="mh-card p-10 text-center space-y-4 max-w-lg mx-auto">
        <h1 className="text-lg font-bold text-[var(--mh-ink)]">商家工作台仅限店铺管理员（shop_admin）访问</h1>
        <p className="text-xs text-[var(--mh-muted)]">如需现场收银开单，请进入 /counter。请先使用店主账号登录。</p>
        <Link href="/login" className="mh-btn-primary mh-focus inline-flex items-center px-6 min-h-[42px] text-sm font-semibold">
          前往登录
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="mh-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--mh-trust-tint)] text-[var(--mh-trust)]">
              商家经营工作台
            </span>
            {shop && <span className="text-xs text-[var(--mh-muted)]">/shop/{shop.slug}</span>}
          </div>
          <h1 className="text-2xl font-bold text-[var(--mh-ink)]">{shop?.name || "店铺管理中心"}</h1>
          <p className="text-xs text-[var(--mh-muted)]">
            {shop?.featuredEvent ? `当前主推活动：${shop.featuredEvent.name}` : "按进行中的活动排期展示在售商品"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/counter" className="mh-btn-primary mh-focus min-h-[42px] px-5 text-xs font-semibold inline-flex items-center">
            打开现场收银开单 →
          </Link>
          {shop?.slug && (
            <Link href={`/shop/${encodeURIComponent(shop.slug)}`} className="mh-btn-secondary mh-focus min-h-[42px] px-4 text-xs font-medium inline-flex items-center">
              查看公开店铺主页
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">活动场次</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">{events.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">店内商品 SKU / SPU</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-ink)]">{goods.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">当前列表订单</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-accent)]">{orders.length}</div>
        </div>
        <div className="mh-card p-4 space-y-1">
          <div className="text-xs text-[var(--mh-muted)]">收款方式 / 店员数</div>
          <div className="mh-tabular text-2xl font-bold text-[var(--mh-trust)]">
            {payCodes.length} / {sales.length}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "events", label: `活动场次 (${events.length})` },
          { id: "goods", label: `商品与库存 (${goods.length})` },
          { id: "orders", label: `订单记录 (${orders.length})` },
          { id: "reports", label: "销售日报与导出" },
          { id: "paycodes", label: `收款方式 (${payCodes.length})` },
          { id: "sales", label: `销售账号 (${sales.length})` },
          { id: "settings", label: "店铺资料与操作留痕" },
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

      {tab === "events" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleSaveEvent(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">{editingEventId ? "编辑活动" : "新建活动场次"}</h2>
            <input required placeholder="活动名称" value={eventForm.name} onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" required value={eventForm.startsOn} onChange={(e) => setEventForm({ ...eventForm, startsOn: e.target.value })} className="mh-focus h-10 px-2.5 rounded-[10px] border border-[var(--mh-border)] text-xs" />
              <input type="date" required value={eventForm.endsOn} onChange={(e) => setEventForm({ ...eventForm, endsOn: e.target.value })} className="mh-focus h-10 px-2.5 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="城市" value={eventForm.city} onChange={(e) => setEventForm({ ...eventForm, city: e.target.value })} className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
              <input required placeholder="场馆" value={eventForm.venue} onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })} className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input placeholder="摊位号" value={eventForm.boothNumber} onChange={(e) => setEventForm({ ...eventForm, boothNumber: e.target.value })} className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
              <select value={eventForm.currency} onChange={(e) => setEventForm({ ...eventForm, currency: e.target.value })} className="mh-focus h-10 px-2 rounded-[10px] border border-[var(--mh-border)] text-xs">
                <option value="MYR">MYR</option>
                <option value="SGD">SGD</option>
                <option value="CNY">CNY</option>
              </select>
              <select value={eventForm.status} onChange={(e) => setEventForm({ ...eventForm, status: e.target.value })} className="mh-focus h-10 px-2 rounded-[10px] border border-[var(--mh-border)] text-xs">
                <option value="scheduled">即将开始</option>
                <option value="live">进行中</option>
                <option value="ended">已结束</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={submitting} className="mh-btn-primary mh-focus flex-1 min-h-[40px] text-xs font-semibold cursor-pointer">
                {editingEventId ? "保存更新" : "创建活动"}
              </button>
              {editingEventId && (
                <button type="button" onClick={() => setEditingEventId("")} className="mh-btn-secondary px-3 min-h-[40px] text-xs cursor-pointer">
                  取消
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {events.map((ev) => {
              const isFeatured = shop?.featuredEvent?.id === ev.id;
              return (
                <div key={ev.id} className="mh-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[var(--mh-ink)]">{ev.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                        {eventStatusLabel(ev.status)}
                      </span>
                      {isFeatured && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-accent-tint)] text-[var(--mh-accent)] font-medium">
                          主推中
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--mh-muted)]">
                      {ev.startsOn} ~ {ev.endsOn} · {ev.city} {ev.venue} · 摊位 {ev.boothNumber || "-"} · {ev.currency}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleFeaturedToggle(ev.id)}
                      className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                    >
                      {isFeatured ? "取消主推" : "设为主推"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEventId(ev.id);
                        setEventForm({
                          name: ev.name,
                          startsOn: ev.startsOn || "",
                          endsOn: ev.endsOn || "",
                          city: ev.city || "",
                          venue: ev.venue || "",
                          boothNumber: ev.boothNumber || "",
                          currency: ev.currency || "MYR",
                          status: ev.status || "scheduled",
                        });
                      }}
                      className="mh-btn-secondary mh-focus px-3 min-h-[36px] text-xs cursor-pointer"
                    >
                      编辑
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "goods" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreateGood(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">发布新商品到活动</h2>
            <select value={goodForm.eventId} onChange={(e) => setGoodForm({ ...goodForm, eventId: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs">
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.name} ({ev.currency})</option>
              ))}
            </select>
            <input required placeholder="商品标题" value={goodForm.name} onChange={(e) => setGoodForm({ ...goodForm, name: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <textarea rows={2} placeholder="商品描述与材质规格" value={goodForm.description} onChange={(e) => setGoodForm({ ...goodForm, description: e.target.value })} className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" step="0.01" min="0.01" placeholder="单价" value={goodForm.price} onChange={(e) => setGoodForm({ ...goodForm, price: e.target.value })} className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
              <input required type="number" min="1" placeholder="总库存" value={goodForm.totalStock} onChange={(e) => setGoodForm({ ...goodForm, totalStock: Number(e.target.value) })} className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            </div>
            <label className="block text-xs text-[var(--mh-muted)]">
              <span>上传商品图（选填，JPG/PNG/WebP）</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => setGoodFiles(Array.from(e.target.files || []))}
                className="mt-1 block w-full text-xs"
              />
            </label>
            <button type="submit" disabled={submitting} className="mh-btn-primary mh-focus w-full min-h-[42px] text-xs font-semibold cursor-pointer">
              {submitting ? "提交中..." : "发布商品并提交审核"}
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {goods.map((g) => (
              <div key={g.id} className="mh-card p-4 space-y-3">
                <div className="flex gap-3.5 items-start">
                  <img
                    src={resolveGoodImage(g.imageURL, g.images, g.id)}
                    alt={g.name}
                    className="w-16 h-16 rounded-[10px] object-cover bg-[var(--mh-subtle)] shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--mh-ink)]">{g.name}</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                        {reviewStatusLabel(g.reviewStatus)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--mh-muted)] line-clamp-2">{g.description || "暂无简介"}</p>
                    <div className="mh-tabular text-xs text-[var(--mh-muted)]">
                      总库存 {g.totalStock} · 已售 {g.soldQty} · 预占 {g.reservedQty} · 可售 {g.availableQty}
                    </div>
                    {g.reviewNote && (
                      <div className="text-xs text-[var(--mh-danger)]">审核备注：{g.reviewNote}</div>
                    )}
                  </div>
                </div>
                {g.listings && g.listings.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--mh-border)]">
                    {g.listings.map((ls) => (
                      <div key={ls.listingId} className="rounded-[10px] bg-[var(--mh-subtle)] p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold truncate text-[var(--mh-ink)]">{ls.eventName}</div>
                          <div className="mh-tabular text-[var(--mh-muted)]">
                            {formatMoney(ls.currency, ls.unitPriceMinor)} · 余 {ls.remaining}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleListing(ls.listingId, ls.unitPriceMinor, ls.priceTiers, ls.isListed)}
                          className="mh-btn-secondary px-2.5 min-h-[32px] text-[11px] cursor-pointer shrink-0"
                        >
                          {ls.isListed ? "下架" : "上架"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "orders" && (
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-center gap-3">
            <select
              value={orderStatus}
              onChange={(e) => setOrderStatus(e.target.value)}
              className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            >
              <option value="">全部状态</option>
              <option value="pending">待付款</option>
              <option value="paid">已收款</option>
              <option value="fulfilled">已交付</option>
              <option value="refund_required">待退款处理</option>
              <option value="cancelled">已取消</option>
              <option value="expired">预留已过期</option>
            </select>
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="搜索订单号 / 活动 / 经手人..."
              className="mh-focus flex-1 min-w-[200px] h-10 px-3 rounded-[10px] bg-[var(--mh-subtle)] text-xs"
            />
            <button type="button" onClick={() => void refreshOrders()} className="mh-btn-secondary px-4 min-h-[40px] text-xs cursor-pointer">
              刷新列表
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">暂无匹配的订单记录</div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => (
                <div key={ord.id} className="mh-card p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mh-tabular font-bold text-sm text-[var(--mh-ink)]">#{ord.number}</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--mh-subtle)] text-[var(--mh-ink)]">
                        {orderStatusLabel(ord.status)}
                      </span>
                      <span className="text-xs text-[var(--mh-muted)]">{ord.eventName} · {ord.boothName || "现场顾客"}</span>
                    </div>
                    <div className="mh-tabular text-base font-bold text-[var(--mh-accent)]">
                      {ord.priceLabel || formatMoney(ord.currency, ord.totalMinor)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs text-[var(--mh-muted)]">
                    {ord.lines.map((ln, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-[8px] bg-[var(--mh-subtle)]">
                        {ln.goodName} × {ln.qty}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--mh-border)] text-xs text-[var(--mh-muted)]">
                    <span>
                      开单：{ord.openedByLogin || "-"} · 收款：{ord.payCodeName || "-"} ({ord.paidByLogin || "-"}) · {formatDateTime(ord.createdAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      {ord.status === "paid" && (
                        <button type="button" onClick={() => void handleOrderAction(ord.id, "fulfill")} className="mh-btn-primary px-3 min-h-[34px] text-xs cursor-pointer">
                          标记交付
                        </button>
                      )}
                      {(ord.status === "pending" || ord.status === "paid" || ord.status === "fulfilled") && (
                        <button type="button" onClick={() => void handleOrderAction(ord.id, "cancel")} className="mh-btn-secondary px-3 min-h-[34px] text-xs cursor-pointer">
                          取消订单
                        </button>
                      )}
                      {ord.status === "refund_required" && (
                        <button type="button" onClick={() => void handleOrderAction(ord.id, "refund")} className="mh-btn-dark px-3 min-h-[34px] text-xs cursor-pointer">
                          确认退款
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "reports" && (
        <div className="space-y-4">
          <div className="mh-card p-4 flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={reportDate}
              onChange={(e) => {
                setReportDate(e.target.value);
                void loadReportForDate(e.target.value);
              }}
              className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs"
            />
            <button type="button" disabled={reportLoading} onClick={() => void handleGenerateReport()} className="mh-btn-primary px-4 min-h-[40px] text-xs font-semibold cursor-pointer">
              {reportLoading ? "计算中..." : "生成 / 刷新当日日报"}
            </button>
            {report && (
              <a
                href={api.exportDailyReportCsvUrl(report.date, report.currency)}
                className="mh-btn-secondary px-4 min-h-[40px] text-xs font-medium inline-flex items-center"
              >
                下载 CSV 报表
              </a>
            )}
          </div>

          {report ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">净营业额</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-accent)]">{formatMoney(report.currency, report.revenueMinor)}</div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">已付款订单 / 售出件数</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">{report.paidOrders} 单 / {report.itemsSold} 件</div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">优惠立减</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-trust)]">{formatMoney(report.currency, report.discountMinor)}</div>
                </div>
                <div className="mh-card p-4">
                  <div className="text-xs text-[var(--mh-muted)]">客单均价 / 退款</div>
                  <div className="mh-tabular text-xl font-bold text-[var(--mh-ink)]">
                    {formatMoney(report.currency, report.averageMinor)} / {formatMoney(report.currency, report.refundMinor)}
                  </div>
                </div>
              </div>
              {report.payCodes.length > 0 && (
                <div className="mh-card p-5 space-y-2">
                  <h3 className="text-sm font-bold text-[var(--mh-ink)]">收款方式汇总</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    {report.payCodes.map((pc, i) => (
                      <div key={i} className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex justify-between">
                        <span>{pc.name}（{pc.orders} 单）</span>
                        <span className="mh-tabular font-bold">{formatMoney(pc.currency, pc.revenueMinor)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mh-card p-8 text-center text-sm text-[var(--mh-muted)]">
              该日期尚未生成日报，点击上方“生成 / 刷新当日日报”即可生成快照。
            </div>
          )}
        </div>
      )}

      {tab === "paycodes" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreatePayCode(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">添加收款方式</h2>
            <select value={payForm.kind} onChange={(e) => setPayForm({ ...payForm, kind: e.target.value as "cash" | "qr" })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs">
              <option value="cash">现金收款</option>
              <option value="qr">收款码图片</option>
            </select>
            <input required placeholder="方式名称（如 现金 / 微信收款码）" value={payForm.name} onChange={(e) => setPayForm({ ...payForm, name: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <select value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs">
              <option value="">通用币种</option>
              <option value="MYR">MYR</option>
              <option value="SGD">SGD</option>
              <option value="CNY">CNY</option>
            </select>
            {payForm.kind === "qr" && (
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPayFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
            )}
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={payForm.isDefault} onChange={(e) => setPayForm({ ...payForm, isDefault: e.target.checked })} />
              <span>设为收银台默认方式</span>
            </label>
            <button type="submit" disabled={submitting} className="mh-btn-primary w-full min-h-[40px] text-xs font-semibold cursor-pointer">
              添加收款方式
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {payCodes.map((pc) => (
              <div key={pc.id} className="mh-card p-4 flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[var(--mh-ink)]">{pc.name}</span>
                    {pc.isDefault && <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--mh-accent-tint)] text-[var(--mh-accent)]">默认</span>}
                  </div>
                  <div className="text-xs text-[var(--mh-muted)]">
                    {pc.kind === "cash" ? "现金" : "扫码"} · {pc.currency || "全币种"} · {pc.isEnabled ? "已启用" : "已停用"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void api.updatePayCode(pc.id, { name: pc.name, isEnabled: !pc.isEnabled, isDefault: pc.isDefault, currency: pc.currency }).then(loadAll)}
                  className="mh-btn-secondary px-3 min-h-[34px] text-xs cursor-pointer"
                >
                  {pc.isEnabled ? "停用" : "启用"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "sales" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <form onSubmit={(e) => void handleCreateSales(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">新建现场销售员账号</h2>
            <input required minLength={3} placeholder="登录账号" value={salesForm.loginName} onChange={(e) => setSalesForm({ ...salesForm, loginName: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <input required minLength={8} type="password" placeholder="初始密码（至少 8 位）" value={salesForm.password} onChange={(e) => setSalesForm({ ...salesForm, password: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <button type="submit" disabled={submitting} className="mh-btn-primary w-full min-h-[40px] text-xs font-semibold cursor-pointer">
              创建销售员账号
            </button>
          </form>
          <div className="lg:col-span-2 space-y-2.5">
            {sales.map((person) => (
              <div key={person.id} className="mh-card p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[var(--mh-ink)]">{person.loginName}</div>
                  <div className="text-xs text-[var(--mh-muted)]">{person.enabled ? "已启用（可登录 /counter 开单）" : "已停用"}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void api.toggleSalesAccount(person.id, !person.enabled).then(loadAll)}
                  className="mh-btn-secondary px-3.5 min-h-[36px] text-xs cursor-pointer"
                >
                  {person.enabled ? "停用账号" : "重新启用"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <form onSubmit={(e) => void handleSaveShop(e)} className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">店铺公开资料</h2>
            <input required value={shopForm.name} onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })} placeholder="店铺名称" className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-sm" />
            <textarea rows={3} value={shopForm.notice} onChange={(e) => setShopForm({ ...shopForm, notice: e.target.value })} placeholder="店铺公告" className="mh-focus w-full p-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input value={shopForm.contact} onChange={(e) => setShopForm({ ...shopForm, contact: e.target.value })} placeholder="联系方式" className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
              <input value={shopForm.boothNumber} onChange={(e) => setShopForm({ ...shopForm, boothNumber: e.target.value })} placeholder="默认摊位号" className="mh-focus h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs" />
            </div>
            <select value={shopForm.defaultCurrency} onChange={(e) => setShopForm({ ...shopForm, defaultCurrency: e.target.value })} className="mh-focus w-full h-10 px-3 rounded-[10px] border border-[var(--mh-border)] text-xs">
              <option value="MYR">默认币种 MYR (RM)</option>
              <option value="CNY">默认币种 CNY (¥)</option>
              <option value="SGD">默认币种 SGD (S$)</option>
            </select>
            <button type="submit" disabled={submitting} className="mh-btn-primary w-full min-h-[42px] text-xs font-semibold cursor-pointer">
              保存店铺资料
            </button>
          </form>

          <div className="mh-card p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--mh-ink)]">近期店铺操作留痕</h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {auditLogs.map((log, i) => (
                <div key={i} className="rounded-[10px] bg-[var(--mh-subtle)] p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-[var(--mh-ink)]">{log.action}</div>
                    <div className="text-[var(--mh-muted)]">{log.actorLogin} · {log.subjectLabel || log.subjectId}</div>
                  </div>
                  <span className="mh-tabular text-[var(--mh-muted)] shrink-0">{formatDateTime(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
