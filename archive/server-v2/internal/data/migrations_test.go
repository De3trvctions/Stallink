package data

import (
	"strings"
	"testing"
)

func TestEmbeddedMigrations(t *testing.T) {
	raw, err := migrationFS.ReadFile("migrations/001_marketplace_init.sql")
	if err != nil {
		t.Fatalf("read embedded migration: %v", err)
	}
	sql := string(raw)
	requiredTables := []string{
		"users",
		"user_addresses",
		"back_categories",
		"front_categories",
		"category_rules",
		"category_attr_defs",
		"shops",
		"merchant_applications",
		"shop_category_auths",
		"spus",
		"skus",
		"cart_items",
		"coupon_templates",
		"user_coupons",
		"pay_orders",
		"sub_orders",
		"order_items",
		"reviews",
		"refund_orders",
		"ledger_accounts",
		"ledger_entries",
		"settlement_bills",
		"withdrawals",
		"audit_tasks",
		"audit_logs",
		"dispute_cases",
		"shop_punishments",
		"idempotency_keys",
	}
	for _, tbl := range requiredTables {
		if !strings.Contains(sql, "CREATE TABLE IF NOT EXISTS "+tbl) {
			t.Fatalf("missing table %s in 001_marketplace_init.sql", tbl)
		}
	}
}
