package data

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/De3trvctions/Stallink/internal/domain"
)

func (s *PGStore) SearchPublicSPUs(ctx context.Context, f SearchItemsFilter) ([]domain.SPU, int, error) {
	if f.Page <= 0 {
		f.Page = 1
	}
	if f.Size <= 0 || f.Size > 50 {
		f.Size = 20
	}
	offset := (f.Page - 1) * f.Size
	orderBy := "sp.sales_30d DESC, sp.id DESC"
	switch f.Sort {
	case "price_asc":
		orderBy = "sp.min_price_cent ASC, sp.id DESC"
	case "price_desc":
		orderBy = "sp.min_price_cent DESC, sp.id DESC"
	case "newest":
		orderBy = "sp.id DESC"
	}

	q := "%" + strings.TrimSpace(f.Query) + "%"
	var total int
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		FROM spus sp
		JOIN shops sh ON sh.id = sp.shop_id
		WHERE sp.audit_status = 'APPROVED' AND sp.sale_status = 'ON_SALE' AND sh.status = 'ACTIVE'
			AND ($1 = '%%' OR sp.title ILIKE $1 OR sh.name ILIKE $1)
			AND ($2 = 0 OR sp.back_cat_id = $2)
			AND ($3 = 0 OR EXISTS (
				SELECT 1 FROM front_back_category_rels rel WHERE rel.front_cat_id = $3 AND rel.back_cat_id = sp.back_cat_id
			))`, q, f.BackCatID, f.FrontCatID,
	).Scan(&total); err != nil {
		return nil, 0, mapPGError(err)
	}

	rows, err := s.pool.Query(ctx, `
		SELECT sp.id, sp.shop_id, sh.name, sh.slug, sp.back_cat_id, sp.title, sp.subtitle,
			sp.images_json, sp.key_attrs_json, sp.freight_template, sp.audit_status, sp.sale_status,
			sp.min_price_cent, sp.sales_30d, sp.created_at
		FROM spus sp
		JOIN shops sh ON sh.id = sp.shop_id
		WHERE sp.audit_status = 'APPROVED' AND sp.sale_status = 'ON_SALE' AND sh.status = 'ACTIVE'
			AND ($1 = '%%' OR sp.title ILIKE $1 OR sh.name ILIKE $1)
			AND ($2 = 0 OR sp.back_cat_id = $2)
			AND ($3 = 0 OR EXISTS (
				SELECT 1 FROM front_back_category_rels rel WHERE rel.front_cat_id = $3 AND rel.back_cat_id = sp.back_cat_id
			))
		ORDER BY `+orderBy+`
		LIMIT $4 OFFSET $5`, q, f.BackCatID, f.FrontCatID, f.Size, offset)
	if err != nil {
		return nil, 0, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.SPU
	for rows.Next() {
		spu, err := scanSPURow(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, spu)
	}
	return out, total, rows.Err()
}

func (s *PGStore) ListShopSPUs(ctx context.Context, shopID int64, includeUnpublished bool) ([]domain.SPU, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT sp.id, sp.shop_id, sh.name, sh.slug, sp.back_cat_id, sp.title, sp.subtitle,
			sp.images_json, sp.key_attrs_json, sp.freight_template, sp.audit_status, sp.sale_status,
			sp.min_price_cent, sp.sales_30d, sp.created_at
		FROM spus sp
		JOIN shops sh ON sh.id = sp.shop_id
		WHERE sp.shop_id = $1 AND ($2 = true OR (sp.audit_status = 'APPROVED' AND sp.sale_status = 'ON_SALE'))
		ORDER BY sp.id DESC`, shopID, includeUnpublished)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.SPU
	for rows.Next() {
		spu, err := scanSPURow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, spu)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		skus, err := s.listSKUsBySPU(ctx, out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].SKUs = skus
	}
	return out, nil
}

