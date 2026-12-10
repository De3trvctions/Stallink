import type { ReactNode } from "react";
import { exportDailyReportCsvUrl } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { DailyReport } from "@/lib/types";

export type DailyReportState = { date: string } & (
  | { status: "loading" | "generating" | "missing" }
  | { status: "ready"; report: DailyReport }
  | { status: "error"; message: string }
);

interface DailyReportProps {
  date: string;
  today: string;
  timezone: string;
  state: DailyReportState | null;
  onDateChange: (date: string) => void;
  onGenerate: () => void;
}

type BreakdownRow = {
  id: string;
  label: string;
  summary: string;
  amount: string;
};

const reportActionClass = "mh-focus inline-flex min-h-10 items-center justify-center whitespace-nowrap px-4 text-sm font-medium";

function ReportBreakdown({ title, rows, empty }: { title: string; rows: BreakdownRow[]; empty: string }) {
  return (
    <section className="min-w-0 px-4 py-4 sm:px-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length > 0 ? (
        <ul className="mt-1 divide-y divide-[var(--mh-border)]" role="list">
          {rows.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 py-2.5 last:pb-0">
              <div className="min-w-0">
                <div className="text-sm font-medium [overflow-wrap:anywhere]">{row.label}</div>
                <div className="mt-0.5 text-xs text-[var(--mh-muted)]">{row.summary}</div>
              </div>
              <span className="mh-tabular shrink-0 whitespace-nowrap text-right text-sm font-semibold">
                {row.amount}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[var(--mh-muted)]">{empty}</p>
      )}
    </section>
  );
}

function ReportDetail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <dt className="text-[var(--mh-muted)]">{label}</dt>
      <dd className="mh-tabular whitespace-nowrap font-semibold">{children}</dd>
    </div>
  );
}

