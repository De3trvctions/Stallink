---
version: 1
slug: "docs-design-v3-stallink-riso-html"
primary_target: "docs/design-v3/stallink-riso.html"
related_targets: []
---

# Surface Brief: Stallink Riso Proof Press (`docs/design-v3/stallink-riso.html`)

- **Modes**: Experience (customer storefront & booth proof sheet) + Operate (stallholder live counter POS register)
- **Code-led Continuation**: User locked Direction B (`Riso Proof Press`) from `.impeccable/mocks/decision/model-pick.png`; option-2/3 comp image generation hit HTTP 429 (`RESOURCE_EXHAUSTED`, ~3h45m cooldown), so this build proceeds code-led anchored directly to `.impeccable/mocks/decision/model-pick.png`.

## Direction contract

- **THESIS**: Turn an indie convention booth into a live Risograph studio proof sheet where visitors inspect real-time stock and build a take-to-table pick-list on the first screen, and stallholders switch into a high-speed Riso tap-pad POS without leaving the same ink-and-paper visual world — refusing Stallink v1's warm cream editorial layout, SaaS purple cards, and cramped text-only checkout rows.
- **OWN-WORLD**: Cool chalk-white uncoated print paper (`#F8FAFD`) ruled with crisp Riso Cobalt (`#183898`) ink hairlines and delicate corner registration crosshairs (`+`), Fluorescent Coral (`#FF5A6E` border/dot with AA-safe `#B91C3C` text) translucent edition/stock stamps, Sunflower Yellow (`#F5C400` with `#111827` ink) bundle/tier stickers, and deep ink (`#111827`) crisp modern sans + tabular monospace numerals.
- **STORY**: Visitors immediately recognize booth `B-12 · 海雾工作室 · Comic Fiesta 2026`, see live stock (`余 12 / 50`) and multi-buy savings (`3件 RM 68 · 省 RM 7`), tap items into their live `摊位选物单`, and show a pickup/order code at the table; stallholders flip to `摊主收银台` to rapidly tap photo tiles, verify auto-computed lowest pricing, collect QR/cash payment, and mark instant handover (`#A-042`).
- **FIRST VIEWPORT**: Slim chalk-white studio masthead (`Stallink + · CF 2026 · 摊位 B-12 · LIVE · 顾客视角 / 摊主收银台` mode switch) over an asymmetric 62/38 desktop split — left 62% frames the oversized lead artwork proof (`亚克力立牌·海雾`) with tilted coral `余 12 / 50` ink stamp and yellow `3件 RM 68 · 省 RM 7` sticker; right 38% holds the cobalt-ruled interactive `摊位选物单` with live steppers, auto-savings stamp, tabular total, and solid Riso Cobalt CTA (`出示给摊主结账 →`); below sits a full-width multi-column numbered specimen catalog (`01 / 02 / 03 / 04`) with direct `+ 加入` controls.
- **FORM**: Candidate #1 (`IMPECCABLE’S PICK`, `Riso Proof Press`), `seed:43e9dd8b66538463` (code-led continuation anchored to `.impeccable/mocks/decision/model-pick.png` due to image-generation 429 quota).
- **FINISH**: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
