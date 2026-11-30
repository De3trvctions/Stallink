# Stallink — Riso Proof Press Design System (`riso` / 油印风格)

## 1. Visual World & Intent

**Riso Proof Press（孔版油印校色图录）** is Stallink's 4th selectable platform theme alongside `classic`, `exhibition`, and `shop`. Unlike thin CSS-only skins over the v1 DOM, `riso` pairs a high-contrast cold-chalk print palette with dedicated customer storefront (`RisoCatalogHome` / `RisoBoothStorefront`) and live booth POS (`RisoCounterView`) layout components.

Key characteristics:
- **Cold chalk proof paper** (`#F8FAFD`) and **Riso Cobalt ink** (`#183898`) replace warm parchment and template gradients.
- **Tactile physical cues**: registration crosshair (`+`), fluorescent coral stock stamps (`余 N`), sunflower yellow multi-buy deal stickers (`3件 RM 68.00`), and tabular numerals (`tabular-nums`).
- **Zero-ambition fluff**: no eyebrow kickers above headings, no hard offset drop shadows, crisp `1.5px` Cobalt framing (`2px` when selected in POS), and `4px–8px` mechanical corners.

---

## 2. Color Tokens & Verified Contrast (`riso.css`)

| Token | Hex | Role | Verified Ratio |
| --- | --- | --- | --- |
| `--canvas` | `#f8fafd` | Primary paper background | — |
| `--surface` | `#ffffff` | Proof cards, checkout slip, dialogs | — |
| `--surface-soft` | `#eef2fa` | Tinted table/card headers, selected POS tile wash | — |
| `--ink` | `#111827` | Primary studio ink (headings & labels) | 16.4:1 on `#f8fafd` |
| `--ink-soft` | `#374151` | Secondary prose & metadata | 9.7:1 on `#f8fafd` |
| `--muted` | `#525d73` | Tertiary labels, captions, stock notes | 6.4:1 on `#f8fafd` (>= 4.5:1 AA) |
| `--accent` | `#183898` | Riso Cobalt ink: rules, buttons, prices, focus | 10.1:1 on `#ffffff` (>= 4.5:1 AA) |
| `--accent-dark` | `#122b78` | Hover & pressed Cobalt state | 12.1:1 on `#ffffff` |
| `--line` | `#d6e0f2` | Subtle horizontal & card rules | Decorative |
| `--line-strong` | `#bac7e4` | Card borders & dashed slip separators | Decorative |
| `--line-control` | `#4a597a` | Interactive inputs, outline buttons, steppers | 6.8:1 on `#f8fafd` (>= 3:1 UI) |
| `--riso-coral-ink` | `#b91c3c` | Remaining stock stamp, savings, danger actions | 5.6:1 on `#fff0f2` (>= 4.5:1 AA) |
| `--riso-coral-soft` | `#fff0f2` | Stock stamp & savings chip fill | — |
| `--riso-yellow` | `#f5c400` | Deal stickers, booth coordinate badge, cash change | 11.1:1 with `#111827` (>= 4.5:1 AA) |
| `--success` | `#15803d` | Live booth status badge | 5.0:1 on `#ecfdf3` |

### Riso Darkroom（夜色油印 · Dark Mode Palette）

`riso` supports automatic system dark preference AND instant manual switching (`深色` / `浅色` toggle in both `riso-masthead` and workspace `.site-header`), persisted under `localStorage["stallink.theme"]` and `<meta name="color-scheme">`.

| Token | Hex | Role | Verified Ratio |
| --- | --- | --- | --- |
| `--canvas` | `#0d1324` | Deep indigo print-lab canvas | — |
| `--surface` | `#141d34` | Proof cards, checkout slip, dialogs | — |
| `--surface-soft` | `#1b2744` | Tinted table headers, selected POS tile wash | — |
| `--ink` | `#eef2fa` | Primary ink (headings & labels) | >= 12:1 on dark surfaces |
| `--ink-soft` | `#c8d3eb` | Secondary copy | >= 9.5:1 on dark surfaces |
| `--muted` | `#96a6c8` | Tertiary metadata & captions | >= 5.2:1 on dark surfaces |
| `--accent` | `#7da2ff` | Luminous Cobalt ink for links & tabular totals | >= 5.4:1 on dark surfaces |
| `--riso-btn-bg` | `#2952cc` | Saturated Riso Cobalt fill with `--riso-btn-ink` `#f8fafd` | >= 6.4:1 |
| `--line-control` | `#7c92c4` | Interactive inputs & steppers | >= 4.4:1 (>= 3:1 UI) |
| `--riso-coral-ink` | `#ff7a8a` | Stock & savings text on `#331522` `--riso-coral-soft` | >= 6.5:1 |