function ReportMetrics({ report }: { report: DailyReport }) {
  const money = (minor: number) => formatMoney(report.currency, minor);
  const metrics = [
    { label: "净营业额", value: money(report.revenueMinor) },
    { label: "已付款订单", value: report.paidOrders, unit: "单" },
    { label: "售出件数", value: report.itemsSold, unit: "件" },
    { label: "平均每单", value: report.paidOrders > 0 ? money(report.averageMinor) : "—" },
  ];

  return (
    <div className="border-t border-[var(--mh-border)]">
      <dl className="grid grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric, index) => (
          <div
            key={metric.label}
            className="min-w-0 border-[var(--mh-border)] px-4 py-3.5 even:border-l nth-[n+3]:border-t sm:px-5 lg:py-4 lg:nth-[n+2]:border-l lg:nth-[n+3]:border-t-0"
          >
            <dt className="text-xs font-medium text-[var(--mh-muted)]">
              {metric.label}{(report.currencies?.length ?? 0) > 1 && `（${report.currency}）`}
            </dt>
            <dd className={`mh-tabular mt-1 flex flex-wrap items-baseline gap-x-1.5 text-xl leading-tight [overflow-wrap:anywhere] ${index === 0 ? "font-bold" : "font-semibold"}`}>
              <span className="min-w-0">{metric.value}</span>
              {metric.unit && <span className="text-xs font-medium text-[var(--mh-muted)]">{metric.unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 rounded-b-[var(--mh-radius-card)] border-t border-[var(--mh-border)] bg-[var(--mh-bg)] px-4 py-3 text-xs sm:px-5">
        <ReportDetail label="总订单">{report.orders} 单</ReportDetail>
        <ReportDetail label="待付款">{report.pendingOrders} 单</ReportDetail>
        <ReportDetail label="待退款">{report.refundOrders} 单</ReportDetail>
        <ReportDetail label="优惠金额">{money(report.discountMinor)}</ReportDetail>
        <ReportDetail label="待退金额">{money(report.refundMinor)}</ReportDetail>
        {(report.cashTenderedOrders ?? 0) > 0 && (
          <ReportDetail label={`现金溢短（${report.cashTenderedOrders} 单）`}>
            {money(report.cashOverShortMinor)}
          </ReportDetail>
        )}
      </dl>
    </div>
  );
}

function ReportDetails({ report }: { report: DailyReport }) {
  if (!report.events?.length && !report.topGoods?.length && !report.payCodes?.length) {
    return <p className="mh-card px-4 py-5 text-sm text-[var(--mh-muted)] sm:px-5">当日暂无销售明细。</p>;
  }

  return (
    <div className="mh-card grid divide-y divide-[var(--mh-border)] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
      <ReportBreakdown
        title="活动场次"
        empty="当日无活动订单"
        rows={(report.events ?? []).map((event) => ({
          id: `${event.eventId}-${event.currency}`,
          label: event.name,
          summary: `${event.orders} 单${event.discountMinor > 0 ? `，优惠 ${formatMoney(event.currency, event.discountMinor)}` : ""}`,
          amount: formatMoney(event.currency, event.revenueMinor),
        }))}
      />
      <ReportBreakdown
        title="热销商品"
        empty="当天没有售出商品"
        rows={(report.topGoods ?? []).map((good, index) => ({
          id: `${good.currency}-${index}`,
          label: good.name,
          summary: `售出 ${good.quantity} 件`,
          amount: formatMoney(good.currency, good.revenueMinor),
        }))}
      />
      <ReportBreakdown
        title="收款方式"
        empty="当天没有收款记录"
        rows={(report.payCodes ?? []).map((code) => ({
          id: `${code.currency}-${code.name}`,
          label: code.name,
          summary: `${code.orders} 单`,
          amount: formatMoney(code.currency, code.revenueMinor),
        }))}
      />
    </div>
  );
}

function CurrencyDetails({ report }: { report: DailyReport }) {
  return (
    <details className="mh-card">
      <summary className="mh-focus cursor-pointer rounded-[var(--mh-radius-card)] px-4 py-3.5 text-sm font-semibold hover:bg-[var(--mh-bg)] sm:px-5">
        按币种查看账目
        <span className="ml-2 text-xs font-normal text-[var(--mh-muted)]">
          {report.currencies.map(({ currency }) => currency).join(" / ")}
        </span>
      </summary>
      <ul className="divide-y divide-[var(--mh-border)] border-t border-[var(--mh-border)]" role="list">
        {report.currencies.map((entry) => (
          <li key={entry.currency} className="grid gap-x-4 gap-y-2 px-4 py-3.5 sm:grid-cols-[3rem_1fr] sm:px-5">
            <h3 className="text-sm font-semibold">{entry.currency}</h3>
            <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm">
              <ReportDetail label="净营业额">{formatMoney(entry.currency, entry.revenueMinor)}</ReportDetail>
              <ReportDetail label="总订单">{entry.orders} 单</ReportDetail>
              <ReportDetail label="已付款">{entry.paidOrders} 单</ReportDetail>
              <ReportDetail label="优惠">{formatMoney(entry.currency, entry.discountMinor)}</ReportDetail>
              <ReportDetail label="待退款项">{formatMoney(entry.currency, entry.refundMinor)}</ReportDetail>
              {(entry.cashTenderedOrders ?? 0) > 0 && (
                <ReportDetail label={`现金溢短（${entry.cashTenderedOrders} 单）`}>
                  {formatMoney(entry.currency, entry.cashOverShortMinor)}
                </ReportDetail>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function MerchantDailyReport({ date, today, timezone, state, onDateChange, onGenerate }: DailyReportProps) {
  const report = state?.status === "ready" ? state.report : null;
  const currencies = report ? report.currencies?.map((entry) => entry.currency) ?? [] : [];
  const multipleCurrencies = currencies.length > 1;
  const generating = state?.status === "generating";
  const loading = Boolean(date && (!state || state.status === "loading"));
  const error = state?.status === "error" ? state.message : null;
  const statusMessage = generating
    ? "正在生成日报…"
    : loading
      ? "正在读取日报…"
      : date
        ? "当日尚未生成日报。"
        : "请选择日期。";

  return (
    <section aria-labelledby="merchant-daily-report-title" className="space-y-3">
      <div className="mh-card">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
          <div>
            <h2 id="merchant-daily-report-title" className="text-xl font-bold tracking-tight">销售日报</h2>
            {timezone && (
              <p className="mt-1 text-xs text-[var(--mh-muted)]">营业时区：{timezone}</p>
            )}
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="merchant-daily-report-date">选择日报日期</label>
            <input
              id="merchant-daily-report-date"
              type="date"
              max={today || undefined}
              value={date}
              onChange={(event) => onDateChange(event.target.value)}
              className="mh-focus h-10 min-w-0 max-w-full rounded-[var(--mh-radius-inner)] border border-[var(--mh-border-strong)] bg-[var(--mh-surface)] px-2.5 text-sm text-[var(--mh-ink)] sm:px-3"
            />
            <button
              type="button"
              disabled={!date || loading || generating}
              onClick={onGenerate}
              className={`mh-btn-dark ${reportActionClass} cursor-pointer disabled:cursor-default disabled:opacity-50 max-sm:grow`}
            >
              {generating ? "生成中…" : report ? "刷新日报" : "生成日报"}
            </button>
            {report && (currencies.length ? currencies : [report.currency]).map((currency) => (
              <a
                key={currency}
                href={exportDailyReportCsvUrl(date, currency)}
                className={`mh-btn-secondary ${reportActionClass} max-sm:grow`}
              >
                {multipleCurrencies ? `导出 ${currency}` : "导出 CSV"}
              </a>
            ))}
          </div>
        </div>
        {report ? <ReportMetrics report={report} /> : (
          <p
            role={error ? "alert" : "status"}
            className={`border-t border-[var(--mh-border)] px-4 py-5 text-sm sm:px-5 ${error ? "text-[var(--mh-danger)]" : "text-[var(--mh-muted)]"}`}
          >
            {error || statusMessage}
          </p>
        )}
      </div>
      {report && multipleCurrencies && <CurrencyDetails report={report} key={date} />}
      {report && <ReportDetails report={report} />}
    </section>
  );
}
