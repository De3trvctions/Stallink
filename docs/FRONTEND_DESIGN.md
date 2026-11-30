# 集市坊（JISHIFANG）前端设计规范与接口映射

> 本文档定义平台型多商户电商「集市坊（Stallink Marketplace v2）」的前端视觉规范、页面架构、交互状态及与全新 v2 Go 后端 API 的 1:1 映射关系。旧版 Stallink v1 代码已归档至 `archive/`。

---

## 一、设计定位与视觉原则

### 1. 双模式分工（Storefront vs Operate）
平台型电商横跨消费者购物与商家/平台作业两类截然不同的使用场景，必须按页面职责切换排版密度：

| 模式 | 适用页面 | 核心目标 | 排版策略 |
| :--- | :--- | :--- | :--- |
| **Storefront（浏览与转化）** | 逛好物落地页、认证店铺主页、关于平台 | 首屏直接看商品、强化多商户担保信任心智 | 留白充足、实拍无遮挡商品卡、非对称精选展位、抽屉式快速下单 |
| **Operate（高频作业与治理）** | 商家入驻、商家工作台、平台治理后台 | 高扫描效率、低误操作、状态与金额边界清晰 | 左侧固定导航 + 右侧宽表格/卡片队列、内联展开表单（避免遮挡上下文） |

### 2. 强制视觉红线
- **锁定浅色冷瓷基调**：全局统一浅色模式，禁止跨区块突然反转为深色主题。
- **单一强调色**：全局交互高亮与价格/主按钮仅使用朱砂橙 `#E04318`，担保托管与通过态统一使用深翠绿 `#0D7A5F`。
- **禁止装饰性冗余**：不使用长破折号做排版装饰；不使用 Emoji 替代系统图标；不在区块主标题上方堆砌全大写英文小标签（Eyebrow）；不在商品实拍图上叠加角标、贴纸或半透明文字条。
- **CTA 文案唯一性**：相同意图的按钮在全站保持统一文案（`逛好物`、`关于平台`、`商家入驻`、`加入购物车`、`去结算`）。

---

## 二、Design Tokens（可直接接入 CSS / Tailwind）

### 1. 色彩体系与对比度

```css
.mh-shell {
  /* 表面与层级 */
  --mh-bg: #F7F8FA;            /* 页面冷瓷底 */
  --mh-surface: #FFFFFF;       /* 卡片、抽屉、顶部导航 */
  --mh-subtle: #EFF2F5;        /* 输入框、筛选胶囊、商品图底衬 */
  --mh-border: #E2E6EC;        /* 1px 细分割线与卡片描边 */

  /* 文本墨色 */
  --mh-ink: #0F1419;           /* 主标题、正文、强数据（对比度 > 16:1） */
  --mh-muted: #536471;         /* 辅助说明、店铺名、时间戳（对比度 > 5.5:1，满足 WCAG AA） */

  /* 单一强调色与语义状态 */
  --mh-accent: #E04318;        /* 主 CTA、商品价格、激活角标（白字对比度 > 4.6:1） */
  --mh-accent-hover: #C53711;
  --mh-accent-tint: rgba(224, 67, 24, 0.08);

  --mh-trust: #0D7A5F;         /* 平台担保标、审核通过、平账状态 */
  --mh-trust-tint: rgba(13, 122, 95, 0.09);

  --mh-warn: #B45309;          /* 待审核、处理中状态 */
  --mh-warn-tint: rgba(180, 83, 9, 0.10);

  --mh-danger: #DC2626;        /* 表单校验报错、高风险告警、驳回 */
  --mh-danger-tint: rgba(220, 38, 38, 0.09);
}
```

### 2. 字体栈与排版阶梯

- **基础字体栈**：`"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", -apple-system, BlinkMacSystemFont, sans-serif`
- **数字等宽纪律**：所有商品价格、销量、抽佣费率、流水号、时间与库存数强制启用 `font-variant-numeric: tabular-nums;`。

| 层级 | 字号 / 行高 | 字重 | 用途 |
| :--- | :--- | :--- | :--- |
| **Display / 开篇主标** | `30px–36px` / `1.2` | `700` | 关于平台开篇标题 |
| **H1 页面标题** | `24px` / `1.3` | `700` | 店铺主页店名、入驻与工作台标题 |
| **H2 区块标题** | `18px–20px` / `1.35` | `700` | 全站精选好物、仲裁队列标题 |
| **Card Title** | `14px` / `1.4` | `600` | 商品卡标题（最多 2 行截断 `line-clamp-2`） |
| **Body 正文** | `14px` / `1.6` | `400` | 描述文本、评价内容、表单输入 |
| **Caption / Meta** | `12px` / `1.4`（最小字号下限） | `400–500` | 店铺名、月销、担保提示、表格表头 |

