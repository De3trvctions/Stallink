package data

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/De3trvctions/Stallink/internal/domain"
)

// EnsurePlatformBootstrap seeds the initial platform admin, ledger pools, default categories, and coupons if absent.
func (s *PGStore) EnsurePlatformBootstrap(ctx context.Context, adminLogin, adminPassHash string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin bootstrap: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Seed platform admin user if not present.
	if _, err := tx.Exec(ctx, `
		INSERT INTO users (login_name, password_hash, role, display_name)
		VALUES ($1, $2, $3, '平台管理员')
		ON CONFLICT (login_name) DO NOTHING`,
		adminLogin, adminPassHash, domain.RolePlatformAdmin,
	); err != nil {
		return fmt.Errorf("seed platform admin: %w", err)
	}

	// Ensure platform virtual ledger pools (shop_id = 0).
	for _, accType := range []string{domain.AccountPlatformEscrow, domain.AccountPlatformComm, domain.AccountPlatformSub} {
		if _, err := tx.Exec(ctx, `
			INSERT INTO ledger_accounts (shop_id, account_type, balance_cent, frozen_cent)
			VALUES (0, $1, 0, 0)
			ON CONFLICT (shop_id, account_type) DO NOTHING`, accType); err != nil {
			return fmt.Errorf("seed platform ledger %s: %w", accType, err)
		}
	}

	// Seed default backend & frontend categories when empty.
	var catCount int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM back_categories`).Scan(&catCount); err != nil {
		return fmt.Errorf("count back_categories: %w", err)
	}
	if catCount == 0 {
		backCats := []struct {
			name    string
			bps     int
			deposit int64
			certs   string
			attrs   []struct{ name, typ, opts string }
		}{
			{
				name: "数码音频 > 蓝牙耳机", bps: 500, deposit: 2000000,
				certs: `[{"certCode":"3C_CERT","label":"国家强制性产品3C认证","required":true},{"certCode":"TRADEMARK_AUTH","label":"品牌商标注册证或授权书","required":true}]`,
				attrs: []struct{ name, typ, opts string }{
					{"品牌", "KEY", `["星云","声学工坊","其他"]`},
					{"颜色", "SALE", `["曜石黑","云雾灰"]`},
					{"版本", "SALE", `["标准版","主动降噪版"]`},
				},
			},
			{
				name: "桌面外设 > 机械键盘", bps: 500, deposit: 2000000,
				certs: `[{"certCode":"3C_CERT","label":"国家强制性产品3C认证","required":true}]`,
				attrs: []struct{ name, typ, opts string }{
					{"品牌", "KEY", `["星云","其他"]`},
					{"轴体", "SALE", `["静音线性轴","清脆段落轴"]`},
				},
			},
			{
				name: "厨房器物 > 手冲与茶具", bps: 600, deposit: 1200000,
				certs: `[{"certCode":"FOOD_CONTACT_REPORT","label":"食品接触用材质安全检测报告","required":true}]`,
				attrs: []struct{ name, typ, opts string }{
					{"材质", "KEY", `["304不锈钢","景德镇陶瓷"]`},
					{"容量", "SALE", `["600ml","800ml","一壶两杯"]`},
				},
			},
			{
				name: "家居家纺 > 照明与护脊", bps: 800, deposit: 1000000,
				certs: `[{"certCode":"QUALITY_INSPECT","label":"材质质检报告","required":true}]`,
				attrs: []struct{ name, typ, opts string }{
					{"款式", "SALE", `["标准款","升级款"]`},
				},
			},
			{
				name: "箱包服饰 > 通勤箱包", bps: 600, deposit: 800000,
				certs: `[{"certCode":"BRAND_OR_ORIGINAL","label":"品牌授权或原创声明","required":true}]`,
				attrs: []struct{ name, typ, opts string }{
					{"配色", "SALE", `["岩石灰","玄墨黑"]`},
				},
			},
		}

		frontNames := []string{"数码影音", "桌面外设", "厨房器物", "居家睡眠", "通勤箱包"}
		for i, bc := range backCats {
			var backID int64
			if err := tx.QueryRow(ctx, `INSERT INTO back_categories (parent_id, name, is_leaf) VALUES (0, $1, true) RETURNING id`, bc.name).Scan(&backID); err != nil {
				return fmt.Errorf("seed back_category: %w", err)
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO category_rules (back_cat_id, commission_rate_bps, deposit_cent, settle_delay_days, required_certs_json, version)
				VALUES ($1, $2, $3, 7, $4::jsonb, 1)`, backID, bc.bps, bc.deposit, bc.certs); err != nil {
				return fmt.Errorf("seed category_rule: %w", err)
			}
			for _, attr := range bc.attrs {
				if _, err := tx.Exec(ctx, `
					INSERT INTO category_attr_defs (back_cat_id, attr_name, attr_type, is_required, options_json)
					VALUES ($1, $2, $3, true, $4::jsonb)`, backID, attr.name, attr.typ, attr.opts); err != nil {
					return fmt.Errorf("seed category_attr_def: %w", err)
				}
			}
			var frontID int64
			if err := tx.QueryRow(ctx, `INSERT INTO front_categories (parent_id, name, sort_order) VALUES (0, $1, $2) RETURNING id`, frontNames[i], i+1).Scan(&frontID); err != nil {
				return fmt.Errorf("seed front_category: %w", err)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO front_back_category_rels (front_cat_id, back_cat_id) VALUES ($1, $2)`, frontID, backID); err != nil {
				return fmt.Errorf("seed front_back_rel: %w", err)
			}
		}

		// Seed default platform cross-shop coupon.
		if _, err := tx.Exec(ctx, `
			INSERT INTO coupon_templates (issuer_type, shop_id, title, threshold_cent, discount_cent, budget_total)
			VALUES ('PLATFORM', 0, '平台跨店满300减40', 30000, 4000, 10000)`); err != nil {
			return fmt.Errorf("seed platform coupon: %w", err)
		}
	}

	return tx.Commit(ctx)
}

func (s *PGStore) CreateUser(ctx context.Context, login, passHash, role, displayName, phone string) (domain.User, error) {
	var u domain.User
	err := s.pool.QueryRow(ctx, `
		INSERT INTO users (login_name, password_hash, role, display_name, phone)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, login_name, password_hash, role, shop_id, display_name, phone, is_enabled, created_at`,
		login, passHash, role, displayName, phone,
	).Scan(&u.ID, &u.LoginName, &u.PasswordHash, &u.Role, &u.ShopID, &u.DisplayName, &u.Phone, &u.IsEnabled, &u.CreatedAt)
	if err != nil {
		return domain.User{}, mapPGError(err)
	}
	return u, nil
}

func (s *PGStore) UserByLogin(ctx context.Context, login string) (domain.User, error) {
	var u domain.User
	err := s.pool.QueryRow(ctx, `
		SELECT id, login_name, password_hash, role, shop_id, display_name, phone, is_enabled, created_at
		FROM users WHERE login_name = $1`, login,
	).Scan(&u.ID, &u.LoginName, &u.PasswordHash, &u.Role, &u.ShopID, &u.DisplayName, &u.Phone, &u.IsEnabled, &u.CreatedAt)
	if err != nil {
		return domain.User{}, mapPGError(err)
	}
	return u, nil
}

func (s *PGStore) InsertSession(ctx context.Context, userID int64, tokenHash []byte, expiresAt time.Time) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`, userID, tokenHash, expiresAt)
	return mapPGError(err)
}

