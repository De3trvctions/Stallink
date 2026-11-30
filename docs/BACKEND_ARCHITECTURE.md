# 集市坊（Stallink Marketplace v2）后端架构设计

## 一、设计核心：先平台底座，后商家挂载

与 v1“线下漫展摊主现场 POS”不同，v2 采用**平台型多商户电商（Marketplace）**模块化单体架构：

1. **平台标准先行**：后台类目树（`back_categories`）、类目规则（`category_rules`，版本化控制抽佣万分比、保证金门槛、结算账期）与前台导航类目（`front_categories`）由平台统一管控。
2. **租户挂载准入**：普通用户先提交入驻工单（`merchant_applications`）并冻结类目保证金，经 `platform_admin` 审核通过后才生成 `shops`、授予类目经营权（`shop_category_auths`）并初始化三类账本账户（`DEPOSIT`、`PENDING_SETTLE`、`AVAILABLE`）。
3. **跨店交易与优惠固化**：消费者一次提交跨多家店铺的购物车，系统生成 **1 个支付父单（`pay_orders`）+ N 个店铺履约子单（`sub_orders`）**。店铺券与平台跨店满减在下单瞬间按实付比例摊分并固化到每一条 `order_items`，最后一项兜底整型尾差，保证部分退款与跨店清分零误差。
4. **复式账本与治理闭环**：资金先入平台担保托管户（`PLATFORM_ESCROW`），确认收货后生成 `settlement_bills` 并写入 `DEBIT/CREDIT` 双边 `ledger_entries`；纠纷仲裁支持直接从商家 `DEPOSIT` 户划扣先行赔付并联动店铺降权或冻结。

---

## 二、技术栈与分层目录

- **运行时栈**：Go 1.27 + `go-kratos/v2`（HTTP 传输与配置热更新）+ `pgx/v5`（原生参数化 SQL 与事务锁）+ PostgreSQL 16 + Redis 7（自动过审开关等热配置）+ Nacos 2.4（配置中心）
- **目录结构**：
  - `server/cmd/stallink`：服务入口、Nacos Watch 热更新、PG 自动建表与初始化引导、优雅退出
  - `server/internal/conf` & `server/internal/nacos`：配置模型与 Nacos 远端加载
  - `server/internal/domain`：核心领域模型（金额全整型 `Cent`）与纯函数跨店拆单/优惠分摊计价引擎
  - `server/internal/data`：嵌入式 SQL 迁移（`001_marketplace_init.sql`）与 `Store` 接口 + `PGStore` 事务实现
  - `server/internal/service`：C/B/P 三端 REST API 处理器、多租户鉴权与幂等控制
  - `server/internal/server`：Kratos HTTP Server 路由注册与中间件挂载

---

## 三、核心状态机

- **商家入驻申请 (`merchant_applications.status`)**：`DRAFT` / `AUDITING` → `APPROVED` / `REJECTED`（支持驳回重提；缴纳保证金后设为 `deposit_paid = true`）
- **店铺生命周期 (`shops.status`)**：`ACTIVE` ↔ `RESTRICTED`（限流降权） / `FROZEN`（冻结禁售） / `CLOSED`（清退）
- **商品审核 (`spus.audit_status` + `sale_status`)**：`DRAFT` → `PENDING` → `APPROVED` / `REJECTED`；仅 `audit_status = APPROVED AND sale_status = ON_SALE AND shop.status = ACTIVE` 允许进入全站搜索
- **履约子单 (`sub_orders.status`)**：`WAIT_PAY` → `WAIT_SHIP` → `SHIPPED` → `COMPLETED`（或支付前 `CANCELLED`）
- **纠纷仲裁 (`dispute_cases.status`)**：`OPEN` → `BUYER_WIN`（保证金先行赔付） / `SHOP_WIN`（解除冻结）

---

## 四、优惠分摊与清分公式

1. **分摊顺序**：先计算各店铺达标的店铺券优惠（按该店商品原价占比摊分），再基于折后全单总额计算达标的平台跨店满减（按全单折后价占比摊分）；每层最后一件商品采用 `总额 - 前N-1项之和` 吸收余数。
2. **清分结算公式**（按子单固化 `commission_rate_bps`）：
   - `gross_merchant_cent = buyer_pay_cent + platform_subsidy_cent - refund_cent`
   - `commission_cent = round(gross_merchant_cent * commission_rate_bps / 10000)`
   - `net_to_shop_cent = gross_merchant_cent - commission_cent`