### 3. 圆角、阴影与动效规范

- **圆角三级锁定**：卡片与图片容器 `14px`（`rounded-[14px]`）；输入框与后台子菜单项 `10px`（`rounded-[10px]`）；按钮、筛选胶囊与状态徽章 `9999px`（`rounded-full`）。
- **阴影与边框**：常规卡片仅用 `1px solid var(--mh-border)`；仅在交互态悬停时叠加轻阴影 `0 10px 26px rgba(15, 20, 25, 0.06)` 与 `translateY(-2px)`。
- **动效曲线**：微交互 `150ms–180ms cubic-bezier(0.22, 1, 0.36, 1)`，图片缩放 `280ms`，抽屉滑入 `240ms`；强制支持 `@media (prefers-reduced-motion: reduce)`。

---

## 三、信息架构与 6 大核心页面规范

| 端别 | 路由 | 页面名称 | 核心布局与交互职责 |
| :--- | :--- | :--- | :--- |
| **C端** | `/` | 逛好物（落地首页） | 顶部统一搜索 + 类目胶囊 + 排序；非对称精选展位（7/5 分栏）；4 列无遮挡商品卡网格；点击商品开规格详情抽屉，右上角开跨店购物车与拆单结算抽屉。 |
| **C端** | `/about` | 关于平台 | 非对称图文开篇 + 三栏 `border-t-2` 底层保障支柱 + `买家视角 / 商家视角` 4 步交互切换 + 透明抽佣与 `T+7` 结算周期公示。 |
| **C端** | `/shop/[slug]` | 认证店铺主页 | 店铺身份卡（保证金认证、评分、发货 SLA、收藏计数）+ 可领店铺券（与跨店满减叠加）+ 店内商品/新品/买家评价页签与店内搜索。 |
| **B端** | `/onboard` | 商家入驻向导 | 左 7 栏入驻表单 + 右 5 栏动态类目规则预览卡（实时拉取行业资质清单、保证金与抽佣率）。 |
| **B端** | `/merchant/*` | 商家工作台 | 左 3 栏租户状态与导航 + 右 9 栏作业区：商品发布与 SKU 矩阵、子单发货与电子面单回传、三账户复式账本（可提现/待结算/保证金）与提现申请。 |
| **P端** | `/platform/*` | 平台治理后台 | 左 3 栏中台导航 + 右 9 栏治理区：入驻与商品机审/人审队列（带结构化驳回与 `audit_log` 留痕）、版本化类目费率编辑、担保资金池 `T+1` 对账与纠纷保证金先行赔付仲裁。 |

### 响应式断点与无障碍底线
- **断点**：`375px–767px`（移动端 1~2 列 + 吸顶下方全宽搜索）；`768px–1023px`（2 列 + 侧滑抽屉）；`1024px–1360px+`（最大宽度 `1360px`，4 列首页，控制台 `3/9` 分栏）。
- **无障碍**：所有主要按钮与输入框高度 `>= 40px–44px`；`focus-visible` 呈现 `2px solid #E04318` 外轮廓；抽屉支持 `Esc` 关闭；Toast 使用 `aria-live="polite"`。

---

## 四、核心组件与交互状态规范

1. **顶部单行导航栏**：固定高度 `68px`（吸顶 `sticky top-0`），左侧品牌标识，中间统一搜索框，右侧导航项与带实时数量角标的「购物车」按钮，桌面端严禁换行。
2. **商品卡片**：`4:3` 纯净实拍图置于顶部（零叠加元素）；下方依次展示「店铺名 + 担保标识」「商品标题」「价格（`#E04318` 等宽）+ 月销 + 加入购物车按钮」。
3. **跨店购物车抽屉**：按 `shop_id` 分组展示；支持勾选与数量步进；后端实时试算「先店铺券 → 再平台跨店满减」，并返回「1 个父单 → N 个店铺子单」拆单及优惠摊分结果。
4. **表单状态**：Label 置于输入框上方；必填项带 `*`；失焦与提交时在对应输入框下方显示内联报错与修复路径。

---

## 五、全端页面与 v2 Go 后端 API 1:1 对接映射

v2 后端（`server/`）已为全部 6 大页面与交互抽屉提供完整 REST API 支撑：

