-- Stallink Marketplace v2 initial schema (PostgreSQL 16)

CREATE TABLE IF NOT EXISTS users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    login_name text NOT NULL UNIQUE CHECK (char_length(login_name) BETWEEN 3 AND 40),
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('buyer', 'merchant', 'platform_admin')),
    shop_id bigint,
    display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 80),
    phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 32),
    is_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash bytea NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_addresses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    recipient text NOT NULL CHECK (char_length(recipient) BETWEEN 1 AND 60),
    phone text NOT NULL CHECK (char_length(phone) BETWEEN 6 AND 32),
    province text NOT NULL CHECK (char_length(province) BETWEEN 1 AND 40),
    city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 40),
    detail text NOT NULL CHECK (char_length(detail) BETWEEN 1 AND 200),
    is_default boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS back_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent_id bigint NOT NULL DEFAULT 0,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    is_leaf boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS front_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent_id bigint NOT NULL DEFAULT 0,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    sort_order int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS front_back_category_rels (
    front_cat_id bigint NOT NULL REFERENCES front_categories (id) ON DELETE CASCADE,
    back_cat_id bigint NOT NULL REFERENCES back_categories (id) ON DELETE CASCADE,
    PRIMARY KEY (front_cat_id, back_cat_id)
);

CREATE TABLE IF NOT EXISTS category_rules (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    back_cat_id bigint NOT NULL REFERENCES back_categories (id) ON DELETE CASCADE,
    commission_rate_bps int NOT NULL CHECK (commission_rate_bps BETWEEN 0 AND 5000),
    deposit_cent bigint NOT NULL CHECK (deposit_cent >= 0),
    settle_delay_days int NOT NULL DEFAULT 7 CHECK (settle_delay_days >= 0),
    required_certs_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    effective_at timestamptz NOT NULL DEFAULT now(),
    version int NOT NULL CHECK (version > 0),
    UNIQUE (back_cat_id, version)
);

