# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Stallholders & On-Site Booth Staff (Primary)**: Independent creators, illustrators, craft artists, and their booth helpers running sales at comic conventions, artist alleys, and indie craft fairs on tablets, laptops, or phones during busy queues.
- **Convention Visitors & Buyers (Primary)**: Event attendees browsing what each booth brings, scanning booth links/QR codes while standing in line or walking the floor on smartphones (~390px) to check artwork details, multi-buy tiers, fixed bundle savings, and real-time remaining stock before ordering in person.
- **Platform Admins (Secondary)**: Operators reviewing merchant goods, managing active booths/shops, and setting site-wide appearance options.

## Product Purpose

Stallink turns physical event booths into real-time browsable storefronts and fast, mistake-proof on-site checkout counters powered by shared per-event inventory and server-computed optimal pricing.

## Positioning

Purpose-built for in-person multi-event creator booths rather than generic online shopping carts or restaurant POS terminals — connects live event-scoped remaining stock directly to visitor browsing while automatically calculating the lowest customer total across single-item quantity tiers and fixed bundle combinations at the counter.

## Operating Context

- **Physical Setting**: Crowded, bright or mixed-lighting convention halls (such as Comic Fiesta and indie art-book markets) with fast queue turnover and frequent table stockouts.
- **Customer Flow**: Visitors discover works across booths or jump directly to a specific booth (`/c/[slug]`), inspect product listings, bundle savings, and event booth numbers, then pay and pick up at the table.
- **Checkout Flow**: Staff select an active event session, enter optional customer callout label, tap items to add/adjust quantities, inspect live server-calculated quote breakdowns and savings, create a reserved order, switch QR pay code or cash payment mode inside the payment modal, confirm payment to deduct stock, and hand over items immediately ("当场交付") or track pickup status in `/counter/orders`.
- **Operations & Settlement**: Stallholders configure events, goods, pricing tiers/bundles, pay codes, and staff accounts, inspect audit logs, and review/export daily sales reports (CSV/PDF) by store timezone.

## Capabilities and Constraints

- **Dual-Core Redesign Priority (User-Confirmed)**: Completely reimagine and rebuild both the customer storefront/booth browsing experience and the stallholder on-site counter POS from first principles, breaking cleanly away from existing layout skeletons.
- **Preserved System Capabilities & Data Contracts**:
  - Public storefront browsing (`/`, `/c/[slug]`, listings, events, bundles) with real-time remaining stock and sold-out indicators.
  - On-site counter (`/counter`, `/counter/orders`) with live server quote recalculation (`/api/staff/order-quotes`), automatic quantity-tier & fixed-bundle optimization, reservation countdowns, QR/cash pay-code confirmation, and fulfillment marking.
  - Shop & platform workspace functionality (`/admin/*`, `/platform/*`, `/login`, `/register`, `/about`, `/me`) with multi-currency support (e.g. MYR / RM) and Chinese UI copy.
  - Responsive across ~390px mobile and 1024–1440px desktop/tablet viewports.
- **Anti-Reference Constraint**: Existing in-repo themes are explicitly treated as discarded anti-references — never borrow their visual layout structure.

## Evidence on Hand

- **Real Product Photography (`web/public/images/`)**:
  - `artist-alley-acrylic.webp`
  - `artist-alley-booth.webp`
  - `creator-market-hero.png`
- **Production Backend & Domain Contracts**: Go REST API in `server/` + Next.js App Router frontend in `web/src/` supporting events, listings, bundles, quotes, orders, pay codes, and timezone-aware daily reports.
- **Explicit Gaps**: No external customer testimonials, press quotes, or third-party benchmark statistics exist in this repository; never fabricate commercial claims or customer proof. Illustrative booth/product entries used in design explorations must represent realistic stall goods rather than invented endorsements.

## Product Principles

1. **Glanceable Under Convention Pressure**: Visitors and hurried staff immediately read price, stock availability, bundle deals, and booth location without decoding walls of copy.
2. **Honest Live Inventory & Optimal Pricing**: Remaining quantities, sold-out states, and server-computed tier/bundle discounts are visible and verifiable at all times.
3. **Bridging Screen and Table**: Every digital view serves the physical convention transaction — quick QR lookup in line, rapid one-handed tapping at checkout, clear order numbers for pickup.
4. **Expressive Storefront, Unflinching Checkout**: Customer discovery carries unforgettable booth identity while the on-site counter stays crisp, fast, and unmistakable under queue pressure.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast for all readable text, prices, status indicators, and interactive control boundaries.
- Minimum 44px touch targets on primary interactive actions (counter add controls, mobile checkout bar, navigation controls).
- Full keyboard accessibility with visible focus indicators and full `prefers-reduced-motion` support.
- Zero horizontal scroll overflow from 390px mobile viewports through 1440px desktop screens.