| 页面 / 抽屉 | 交互动作 | 对应 v2 后端 API | 备注 |
| :--- | :--- | :--- | :--- |
| 逛好物落地页 | 类目导航 / 搜索 / 排序 | `GET /api/v1/platform/front-categories`<br>`GET /api/v1/search/items?q=&front_cat_id=&sort=&page=` | 仅返回已审核通过且上架中且店铺 `ACTIVE` 的商品 |
| 商品详情抽屉 | 查看 SKU 规格 / 评价 / 发表评价 | `GET /api/v1/spus/{spuID}`<br>`GET /api/v1/spus/{spuID}/reviews`<br>`POST /api/v1/spus/{spuID}/reviews` | 评价强校验是否真实已收货子单 |
| 跨店购物车抽屉 | 加购 / 勾选 / 领券 / 试算 / 提交拆单 / 担保支付 | `GET /api/v1/cart`<br>`POST /api/v1/cart/items` / `PATCH /api/v1/cart/items/{id}`<br>`GET /api/v1/coupons` / `POST /api/v1/coupons/{tplID}/claim`<br>`POST /api/v1/trade/checkout/preview`<br>`POST /api/v1/trade/orders`（需 `Idempotency-Key`）<br>`POST /api/v1/payments/pay-orders/{payOrderNo}/prepay`<br>`POST /api/v1/payments/callback/{channel}` | 提交后原子锁定 SKU 库存、固化抽佣费率、拆分 1 父单 + N 子单 |
| 买家订单与售后 | 地址管理 / 我的订单 / 确认收货 / 退款 | `GET/POST/DELETE /api/v1/me/addresses*`<br>`GET /api/v1/me/orders`<br>`POST /api/v1/me/orders/{subOrderNo}/confirm-receipt`<br>`POST /api/v1/me/orders/{subOrderNo}/refunds` | 确认收货后触发清分结算入店铺可提现户 |
| 认证店铺主页 | 店铺信息 / 收藏店铺 / 领店铺券 | `GET /api/v1/shops/{slug}`<br>`POST /api/v1/shops/{shopID}/follow` | 返回店铺详情、在售商品、店铺券及关注状态 |
| 商家入驻向导 | 动态类目规则 / 提交入驻 / 缴保证金 / 查进度 | `GET /api/v1/platform/back-categories`<br>`GET /api/v1/platform/back-categories/{id}/onboarding-rules`<br>`POST /api/v1/merchant/applications`<br>`GET /api/v1/merchant/applications/mine`<br>`POST /api/v1/merchant/applications/{id}/deposit-pay` | 平台审过 + 保证金到账后自动建店并初始化三账户 |
| 商家工作台 | 发品与 SKU 矩阵 / 发货 / 账单与提现 | `GET /api/v1/merchant/shop`<br>`GET /api/v1/merchant/authorized-categories`<br>`GET /api/v1/platform/back-categories/{id}/attr-schema`<br>`GET/POST /api/v1/merchant/spus`<br>`PUT /api/v1/merchant/spus/{spuID}/skus`<br>`POST /api/v1/merchant/spus/{spuID}/submit-audit`<br>`PATCH /api/v1/merchant/spus/{spuID}/sale-status`<br>`GET /api/v1/merchant/orders`<br>`POST /api/v1/merchant/orders/{subOrderNo}/ship`<br>`POST /api/v1/merchant/refunds/{id}/decide`<br>`GET /api/v1/merchant/finance`<br>`POST /api/v1/merchant/withdrawals` | 全部接口在网关与 SQL 层按会话 `shop_id` 强隔离 |
| 平台治理后台 | 类目规则版本 / 审核队列与审计 / 资金对账 / 仲裁处罚 | `PUT /api/v1/admin/back-categories/{id}/rules`<br>`GET /api/v1/admin/audit-tasks`<br>`POST /api/v1/admin/audit-tasks/{id}/decide`<br>`GET /api/v1/admin/audit-logs`<br>`GET/PATCH /api/v1/admin/review/auto-approve`<br>`GET /api/v1/admin/finance/dashboard`<br>`POST /api/v1/admin/finance/settlements/reconcile`<br>`GET /api/v1/admin/disputes`<br>`POST /api/v1/admin/disputes/{id}/arbitrate`<br>`POST /api/v1/admin/shops/{shopID}/punish` | 仅 `platform_admin` 可访问；支持保证金先行赔付与店铺降权/冻结 |