CREATE TABLE IF NOT EXISTS category_attr_defs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    back_cat_id bigint NOT NULL REFERENCES back_categories (id) ON DELETE CASCADE,
    attr_name text NOT NULL CHECK (char_length(attr_name) BETWEEN 1 AND 40),
    attr_type text NOT NULL CHECK (attr_type IN ('KEY', 'SALE', 'NORMAL')),
    is_required boolean NOT NULL DEFAULT false,
    options_json jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS shops (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_user_id bigint NOT NULL REFERENCES users (id),
    name text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 80),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
    shop_type text NOT NULL CHECK (shop_type IN ('PERSONAL', 'INDIVIDUAL', 'FLAGSHIP')),
    description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
    rating numeric(3,2) NOT NULL DEFAULT 5.00,
    deposit_cent bigint NOT NULL DEFAULT 0 CHECK (deposit_cent >= 0),
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'RESTRICTED', 'FROZEN', 'CLOSED')),
    follower_count int NOT NULL DEFAULT 0 CHECK (follower_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS merchant_applications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    applicant_user_id bigint NOT NULL REFERENCES users (id),
    entity_type text NOT NULL CHECK (entity_type IN ('PERSONAL', 'INDIVIDUAL', 'ENTERPRISE')),
    shop_type text NOT NULL CHECK (shop_type IN ('PERSONAL', 'INDIVIDUAL', 'FLAGSHIP')),
    company_name text NOT NULL CHECK (char_length(company_name) BETWEEN 1 AND 120),
    credit_code text NOT NULL CHECK (char_length(credit_code) BETWEEN 6 AND 40),
    phone text NOT NULL CHECK (char_length(phone) BETWEEN 6 AND 32),
    proposed_shop_name text NOT NULL CHECK (char_length(proposed_shop_name) BETWEEN 1 AND 80),
    proposed_slug text NOT NULL CHECK (proposed_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
    back_cat_id bigint NOT NULL REFERENCES back_categories (id),
    cert_files_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    deposit_cent bigint NOT NULL CHECK (deposit_cent >= 0),
    deposit_paid boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'AUDITING' CHECK (status IN ('DRAFT', 'AUDITING', 'APPROVED', 'REJECTED')),
    reject_reason text NOT NULL DEFAULT '',
    shop_id bigint REFERENCES shops (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shop_category_auths (
    shop_id bigint NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
    back_cat_id bigint NOT NULL REFERENCES back_categories (id),
    audit_status text NOT NULL DEFAULT 'APPROVED' CHECK (audit_status IN ('PENDING', 'APPROVED', 'REVOKED')),
    PRIMARY KEY (shop_id, back_cat_id)
);

CREATE TABLE IF NOT EXISTS shop_follows (
    shop_id bigint NOT NULL REFERENCES shops (id) ON DELETE CASCADE,
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (shop_id, user_id)
);

CREATE TABLE IF NOT EXISTS spus (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shop_id bigint NOT NULL REFERENCES shops (id),
    back_cat_id bigint NOT NULL REFERENCES back_categories (id),
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
    subtitle text NOT NULL DEFAULT '' CHECK (char_length(subtitle) <= 500),
    images_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    key_attrs_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    freight_template text NOT NULL DEFAULT '全国包邮',
    audit_status text NOT NULL DEFAULT 'DRAFT' CHECK (audit_status IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED')),
    sale_status text NOT NULL DEFAULT 'OFF_SHELF' CHECK (sale_status IN ('OFF_SHELF', 'ON_SALE')),
    min_price_cent bigint NOT NULL DEFAULT 0 CHECK (min_price_cent >= 0),
    sales_30d int NOT NULL DEFAULT 0 CHECK (sales_30d >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_spus_search ON spus (audit_status, sale_status, back_cat_id);
CREATE INDEX IF NOT EXISTS idx_spus_shop ON spus (shop_id);

CREATE TABLE IF NOT EXISTS skus (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    spu_id bigint NOT NULL REFERENCES spus (id) ON DELETE CASCADE,
    shop_id bigint NOT NULL REFERENCES shops (id),
    spec_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    spec_label text NOT NULL CHECK (char_length(spec_label) BETWEEN 1 AND 120),
    price_cent bigint NOT NULL CHECK (price_cent > 0),
    stock_available int NOT NULL CHECK (stock_available >= 0),
    stock_locked int NOT NULL DEFAULT 0 CHECK (stock_locked >= 0),
    sku_code text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_skus_spu ON skus (spu_id);

CREATE TABLE IF NOT EXISTS cart_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    buyer_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    shop_id bigint NOT NULL REFERENCES shops (id),
    spu_id bigint NOT NULL REFERENCES spus (id) ON DELETE CASCADE,
    sku_id bigint NOT NULL REFERENCES skus (id) ON DELETE CASCADE,
    quantity int NOT NULL CHECK (quantity > 0),
    checked boolean NOT NULL DEFAULT true,
    UNIQUE (buyer_id, sku_id)
);

CREATE TABLE IF NOT EXISTS coupon_templates (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issuer_type text NOT NULL CHECK (issuer_type IN ('PLATFORM', 'SHOP')),
    shop_id bigint NOT NULL DEFAULT 0,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
    threshold_cent bigint NOT NULL CHECK (threshold_cent >= 0),
    discount_cent bigint NOT NULL CHECK (discount_cent > 0),
    budget_total int NOT NULL CHECK (budget_total > 0),
    budget_used int NOT NULL DEFAULT 0 CHECK (budget_used >= 0)
);

CREATE TABLE IF NOT EXISTS user_coupons (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    buyer_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    template_id bigint NOT NULL REFERENCES coupon_templates (id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'UNUSED' CHECK (status IN ('UNUSED', 'LOCKED', 'USED', 'EXPIRED'))
);

CREATE TABLE IF NOT EXISTS pay_orders (
    pay_order_no text PRIMARY KEY,
    buyer_id bigint NOT NULL REFERENCES users (id),
    total_pay_cent bigint NOT NULL CHECK (total_pay_cent >= 0),
    pay_status text NOT NULL DEFAULT 'UNPAID' CHECK (pay_status IN ('UNPAID', 'PAID', 'CLOSED', 'REFUNDED')),
    payment_channel text NOT NULL DEFAULT '',
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sub_orders (
    sub_order_no text PRIMARY KEY,
    pay_order_no text NOT NULL REFERENCES pay_orders (pay_order_no),
    buyer_id bigint NOT NULL REFERENCES users (id),
    shop_id bigint NOT NULL REFERENCES shops (id),
    recipient_snapshot text NOT NULL,
    status text NOT NULL DEFAULT 'WAIT_PAY' CHECK (status IN ('WAIT_PAY', 'WAIT_SHIP', 'SHIPPED', 'COMPLETED', 'CANCELLED')),
    origin_cent bigint NOT NULL CHECK (origin_cent >= 0),
    shop_discount_cent bigint NOT NULL DEFAULT 0 CHECK (shop_discount_cent >= 0),
    platform_subsidy_cent bigint NOT NULL DEFAULT 0 CHECK (platform_subsidy_cent >= 0),
    pay_cent bigint NOT NULL CHECK (pay_cent >= 0),
    commission_rate_bps int NOT NULL CHECK (commission_rate_bps BETWEEN 0 AND 5000),
    carrier text NOT NULL DEFAULT '',
    tracking_no text NOT NULL DEFAULT '',
    shipped_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_orders_shop ON sub_orders (shop_id, status);
CREATE INDEX IF NOT EXISTS idx_sub_orders_buyer ON sub_orders (buyer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sub_order_no text NOT NULL REFERENCES sub_orders (sub_order_no) ON DELETE CASCADE,
    spu_id bigint NOT NULL REFERENCES spus (id),
    sku_id bigint NOT NULL REFERENCES skus (id),
    title text NOT NULL,
    spec_label text NOT NULL,
    quantity int NOT NULL CHECK (quantity > 0),
    unit_price_cent bigint NOT NULL CHECK (unit_price_cent > 0),
    origin_cent bigint NOT NULL CHECK (origin_cent >= 0),
    shop_discount_cent bigint NOT NULL DEFAULT 0 CHECK (shop_discount_cent >= 0),
    platform_discount_cent bigint NOT NULL DEFAULT 0 CHECK (platform_discount_cent >= 0),
    pay_cent bigint NOT NULL CHECK (pay_cent >= 0)
);

CREATE TABLE IF NOT EXISTS reviews (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    spu_id bigint NOT NULL REFERENCES spus (id) ON DELETE CASCADE,
    sub_order_no text NOT NULL REFERENCES sub_orders (sub_order_no),
    buyer_id bigint NOT NULL REFERENCES users (id),
    buyer_alias text NOT NULL,
    spec_label text NOT NULL,
    rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text NOT NULL CHECK (char_length(comment) BETWEEN 1 AND 500),
    merchant_reply text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (sub_order_no, spu_id)
);

CREATE TABLE IF NOT EXISTS refund_orders (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sub_order_no text NOT NULL REFERENCES sub_orders (sub_order_no),
    order_item_id bigint NOT NULL REFERENCES order_items (id),
    buyer_id bigint NOT NULL REFERENCES users (id),
    shop_id bigint NOT NULL REFERENCES shops (id),
    refund_qty int NOT NULL CHECK (refund_qty > 0),
    refund_cent bigint NOT NULL CHECK (refund_cent >= 0),
    reason text NOT NULL,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'ARBITRATED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shop_id bigint NOT NULL DEFAULT 0,
    account_type text NOT NULL CHECK (account_type IN ('DEPOSIT', 'PENDING_SETTLE', 'AVAILABLE', 'PLATFORM_ESCROW', 'PLATFORM_COMMISSION', 'PLATFORM_SUBSIDY')),
    balance_cent bigint NOT NULL DEFAULT 0,
    frozen_cent bigint NOT NULL DEFAULT 0 CHECK (frozen_cent >= 0),
    UNIQUE (shop_id, account_type)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_no text NOT NULL UNIQUE,
    account_id bigint NOT NULL REFERENCES ledger_accounts (id),
    shop_id bigint NOT NULL DEFAULT 0,
    direction text NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount_cent bigint NOT NULL CHECK (amount_cent >= 0),
    biz_type text NOT NULL,
    biz_no text NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settlement_bills (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sub_order_no text NOT NULL UNIQUE REFERENCES sub_orders (sub_order_no),
    shop_id bigint NOT NULL REFERENCES shops (id),
    buyer_pay_cent bigint NOT NULL,
    platform_subsidy_cent bigint NOT NULL,
    refund_cent bigint NOT NULL DEFAULT 0,
    commission_cent bigint NOT NULL,
    net_to_shop_cent bigint NOT NULL,
    status text NOT NULL DEFAULT 'SETTLED' CHECK (status IN ('PENDING', 'SETTLED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS withdrawals (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    withdraw_no text NOT NULL UNIQUE,
    shop_id bigint NOT NULL REFERENCES shops (id),
    amount_cent bigint NOT NULL CHECK (amount_cent > 0),
    bank_masked text NOT NULL,
    status text NOT NULL DEFAULT 'PROCESSING' CHECK (status IN ('PROCESSING', 'COMPLETED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_tasks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    biz_type text NOT NULL CHECK (biz_type IN ('MERCHANT_ONBOARD', 'ITEM_PUBLISH')),
    biz_id bigint NOT NULL,
    target_title text NOT NULL,
    detail text NOT NULL DEFAULT '',
    risk_score int NOT NULL DEFAULT 0,
    hit_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'AUTO_APPROVED', 'APPROVED', 'REJECTED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id bigint NOT NULL REFERENCES audit_tasks (id),
    operator_id bigint NOT NULL REFERENCES users (id),
    decision text NOT NULL,
    reason text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dispute_cases (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sub_order_no text NOT NULL REFERENCES sub_orders (sub_order_no),
    refund_order_id bigint NOT NULL REFERENCES refund_orders (id),
    shop_id bigint NOT NULL REFERENCES shops (id),
    amount_cent bigint NOT NULL CHECK (amount_cent >= 0),
    buyer_claim text NOT NULL,
    merchant_resp text NOT NULL DEFAULT '',
    winner text NOT NULL DEFAULT '',
    deduct_deposit_cent bigint NOT NULL DEFAULT 0,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shop_punishments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shop_id bigint NOT NULL REFERENCES shops (id),
    action text NOT NULL CHECK (action IN ('LIMIT_TRAFFIC', 'FREEZE', 'CLOSE')),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    buyer_id bigint NOT NULL,
    idem_key text NOT NULL,
    request_hash text NOT NULL,
    pay_order_no text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (buyer_id, idem_key)
);
