package data

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/De3trvctions/Stallink/internal/domain"
	"github.com/jackc/pgx/v5"
)

func (s *PGStore) ListCart(ctx context.Context, buyerID int64) ([]domain.CartItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT ci.id, ci.buyer_id, ci.shop_id, sh.name, ci.spu_id, sp.title, sp.images_json,
			ci.sku_id, k.spec_label, k.price_cent, ci.quantity, ci.checked,
			COALESCE((SELECT cr.commission_rate_bps FROM category_rules cr WHERE cr.back_cat_id = sp.back_cat_id ORDER BY cr.version DESC LIMIT 1), 500)
		FROM cart_items ci
		JOIN shops sh ON sh.id = ci.shop_id
		JOIN spus sp ON sp.id = ci.spu_id
		JOIN skus k ON k.id = ci.sku_id
		WHERE ci.buyer_id = $1
		ORDER BY ci.shop_id ASC, ci.id ASC`, buyerID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.CartItem
	for rows.Next() {
		var c domain.CartItem
		var imgsRaw []byte
		if err := rows.Scan(&c.ID, &c.BuyerID, &c.ShopID, &c.ShopName, &c.SPUID, &c.Title, &imgsRaw, &c.SKUID, &c.SpecLabel, &c.PriceCent, &c.Quantity, &c.Checked, &c.Commission); err != nil {
			return nil, err
		}
		var imgs []string
		_ = json.Unmarshal(imgsRaw, &imgs)
		if len(imgs) > 0 {
			c.Image = imgs[0]
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *PGStore) AddCartItem(ctx context.Context, buyerID, skuID int64, qty int) (domain.CartItem, error) {
	if qty <= 0 {
		return domain.CartItem{}, domain.ErrInvalidInput
	}
	var shopID, spuID int64
	if err := s.pool.QueryRow(ctx, `
		SELECT k.shop_id, k.spu_id
		FROM skus k
		JOIN spus sp ON sp.id = k.spu_id
		JOIN shops sh ON sh.id = k.shop_id
		WHERE k.id = $1 AND sp.audit_status = 'APPROVED' AND sp.sale_status = 'ON_SALE' AND sh.status = 'ACTIVE'`, skuID,
	).Scan(&shopID, &spuID); err != nil {
		return domain.CartItem{}, mapPGError(err)
	}

	var id int64
	if err := s.pool.QueryRow(ctx, `
		INSERT INTO cart_items (buyer_id, shop_id, spu_id, sku_id, quantity, checked)
		VALUES ($1, $2, $3, $4, $5, true)
		ON CONFLICT (buyer_id, sku_id) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity, checked = true
		RETURNING id`, buyerID, shopID, spuID, skuID, qty,
	).Scan(&id); err != nil {
		return domain.CartItem{}, mapPGError(err)
	}

	items, err := s.ListCart(ctx, buyerID)
	if err != nil {
		return domain.CartItem{}, err
	}
	for _, it := range items {
		if it.ID == id {
			return it, nil
		}
	}
	return domain.CartItem{}, domain.ErrNotFound
}

func (s *PGStore) UpdateCartItem(ctx context.Context, buyerID, itemID int64, qty *int, checked *bool) error {
	if qty != nil && *qty <= 0 {
		return domain.ErrInvalidInput
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE cart_items
		SET quantity = COALESCE($1, quantity), checked = COALESCE($2, checked)
		WHERE id = $3 AND buyer_id = $4`, qty, checked, itemID, buyerID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *PGStore) DeleteCartItem(ctx context.Context, buyerID, itemID int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM cart_items WHERE id = $1 AND buyer_id = $2`, itemID, buyerID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *PGStore) ListPublicCoupons(ctx context.Context, shopID int64) ([]domain.CouponTemplate, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, issuer_type, shop_id, title, threshold_cent, discount_cent, budget_total, budget_used
		FROM coupon_templates
		WHERE ($1 = 0 OR shop_id = $1 OR issuer_type = 'PLATFORM')
		ORDER BY issuer_type ASC, id ASC`, shopID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.CouponTemplate
	for rows.Next() {
		var c domain.CouponTemplate
		if err := rows.Scan(&c.ID, &c.IssuerType, &c.ShopID, &c.Title, &c.ThresholdCent, &c.DiscountCent, &c.BudgetTotal, &c.BudgetUsed); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *PGStore) ClaimCoupon(ctx context.Context, buyerID, tplID int64) (domain.UserCoupon, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.UserCoupon{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var tpl domain.CouponTemplate
	err = tx.QueryRow(ctx, `
		SELECT id, issuer_type, shop_id, title, threshold_cent, discount_cent, budget_total, budget_used
		FROM coupon_templates WHERE id = $1 FOR UPDATE`, tplID,
	).Scan(&tpl.ID, &tpl.IssuerType, &tpl.ShopID, &tpl.Title, &tpl.ThresholdCent, &tpl.DiscountCent, &tpl.BudgetTotal, &tpl.BudgetUsed)
	if err != nil {
		return domain.UserCoupon{}, mapPGError(err)
	}
	if tpl.BudgetUsed >= tpl.BudgetTotal {
		return domain.UserCoupon{}, domain.ErrConflict
	}

	if _, err := tx.Exec(ctx, `UPDATE coupon_templates SET budget_used = budget_used + 1 WHERE id = $1`, tplID); err != nil {
		return domain.UserCoupon{}, mapPGError(err)
	}
	var ucID int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO user_coupons (buyer_id, template_id, status) VALUES ($1, $2, 'UNUSED') RETURNING id`,
		buyerID, tplID,
	).Scan(&ucID); err != nil {
		return domain.UserCoupon{}, mapPGError(err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.UserCoupon{}, err
	}
	return domain.UserCoupon{
		ID: ucID, BuyerID: buyerID, TemplateID: tpl.ID, IssuerType: tpl.IssuerType,
		ShopID: tpl.ShopID, Title: tpl.Title, ThresholdCent: tpl.ThresholdCent,
		DiscountCent: tpl.DiscountCent, Status: "UNUSED",
	}, nil
}

func (s *PGStore) ListBuyerCoupons(ctx context.Context, buyerID int64) ([]domain.UserCoupon, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT uc.id, uc.buyer_id, uc.template_id, ct.issuer_type, ct.shop_id, ct.title, ct.threshold_cent, ct.discount_cent, uc.status
		FROM user_coupons uc
		JOIN coupon_templates ct ON ct.id = uc.template_id
		WHERE uc.buyer_id = $1 ORDER BY uc.id DESC`, buyerID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.UserCoupon
	for rows.Next() {
		var c domain.UserCoupon
		if err := rows.Scan(&c.ID, &c.BuyerID, &c.TemplateID, &c.IssuerType, &c.ShopID, &c.Title, &c.ThresholdCent, &c.DiscountCent, &c.Status); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *PGStore) PreviewCheckout(ctx context.Context, buyerID int64, shopCouponIDs []int64, platformCouponID *int64) (domain.CheckoutPreview, error) {
	cart, err := s.ListCart(ctx, buyerID)
	if err != nil {
		return domain.CheckoutPreview{}, err
	}
	var lines []domain.CheckoutLineInput
	for _, it := range cart {
		if !it.Checked {
			continue
		}
		lines = append(lines, domain.CheckoutLineInput{
			SPUID: it.SPUID, SKUID: it.SKUID, ShopID: it.ShopID, ShopName: it.ShopName,
			Title: it.Title, SpecLabel: it.SpecLabel, UnitPriceCent: it.PriceCent,
			Quantity: it.Quantity, CommissionRateBps: it.Commission,
		})
	}
	if len(lines) == 0 {
		return domain.CheckoutPreview{}, domain.ErrInvalidInput
	}

	shopCoupons, platCoupon, err := s.resolveUserCoupons(ctx, buyerID, shopCouponIDs, platformCouponID)
	if err != nil {
		return domain.CheckoutPreview{}, err
	}
	return domain.CalculateCheckout(lines, shopCoupons, platCoupon)
}

func (s *PGStore) resolveUserCoupons(ctx context.Context, buyerID int64, shopCouponIDs []int64, platformCouponID *int64) (map[int64]domain.CouponTemplate, *domain.CouponTemplate, error) {
	owned, err := s.ListBuyerCoupons(ctx, buyerID)
	if err != nil {
		return nil, nil, err
	}
	byID := make(map[int64]domain.UserCoupon, len(owned))
	for _, c := range owned {
		if c.Status == "UNUSED" {
			byID[c.ID] = c
		}
	}

	shopCoupons := make(map[int64]domain.CouponTemplate)
	for _, ucID := range shopCouponIDs {
		uc, ok := byID[ucID]
		if !ok || uc.IssuerType != domain.IssuerShop {
			return nil, nil, domain.ErrCouponIneligible
		}
		shopCoupons[uc.ShopID] = domain.CouponTemplate{
			ID: uc.TemplateID, IssuerType: uc.IssuerType, ShopID: uc.ShopID,
			Title: uc.Title, ThresholdCent: uc.ThresholdCent, DiscountCent: uc.DiscountCent,
		}
	}

	var plat *domain.CouponTemplate
	if platformCouponID != nil && *platformCouponID > 0 {
		uc, ok := byID[*platformCouponID]
		if !ok || uc.IssuerType != domain.IssuerPlatform {
			return nil, nil, domain.ErrCouponIneligible
		}
		plat = &domain.CouponTemplate{
			ID: uc.TemplateID, IssuerType: uc.IssuerType, ShopID: 0,
			Title: uc.Title, ThresholdCent: uc.ThresholdCent, DiscountCent: uc.DiscountCent,
		}
	}
	return shopCoupons, plat, nil
}

func (s *PGStore) CreateOrder(ctx context.Context, in CreateOrderInput) (domain.PayOrder, bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.PayOrder{}, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Idempotency check
	if in.IdempotencyKey != "" {
		var existingHash, existingPayNo string
		err := tx.QueryRow(ctx, `SELECT request_hash, pay_order_no FROM idempotency_keys WHERE buyer_id = $1 AND idem_key = $2 FOR UPDATE`, in.BuyerID, in.IdempotencyKey).Scan(&existingHash, &existingPayNo)
		if err == nil {
			if existingHash != in.RequestHash {
				return domain.PayOrder{}, false, domain.ErrIdempotencyConflict
			}
			_ = tx.Rollback(ctx)
			po, loadErr := s.loadPayOrder(ctx, existingPayNo)
			return po, true, loadErr
		}
		if err != nil && err != pgx.ErrNoRows {
			return domain.PayOrder{}, false, mapPGError(err)
		}
	}

	// Verify address belongs to buyer
	var recipient, phone, province, city, detail string
	if err := tx.QueryRow(ctx, `SELECT recipient, phone, province, city, detail FROM user_addresses WHERE id = $1 AND user_id = $2`, in.AddressID, in.BuyerID).
		Scan(&recipient, &phone, &province, &city, &detail); err != nil {
		return domain.PayOrder{}, false, mapPGError(err)
	}
	addrSnapshot := fmt.Sprintf("%s · %s · %s%s%s", recipient, phone, province, city, detail)

	// Load and lock checked cart SKUs
	rows, err := tx.Query(ctx, `
		SELECT ci.id, ci.shop_id, sh.name, ci.spu_id, sp.title, ci.sku_id, k.spec_label, k.price_cent, ci.quantity, k.stock_available,
			COALESCE((SELECT cr.commission_rate_bps FROM category_rules cr WHERE cr.back_cat_id = sp.back_cat_id ORDER BY cr.version DESC LIMIT 1), 500)
		FROM cart_items ci
		JOIN shops sh ON sh.id = ci.shop_id
		JOIN spus sp ON sp.id = ci.spu_id
		JOIN skus k ON k.id = ci.sku_id
		WHERE ci.buyer_id = $1 AND ci.checked = true
		ORDER BY ci.shop_id ASC, ci.sku_id ASC
		FOR UPDATE OF k`, in.BuyerID)
	if err != nil {
		return domain.PayOrder{}, false, mapPGError(err)
	}

	var lines []domain.CheckoutLineInput
	var cartIDs []int64
	for rows.Next() {
		var cartID int64
		var l domain.CheckoutLineInput
		var avail int
		if err := rows.Scan(&cartID, &l.ShopID, &l.ShopName, &l.SPUID, &l.Title, &l.SKUID, &l.SpecLabel, &l.UnitPriceCent, &l.Quantity, &avail, &l.CommissionRateBps); err != nil {
			rows.Close()
			return domain.PayOrder{}, false, err
		}
		if avail < l.Quantity {
			rows.Close()
			return domain.PayOrder{}, false, domain.ErrInsufficientStock
		}
		lines = append(lines, l)
		cartIDs = append(cartIDs, cartID)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return domain.PayOrder{}, false, err
	}
	rows.Close()

	if len(lines) == 0 {
		return domain.PayOrder{}, false, domain.ErrInvalidInput
	}

	shopCoupons, platCoupon, err := s.resolveUserCoupons(ctx, in.BuyerID, in.ShopCouponIDs, in.PlatformCouponID)
	if err != nil {
		return domain.PayOrder{}, false, err
	}
	preview, err := domain.CalculateCheckout(lines, shopCoupons, platCoupon)
	if err != nil {
		return domain.PayOrder{}, false, err
	}

	// Lock SKU inventory
	for _, l := range lines {
		if _, err := tx.Exec(ctx, `UPDATE skus SET stock_available = stock_available - $1, stock_locked = stock_locked + $1 WHERE id = $2`, l.Quantity, l.SKUID); err != nil {
			return domain.PayOrder{}, false, mapPGError(err)
		}
	}

	// Mark used coupons
	for _, ucID := range in.ShopCouponIDs {
		_, _ = tx.Exec(ctx, `UPDATE user_coupons SET status = 'USED' WHERE id = $1 AND buyer_id = $2`, ucID, in.BuyerID)
	}
	if in.PlatformCouponID != nil && *in.PlatformCouponID > 0 {
		_, _ = tx.Exec(ctx, `UPDATE user_coupons SET status = 'USED' WHERE id = $1 AND buyer_id = $2`, *in.PlatformCouponID, in.BuyerID)
	}

	payOrderNo := fmt.Sprintf("PO%d", time.Now().UnixNano())
	if _, err := tx.Exec(ctx, `
		INSERT INTO pay_orders (pay_order_no, buyer_id, total_pay_cent, pay_status)
		VALUES ($1, $2, $3, 'UNPAID')`, payOrderNo, in.BuyerID, preview.TotalPayCent); err != nil {
		return domain.PayOrder{}, false, mapPGError(err)
	}

	for idx, so := range preview.SubOrders {
		subNo := fmt.Sprintf("SO%d-%d", time.Now().UnixNano()%100000000, idx+1)
		if _, err := tx.Exec(ctx, `
			INSERT INTO sub_orders (
				sub_order_no, pay_order_no, buyer_id, shop_id, recipient_snapshot, status,
				origin_cent, shop_discount_cent, platform_subsidy_cent, pay_cent, commission_rate_bps
			) VALUES ($1,$2,$3,$4,$5,'WAIT_PAY',$6,$7,$8,$9,$10)`,
			subNo, payOrderNo, in.BuyerID, so.ShopID, addrSnapshot,
			so.OriginCent, so.ShopDiscountCent, so.PlatformSubsidyCent, so.PayCent, so.CommissionRateBps,
		); err != nil {
			return domain.PayOrder{}, false, mapPGError(err)
		}
		for _, it := range so.Items {
			if _, err := tx.Exec(ctx, `
				INSERT INTO order_items (
					sub_order_no, spu_id, sku_id, title, spec_label, quantity, unit_price_cent,
					origin_cent, shop_discount_cent, platform_discount_cent, pay_cent
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
				subNo, it.SPUID, it.SKUID, it.Title, it.SpecLabel, it.Quantity, it.UnitPriceCent,
				it.OriginCent, it.ShopDiscountCent, it.PlatformDiscountCent, it.PayCent,
			); err != nil {
				return domain.PayOrder{}, false, mapPGError(err)
			}
		}
	}

	// Clear checked cart items
	if _, err := tx.Exec(ctx, `DELETE FROM cart_items WHERE id = ANY($1)`, cartIDs); err != nil {
		return domain.PayOrder{}, false, mapPGError(err)
	}

	if in.IdempotencyKey != "" {
		if _, err := tx.Exec(ctx, `INSERT INTO idempotency_keys (buyer_id, idem_key, request_hash, pay_order_no) VALUES ($1, $2, $3, $4)`,
			in.BuyerID, in.IdempotencyKey, in.RequestHash, payOrderNo); err != nil {
			return domain.PayOrder{}, false, mapPGError(err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.PayOrder{}, false, err
	}

	po, err := s.loadPayOrder(ctx, payOrderNo)
	return po, false, err
}

func (s *PGStore) loadPayOrder(ctx context.Context, payOrderNo string) (domain.PayOrder, error) {
	var po domain.PayOrder
	err := s.pool.QueryRow(ctx, `
		SELECT pay_order_no, buyer_id, total_pay_cent, pay_status, payment_channel, paid_at, created_at
		FROM pay_orders WHERE pay_order_no = $1`, payOrderNo,
	).Scan(&po.PayOrderNo, &po.BuyerID, &po.TotalPayCent, &po.PayStatus, &po.PaymentChannel, &po.PaidAt, &po.CreatedAt)
	if err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}

	rows, err := s.pool.Query(ctx, `
		SELECT so.sub_order_no, so.pay_order_no, so.buyer_id, so.shop_id, sh.name, so.recipient_snapshot,
			so.status, so.origin_cent, so.shop_discount_cent, so.platform_subsidy_cent, so.pay_cent,
			so.commission_rate_bps, so.carrier, so.tracking_no, so.shipped_at, so.completed_at, so.created_at
		FROM sub_orders so
		JOIN shops sh ON sh.id = so.shop_id
		WHERE so.pay_order_no = $1 ORDER BY so.sub_order_no ASC`, payOrderNo)
	if err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}
	defer rows.Close()

	for rows.Next() {
		var so domain.SubOrder
		if err := rows.Scan(&so.SubOrderNo, &so.PayOrderNo, &so.BuyerID, &so.ShopID, &so.ShopName, &so.RecipientSnapshot,
			&so.Status, &so.OriginCent, &so.ShopDiscountCent, &so.PlatformSubsidyCent, &so.PayCent,
			&so.CommissionRateBps, &so.Carrier, &so.TrackingNo, &so.ShippedAt, &so.CompletedAt, &so.CreatedAt); err != nil {
			return domain.PayOrder{}, err
		}
		po.SubOrders = append(po.SubOrders, so)
	}
	return po, rows.Err()
}

func (s *PGStore) PrepayPayOrder(ctx context.Context, buyerID int64, payOrderNo, channel string) (domain.PayOrder, error) {
	po, err := s.loadPayOrder(ctx, payOrderNo)
	if err != nil {
		return domain.PayOrder{}, err
	}
	if po.BuyerID != buyerID {
		return domain.PayOrder{}, domain.ErrForbidden
	}
	if po.PayStatus != domain.PayStatusUnpaid {
		return domain.PayOrder{}, domain.ErrInvalidState
	}
	po.PaymentChannel = channel
	return po, nil
}

func (s *PGStore) HandlePaymentCallback(ctx context.Context, payOrderNo, channel string) (domain.PayOrder, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.PayOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status string
	var totalPayCent int64
	if err := tx.QueryRow(ctx, `SELECT pay_status, total_pay_cent FROM pay_orders WHERE pay_order_no = $1 FOR UPDATE`, payOrderNo).
		Scan(&status, &totalPayCent); err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}
	if status == domain.PayStatusPaid {
		_ = tx.Rollback(ctx)
		return s.loadPayOrder(ctx, payOrderNo)
	}
	if status != domain.PayStatusUnpaid {
		return domain.PayOrder{}, domain.ErrInvalidState
	}

	if _, err := tx.Exec(ctx, `UPDATE pay_orders SET pay_status = 'PAID', payment_channel = $1, paid_at = now() WHERE pay_order_no = $2`, channel, payOrderNo); err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}

	// Credit platform escrow account
	var escrowID int64
	if err := tx.QueryRow(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent + $1 WHERE shop_id = 0 AND account_type = $2 RETURNING id`,
		totalPayCent, domain.AccountPlatformEscrow).Scan(&escrowID); err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}
	_, _ = tx.Exec(ctx, `
		INSERT INTO ledger_entries (entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note)
		VALUES ($1, $2, 0, 'CREDIT', $3, 'ESCROW_PAY', $4, '买家担保付款入平台托管池')`,
		fmt.Sprintf("LE-PAY-%d", time.Now().UnixNano()), escrowID, totalPayCent, payOrderNo)

	// Transition sub-orders to WAIT_SHIP & credit PENDING_SETTLE per shop
	rows, err := tx.Query(ctx, `SELECT sub_order_no, shop_id, pay_cent, platform_subsidy_cent FROM sub_orders WHERE pay_order_no = $1 FOR UPDATE`, payOrderNo)
	if err != nil {
		return domain.PayOrder{}, mapPGError(err)
	}
	type subInfo struct {
		no          string
		shopID      int64
		payCent     int64
		subsidyCent int64
	}
	var subs []subInfo
	for rows.Next() {
		var sinfo subInfo
		if err := rows.Scan(&sinfo.no, &sinfo.shopID, &sinfo.payCent, &sinfo.subsidyCent); err != nil {
			rows.Close()
			return domain.PayOrder{}, err
		}
		subs = append(subs, sinfo)
	}
	rows.Close()

	for _, sub := range subs {
		if _, err := tx.Exec(ctx, `UPDATE sub_orders SET status = 'WAIT_SHIP' WHERE sub_order_no = $1`, sub.no); err != nil {
			return domain.PayOrder{}, mapPGError(err)
		}
		var pendID int64
		if err := tx.QueryRow(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent + $1 WHERE shop_id = $2 AND account_type = $3 RETURNING id`,
			sub.payCent+sub.subsidyCent, sub.shopID, domain.AccountPendingSettle).Scan(&pendID); err != nil {
			return domain.PayOrder{}, mapPGError(err)
		}
		_, _ = tx.Exec(ctx, `
			INSERT INTO ledger_entries (entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note)
			VALUES ($1, $2, $3, 'CREDIT', $4, 'SUB_ORDER_PAID', $5, '待结算货款入账')`,
			fmt.Sprintf("LE-PEND-%d-%d", sub.shopID, time.Now().UnixNano()%100000), pendID, sub.shopID, sub.payCent+sub.subsidyCent, sub.no)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.PayOrder{}, err
	}
	return s.loadPayOrder(ctx, payOrderNo)
}

func (s *PGStore) ListBuyerOrders(ctx context.Context, buyerID int64) ([]domain.SubOrder, error) {
	return s.querySubOrders(ctx, `WHERE so.buyer_id = $1`, buyerID)
}

func (s *PGStore) ListMerchantOrders(ctx context.Context, shopID int64, status string) ([]domain.SubOrder, error) {
	if status != "" {
		rows, err := s.pool.Query(ctx, `
			SELECT so.sub_order_no, so.pay_order_no, so.buyer_id, so.shop_id, sh.name, so.recipient_snapshot,
				so.status, so.origin_cent, so.shop_discount_cent, so.platform_subsidy_cent, so.pay_cent,
				so.commission_rate_bps, so.carrier, so.tracking_no, so.shipped_at, so.completed_at, so.created_at
			FROM sub_orders so JOIN shops sh ON sh.id = so.shop_id
			WHERE so.shop_id = $1 AND so.status = $2 ORDER BY so.created_at DESC`, shopID, status)
		if err != nil {
			return nil, mapPGError(err)
		}
		defer rows.Close()
		return s.scanSubOrdersWithItems(ctx, rows)
	}
	return s.querySubOrders(ctx, `WHERE so.shop_id = $1`, shopID)
}

func (s *PGStore) querySubOrders(ctx context.Context, where string, arg any) ([]domain.SubOrder, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT so.sub_order_no, so.pay_order_no, so.buyer_id, so.shop_id, sh.name, so.recipient_snapshot,
			so.status, so.origin_cent, so.shop_discount_cent, so.platform_subsidy_cent, so.pay_cent,
			so.commission_rate_bps, so.carrier, so.tracking_no, so.shipped_at, so.completed_at, so.created_at
		FROM sub_orders so JOIN shops sh ON sh.id = so.shop_id `+where+` ORDER BY so.created_at DESC`, arg)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()
	return s.scanSubOrdersWithItems(ctx, rows)
}

func (s *PGStore) scanSubOrdersWithItems(ctx context.Context, rows pgx.Rows) ([]domain.SubOrder, error) {
	var out []domain.SubOrder
	for rows.Next() {
		var so domain.SubOrder
		if err := rows.Scan(&so.SubOrderNo, &so.PayOrderNo, &so.BuyerID, &so.ShopID, &so.ShopName, &so.RecipientSnapshot,
			&so.Status, &so.OriginCent, &so.ShopDiscountCent, &so.PlatformSubsidyCent, &so.PayCent,
			&so.CommissionRateBps, &so.Carrier, &so.TrackingNo, &so.ShippedAt, &so.CompletedAt, &so.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, so)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	for i := range out {
		itemRows, err := s.pool.Query(ctx, `
			SELECT id, sub_order_no, spu_id, sku_id, title, spec_label, quantity, unit_price_cent,
				origin_cent, shop_discount_cent, platform_discount_cent, pay_cent
			FROM order_items WHERE sub_order_no = $1 ORDER BY id ASC`, out[i].SubOrderNo)
		if err != nil {
			return nil, mapPGError(err)
		}
		for itemRows.Next() {
			var it domain.OrderItem
			if err := itemRows.Scan(&it.ID, &it.SubOrderNo, &it.SPUID, &it.SKUID, &it.Title, &it.SpecLabel, &it.Quantity,
				&it.UnitPriceCent, &it.OriginCent, &it.ShopDiscountCent, &it.PlatformDiscountCent, &it.PayCent); err != nil {
				itemRows.Close()
				return nil, err
			}
			out[i].Items = append(out[i].Items, it)
		}
		itemRows.Close()
	}
	return out, nil
}

func (s *PGStore) ShipSubOrder(ctx context.Context, shopID int64, subOrderNo, carrier, trackingNo string) (domain.SubOrder, error) {
	tag, err := s.pool.Exec(ctx, `
		UPDATE sub_orders SET status = 'SHIPPED', carrier = $1, tracking_no = $2, shipped_at = now()
		WHERE sub_order_no = $3 AND shop_id = $4 AND status = 'WAIT_SHIP'`,
		carrier, trackingNo, subOrderNo, shopID)
	if err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.SubOrder{}, domain.ErrInvalidState
	}
	orders, err := s.querySubOrders(ctx, `WHERE so.sub_order_no = $1`, subOrderNo)
	if err != nil || len(orders) == 0 {
		return domain.SubOrder{}, domain.ErrNotFound
	}
	return orders[0], nil
}

func (s *PGStore) ConfirmReceipt(ctx context.Context, buyerID int64, subOrderNo string) (domain.SubOrder, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.SubOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var so domain.SubOrder
	err = tx.QueryRow(ctx, `
		SELECT sub_order_no, buyer_id, shop_id, status, pay_cent, platform_subsidy_cent, commission_rate_bps
		FROM sub_orders WHERE sub_order_no = $1 FOR UPDATE`, subOrderNo,
	).Scan(&so.SubOrderNo, &so.BuyerID, &so.ShopID, &so.Status, &so.PayCent, &so.PlatformSubsidyCent, &so.CommissionRateBps)
	if err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}
	if so.BuyerID != buyerID {
		return domain.SubOrder{}, domain.ErrForbidden
	}
	if so.Status != domain.SubOrderShipped {
		return domain.SubOrder{}, domain.ErrInvalidState
	}

	if _, err := tx.Exec(ctx, `UPDATE sub_orders SET status = 'COMPLETED', completed_at = now() WHERE sub_order_no = $1`, subOrderNo); err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}

	// Deduct stock_locked and increment SPU sales_30d
	itemRows, err := tx.Query(ctx, `SELECT spu_id, sku_id, quantity FROM order_items WHERE sub_order_no = $1`, subOrderNo)
	if err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}
	type qtyItem struct {
		spuID, skuID int64
		qty          int
	}
	var qItems []qtyItem
	for itemRows.Next() {
		var qi qtyItem
		if err := itemRows.Scan(&qi.spuID, &qi.skuID, &qi.qty); err != nil {
			itemRows.Close()
			return domain.SubOrder{}, err
		}
		qItems = append(qItems, qi)
	}
	itemRows.Close()
	for _, qi := range qItems {
		_, _ = tx.Exec(ctx, `UPDATE skus SET stock_locked = GREATEST(0, stock_locked - $1) WHERE id = $2`, qi.qty, qi.skuID)
		_, _ = tx.Exec(ctx, `UPDATE spus SET sales_30d = sales_30d + $1 WHERE id = $2`, qi.qty, qi.spuID)
	}

	// Settlement clearing
	gross := so.PayCent + so.PlatformSubsidyCent
	comm := (gross*int64(so.CommissionRateBps) + 5000) / 10000
	net := gross - comm

	_, err = tx.Exec(ctx, `
		INSERT INTO settlement_bills (sub_order_no, shop_id, buyer_pay_cent, platform_subsidy_cent, refund_cent, commission_cent, net_to_shop_cent, status)
		VALUES ($1, $2, $3, $4, 0, $5, $6, 'SETTLED')`,
		subOrderNo, so.ShopID, so.PayCent, so.PlatformSubsidyCent, comm, net)
	if err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}

	// Move funds from PENDING_SETTLE -> AVAILABLE + PLATFORM_COMMISSION
	_, _ = tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = GREATEST(0, balance_cent - $1) WHERE shop_id = $2 AND account_type = $3`, gross, so.ShopID, domain.AccountPendingSettle)
	var availID int64
	if err := tx.QueryRow(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent + $1 WHERE shop_id = $2 AND account_type = $3 RETURNING id`, net, so.ShopID, domain.AccountAvailable).Scan(&availID); err != nil {
		return domain.SubOrder{}, mapPGError(err)
	}
	_, _ = tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent + $1 WHERE shop_id = 0 AND account_type = $2`, comm, domain.AccountPlatformComm)
	_, _ = tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent + $1 WHERE shop_id = 0 AND account_type = $2`, so.PlatformSubsidyCent, domain.AccountPlatformSub)
	_, _ = tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = GREATEST(0, balance_cent - $1) WHERE shop_id = 0 AND account_type = $2`, so.PayCent, domain.AccountPlatformEscrow)

	_, _ = tx.Exec(ctx, `
		INSERT INTO ledger_entries (entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note)
		VALUES ($1, $2, $3, 'CREDIT', $4, 'SETTLEMENT', $5, '确认收货清分入可提现户')`,
		fmt.Sprintf("LE-SET-%d", time.Now().UnixNano()), availID, so.ShopID, net, subOrderNo)

	if err := tx.Commit(ctx); err != nil {
		return domain.SubOrder{}, err
	}
	orders, err := s.querySubOrders(ctx, `WHERE so.sub_order_no = $1`, subOrderNo)
	if err != nil || len(orders) == 0 {
		return domain.SubOrder{}, domain.ErrNotFound
	}
	return orders[0], nil
}

func (s *PGStore) CreateRefund(ctx context.Context, buyerID int64, subOrderNo string, orderItemID int64, refundQty int, reason string) (domain.RefundOrder, error) {
	var shopID, itemBuyerID int64
	var it domain.OrderItem
	err := s.pool.QueryRow(ctx, `
		SELECT so.shop_id, so.buyer_id, oi.id, oi.sub_order_no, oi.quantity, oi.pay_cent, oi.platform_discount_cent
		FROM order_items oi
		JOIN sub_orders so ON so.sub_order_no = oi.sub_order_no
		WHERE oi.id = $1 AND oi.sub_order_no = $2`, orderItemID, subOrderNo,
	).Scan(&shopID, &itemBuyerID, &it.ID, &it.SubOrderNo, &it.Quantity, &it.PayCent, &it.PlatformDiscountCent)
	if err != nil {
		return domain.RefundOrder{}, mapPGError(err)
	}
	if itemBuyerID != buyerID {
		return domain.RefundOrder{}, domain.ErrForbidden
	}
	refundCent, _, err := domain.CalculateRefundShare(it, refundQty)
	if err != nil {
		return domain.RefundOrder{}, err
	}

	var ro domain.RefundOrder
	err = s.pool.QueryRow(ctx, `
		INSERT INTO refund_orders (sub_order_no, order_item_id, buyer_id, shop_id, refund_qty, refund_cent, reason, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
		RETURNING id, sub_order_no, order_item_id, buyer_id, shop_id, refund_qty, refund_cent, reason, status, created_at`,
		subOrderNo, orderItemID, buyerID, shopID, refundQty, refundCent, reason,
	).Scan(&ro.ID, &ro.SubOrderNo, &ro.OrderItemID, &ro.BuyerID, &ro.ShopID, &ro.RefundQty, &ro.RefundCent, &ro.Reason, &ro.Status, &ro.CreatedAt)
	if err != nil {
		return domain.RefundOrder{}, mapPGError(err)
	}
	return ro, nil
}

func (s *PGStore) DecideRefund(ctx context.Context, shopID, refundID int64, approve bool, note string) (domain.RefundOrder, *domain.DisputeCase, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.RefundOrder{}, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var ro domain.RefundOrder
	err = tx.QueryRow(ctx, `
		SELECT id, sub_order_no, order_item_id, buyer_id, shop_id, refund_qty, refund_cent, reason, status, created_at
		FROM refund_orders WHERE id = $1 FOR UPDATE`, refundID,
	).Scan(&ro.ID, &ro.SubOrderNo, &ro.OrderItemID, &ro.BuyerID, &ro.ShopID, &ro.RefundQty, &ro.RefundCent, &ro.Reason, &ro.Status, &ro.CreatedAt)
	if err != nil {
		return domain.RefundOrder{}, nil, mapPGError(err)
	}
	if ro.ShopID != shopID {
		return domain.RefundOrder{}, nil, domain.ErrForbidden
	}
	if ro.Status != "PENDING" {
		return domain.RefundOrder{}, nil, domain.ErrInvalidState
	}

	var dispute *domain.DisputeCase
	if approve {
		ro.Status = "APPROVED"
		_, _ = tx.Exec(ctx, `UPDATE refund_orders SET status = 'APPROVED' WHERE id = $1`, ro.ID)
	} else {
		ro.Status = "REJECTED"
		_, _ = tx.Exec(ctx, `UPDATE refund_orders SET status = 'REJECTED' WHERE id = $1`, ro.ID)
		var d domain.DisputeCase
		if err := tx.QueryRow(ctx, `
			INSERT INTO dispute_cases (sub_order_no, refund_order_id, shop_id, amount_cent, buyer_claim, merchant_resp, status)
			VALUES ($1, $2, $3, $4, $5, $6, 'OPEN')
			RETURNING id, sub_order_no, refund_order_id, shop_id, amount_cent, buyer_claim, merchant_resp, status, created_at`,
			ro.SubOrderNo, ro.ID, ro.ShopID, ro.RefundCent, ro.Reason, note,
		).Scan(&d.ID, &d.SubOrderNo, &d.RefundOrderID, &d.ShopID, &d.AmountCent, &d.BuyerClaim, &d.MerchantResp, &d.Status, &d.CreatedAt); err != nil {
			return domain.RefundOrder{}, nil, mapPGError(err)
		}
		dispute = &d
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.RefundOrder{}, nil, err
	}
	return ro, dispute, nil
}

func (s *PGStore) GetMerchantFinance(ctx context.Context, shopID int64) ([]domain.LedgerAccount, []domain.LedgerEntry, []domain.SettlementBill, []domain.Withdrawal, error) {
	accRows, err := s.pool.Query(ctx, `SELECT id, shop_id, account_type, balance_cent, frozen_cent FROM ledger_accounts WHERE shop_id = $1 ORDER BY id ASC`, shopID)
	if err != nil {
		return nil, nil, nil, nil, mapPGError(err)
	}
	defer accRows.Close()
	var accounts []domain.LedgerAccount
	for accRows.Next() {
		var a domain.LedgerAccount
		if err := accRows.Scan(&a.ID, &a.ShopID, &a.AccountType, &a.BalanceCent, &a.FrozenCent); err != nil {
			return nil, nil, nil, nil, err
		}
		accounts = append(accounts, a)
	}
	accRows.Close()

	entryRows, err := s.pool.Query(ctx, `SELECT entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note, created_at FROM ledger_entries WHERE shop_id = $1 ORDER BY id DESC LIMIT 50`, shopID)
	if err != nil {
		return nil, nil, nil, nil, mapPGError(err)
	}
	defer entryRows.Close()
	var entries []domain.LedgerEntry
	for entryRows.Next() {
		var e domain.LedgerEntry
		if err := entryRows.Scan(&e.EntryNo, &e.AccountID, &e.ShopID, &e.Direction, &e.AmountCent, &e.BizType, &e.BizNo, &e.Note, &e.CreatedAt); err != nil {
			return nil, nil, nil, nil, err
		}
		entries = append(entries, e)
	}
	entryRows.Close()

	billRows, err := s.pool.Query(ctx, `SELECT id, sub_order_no, shop_id, buyer_pay_cent, platform_subsidy_cent, refund_cent, commission_cent, net_to_shop_cent, status, created_at FROM settlement_bills WHERE shop_id = $1 ORDER BY id DESC LIMIT 50`, shopID)
	if err != nil {
		return nil, nil, nil, nil, mapPGError(err)
	}
	defer billRows.Close()
	var bills []domain.SettlementBill
	for billRows.Next() {
		var b domain.SettlementBill
		if err := billRows.Scan(&b.ID, &b.SubOrderNo, &b.ShopID, &b.BuyerPayCent, &b.PlatformSubsidyCent, &b.RefundCent, &b.CommissionCent, &b.NetToShopCent, &b.Status, &b.CreatedAt); err != nil {
			return nil, nil, nil, nil, err
		}
		bills = append(bills, b)
	}
	billRows.Close()

	wdRows, err := s.pool.Query(ctx, `SELECT id, withdraw_no, shop_id, amount_cent, bank_masked, status, created_at FROM withdrawals WHERE shop_id = $1 ORDER BY id DESC LIMIT 50`, shopID)
	if err != nil {
		return nil, nil, nil, nil, mapPGError(err)
	}
	defer wdRows.Close()
	var withdrawals []domain.Withdrawal
	for wdRows.Next() {
		var w domain.Withdrawal
		if err := wdRows.Scan(&w.ID, &w.WithdrawNo, &w.ShopID, &w.AmountCent, &w.BankMasked, &w.Status, &w.CreatedAt); err != nil {
			return nil, nil, nil, nil, err
		}
		withdrawals = append(withdrawals, w)
	}
	return accounts, entries, bills, withdrawals, nil
}

func (s *PGStore) RequestWithdrawal(ctx context.Context, shopID int64, amountCent int64, bankMasked string) (domain.Withdrawal, error) {
	if amountCent <= 0 {
		return domain.Withdrawal{}, domain.ErrInvalidInput
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.Withdrawal{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var availID, bal int64
	if err := tx.QueryRow(ctx, `SELECT id, balance_cent FROM ledger_accounts WHERE shop_id = $1 AND account_type = $2 FOR UPDATE`, shopID, domain.AccountAvailable).Scan(&availID, &bal); err != nil {
		return domain.Withdrawal{}, mapPGError(err)
	}
	if bal < amountCent {
		return domain.Withdrawal{}, domain.ErrInsufficientBalance
	}

	if _, err := tx.Exec(ctx, `UPDATE ledger_accounts SET balance_cent = balance_cent - $1 WHERE id = $2`, amountCent, availID); err != nil {
		return domain.Withdrawal{}, mapPGError(err)
	}

	wdNo := fmt.Sprintf("WD%d", time.Now().UnixNano())
	var wd domain.Withdrawal
	if err := tx.QueryRow(ctx, `
		INSERT INTO withdrawals (withdraw_no, shop_id, amount_cent, bank_masked, status)
		VALUES ($1, $2, $3, $4, 'PROCESSING')
		RETURNING id, withdraw_no, shop_id, amount_cent, bank_masked, status, created_at`,
		wdNo, shopID, amountCent, bankMasked,
	).Scan(&wd.ID, &wd.WithdrawNo, &wd.ShopID, &wd.AmountCent, &wd.BankMasked, &wd.Status, &wd.CreatedAt); err != nil {
		return domain.Withdrawal{}, mapPGError(err)
	}

	_, _ = tx.Exec(ctx, `
		INSERT INTO ledger_entries (entry_no, account_id, shop_id, direction, amount_cent, biz_type, biz_no, note)
		VALUES ($1, $2, $3, 'DEBIT', $4, 'WITHDRAWAL', $5, '商家申请提现至对公账户')`,
		fmt.Sprintf("LE-WD-%d", time.Now().UnixNano()), availID, shopID, amountCent, wdNo)

	if err := tx.Commit(ctx); err != nil {
		return domain.Withdrawal{}, err
	}
	return wd, nil
}
