"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { SafeImage } from "@/components/safe-image";
import type { Booth, BundleOffer, Good } from "@/lib/api";
import { customerBoothLabel } from "@/lib/booth";
import { bundleTotal, formatMoney, lowestUnitRate } from "@/lib/pricing";

type SortKey = "relevance" | "price_asc" | "price_desc" | "newest";

type PickEntry = {
  id: string;
  key: string;
  kind: "good" | "bundle";
  name: string;
  shopName: string;
  shopSlug: string;
  eventName: string;
  currency: string;
  unitPriceMinor: number;
  maxQty: number;
  imageURL: string | null;
  detailHref: string;
  qty: number;
  lineTotalMinor: number;
  baseTotalMinor: number;
  tierNote: string | null;
};

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "relevance", label: "综合" },
  { key: "price_asc", label: "价格从低到高" },
  { key: "price_desc", label: "价格从高到低" },
  { key: "newest", label: "最新上架" },
];

const unavailableMessage = "暂时无法加载商品目录，请重试。";

function CrosshairIcon({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 2v20M2 12h20" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function usePersistentPicklist(storageKey: string) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const hydratedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          const clean: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "number" && Number.isInteger(v) && v > 0) clean[k] = v;
          }
          setCounts(clean);
        }
      } catch {
        // Ignore corrupt or unavailable localStorage.
      } finally {
        hydratedRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      const entries = Object.entries(counts).filter(([, value]) => value > 0);
      if (entries.length === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Ignore storage quota errors.
    }
  }, [counts, storageKey]);

  function adjustItemQty(key: string, delta: number, maxQty: number) {
    setCounts((prev) => {
      const current = prev[key] ?? 0;
      const clamped = Math.max(0, Math.min(maxQty, current + delta));
      const copy = { ...prev };
      if (clamped <= 0) delete copy[key];
      else copy[key] = clamped;
      return copy;
    });
  }

  function clear() {
    setCounts({});
  }

  return { counts, adjustItemQty, clear };
}

function computeTierSummary(unitPriceMinor: number, priceTiers: Good["priceTiers"], qty: number, currency: string) {
  const baseTotalMinor = unitPriceMinor * qty;
  const applicable = (priceTiers ?? []).filter((t) => t.quantity > 1 && t.totalPriceMinor > 0);
  const bundled = applicable.length > 0 ? bundleTotal(unitPriceMinor, applicable, qty) : null;
  const lineTotalMinor = bundled !== null && bundled < baseTotalMinor ? bundled : baseTotalMinor;
  const savedMinor = Math.max(0, baseTotalMinor - lineTotalMinor);
  return {
    baseTotalMinor,
    lineTotalMinor,
    tierNote: savedMinor > 0 ? `享档位优惠 · 省 ${formatMoney(currency, savedMinor)}` : null,
  };
}

