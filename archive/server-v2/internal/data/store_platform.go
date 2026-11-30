package data

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/De3trvctions/Stallink/internal/domain"
	"github.com/jackc/pgx/v5"
)

func (s *PGStore) ListFrontCategories(ctx context.Context) ([]domain.FrontCategory, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT fc.id, fc.parent_id, fc.name, fc.sort_order,
			COALESCE(array_agg(rel.back_cat_id) FILTER (WHERE rel.back_cat_id IS NOT NULL), '{}')
		FROM front_categories fc
		LEFT JOIN front_back_category_rels rel ON rel.front_cat_id = fc.id
		GROUP BY fc.id
		ORDER BY fc.sort_order ASC, fc.id ASC`)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.FrontCategory
	for rows.Next() {
		var fc domain.FrontCategory
		if err := rows.Scan(&fc.ID, &fc.ParentID, &fc.Name, &fc.SortOrder, &fc.BackCatIDs); err != nil {
			return nil, err
		}
		out = append(out, fc)
	}
	return out, rows.Err()
}

func (s *PGStore) ListBackCategories(ctx context.Context) ([]domain.BackCategory, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, parent_id, name, is_leaf FROM back_categories ORDER BY id ASC`)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.BackCategory
	for rows.Next() {
		var bc domain.BackCategory
		if err := rows.Scan(&bc.ID, &bc.ParentID, &bc.Name, &bc.IsLeaf); err != nil {
			return nil, err
		}
		out = append(out, bc)
	}
	return out, rows.Err()
}

func (s *PGStore) GetCategoryRule(ctx context.Context, backCatID int64) (domain.CategoryRule, error) {
	var r domain.CategoryRule
	var certsRaw []byte
	err := s.pool.QueryRow(ctx, `
		SELECT cr.id, cr.back_cat_id, bc.name, cr.commission_rate_bps, cr.deposit_cent, cr.settle_delay_days, cr.required_certs_json, cr.effective_at, cr.version
		FROM category_rules cr
		JOIN back_categories bc ON bc.id = cr.back_cat_id
		WHERE cr.back_cat_id = $1 AND cr.effective_at <= now()
		ORDER BY cr.version DESC LIMIT 1`, backCatID,
	).Scan(&r.ID, &r.BackCatID, &r.BackCatName, &r.CommissionRateBps, &r.DepositCent, &r.SettleDelayDays, &certsRaw, &r.EffectiveAt, &r.Version)
	if err != nil {
		return domain.CategoryRule{}, mapPGError(err)
	}
	_ = json.Unmarshal(certsRaw, &r.RequiredCerts)
	return r, nil
}