func (s *PGStore) GetSPUDetail(ctx context.Context, spuID int64) (domain.SPU, domain.Shop, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT sp.id, sp.shop_id, sh.name, sh.slug, sp.back_cat_id, sp.title, sp.subtitle,
			sp.images_json, sp.key_attrs_json, sp.freight_template, sp.audit_status, sp.sale_status,
			sp.min_price_cent, sp.sales_30d, sp.created_at
		FROM spus sp
		JOIN shops sh ON sh.id = sp.shop_id
		WHERE sp.id = $1`, spuID)
	if err != nil {
		return domain.SPU{}, domain.Shop{}, mapPGError(err)
	}
	defer rows.Close()

	if !rows.Next() {
		return domain.SPU{}, domain.Shop{}, domain.ErrNotFound
	}
	spu, err := scanSPURow(rows)
	if err != nil {
		return domain.SPU{}, domain.Shop{}, err
	}
	rows.Close()

	skus, err := s.listSKUsBySPU(ctx, spu.ID)
	if err != nil {
		return domain.SPU{}, domain.Shop{}, err
	}
	spu.SKUs = skus

	shop, err := s.GetShopByID(ctx, spu.ShopID)
	if err != nil {
		return domain.SPU{}, domain.Shop{}, err
	}
	return spu, shop, nil
}

func (s *PGStore) listSKUsBySPU(ctx context.Context, spuID int64) ([]domain.SKU, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, spu_id, shop_id, spec_json, spec_label, price_cent, stock_available, stock_locked, sku_code
		FROM skus WHERE spu_id = $1 ORDER BY id ASC`, spuID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.SKU
	for rows.Next() {
		var sk domain.SKU
		if err := rows.Scan(&sk.ID, &sk.SPUID, &sk.ShopID, &sk.Spec, &sk.SpecLabel, &sk.PriceCent, &sk.StockAvailable, &sk.StockLocked, &sk.SKUCode); err != nil {
			return nil, err
		}
		out = append(out, sk)
	}
	return out, rows.Err()
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanSPURow(rs rowScanner) (domain.SPU, error) {
	var spu domain.SPU
	var imgsRaw []byte
	if err := rs.Scan(
		&spu.ID, &spu.ShopID, &spu.ShopName, &spu.ShopSlug, &spu.BackCatID, &spu.Title, &spu.Subtitle,
		&imgsRaw, &spu.KeyAttrs, &spu.FreightTpl, &spu.AuditStatus, &spu.SaleStatus,
		&spu.MinPriceCent, &spu.Sales30d, &spu.CreatedAt,
	); err != nil {
		return domain.SPU{}, err
	}
	_ = json.Unmarshal(imgsRaw, &spu.Images)
	return spu, nil
}

func (s *PGStore) CreateSPU(ctx context.Context, spu domain.SPU) (domain.SPU, error) {
	var authorized bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM shop_category_auths WHERE shop_id = $1 AND back_cat_id = $2 AND audit_status = 'APPROVED')`,
		spu.ShopID, spu.BackCatID,
	).Scan(&authorized); err != nil {
		return domain.SPU{}, mapPGError(err)
	}
	if !authorized {
		return domain.SPU{}, domain.ErrForbidden
	}

	imgsRaw, _ := json.Marshal(spu.Images)
	attrs := spu.KeyAttrs
	if len(attrs) == 0 {
		attrs = json.RawMessage(`{}`)
	}
	if spu.FreightTpl == "" {
		spu.FreightTpl = "全国包邮"
	}

	var out domain.SPU
	var imgsOut []byte
	err := s.pool.QueryRow(ctx, `
		INSERT INTO spus (shop_id, back_cat_id, title, subtitle, images_json, key_attrs_json, freight_template, audit_status, sale_status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'DRAFT', 'OFF_SHELF')
		RETURNING id, shop_id, back_cat_id, title, subtitle, images_json, key_attrs_json, freight_template, audit_status, sale_status, min_price_cent, sales_30d, created_at`,
		spu.ShopID, spu.BackCatID, spu.Title, spu.Subtitle, imgsRaw, []byte(attrs), spu.FreightTpl,
	).Scan(
		&out.ID, &out.ShopID, &out.BackCatID, &out.Title, &out.Subtitle, &imgsOut, &out.KeyAttrs,
		&out.FreightTpl, &out.AuditStatus, &out.SaleStatus, &out.MinPriceCent, &out.Sales30d, &out.CreatedAt,
	)
	if err != nil {
		return domain.SPU{}, mapPGError(err)
	}
	_ = json.Unmarshal(imgsOut, &out.Images)
	return out, nil
}

func (s *PGStore) UpsertSKUs(ctx context.Context, shopID, spuID int64, skus []SKUInput) ([]domain.SKU, error) {
	if len(skus) == 0 {
		return nil, domain.ErrInvalidInput
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var ownerShopID int64
	if err := tx.QueryRow(ctx, `SELECT shop_id FROM spus WHERE id = $1 FOR UPDATE`, spuID).Scan(&ownerShopID); err != nil {
		return nil, mapPGError(err)
	}
	if ownerShopID != shopID {
		return nil, domain.ErrForbidden
	}

	if _, err := tx.Exec(ctx, `DELETE FROM skus WHERE spu_id = $1`, spuID); err != nil {
		return nil, mapPGError(err)
	}

	minPrice := skus[0].PriceCent
	out := make([]domain.SKU, 0, len(skus))
	for _, in := range skus {
		if in.PriceCent <= 0 || in.Stock < 0 || strings.TrimSpace(in.SpecLabel) == "" {
			return nil, domain.ErrInvalidInput
		}
		if in.PriceCent < minPrice {
			minPrice = in.PriceCent
		}
		spec := in.Spec
		if len(spec) == 0 {
			spec = json.RawMessage(`{}`)
		}
		var sk domain.SKU
		if err := tx.QueryRow(ctx, `
			INSERT INTO skus (spu_id, shop_id, spec_json, spec_label, price_cent, stock_available, stock_locked, sku_code)
			VALUES ($1, $2, $3, $4, $5, $6, 0, $7)
			RETURNING id, spu_id, shop_id, spec_json, spec_label, price_cent, stock_available, stock_locked, sku_code`,
			spuID, shopID, []byte(spec), in.SpecLabel, in.PriceCent, in.Stock, in.SKUCode,
		).Scan(&sk.ID, &sk.SPUID, &sk.ShopID, &sk.Spec, &sk.SpecLabel, &sk.PriceCent, &sk.StockAvailable, &sk.StockLocked, &sk.SKUCode); err != nil {
			return nil, mapPGError(err)
		}
		out = append(out, sk)
	}

	if _, err := tx.Exec(ctx, `UPDATE spus SET min_price_cent = $1, updated_at = now() WHERE id = $2`, minPrice, spuID); err != nil {
		return nil, mapPGError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *PGStore) SubmitSPUAudit(ctx context.Context, shopID, spuID int64, autoApprove bool) (domain.AuditTask, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.AuditTask{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var ownerShopID int64
	var title string
	var skuCount int
	if err := tx.QueryRow(ctx, `
		SELECT sp.shop_id, sp.title, (SELECT count(*) FROM skus k WHERE k.spu_id = sp.id)
		FROM spus sp WHERE sp.id = $1 FOR UPDATE`, spuID,
	).Scan(&ownerShopID, &title, &skuCount); err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}
	if ownerShopID != shopID {
		return domain.AuditTask{}, domain.ErrForbidden
	}
	if skuCount == 0 {
		return domain.AuditTask{}, domain.ErrInvalidState
	}

	taskStatus := "PENDING"
	spuAudit := domain.AuditPending
	spuSale := domain.SaleOffShelf
	if autoApprove {
		taskStatus = "AUTO_APPROVED"
		spuAudit = domain.AuditApproved
		spuSale = domain.SaleOnSale
	}

	if _, err := tx.Exec(ctx, `UPDATE spus SET audit_status = $1, sale_status = $2, updated_at = now() WHERE id = $3`, spuAudit, spuSale, spuID); err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}

	var t domain.AuditTask
	var rulesRaw []byte
	if err := tx.QueryRow(ctx, `
		INSERT INTO audit_tasks (biz_type, biz_id, target_title, detail, risk_score, hit_rules_json, status)
		VALUES ('ITEM_PUBLISH', $1, $2, $3, 12, '["基础图文机审通过"]'::jsonb, $4)
		RETURNING id, biz_type, biz_id, target_title, detail, risk_score, hit_rules_json, status, created_at`,
		spuID, title, fmt.Sprintf("shop_id=%d · %d 个SKU", shopID, skuCount), taskStatus,
	).Scan(&t.ID, &t.BizType, &t.BizID, &t.TargetTitle, &t.Detail, &t.RiskScore, &rulesRaw, &t.Status, &t.CreatedAt); err != nil {
		return domain.AuditTask{}, mapPGError(err)
	}
	_ = json.Unmarshal(rulesRaw, &t.HitRules)

	if err := tx.Commit(ctx); err != nil {
		return domain.AuditTask{}, err
	}
	return t, nil
}

func (s *PGStore) SetSPUSaleStatus(ctx context.Context, shopID, spuID int64, saleStatus string) error {
	if saleStatus != domain.SaleOnSale && saleStatus != domain.SaleOffShelf {
		return domain.ErrInvalidInput
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE spus SET sale_status = $1, updated_at = now()
		WHERE id = $2 AND shop_id = $3 AND audit_status = 'APPROVED'`,
		saleStatus, spuID, shopID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrInvalidState
	}
	return nil
}