function PicklistPanel({
  title,
  subtitle,
  entries,
  currency,
  openMobile,
  onCloseMobile,
  onAdjust,
  onClear,
  onOpenPass,
}: {
  title: string;
  subtitle: string;
  entries: PickEntry[];
  currency: string;
  openMobile: boolean;
  onCloseMobile: () => void;
  onAdjust: (entry: PickEntry, delta: number) => void;
  onClear: () => void;
  onOpenPass: () => void;
}) {
  const totalCount = entries.reduce((sum, item) => sum + item.qty, 0);
  const multiCurrency = new Set(entries.map((item) => item.currency)).size > 1;
  const totalsByCurrency = useMemo(() => {
    const map = new Map<string, { base: number; net: number }>();
    for (const item of entries) {
      const cur = map.get(item.currency) ?? { base: 0, net: 0 };
      cur.base += item.baseTotalMinor;
      cur.net += item.lineTotalMinor;
      map.set(item.currency, cur);
    }
    return [...map.entries()];
  }, [entries]);

  const primaryTotals = totalsByCurrency[0] ?? [currency, { base: 0, net: 0 }];
  const savedPrimary = Math.max(0, primaryTotals[1].base - primaryTotals[1].net);

  return (
    <aside
      id="riso-picklist"
      className="riso-picklist"
      aria-label={title}
      data-open={openMobile}
    >
      <div className="riso-picklist__head">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="riso-picklist__head-right">
          <span className="riso-mono riso-count-pill">{totalCount} 件</span>
          {entries.length > 0 ? (
            <button type="button" className="riso-text-btn" onClick={onClear}>清空</button>
          ) : null}
          <button type="button" className="riso-picklist__close" onClick={onCloseMobile}>收起</button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="riso-picklist__empty">
          <p>点击右侧或下方图录中的「＋ 选物」，即可先算好档位优惠，到摊位直接照单购买。</p>
        </div>
      ) : (
        <ul className="riso-picklist__items">
          {entries.map((entry) => (
            <li className="riso-picklist__item" key={entry.key}>
              <div className="riso-picklist__thumb">
                {entry.imageURL ? (
                  <SafeImage
                    src={entry.imageURL}
                    alt={entry.name}
                    width={52}
                    height={52}
                    unoptimized
                    fallback={<span className="riso-thumb-empty">图</span>}
                  />
                ) : (
                  <span className="riso-thumb-empty">图</span>
                )}
              </div>
              <div className="riso-picklist__copy">
                <Link href={entry.detailHref} className="riso-picklist__name">{entry.name}</Link>
                <span className="riso-picklist__meta">
                  {entry.shopName || entry.eventName} · {formatMoney(entry.currency, entry.unitPriceMinor)}
                </span>
                {entry.tierNote ? <span className="riso-picklist__saving">{entry.tierNote}</span> : null}
              </div>
              <div className="riso-picklist__ctrl">
                <div className="riso-stepper" role="group" aria-label={`${entry.name} 数量`}>
                  <button type="button" aria-label={`减少 ${entry.name}`} onClick={() => onAdjust(entry, -1)}>−</button>
                  <span className="riso-mono" aria-live="polite">{entry.qty}</span>
                  <button
                    type="button"
                    aria-label={`增加 ${entry.name}`}
                    disabled={entry.qty >= entry.maxQty}
                    onClick={() => onAdjust(entry, 1)}
                  >＋</button>
                </div>
                <strong className="riso-mono riso-picklist__amount">{formatMoney(entry.currency, entry.lineTotalMinor)}</strong>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="riso-picklist__foot">
        {!multiCurrency && savedPrimary > 0 ? (
          <div className="riso-picklist__row riso-picklist__row--save">
            <span>数量档位优惠</span>
            <strong className="riso-mono">− {formatMoney(primaryTotals[0], savedPrimary)}</strong>
          </div>
        ) : null}
        {multiCurrency ? (
          totalsByCurrency.map(([cur, val]) => (
            <div className="riso-picklist__row riso-picklist__row--total" key={cur}>
              <span>预估合计（{cur}）</span>
              <strong className="riso-mono">{formatMoney(cur, val.net)}</strong>
            </div>
          ))
        ) : (
          <div className="riso-picklist__row riso-picklist__row--total">
            <span>预估合计（{primaryTotals[0]}）</span>
            <strong className="riso-mono">{formatMoney(primaryTotals[0], primaryTotals[1].net)}</strong>
          </div>
        )}
        <button
          type="button"
          className="riso-btn riso-btn--primary riso-btn--block"
          disabled={entries.length === 0}
          onClick={onOpenPass}
        >
          生成现场取货清单
        </button>
      </div>
    </aside>
  );
}

function PickPassDialog({
  dialogRef,
  title,
  boothMeta,
  entries,
  onClose,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  title: string;
  boothMeta: string;
  entries: PickEntry[];
  onClose: () => void;
}) {
  const totalsByCurrency = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of entries) {
      map.set(item.currency, (map.get(item.currency) ?? 0) + item.lineTotalMinor);
    }
    return [...map.entries()];
  }, [entries]);

  return (
    <dialog ref={dialogRef} className="riso-dialog" aria-labelledby="riso-pass-title" onClose={onClose}>
      <div className="riso-dialog__panel">
        <header className="riso-dialog__head">
          <div>
            <h2 id="riso-pass-title">{title}</h2>
            <p>{boothMeta}</p>
          </div>
          <button type="button" className="riso-dialog__close" aria-label="关闭取货清单" onClick={() => dialogRef.current?.close()}>×</button>
        </header>
        <ul className="riso-pass-list">
          {entries.map((entry) => (
            <li key={entry.key}>
              <div>
                <strong>{entry.name}</strong>
                <span>{entry.shopName ? `${entry.shopName} · ` : ""}{entry.eventName}</span>
              </div>
              <div className="riso-pass-list__right">
                <span className="riso-mono">× {entry.qty}</span>
                <strong className="riso-mono">{formatMoney(entry.currency, entry.lineTotalMinor)}</strong>
              </div>
            </li>
          ))}
        </ul>
        <div className="riso-dialog__totals">
          {totalsByCurrency.map(([cur, net]) => (
            <div className="riso-picklist__row riso-picklist__row--total" key={cur}>
              <span>现场参考合计（{cur}）</span>
              <strong className="riso-mono">{formatMoney(cur, net)}</strong>
            </div>
          ))}
          <p className="riso-dialog__hint">请向现场摊主出示本页清单，由摊主现场点货收款（最终成交以现场库存为准）。</p>
        </div>
        <div className="riso-dialog__actions">
          <button type="button" className="riso-btn riso-btn--primary riso-btn--block" onClick={() => dialogRef.current?.close()}>
            继续逛摊
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function RisoCatalogHome({
  initialGoods,
  initialUnavailable,
}: {
  initialGoods: Good[];
  initialUnavailable: boolean;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [goods, setGoods] = useState<Good[]>(initialGoods);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialUnavailable ? unavailableMessage : "");
  const [request, setRequest] = useState(0);
  const [heroIndex, setHeroIndex] = useState(0);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [passOpen, setPassOpen] = useState(false);
  const passDialogRef = useRef<HTMLDialogElement>(null);

  const { counts, adjustItemQty, clear } = usePersistentPicklist("stallink.riso.picklist.home");

  // Keep a lookup cache of items ever seen in catalog/initialGoods so search filtering never drops items in picklist.
  const catalogById = useMemo(() => {
    const map = new Map<string, Good>();
    for (const item of initialGoods) map.set(item.listingId, item);
    for (const item of goods) map.set(item.listingId, item);
    return map;
  }, [initialGoods, goods]);

  useEffect(() => {
    const dialog = passDialogRef.current;
    if (!dialog) return;
    if (passOpen && !dialog.open) dialog.showModal();
    if (!passOpen && dialog.open) dialog.close();
  }, [passOpen]);

  useEffect(() => {
    if (request === 0) return;
    const controller = new AbortController();
    const debounce = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        if (sort !== "relevance") params.set("sort", sort);
        const qs = params.toString();
        const res = await fetch(`/api/public/catalog${qs ? `?${qs}` : ""}`, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error("catalog request failed");
        const data: { goods?: Good[] } = await res.json();
        if (!Array.isArray(data.goods)) throw new Error("catalog response has no goods");
        if (!controller.signal.aborted) setGoods(data.goods);
      } catch {
        if (!controller.signal.aborted) setError(unavailableMessage);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(debounce);
      controller.abort();
    };
  }, [query, sort, request]);

  function refresh() {
    setError("");
    setLoading(true);
    setRequest((prev) => prev + 1);
  }

  function changeQuery(next: string) {
    if (next === query) return;
    setQuery(next);
    refresh();
  }

  const heroPool = useMemo(() => {
    const source = initialGoods.length > 0 ? initialGoods : goods;
    const inStock = source.filter((g) => !(g.soldOut ?? g.remaining <= 0));
    return (inStock.length > 0 ? inStock : source).slice(0, 4);
  }, [initialGoods, goods]);

  const featured = heroPool[heroIndex % Math.max(1, heroPool.length)] ?? null;
  const visible = useMemo(
    () => (inStockOnly ? goods.filter((g) => !(g.soldOut ?? g.remaining <= 0)) : goods),
    [goods, inStockOnly],
  );

  const pickEntries = useMemo<PickEntry[]>(() => {
    const out: PickEntry[] = [];
    for (const [id, rawQty] of Object.entries(counts)) {
      const g = catalogById.get(id);
      if (!g || g.remaining <= 0) continue;
      const qty = Math.min(rawQty, g.remaining);
      if (qty <= 0) continue;
      const pricing = computeTierSummary(g.unitPriceMinor, g.priceTiers ?? [], qty, g.currency);
      out.push({
        id: g.listingId,
        key: `good:${g.listingId}`,
        kind: "good",
        name: g.name,
        shopName: g.shopName ?? "",
        shopSlug: g.shopSlug ?? "",
        eventName: g.eventName,
        currency: g.currency,
        unitPriceMinor: g.unitPriceMinor,
        maxQty: g.remaining,
        imageURL: g.imageURL,
        detailHref: g.shopSlug ? `/c/${g.shopSlug}/listings/${g.listingId}` : "#",
        qty,
        ...pricing,
      });
    }
    return out;
  }, [catalogById, counts]);

  const totalSelected = pickEntries.reduce((sum, item) => sum + item.qty, 0);
  const primaryCurrency = pickEntries[0]?.currency ?? featured?.currency ?? "MYR";
  const primaryTotal = pickEntries
    .filter((e) => e.currency === primaryCurrency)
    .reduce((sum, item) => sum + item.lineTotalMinor, 0);

  return (
    <main className="riso-page riso-storefront">
      <section className="riso-hero" aria-label="本场首推图录">
        <div className="riso-hero__lead">
          <div className="riso-hero__header">
            <div className="riso-hero__title-wrap">
              <h1>全站摊位校色图录</h1>
              <p className="riso-hero__sub">
                浏览现场所有在展摊位与限量物料，提前勾选现场选物单，到摊位直接对照拿货。
              </p>
            </div>
            <a className="riso-anchor-link" href="#riso-catalog">
              全部在售 ({visible.length}) ↓
            </a>
          </div>

          {featured ? (
            <article className="riso-proof-stage">
              <figure className="riso-proof-stage__media">
                {featured.imageURL ? (
                  <SafeImage
                    src={featured.imageURL}
                    alt={featured.name}
                    fill
                    sizes="(max-width: 900px) 100vw, 48vw"
                    unoptimized
                    priority
                    fallback={
                      <div className="riso-proof-fallback">
                        <span>{featured.shopName || "STALLINK"}</span>
                        <strong>{featured.name}</strong>
                      </div>
                    }
                  />
                ) : (
                  <div className="riso-proof-fallback">
                    <span>{featured.shopName || "STALLINK"}</span>
                    <strong>{featured.name}</strong>
                  </div>
                )}
                <span className={`riso-stamp ${featured.remaining <= 0 ? "riso-stamp--off" : ""}`}>
                  {featured.remaining <= 0 ? "售罄" : `余 ${featured.remaining} 件`}
                </span>
                {featured.priceTiers?.find((t) => t.quantity <= featured.remaining) ? (
                  <span className="riso-sticker">
                    {featured.priceTiers[0].quantity}件组 {formatMoney(featured.currency, featured.priceTiers[0].totalPriceMinor)}
                  </span>
                ) : null}
              </figure>
              <div className="riso-proof-stage__body">
                <div className="riso-proof-stage__meta">
                  {featured.shopSlug ? (
                    <Link href={`/c/${featured.shopSlug}`} className="riso-booth-chip">
                      <CrosshairIcon size={14} />
                      <span>{featured.shopName || featured.shopSlug}</span>
                    </Link>
                  ) : null}
                  <span>{featured.eventName}</span>
                </div>
                <h2>
                  <Link href={featured.shopSlug ? `/c/${featured.shopSlug}/listings/${featured.listingId}` : "#"}>
                    {featured.name}
                  </Link>
                </h2>
                {featured.description ? <p className="riso-proof-stage__desc">{featured.description}</p> : null}
                <div className="riso-proof-stage__foot">
                  <div className="riso-proof-stage__price">
                    <strong className="riso-mono">{featured.priceLabel}</strong>
                    {featured.priceTiers?.length > 0 ? (
                      <span className="riso-mono">
                        低至 {formatMoney(featured.currency, Math.round(lowestUnitRate(featured.unitPriceMinor, featured.priceTiers)))}/件
                      </span>
                    ) : null}
                  </div>
                  <div className="riso-proof-stage__actions">
                    <Link
                      href={featured.shopSlug ? `/c/${featured.shopSlug}/listings/${featured.listingId}` : "#"}
                      className="riso-btn riso-btn--outline"
                    >
                      看详情
                    </Link>
                    <button
                      type="button"
                      className="riso-btn riso-btn--primary"
                      disabled={featured.remaining <= 0}
                      onClick={() => adjustItemQty(featured.listingId, 1, featured.remaining)}
                    >
                      {featured.remaining <= 0
                        ? "已售罄"
                        : (counts[featured.listingId] ?? 0) > 0
                          ? `已选 ${counts[featured.listingId]} · ＋1`
                          : "＋ 加入选物单"}
                    </button>
                  </div>
                </div>

                {heroPool.length > 1 ? (
                  <div className="riso-proof-thumbs" role="group" aria-label="切换推荐印样">
                    {heroPool.map((item, idx) => (
                      <button
                        key={item.listingId}
                        type="button"
                        className={`riso-proof-thumb${idx === heroIndex % heroPool.length ? " is-active" : ""}`}
                        onClick={() => setHeroIndex(idx)}
                      >
                        <span className="riso-mono">0{idx + 1}</span>
                        <span>{item.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ) : (
            <div className="riso-empty">
              <p>{error || "当前展场暂未上架商品。"}</p>
            </div>
          )}
        </div>

        <PicklistPanel
          title="现场选物清单"
          subtitle="浏览时先勾好件数与摊位，到现场一并对照购买"
          entries={pickEntries}
          currency={primaryCurrency}
          openMobile={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
          onAdjust={(entry, delta) => adjustItemQty(entry.id, delta, entry.maxQty)}
          onClear={clear}
          onOpenPass={() => setPassOpen(true)}
        />
      </section>

      <section className="riso-catalog" id="riso-catalog" aria-label="全部印样目录">
        <div className="riso-catalog__head">
          <h2>全站摊位图录</h2>
          <div className="riso-catalog__controls">
            <label className="riso-search">
              <SearchIcon />
              <span className="sr-only">搜索商品或摊位</span>
              <input
                type="search"
                value={query}
                onChange={(e) => changeQuery(e.target.value)}
                placeholder="搜商品、摊位或活动…"
              />
              {query ? (
                <button type="button" className="riso-search__clear" aria-label="清空搜索" onClick={() => changeQuery("")}>
                  ×
                </button>
              ) : null}
            </label>
            <div className="riso-sort-group" role="group" aria-label="排序方式">
              {sortOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={sort === option.key}
                  className={sort === option.key ? "is-active" : undefined}
                  onClick={() => {
                    if (sort !== option.key) {
                      setSort(option.key);
                      refresh();
                    }
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="riso-stock-check">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
              />
              <span>仅看有货</span>
            </label>
            <span className="riso-mono riso-catalog__count" role="status">
              {loading ? "正在读取…" : `${visible.length} 件`}
            </span>
          </div>
        </div>

        {error ? (
          <div className="riso-error-box" role="alert">
            <p>{error}</p>
            <button type="button" className="riso-btn riso-btn--outline" onClick={refresh}>
              重新加载商品
            </button>
          </div>
        ) : visible.length === 0 && !loading ? (
          <div className="riso-empty">
            <p>
              {inStockOnly
                ? "当前筛选没有有货商品，可取消「仅看有货」查看其他作品。"
                : query
                  ? `没有找到与「${query}」相关的商品。`
                  : "当前还没有上架商品。"}
            </p>
          </div>
        ) : (
          <ul className="riso-specimen-grid">
            {visible.map((good) => {
              const soldOut = good.soldOut ?? good.remaining <= 0;
              const picked = counts[good.listingId] ?? 0;
              const offers = (good.priceTiers ?? []).filter((t) => t.quantity <= good.remaining);
              const detailHref = good.shopSlug ? `/c/${good.shopSlug}/listings/${good.listingId}` : "#";
              return (
                <li key={good.listingId} className={`riso-card${picked > 0 ? " is-picked" : ""}${soldOut ? " is-soldout" : ""}`}>
                  <Link href={detailHref} className="riso-card__media">
                    {good.imageURL ? (
                      <SafeImage
                        src={good.imageURL}
                        alt={good.name}
                        fill
                        sizes="(max-width: 767px) 50vw, 25vw"
                        unoptimized
                        fallback={<div className="riso-card__placeholder"><span>{good.name}</span></div>}
                      />
                    ) : (
                      <div className="riso-card__placeholder"><span>{good.name}</span></div>
                    )}
                    <span className={`riso-stamp ${soldOut ? "riso-stamp--off" : ""}`}>
                      {soldOut ? "售罄" : `余 ${good.remaining}`}
                    </span>
                    {offers[0] ? (
                      <span className="riso-sticker">
                        {offers[0].quantity}件 {formatMoney(good.currency, offers[0].totalPriceMinor)}
                      </span>
                    ) : null}
                  </Link>
                  <div className="riso-card__body">
                    <div className="riso-card__meta">
                      {good.shopSlug ? (
                        <Link href={`/c/${good.shopSlug}`}>{good.shopName || good.shopSlug}</Link>
                      ) : (
                        <span>{good.shopName}</span>
                      )}
                      <span>{good.eventName}</span>
                    </div>
                    <h3>
                      <Link href={detailHref}>{good.name}</Link>
                    </h3>
                    <div className="riso-card__foot">
                      <strong className="riso-mono">{good.priceLabel}</strong>
                      {soldOut ? (
                        <span className="riso-card__off-label">缺货</span>
                      ) : picked > 0 ? (
                        <div className="riso-stepper">
                          <button type="button" aria-label={`减少 ${good.name}`} onClick={() => adjustItemQty(good.listingId, -1, good.remaining)}>−</button>
                          <span className="riso-mono">{picked}</span>
                          <button type="button" aria-label={`增加 ${good.name}`} disabled={picked >= good.remaining} onClick={() => adjustItemQty(good.listingId, 1, good.remaining)}>＋</button>
                        </div>
                      ) : (
                        <button type="button" className="riso-pick-btn" onClick={() => adjustItemQty(good.listingId, 1, good.remaining)}>
                          ＋ 选物
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="riso-mobile-dock">
        <button
          type="button"
          className="riso-mobile-dock__summary"
          aria-controls="riso-picklist"
          aria-expanded={mobileDrawerOpen}
          onClick={() => setMobileDrawerOpen(true)}
        >
          <span>选物单 · {totalSelected} 件</span>
          <strong className="riso-mono">{formatMoney(primaryCurrency, primaryTotal)}</strong>
        </button>
        <button
          type="button"
          className="riso-btn riso-btn--primary"
          disabled={pickEntries.length === 0}
          onClick={() => setPassOpen(true)}
        >
          取货单
        </button>
      </div>

      <PickPassDialog
        dialogRef={passDialogRef}
        title="现场选物对照清单"
        boothMeta="已按摊位整理，可到现场各摊位出示拿货"
        entries={pickEntries}
        onClose={() => setPassOpen(false)}
      />
    </main>
  );
}

export function RisoBoothStorefront({ booth }: { booth: Booth }) {
  const featuredEventId = booth.featuredEventId ?? "";
  const allEvents = useMemo(
    () => [...(booth.events.live ?? []), ...(booth.events.scheduled ?? []), ...(booth.events.ended ?? [])],
    [booth.events.ended, booth.events.live, booth.events.scheduled],
  );
  const activeEvent =
    allEvents.find((event) => event.id === featuredEventId) ??
    booth.events.live?.[0] ??
    booth.events.scheduled?.[0] ??
    allEvents[0];
  const isLive = Boolean(booth.events.live?.length);

  const [selectedEventId, setSelectedEventId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [passOpen, setPassOpen] = useState(false);
  const passDialogRef = useRef<HTMLDialogElement>(null);

  const { counts, adjustItemQty, clear } = usePersistentPicklist(`stallink.riso.picklist.${booth.slug}`);

  useEffect(() => {
    const dialog = passDialogRef.current;
    if (!dialog) return;
    if (passOpen && !dialog.open) dialog.showModal();
    if (!passOpen && dialog.open) dialog.close();
  }, [passOpen]);

  const heroPool = useMemo(() => {
    const preferred = featuredEventId
      ? booth.goods.filter((g) => g.eventId === featuredEventId && g.remaining > 0)
      : [];
    const pool = preferred.length > 0 ? preferred : booth.goods.filter((g) => g.remaining > 0);
    return (pool.length > 0 ? pool : booth.goods).slice(0, 4);
  }, [booth.goods, featuredEventId]);

  const featured = heroPool[heroIndex % Math.max(1, heroPool.length)] ?? null;

  const eventTabs = useMemo(() => {
    const seen = new Set<string>();
    const tabs: { id: string; name: string }[] = [];
    for (const g of booth.goods) {
      if (!seen.has(g.eventId)) {
        seen.add(g.eventId);
        tabs.push({ id: g.eventId, name: g.eventName });
      }
    }
    return tabs;
  }, [booth.goods]);

  const visibleGoods = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return booth.goods.filter((g) => {
      if (selectedEventId !== "all" && g.eventId !== selectedEventId) return false;
      if (inStockOnly && (g.soldOut ?? g.remaining <= 0)) return false;
      if (q && !g.name.toLocaleLowerCase().includes(q) && !g.eventName.toLocaleLowerCase().includes(q)) return false;
      return true;
    });
  }, [booth.goods, inStockOnly, query, selectedEventId]);

  const pickEntries = useMemo<PickEntry[]>(() => {
    const out: PickEntry[] = [];
    for (const g of booth.goods) {
      const key = `good:${g.listingId}`;
      const raw = counts[key] ?? 0;
      if (raw <= 0 || g.remaining <= 0) continue;
      const qty = Math.min(raw, g.remaining);
      const pricing = computeTierSummary(g.unitPriceMinor, g.priceTiers ?? [], qty, g.currency);
      out.push({
        id: g.listingId,
        key,
        kind: "good",
        name: g.name,
        shopName: booth.name,
        shopSlug: booth.slug,
        eventName: g.eventName,
        currency: g.currency,
        unitPriceMinor: g.unitPriceMinor,
        maxQty: g.remaining,
        imageURL: g.imageURL,
        detailHref: `/c/${booth.slug}/listings/${g.listingId}`,
        qty,
        ...pricing,
      });
    }
    for (const b of booth.bundles) {
      const key = `bundle:${b.bundleListingId}`;
      const raw = counts[key] ?? 0;
      if (raw <= 0 || b.remaining <= 0) continue;
      const qty = Math.min(raw, b.remaining);
      const pricing = computeTierSummary(b.unitPriceMinor, b.priceTiers ?? [], qty, b.currency);
      out.push({
        id: b.bundleListingId,
        key,
        kind: "bundle",
        name: `${b.name}（套餐）`,
        shopName: booth.name,
        shopSlug: booth.slug,
        eventName: b.eventName,
        currency: b.currency,
        unitPriceMinor: b.unitPriceMinor,
        maxQty: b.remaining,
        imageURL: b.imageURL ?? b.components.find((c) => c.images?.length)?.images[0]?.url ?? null,
        detailHref: `/c/${booth.slug}/bundles/${b.bundleListingId}`,
        qty,
        ...pricing,
      });
    }
    return out;
  }, [booth.bundles, booth.goods, booth.name, booth.slug, counts]);

  const totalSelected = pickEntries.reduce((sum, item) => sum + item.qty, 0);
  const primaryCurrency = pickEntries[0]?.currency ?? activeEvent?.currency ?? booth.goods[0]?.currency ?? "MYR";
  const primaryTotal = pickEntries
    .filter((e) => e.currency === primaryCurrency)
    .reduce((sum, item) => sum + item.lineTotalMinor, 0);

  return (
    <main className="riso-page riso-storefront">
      <section className="riso-hero" aria-label="摊位主力印样与选物">
        <div className="riso-hero__lead">
          <div className="riso-booth-banner">
            <div className="riso-booth-banner__top">
              <span className={`riso-live-badge${isLive ? " is-live" : ""}`}>
                <i aria-hidden="true" />
                {isLive ? "正在出摊 · 今日现场在售" : "创作者独立摊位"}
              </span>
              {activeEvent ? (
                <Link href={`/c/${booth.slug}/events/${activeEvent.id}`} className="riso-booth-coord">
                  摊位 {customerBoothLabel(activeEvent)} · {activeEvent.name} ↗
                </Link>
              ) : null}
            </div>
            <h1>{booth.name}</h1>
            <p className="riso-hero__sub">
              {booth.notice || "原创周边、活动现场信息与库存，一目了然。"}
            </p>
            {activeEvent ? (
              <div className="riso-booth-facts">
                <span>{[activeEvent.city, activeEvent.venue].filter(Boolean).join(" / ") || "现场展馆待公布"}</span>
                <span className="riso-mono">{activeEvent.startsOn} – {activeEvent.endsOn}</span>
                <span className="riso-mono">{booth.goods.length} 款单品{booth.bundles.length ? ` · ${booth.bundles.length} 套组合` : ""}</span>
              </div>
            ) : null}
          </div>

          {featured ? (
            <article className="riso-proof-stage">
              <figure className="riso-proof-stage__media">
                {featured.imageURL ? (
                  <SafeImage
                    src={featured.imageURL}
                    alt={featured.name}
                    fill
                    sizes="(max-width: 900px) 100vw, 48vw"
                    unoptimized
                    priority
                    fallback={
                      <div className="riso-proof-fallback">
                        <span>{booth.name}</span>
                        <strong>{featured.name}</strong>
                      </div>
                    }
                  />
                ) : (
                  <div className="riso-proof-fallback">
                    <span>{booth.name}</span>
                    <strong>{featured.name}</strong>
                  </div>
                )}
                <span className={`riso-stamp ${featured.remaining <= 0 ? "riso-stamp--off" : ""}`}>
                  {featured.remaining <= 0 ? "售罄" : `余 ${featured.remaining} 件`}
                </span>
                {featured.priceTiers?.find((t) => t.quantity <= featured.remaining) ? (
                  <span className="riso-sticker">
                    {featured.priceTiers[0].quantity}件组 {formatMoney(featured.currency, featured.priceTiers[0].totalPriceMinor)}
                  </span>
                ) : null}
              </figure>
              <div className="riso-proof-stage__body">
                <div className="riso-proof-stage__meta">
                  <span>{featured.eventName}</span>
                </div>
                <h2>
                  <Link href={`/c/${booth.slug}/listings/${featured.listingId}`}>{featured.name}</Link>
                </h2>
                {featured.description ? <p className="riso-proof-stage__desc">{featured.description}</p> : null}
                <div className="riso-proof-stage__foot">
                  <div className="riso-proof-stage__price">
                    <strong className="riso-mono">{featured.priceLabel}</strong>
                    {featured.priceTiers?.length > 0 ? (
                      <span className="riso-mono">
                        低至 {formatMoney(featured.currency, Math.round(lowestUnitRate(featured.unitPriceMinor, featured.priceTiers)))}/件
                      </span>
                    ) : null}
                  </div>
                  <div className="riso-proof-stage__actions">
                    <Link href={`/c/${booth.slug}/listings/${featured.listingId}`} className="riso-btn riso-btn--outline">
                      看详情
                    </Link>
                    <button
                      type="button"
                      className="riso-btn riso-btn--primary"
                      disabled={featured.remaining <= 0}
                      onClick={() => adjustItemQty(`good:${featured.listingId}`, 1, featured.remaining)}
                    >
                      {featured.remaining <= 0
                        ? "已售罄"
                        : (counts[`good:${featured.listingId}`] ?? 0) > 0
                          ? `已选 ${counts[`good:${featured.listingId}`]} · ＋1`
                          : "＋ 加入选物单"}
                    </button>
                  </div>
                </div>
                {heroPool.length > 1 ? (
                  <div className="riso-proof-thumbs" role="group" aria-label="切换摊位主推商品">
                    {heroPool.map((item, idx) => (
                      <button
                        key={item.listingId}
                        type="button"
                        className={`riso-proof-thumb${idx === heroIndex % heroPool.length ? " is-active" : ""}`}
                        onClick={() => setHeroIndex(idx)}
                      >
                        <span className="riso-mono">0{idx + 1}</span>
                        <span>{item.name}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ) : null}
        </div>

        <PicklistPanel
          title="摊位选物单"
          subtitle={`${booth.name} · 自动按件数试算优惠`}
          entries={pickEntries}
          currency={primaryCurrency}
          openMobile={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
          onAdjust={(entry, delta) => adjustItemQty(entry.key, delta, entry.maxQty)}
          onClear={clear}
          onOpenPass={() => setPassOpen(true)}
        />
      </section>

      <section className="riso-catalog" id="goods" aria-label="摊位在售商品">
        <div className="riso-catalog__head">
          <h2>本摊全部在售</h2>
          <div className="riso-catalog__controls">
            {eventTabs.length > 1 ? (
              <div className="riso-sort-group" role="group" aria-label="按场次筛选">
                <button
                  type="button"
                  aria-pressed={selectedEventId === "all"}
                  className={selectedEventId === "all" ? "is-active" : undefined}
                  onClick={() => setSelectedEventId("all")}
                >
                  全部场次
                </button>
                {eventTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={selectedEventId === tab.id}
                    className={selectedEventId === tab.id ? "is-active" : undefined}
                    onClick={() => setSelectedEventId(tab.id)}
                  >
                    {tab.name}
                  </button>
                ))}
              </div>
            ) : null}
            <label className="riso-search">
              <SearchIcon />
              <span className="sr-only">在本摊搜索商品</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜本摊商品…"
              />
            </label>
            <label className="riso-stock-check">
              <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
              <span>仅看有货</span>
            </label>
            <span className="riso-mono riso-catalog__count">{visibleGoods.length} 件</span>
          </div>
        </div>

        {visibleGoods.length === 0 ? (
          <div className="riso-empty">
            <p>{query || inStockOnly ? "没有符合筛选条件的商品。" : "摊位暂未上架单件商品。"}</p>
          </div>
        ) : (
          <ul className="riso-specimen-grid">
            {visibleGoods.map((good) => {
              const soldOut = good.soldOut ?? good.remaining <= 0;
              const picked = counts[`good:${good.listingId}`] ?? 0;
              const offers = (good.priceTiers ?? []).filter((t) => t.quantity <= good.remaining);
              return (
                <li key={good.listingId} className={`riso-card${picked > 0 ? " is-picked" : ""}${soldOut ? " is-soldout" : ""}`}>
                  <Link href={`/c/${booth.slug}/listings/${good.listingId}`} className="riso-card__media">
                    {good.imageURL ? (
                      <SafeImage
                        src={good.imageURL}
                        alt={good.name}
                        fill
                        sizes="(max-width: 767px) 50vw, 25vw"
                        unoptimized
                        fallback={<div className="riso-card__placeholder"><span>{good.name}</span></div>}
                      />
                    ) : (
                      <div className="riso-card__placeholder"><span>{good.name}</span></div>
                    )}
                    <span className={`riso-stamp ${soldOut ? "riso-stamp--off" : ""}`}>
                      {soldOut ? "售罄" : `余 ${good.remaining}`}
                    </span>
                    {offers[0] ? (
                      <span className="riso-sticker">
                        {offers[0].quantity}件 {formatMoney(good.currency, offers[0].totalPriceMinor)}
                      </span>
                    ) : null}
                  </Link>
                  <div className="riso-card__body">
                    <div className="riso-card__meta"><span>{good.eventName}</span></div>
                    <h3><Link href={`/c/${booth.slug}/listings/${good.listingId}`}>{good.name}</Link></h3>
                    <div className="riso-card__foot">
                      <strong className="riso-mono">{good.priceLabel}</strong>
                      {soldOut ? (
                        <span className="riso-card__off-label">缺货</span>
                      ) : picked > 0 ? (
                        <div className="riso-stepper">
                          <button type="button" aria-label={`减少 ${good.name}`} onClick={() => adjustItemQty(`good:${good.listingId}`, -1, good.remaining)}>−</button>
                          <span className="riso-mono">{picked}</span>
                          <button type="button" aria-label={`增加 ${good.name}`} disabled={picked >= good.remaining} onClick={() => adjustItemQty(`good:${good.listingId}`, 1, good.remaining)}>＋</button>
                        </div>
                      ) : (
                        <button type="button" className="riso-pick-btn" onClick={() => adjustItemQty(`good:${good.listingId}`, 1, good.remaining)}>
                          ＋ 选物
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {booth.bundles.length > 0 ? (
        <section className="riso-catalog" id="bundles" aria-label="摊位套餐推荐">
          <div className="riso-catalog__head">
            <h2>固定套餐搭配</h2>
            <span className="riso-mono riso-catalog__count">{booth.bundles.length} 套</span>
          </div>
          <ul className="riso-bundle-grid">
            {booth.bundles.map((bundle: BundleOffer) => {
              const singleMinor = bundle.components.reduce((sum, c) => sum + c.unitPriceMinor * c.quantity, 0);
              const saveMinor = Math.max(0, singleMinor - bundle.unitPriceMinor);
              const picked = counts[`bundle:${bundle.bundleListingId}`] ?? 0;
              const coverImg = bundle.imageURL ?? bundle.components.find((c) => c.images?.length)?.images[0]?.url ?? null;
              return (
                <li key={bundle.bundleListingId} className={`riso-bundle-card${picked > 0 ? " is-picked" : ""}`}>
                  <Link href={`/c/${booth.slug}/bundles/${bundle.bundleListingId}`} className="riso-bundle-card__media">
                    {coverImg ? (
                      <SafeImage
                        src={coverImg}
                        alt={bundle.name}
                        fill
                        sizes="(max-width: 767px) 100vw, 33vw"
                        unoptimized
                        fallback={<div className="riso-card__placeholder"><span>{bundle.name}</span></div>}
                      />
                    ) : (
                      <div className="riso-card__placeholder"><span>{bundle.name}</span></div>
                    )}
                    <span className="riso-sticker">套餐搭配</span>
                  </Link>
                  <div className="riso-bundle-card__body">
                    <span className="riso-bundle-card__event">{bundle.eventName} · 剩 {bundle.remaining} 套</span>
                    <h3><Link href={`/c/${booth.slug}/bundles/${bundle.bundleListingId}`}>{bundle.name}</Link></h3>
                    <p className="riso-bundle-card__parts">
                      {bundle.components.map((c) => `${c.name} × ${c.quantity}`).join(" · ")}
                    </p>
                    <div className="riso-card__foot">
                      <div>
                        <strong className="riso-mono">{bundle.priceLabel}</strong>
                        {saveMinor > 0 ? (
                          <span className="riso-picklist__saving" style={{ marginLeft: 8 }}>
                            省 {formatMoney(bundle.currency, saveMinor)}
                          </span>
                        ) : null}
                      </div>
                      {bundle.remaining <= 0 ? (
                        <span className="riso-card__off-label">售罄</span>
                      ) : picked > 0 ? (
                        <div className="riso-stepper">
                          <button type="button" aria-label={`减少 ${bundle.name}`} onClick={() => adjustItemQty(`bundle:${bundle.bundleListingId}`, -1, bundle.remaining)}>−</button>
                          <span className="riso-mono">{picked}</span>
                          <button type="button" aria-label={`增加 ${bundle.name}`} disabled={picked >= bundle.remaining} onClick={() => adjustItemQty(`bundle:${bundle.bundleListingId}`, 1, bundle.remaining)}>＋</button>
                        </div>
                      ) : (
                        <button type="button" className="riso-pick-btn" onClick={() => adjustItemQty(`bundle:${bundle.bundleListingId}`, 1, bundle.remaining)}>
                          ＋ 选套餐
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section className="riso-catalog" id="events" aria-label="出摊日程与摊位">
        <div className="riso-catalog__head">
          <h2>出摊活动日程</h2>
          <span className="riso-mono riso-catalog__count">{allEvents.length} 场</span>
        </div>
        {allEvents.length === 0 ? (
          <p className="riso-empty">还没有公开活动安排。</p>
        ) : (
          <ul className="riso-event-strip">
            {allEvents.map((event) => (
              <li key={event.id}>
                <Link href={`/c/${booth.slug}/events/${event.id}`} className="riso-event-item">
                  <div className="riso-event-item__date riso-mono">{event.startsOn}</div>
                  <div className="riso-event-item__body">
                    <strong>{event.name}</strong>
                    <span>{[event.city, event.venue].filter(Boolean).join(" · ") || "展馆信息待公布"}</span>
                  </div>
                  <span className="riso-event-item__booth riso-mono">摊位 {customerBoothLabel(event)} ↗</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="riso-footer">
        <span>由 Stallink 提供独立摊位校色图录</span>
        <span className="riso-mono">/c/{booth.slug}</span>
      </footer>

      <div className="riso-mobile-dock">
        <button
          type="button"
          className="riso-mobile-dock__summary"
          aria-controls="riso-picklist"
          aria-expanded={mobileDrawerOpen}
          onClick={() => setMobileDrawerOpen(true)}
        >
          <span>选物单 · {totalSelected} 件</span>
          <strong className="riso-mono">{formatMoney(primaryCurrency, primaryTotal)}</strong>
        </button>
        <button
          type="button"
          className="riso-btn riso-btn--primary"
          disabled={pickEntries.length === 0}
          onClick={() => setPassOpen(true)}
        >
          取货单
        </button>
      </div>

      <PickPassDialog
        dialogRef={passDialogRef}
        title={`${booth.name} · 现场取货单`}
        boothMeta={activeEvent ? `摊位 ${customerBoothLabel(activeEvent)} · ${activeEvent.name}` : `/c/${booth.slug}`}
        entries={pickEntries}
        onClose={() => setPassOpen(false)}
      />
    </main>
  );
}