---

## 3. Typography & Numeric Discipline

- **Sans / Display (`--font-ui`, `--font-display`)**: `"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (zero external Google Font blocking).
- **Mono (`--font-mono`, `.riso-mono`)**: `"SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace` with `font-variant-numeric: tabular-nums` enforced on all prices, quantities, discounts, and cash change totals.
- **PDF Reports**: `web/src/lib/reports/pdf/theme-fonts.ts` maps `"riso"` to `"sans"` (`Noto Sans SC`) with Cobalt `#183898` accents.

---

## 4. Dedicated Structural Architectures

### Customer Storefront (`/` & `/c/[slug]`)
- **Component**: [`web/src/components/riso-storefront.tsx`](file:///Users/kelden/go/src/Stallink/web/src/components/riso-storefront.tsx)
- **Desktop (`>= 960px`)**: `62% / 38%` asymmetric first viewport (`1.63fr / 1fr`).
  - Left: Studio/booth header + oversized **Featured Proof Showcase** with swappable proof thumbnails, Coral stock stamp, and Yellow tier sticker.
  - Right: Sticky **现场选物清单 / 摊位选物单** (`localStorage`-persisted) using `@/lib/pricing` `bundleTotal()` for automatic tier discounts and a centered `<dialog class="riso-dialog">` generating a booth pickup list.
- **Below Fold**: Search, sort pills (`综合 / 价格升序 / 价格降序 / 最新`), `仅看有货`, 4-column specimen catalog grid, bundle grid, and event schedule strip.
- **Mobile (`<= 900px`)**: 2-column catalog grid + fixed bottom summary dock (`.riso-mobile-dock`) opening a bottom slide-up picklist drawer (`#riso-picklist[data-open="true"]`).

### Live Booth POS Counter (`/counter`)
- **Component**: [`web/src/components/riso-counter-view.tsx`](file:///Users/kelden/go/src/Stallink/web/src/components/riso-counter-view.tsx) wired via [`web/src/app/counter/page.tsx`](file:///Users/kelden/go/src/Stallink/web/src/app/counter/page.tsx)
- **Layout**:
  - Compact top event & caller session strip (`SelectMenu` + quick live-event chips + optional customer callout).
  - Left **Oversized Visual Tap-Pad** (3 columns desktop / 2 columns mobile) — tapping any tile increments `+1`; selected tiles highlight with full `2px solid #183898`, Cobalt top-right `×N` count badge, and inline `−1` button.
  - Right sticky **当前收银单** (`#counter-summary`, `365px` wide) displaying live `/api/staff/order-quotes` tier & bundle splits and primary CTA above the `900px` desktop fold.
- **Cash Change Helper**: When `activePayCode.kind === "cash"` in the centered payment dialog, quick bill buttons (`整额 / 10 / 20 / 50 / 100`) and tendered input compute live `应找零` without altering `/pay` API payloads or idempotency semantics.

### Shared Workspace & Secondary Pages
- Styled cleanly under a single CSS scope `body:has(#storefront-shell[data-storefront-theme="riso"])` in [`web/src/app/riso.css`](file:///Users/kelden/go/src/Stallink/web/src/app/riso.css).
- Platform admin selector (`油印风格` / `RISO +04`) available in [`web/src/app/platform/appearance/page.tsx`](file:///Users/kelden/go/src/Stallink/web/src/app/platform/appearance/page.tsx) backed by Postgres migration [`025_riso_theme.sql`](file:///Users/kelden/go/src/Stallink/server/internal/data/migrations/025_riso_theme.sql).