func (s *PGStore) ListSPUReviews(ctx context.Context, spuID int64) ([]domain.Review, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, spu_id, sub_order_no, buyer_id, buyer_alias, spec_label, rating, comment, merchant_reply, created_at
		FROM reviews WHERE spu_id = $1 ORDER BY id DESC`, spuID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.Review
	for rows.Next() {
		var r domain.Review
		if err := rows.Scan(&r.ID, &r.SPUID, &r.SubOrderNo, &r.BuyerID, &r.BuyerAlias, &r.SpecLabel, &r.Rating, &r.Comment, &r.MerchantRep, &r.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *PGStore) CreateReview(ctx context.Context, buyerID, spuID int64, subOrderNo string, rating int, comment string) (domain.Review, error) {
	var specLabel string
	err := s.pool.QueryRow(ctx, `
		SELECT oi.spec_label
		FROM sub_orders so
		JOIN order_items oi ON oi.sub_order_no = so.sub_order_no
		WHERE so.sub_order_no = $1 AND so.buyer_id = $2 AND so.status = 'COMPLETED' AND oi.spu_id = $3
		LIMIT 1`, subOrderNo, buyerID, spuID,
	).Scan(&specLabel)
	if err != nil {
		return domain.Review{}, mapPGError(err)
	}

	alias := fmt.Sprintf("买家#%d", buyerID)
	var r domain.Review
	err = s.pool.QueryRow(ctx, `
		INSERT INTO reviews (spu_id, sub_order_no, buyer_id, buyer_alias, spec_label, rating, comment)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, spu_id, sub_order_no, buyer_id, buyer_alias, spec_label, rating, comment, merchant_reply, created_at`,
		spuID, subOrderNo, buyerID, alias, specLabel, rating, comment,
	).Scan(&r.ID, &r.SPUID, &r.SubOrderNo, &r.BuyerID, &r.BuyerAlias, &r.SpecLabel, &r.Rating, &r.Comment, &r.MerchantRep, &r.CreatedAt)
	if err != nil {
		return domain.Review{}, mapPGError(err)
	}
	return r, nil
}