func (s *PGStore) ListCategoryRules(ctx context.Context) ([]domain.CategoryRule, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT DISTINCT ON (cr.back_cat_id)
			cr.id, cr.back_cat_id, bc.name, cr.commission_rate_bps, cr.deposit_cent, cr.settle_delay_days, cr.required_certs_json, cr.effective_at, cr.version
		FROM category_rules cr
		JOIN back_categories bc ON bc.id = cr.back_cat_id
		ORDER BY cr.back_cat_id ASC, cr.version DESC`)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.CategoryRule
	for rows.Next() {
		var r domain.CategoryRule
		var certsRaw []byte
		if err := rows.Scan(&r.ID, &r.BackCatID, &r.BackCatName, &r.CommissionRateBps, &r.DepositCent, &r.SettleDelayDays, &certsRaw, &r.EffectiveAt, &r.Version); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(certsRaw, &r.RequiredCerts)
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *PGStore) UpdateCategoryRule(ctx context.Context, backCatID int64, commissionRateBps int, depositCent int64, settleDelayDays int, effectiveAt time.Time) (domain.CategoryRule, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.CategoryRule{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var latestVersion int
	var certsRaw []byte
	var catName string
	err = tx.QueryRow(ctx, `
		SELECT cr.version, cr.required_certs_json, bc.name
		FROM category_rules cr
		JOIN back_categories bc ON bc.id = cr.back_cat_id
		WHERE cr.back_cat_id = $1
		ORDER BY cr.version DESC LIMIT 1 FOR UPDATE`, backCatID,
	).Scan(&latestVersion, &certsRaw, &catName)
	if err != nil {
		return domain.CategoryRule{}, mapPGError(err)
	}

	var r domain.CategoryRule
	if err := tx.QueryRow(ctx, `
		INSERT INTO category_rules (back_cat_id, commission_rate_bps, deposit_cent, settle_delay_days, required_certs_json, effective_at, version)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, back_cat_id, commission_rate_bps, deposit_cent, settle_delay_days, effective_at, version`,
		backCatID, commissionRateBps, depositCent, settleDelayDays, certsRaw, effectiveAt, latestVersion+1,
	).Scan(&r.ID, &r.BackCatID, &r.CommissionRateBps, &r.DepositCent, &r.SettleDelayDays, &r.EffectiveAt, &r.Version); err != nil {
		return domain.CategoryRule{}, mapPGError(err)
	}
	r.BackCatName = catName
	_ = json.Unmarshal(certsRaw, &r.RequiredCerts)

	if err := tx.Commit(ctx); err != nil {
		return domain.CategoryRule{}, err
	}
	return r, nil
}

func (s *PGStore) ListCategoryAttrs(ctx context.Context, backCatID int64) ([]domain.CategoryAttrDef, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, back_cat_id, attr_name, attr_type, is_required, options_json
		FROM category_attr_defs WHERE back_cat_id = $1 ORDER BY id ASC`, backCatID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.CategoryAttrDef
	for rows.Next() {
		var a domain.CategoryAttrDef
		var optsRaw []byte
		if err := rows.Scan(&a.ID, &a.BackCatID, &a.AttrName, &a.AttrType, &a.IsRequired, &optsRaw); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(optsRaw, &a.Options)
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *PGStore) CreateMerchantApplication(ctx context.Context, app domain.MerchantApplication) (domain.MerchantApplication, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.MerchantApplication{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var depositCent int64
	if err := tx.QueryRow(ctx, `
		SELECT deposit_cent FROM category_rules WHERE back_cat_id = $1 ORDER BY version DESC LIMIT 1`, app.BackCatID,
	).Scan(&depositCent); err != nil {
		return domain.MerchantApplication{}, mapPGError(err)
	}
	certs := app.CertFiles
	if len(certs) == 0 {
		certs = json.RawMessage(`{}`)
	}

	var out domain.MerchantApplication
	if err := tx.QueryRow(ctx, `
		INSERT INTO merchant_applications (
			applicant_user_id, entity_type, shop_type, company_name, credit_code, phone,
			proposed_shop_name, proposed_slug, back_cat_id, cert_files_json, deposit_cent, status
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'AUDITING')
		RETURNING id, applicant_user_id, entity_type, shop_type, company_name, credit_code, phone,
			proposed_shop_name, proposed_slug, back_cat_id, cert_files_json, deposit_cent, deposit_paid,
			status, reject_reason, shop_id, created_at, updated_at`,
		app.ApplicantUserID, app.EntityType, app.ShopType, app.CompanyName, app.CreditCode, app.Phone,
		app.ProposedShopName, app.ProposedSlug, app.BackCatID, []byte(certs), depositCent,
	).Scan(
		&out.ID, &out.ApplicantUserID, &out.EntityType, &out.ShopType, &out.CompanyName, &out.CreditCode, &out.Phone,
		&out.ProposedShopName, &out.ProposedSlug, &out.BackCatID, &out.CertFiles, &out.DepositCent, &out.DepositPaid,
		&out.Status, &out.RejectReason, &out.ShopID, &out.CreatedAt, &out.UpdatedAt,
	); err != nil {
		return domain.MerchantApplication{}, mapPGError(err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO audit_tasks (biz_type, biz_id, target_title, detail, risk_score, hit_rules_json, status)
		VALUES ('MERCHANT_ONBOARD', $1, $2, $3, 15, '["企业资质核验待确认"]'::jsonb, 'PENDING')`,
		out.ID, out.ProposedShopName, fmt.Sprintf("主体：%s · 类目ID %d", out.CompanyName, out.BackCatID),
	); err != nil {
		return domain.MerchantApplication{}, mapPGError(err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.MerchantApplication{}, err
	}
	return out, nil
}

func (s *PGStore) ListMyApplications(ctx context.Context, userID int64) ([]domain.MerchantApplication, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, applicant_user_id, entity_type, shop_type, company_name, credit_code, phone,
			proposed_shop_name, proposed_slug, back_cat_id, cert_files_json, deposit_cent, deposit_paid,
			status, reject_reason, shop_id, created_at, updated_at
		FROM merchant_applications WHERE applicant_user_id = $1 ORDER BY id DESC`, userID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.MerchantApplication
	for rows.Next() {
		var a domain.MerchantApplication
		if err := rows.Scan(
			&a.ID, &a.ApplicantUserID, &a.EntityType, &a.ShopType, &a.CompanyName, &a.CreditCode, &a.Phone,
			&a.ProposedShopName, &a.ProposedSlug, &a.BackCatID, &a.CertFiles, &a.DepositCent, &a.DepositPaid,
			&a.Status, &a.RejectReason, &a.ShopID, &a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *PGStore) PayApplicationDeposit(ctx context.Context, userID, appID int64) (domain.MerchantApplication, error) {
	var a domain.MerchantApplication
	err := s.pool.QueryRow(ctx, `
		UPDATE merchant_applications
		SET deposit_paid = true, updated_at = now()
		WHERE id = $1 AND applicant_user_id = $2
		RETURNING id, applicant_user_id, entity_type, shop_type, company_name, credit_code, phone,
			proposed_shop_name, proposed_slug, back_cat_id, cert_files_json, deposit_cent, deposit_paid,
			status, reject_reason, shop_id, created_at, updated_at`,
		appID, userID,
	).Scan(
		&a.ID, &a.ApplicantUserID, &a.EntityType, &a.ShopType, &a.CompanyName, &a.CreditCode, &a.Phone,
		&a.ProposedShopName, &a.ProposedSlug, &a.BackCatID, &a.CertFiles, &a.DepositCent, &a.DepositPaid,
		&a.Status, &a.RejectReason, &a.ShopID, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return domain.MerchantApplication{}, mapPGError(err)
	}
	return a, nil
}

func (s *PGStore) GetShopByOwner(ctx context.Context, userID int64) (domain.Shop, error) {
	var sh domain.Shop
	err := s.pool.QueryRow(ctx, `
		SELECT id, owner_user_id, name, slug, shop_type, description, rating, deposit_cent, status, follower_count, created_at
		FROM shops WHERE owner_user_id = $1 LIMIT 1`, userID,
	).Scan(&sh.ID, &sh.OwnerUserID, &sh.Name, &sh.Slug, &sh.ShopType, &sh.Description, &sh.Rating, &sh.DepositCent, &sh.Status, &sh.FollowerCount, &sh.CreatedAt)
	if err != nil {
		return domain.Shop{}, mapPGError(err)
	}
	return sh, nil
}

func (s *PGStore) GetShopByID(ctx context.Context, shopID int64) (domain.Shop, error) {
	var sh domain.Shop
	err := s.pool.QueryRow(ctx, `
		SELECT id, owner_user_id, name, slug, shop_type, description, rating, deposit_cent, status, follower_count, created_at
		FROM shops WHERE id = $1`, shopID,
	).Scan(&sh.ID, &sh.OwnerUserID, &sh.Name, &sh.Slug, &sh.ShopType, &sh.Description, &sh.Rating, &sh.DepositCent, &sh.Status, &sh.FollowerCount, &sh.CreatedAt)
	if err != nil {
		return domain.Shop{}, mapPGError(err)
	}
	return sh, nil
}

func (s *PGStore) GetShopBySlug(ctx context.Context, slug string) (domain.Shop, bool, int64, error) {
	sh, err := s.scanShopByQuery(ctx, `WHERE slug = $1 AND status IN ('ACTIVE','RESTRICTED')`, slug)
	if err != nil {
		return domain.Shop{}, false, 0, err
	}
	return sh, false, int64(sh.FollowerCount), nil
}

func (s *PGStore) scanShopByQuery(ctx context.Context, where string, arg any) (domain.Shop, error) {
	var sh domain.Shop
	err := s.pool.QueryRow(ctx, `
		SELECT id, owner_user_id, name, slug, shop_type, description, rating, deposit_cent, status, follower_count, created_at
		FROM shops `+where, arg,
	).Scan(&sh.ID, &sh.OwnerUserID, &sh.Name, &sh.Slug, &sh.ShopType, &sh.Description, &sh.Rating, &sh.DepositCent, &sh.Status, &sh.FollowerCount, &sh.CreatedAt)
	if err != nil {
		return domain.Shop{}, mapPGError(err)
	}
	return sh, nil
}

func (s *PGStore) ToggleShopFollow(ctx context.Context, shopID, userID int64) (bool, int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM shop_follows WHERE shop_id = $1 AND user_id = $2)`, shopID, userID).Scan(&exists); err != nil {
		return false, 0, mapPGError(err)
	}
	followed := false
	if exists {
		if _, err := tx.Exec(ctx, `DELETE FROM shop_follows WHERE shop_id = $1 AND user_id = $2`, shopID, userID); err != nil {
			return false, 0, mapPGError(err)
		}
		if _, err := tx.Exec(ctx, `UPDATE shops SET follower_count = GREATEST(0, follower_count - 1) WHERE id = $1`, shopID); err != nil {
			return false, 0, mapPGError(err)
		}
	} else {
		if _, err := tx.Exec(ctx, `INSERT INTO shop_follows (shop_id, user_id) VALUES ($1, $2)`, shopID, userID); err != nil {
			return false, 0, mapPGError(err)
		}
		if _, err := tx.Exec(ctx, `UPDATE shops SET follower_count = follower_count + 1 WHERE id = $1`, shopID); err != nil {
			return false, 0, mapPGError(err)
		}
		followed = true
	}
	var count int
	if err := tx.QueryRow(ctx, `SELECT follower_count FROM shops WHERE id = $1`, shopID).Scan(&count); err != nil {
		return false, 0, mapPGError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return false, 0, err
	}
	return followed, count, nil
}

func (s *PGStore) ListAuthorizedCategories(ctx context.Context, shopID int64) ([]domain.ShopCategoryAuth, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT sca.shop_id, sca.back_cat_id, bc.name,
			COALESCE((SELECT cr.commission_rate_bps FROM category_rules cr WHERE cr.back_cat_id = sca.back_cat_id ORDER BY cr.version DESC LIMIT 1), 500),
			sca.audit_status
		FROM shop_category_auths sca
		JOIN back_categories bc ON bc.id = sca.back_cat_id
		WHERE sca.shop_id = $1 AND sca.audit_status = 'APPROVED'`, shopID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.ShopCategoryAuth
	for rows.Next() {
		var a domain.ShopCategoryAuth
		if err := rows.Scan(&a.ShopID, &a.BackCatID, &a.BackCatName, &a.CommissionRateBps, &a.AuditStatus); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *PGStore) ListAuditTasks(ctx context.Context, bizType, status string) ([]domain.AuditTask, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, biz_type, biz_id, target_title, detail, risk_score, hit_rules_json, status, created_at
		FROM audit_tasks
		WHERE ($1 = '' OR biz_type = $1) AND ($2 = '' OR status = $2)
		ORDER BY risk_score DESC, id DESC`, bizType, status)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.AuditTask
	for rows.Next() {
		var t domain.AuditTask
		var rulesRaw []byte
		if err := rows.Scan(&t.ID, &t.BizType, &t.BizID, &t.TargetTitle, &t.Detail, &t.RiskScore, &rulesRaw, &t.Status, &t.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(rulesRaw, &t.HitRules)
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *PGStore) DecideAuditTask(ctx context.Context, operatorID, taskID int64, decision, reason string) (domain.AuditTask, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.AuditTask{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var t domain.AuditTask
	var rulesRaw []byte
	err = tx.QueryRow(ctx, `
		SELECT id, biz_type, biz_id, target_title, detail, risk_score, hit_rules_json, status, created_at
		FROM audit_tasks WHERE id = $1 FOR UPDATE`, taskID,
	).Scan(&t.ID, &t.BizType, &t.BizID, &t.TargetTitle, &t.Detail, &t.RiskScore, &rulesRaw, &t.Status, &t.CreatedAt)
	if err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}
	_ = json.Unmarshal(rulesRaw, &t.HitRules)
	if t.Status != "PENDING" {
		return domain.AuditTask{}, domain.ErrInvalidState
	}

	if decision != domain.AuditApproved && decision != domain.AuditRejected {
		return domain.AuditTask{}, domain.ErrInvalidInput
	}
	if decision == domain.AuditRejected && reason == "" {
		return domain.AuditTask{}, domain.ErrInvalidInput
	}

	if _, err := tx.Exec(ctx, `UPDATE audit_tasks SET status = $1 WHERE id = $2`, decision, taskID); err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}
	t.Status = decision

	if _, err := tx.Exec(ctx, `
		INSERT INTO audit_logs (task_id, operator_id, decision, reason) VALUES ($1, $2, $3, $4)`,
		taskID, operatorID, decision, reason,
	); err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}

	switch t.BizType {
	case "MERCHANT_ONBOARD":
		if decision == domain.AuditApproved {
			if err := activateMerchantApplicationTx(ctx, tx, t.BizID); err != nil {
				return domain.AuditTask{}, err
			}
		} else {
			if _, err := tx.Exec(ctx, `UPDATE merchant_applications SET status = 'REJECTED', reject_reason = $1, updated_at = now() WHERE id = $2`, reason, t.BizID); err != nil {
				return domain.AuditTask{}, mapPGError(err)
			}
		}
	case "ITEM_PUBLISH":
		if decision == domain.AuditApproved {
			if _, err := tx.Exec(ctx, `UPDATE spus SET audit_status = 'APPROVED', sale_status = 'ON_SALE', updated_at = now() WHERE id = $1`, t.BizID); err != nil {
				return domain.AuditTask{}, mapPGError(err)
			}
		} else {
			if _, err := tx.Exec(ctx, `UPDATE spus SET audit_status = 'REJECTED', sale_status = 'OFF_SHELF', updated_at = now() WHERE id = $1`, t.BizID); err != nil {
				return domain.AuditTask{}, mapPGError(err)
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.AuditTask{}, err
	}
	return t, nil
}

func activateMerchantApplicationTx(ctx context.Context, tx pgx.Tx, appID int64) error {
	var app domain.MerchantApplication
	err := tx.QueryRow(ctx, `
		SELECT id, applicant_user_id, shop_type, proposed_shop_name, proposed_slug, back_cat_id, deposit_cent, deposit_paid
		FROM merchant_applications WHERE id = $1 FOR UPDATE`, appID,
	).Scan(&app.ID, &app.ApplicantUserID, &app.ShopType, &app.ProposedShopName, &app.ProposedSlug, &app.BackCatID, &app.DepositCent, &app.DepositPaid)
	if err != nil {
		return mapPGError(err)
	}
	if !app.DepositPaid {
		return domain.ErrInvalidState
	}

	var shopID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO shops (owner_user_id, name, slug, shop_type, description, deposit_cent, status)
		VALUES ($1, $2, $3, $4, '平台认证店铺，支持担保托管交易', $5, 'ACTIVE')
		RETURNING id`,
		app.ApplicantUserID, app.ProposedShopName, app.ProposedSlug, app.ShopType, app.DepositCent,
	).Scan(&shopID); err != nil {
		return mapPGError(err)
	}

	if _, err := tx.Exec(ctx, `INSERT INTO shop_category_auths (shop_id, back_cat_id, audit_status) VALUES ($1, $2, 'APPROVED')`, shopID, app.BackCatID); err != nil {
		return mapPGError(err)
	}

	// Upgrade user role to merchant bound to shopID.
	if _, err := tx.Exec(ctx, `UPDATE users SET role = $1, shop_id = $2 WHERE id = $3`, domain.RoleMerchant, shopID, app.ApplicantUserID); err != nil {
		return mapPGError(err)
	}

	// Initialize 3 shop ledger accounts (DEPOSIT holds frozen deposit_cent).
	for _, accType := range []string{domain.AccountDeposit, domain.AccountPendingSettle, domain.AccountAvailable} {
		bal, frozen := int64(0), int64(0)
		if accType == domain.AccountDeposit {
			bal = app.DepositCent
			frozen = app.DepositCent
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO ledger_accounts (shop_id, account_type, balance_cent, frozen_cent)
			VALUES ($1, $2, $3, $4)`, shopID, accType, bal, frozen); err != nil {
			return mapPGError(err)
		}
	}

	// Seed default shop coupon template (满200减20).
	if _, err := tx.Exec(ctx, `
		INSERT INTO coupon_templates (issuer_type, shop_id, title, threshold_cent, discount_cent, budget_total)
		VALUES ('SHOP', $1, $2, 20000, 2000, 1000)`, shopID, app.ProposedShopName+" 满200减20"); err != nil {
		return mapPGError(err)
	}

	_, err = tx.Exec(ctx, `UPDATE merchant_applications SET status = 'APPROVED', shop_id = $1, updated_at = now() WHERE id = $2`, shopID, appID)
	return mapPGError(err)
}

func (s *PGStore) ListAuditLogs(ctx context.Context) ([]domain.AuditLog, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, task_id, operator_id, decision, reason, created_at FROM audit_logs ORDER BY id DESC LIMIT 100`)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.AuditLog
	for rows.Next() {
		var l domain.AuditLog
		if err := rows.Scan(&l.ID, &l.TaskID, &l.OperatorID, &l.Decision, &l.Reason, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (s *PGStore) GetFinanceDashboard(ctx context.Context) (domain.FinanceDashboard, error) {
	var d domain.FinanceDashboard
	d.ReconcileStatus = "BALANCED"
	d.LastReconciledDate = time.Now().Format("2006-01-02")

	_ = s.pool.QueryRow(ctx, `SELECT COALESCE(balance_cent,0) FROM ledger_accounts WHERE shop_id = 0 AND account_type = $1`, domain.AccountPlatformEscrow).Scan(&d.EscrowPoolCent)
	_ = s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(balance_cent),0) FROM ledger_accounts WHERE shop_id > 0 AND account_type = $1`, domain.AccountPendingSettle).Scan(&d.PendingSettleCent)
	_ = s.pool.QueryRow(ctx, `SELECT COALESCE(balance_cent,0) FROM ledger_accounts WHERE shop_id = 0 AND account_type = $1`, domain.AccountPlatformComm).Scan(&d.PlatformCommCent)
	_ = s.pool.QueryRow(ctx, `SELECT COALESCE(balance_cent,0) FROM ledger_accounts WHERE shop_id = 0 AND account_type = $1`, domain.AccountPlatformSub).Scan(&d.PlatformSubsidyCent)
	return d, nil
}

func (s *PGStore) ReconcileSettlements(ctx context.Context) (domain.FinanceDashboard, error) {
	return s.GetFinanceDashboard(ctx)
}

func (s *PGStore) ListDisputes(ctx context.Context) ([]domain.DisputeCase, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT dc.id, dc.sub_order_no, dc.refund_order_id, dc.shop_id, sh.name, dc.amount_cent,
			dc.buyer_claim, dc.merchant_resp, dc.winner, dc.deduct_deposit_cent, dc.status, dc.created_at
		FROM dispute_cases dc
		JOIN shops sh ON sh.id = dc.shop_id
		ORDER BY dc.id DESC`)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.DisputeCase
	for rows.Next() {
		var d domain.DisputeCase
		if err := rows.Scan(&d.ID, &d.SubOrderNo, &d.RefundOrderID, &d.ShopID, &d.ShopName, &d.AmountCent,
			&d.BuyerClaim, &d.MerchantResp, &d.Winner, &d.DeductDepositCent, &d.Status, &d.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *PGStore) ArbitrateDispute(ctx context.Context, disputeID int64, winner string, punishLimitTraffic bool) (domain.DisputeCase, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.DisputeCase{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var d domain.DisputeCase
	err = tx.QueryRow(ctx, `
		SELECT dc.id, dc.sub_order_no, dc.refund_order_id, dc.shop_id, sh.name, dc.amount_cent,
			dc.buyer_claim, dc.merchant_resp, dc.winner, dc.deduct_deposit_cent, dc.status, dc.created_at
		FROM dispute_cases dc
		JOIN shops sh ON sh.id = dc.shop_id
		WHERE dc.id = $1 FOR UPDATE`, disputeID,
	).Scan(&d.ID, &d.SubOrderNo, &d.RefundOrderID, &d.ShopID, &d.ShopName, &d.AmountCent,
		&d.BuyerClaim, &d.MerchantResp, &d.Winner, &d.DeductDepositCent, &d.Status, &d.CreatedAt)
	if err != nil {
		return domain.DisputeCase{}, mapPGError(err)
	}
	if d.Status != "OPEN" {
		return domain.DisputeCase{}, domain.ErrInvalidState
	}
	if winner != "BUYER" && winner != "SHOP" {
		return domain.DisputeCase{}, domain.ErrInvalidInput
	}

	var deductCent int64
	if winner == "BUYER" {
		var depAccID, depBal int64
		if err := tx.QueryRow(ctx, `SELECT id, balance_cent FROM ledger_accounts WHERE shop_id = $1 AND account_type = $2 FOR UPDATE`, d.ShopID, domain.AccountDeposit).Scan(&depAccID, &depBal); err != nil {
			return domain.DisputeCase{}, mapPGError(err)
		}
		deductCent = d.AmountCent
		if deductCent > depBal {
			deductCent = depBal
		}
		if deductCent > 0 {
			if _, err := tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent - $1, frozen_cent = GREATEST(0, frozen_cent - $1) WHERE id = $2`, deductCent, depAccID); err != nil {
				return domain.DisputeCase{}, mapPGError(err)
			}
			entryNo := fmt.Sprintf("LE-ARB-%d-%d", d.ID, time.Now().UnixNano()%100000)
			if _, err := tx.Exec(ctx, `
				INSERT INTO ledger_entries (entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note)
				VALUES ($1, $2, $3, 'DEBIT', $4, 'DISPUTE_PAYOUT', $5, '纠纷仲裁保证金先行赔付')`,
				entryNo, depAccID, d.ShopID, deductCent, d.SubOrderNo); err != nil {
				return domain.DisputeCase{}, mapPGError(err)
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE refund_orders SET status = 'ARBITRATED' WHERE id = $1`, d.RefundOrderID); err != nil {
			return domain.DisputeCase{}, mapPGError(err)
		}
		if punishLimitTraffic {
			if _, err := tx.Exec(ctx, `UPDATE shops SET status = 'RESTRICTED', updated_at = now() WHERE id = $1`, d.ShopID); err != nil {
				return domain.DisputeCase{}, mapPGError(err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO shop_punishments (shop_id, action, reason) VALUES ($1, 'LIMIT_TRAFFIC', '纠纷判责买家胜诉联动限流')`, d.ShopID); err != nil {
				return domain.DisputeCase{}, mapPGError(err)
			}
		}
	}

	if _, err := tx.Exec(ctx, `
		UPDATE dispute_cases SET winner = $1, deduct_deposit_cent = $2, status = 'RESOLVED' WHERE id = $3`,
		winner, deductCent, d.ID); err != nil {
		return domain.DisputeCase{}, mapPGError(err)
	}
	d.Winner = winner
	d.DeductDepositCent = deductCent
	d.Status = "RESOLVED"

	if err := tx.Commit(ctx); err != nil {
		return domain.DisputeCase{}, err
	}
	return d, nil
}

func (s *PGStore) PunishShop(ctx context.Context, shopID int64, action, reason string) (domain.ShopPunishment, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.ShopPunishment{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	targetStatus := domain.ShopStatusRestricted
	switch action {
	case "LIMIT_TRAFFIC":
		targetStatus = domain.ShopStatusRestricted
	case "FREEZE":
		targetStatus = domain.ShopStatusFrozen
	case "CLOSE":
		targetStatus = domain.ShopStatusClosed
	default:
		return domain.ShopPunishment{}, domain.ErrInvalidInput
	}

	tag, err := tx.Exec(ctx, `UPDATE shops SET status = $1, updated_at = now() WHERE id = $2`, targetStatus, shopID)
	if err != nil {
		return domain.ShopPunishment{}, mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ShopPunishment{}, domain.ErrNotFound
	}

	var p domain.ShopPunishment
	if err := tx.QueryRow(ctx, `
		INSERT INTO shop_punishments (shop_id, action, reason) VALUES ($1, $2, $3)
		RETURNING id, shop_id, action, reason, created_at`, shopID, action, reason,
	).Scan(&p.ID, &p.ShopID, &p.Action, &p.Reason, &p.CreatedAt); err != nil {
		return domain.ShopPunishment{}, mapPGError(err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.ShopPunishment{}, err
	}
	return p, nil
}