func (s *PGStore) UserBySessionToken(ctx context.Context, tokenHash []byte) (domain.User, error) {
	var u domain.User
	err := s.pool.QueryRow(ctx, `
		SELECT u.id, u.login_name, u.password_hash, u.role, u.shop_id, u.display_name, u.phone, u.is_enabled, u.created_at
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_enabled = true`, tokenHash,
	).Scan(&u.ID, &u.LoginName, &u.PasswordHash, &u.Role, &u.ShopID, &u.DisplayName, &u.Phone, &u.IsEnabled, &u.CreatedAt)
	if err != nil {
		return domain.User{}, mapPGError(err)
	}
	return u, nil
}

func (s *PGStore) DeleteSession(ctx context.Context, tokenHash []byte) error {
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, tokenHash)
	return mapPGError(err)
}

func (s *PGStore) ListAddresses(ctx context.Context, userID int64) ([]domain.Address, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, user_id, recipient, phone, province, city, detail, is_default, created_at
		FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC`, userID)
	if err != nil {
		return nil, mapPGError(err)
	}
	defer rows.Close()

	var out []domain.Address
	for rows.Next() {
		var a domain.Address
		if err := rows.Scan(&a.ID, &a.UserID, &a.Recipient, &a.Phone, &a.Province, &a.City, &a.Detail, &a.IsDefault, &a.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *PGStore) CreateAddress(ctx context.Context, userID int64, recipient, phone, province, city, detail string, isDefault bool) (domain.Address, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.Address{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if isDefault {
		if _, err := tx.Exec(ctx, `UPDATE user_addresses SET is_default = false WHERE user_id = $1`, userID); err != nil {
			return domain.Address{}, mapPGError(err)
		}
	}
	var a domain.Address
	if err := tx.QueryRow(ctx, `
		INSERT INTO user_addresses (user_id, recipient, phone, province, city, detail, is_default)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, user_id, recipient, phone, province, city, detail, is_default, created_at`,
		userID, recipient, phone, province, city, detail, isDefault,
	).Scan(&a.ID, &a.UserID, &a.Recipient, &a.Phone, &a.Province, &a.City, &a.Detail, &a.IsDefault, &a.CreatedAt); err != nil {
		return domain.Address{}, mapPGError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Address{}, err
	}
	return a, nil
}

func (s *PGStore) DeleteAddress(ctx context.Context, userID, addrID int64) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM user_addresses WHERE id = $1 AND user_id = $2`, addrID, userID)
	if err != nil {
		return mapPGError(err)
	}
	if tag.RowsAffected() == 0 {
		return errors.Join(domain.ErrNotFound)
	}
	return nil
}
