package data

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/De3trvctions/Stallink/internal/domain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// CreateOrderInput carries verified checkout payload for atomic order creation.
type CreateOrderInput struct {
	BuyerID          int64
	AddressID        int64
	IdempotencyKey   string
	RequestHash      string
	ShopCouponIDs    []int64
	PlatformCouponID *int64
}

// SKUInput represents one SKU entry in a merchant's batch upsert request.
type SKUInput struct {
	Spec      json.RawMessage `json:"spec"`
	SpecLabel string          `json:"specLabel"`
	PriceCent int64           `json:"priceCent"`
	Stock     int             `json:"stock"`
	SKUCode   string          `json:"skuCode"`
}

// SearchItemsFilter defines query options for C-end public catalog search.
type SearchItemsFilter struct {
	Query      string
	FrontCatID int64
	BackCatID  int64
	Sort       string
	Page       int
	Size       int
}

// Store defines the persistence contract consumed by the HTTP service layer.
type Store interface {
	// Auth & Users
	EnsurePlatformBootstrap(ctx context.Context, adminLogin, adminPassHash string) error
	CreateUser(ctx context.Context, login, passHash, role, displayName, phone string) (domain.User, error)
	UserByLogin(ctx context.Context, login string) (domain.User, error)
	InsertSession(ctx context.Context, userID int64, tokenHash []byte, expiresAt time.Time) error
	UserBySessionToken(ctx context.Context, tokenHash []byte) (domain.User, error)
	DeleteSession(ctx context.Context, tokenHash []byte) error
	ListAddresses(ctx context.Context, userID int64) ([]domain.Address, error)
	CreateAddress(ctx context.Context, userID int64, recipient, phone, province, city, detail string, isDefault bool) (domain.Address, error)
	DeleteAddress(ctx context.Context, userID, addrID int64) error

	// Platform Categories & Rules
	ListFrontCategories(ctx context.Context) ([]domain.FrontCategory, error)
	ListBackCategories(ctx context.Context) ([]domain.BackCategory, error)
	GetCategoryRule(ctx context.Context, backCatID int64) (domain.CategoryRule, error)
	ListCategoryRules(ctx context.Context) ([]domain.CategoryRule, error)
	UpdateCategoryRule(ctx context.Context, backCatID int64, commissionRateBps int, depositCent int64, settleDelayDays int, effectiveAt time.Time) (domain.CategoryRule, error)
	ListCategoryAttrs(ctx context.Context, backCatID int64) ([]domain.CategoryAttrDef, error)

	// Merchant Onboarding & Shop Tenant
	CreateMerchantApplication(ctx context.Context, app domain.MerchantApplication) (domain.MerchantApplication, error)
	ListMyApplications(ctx context.Context, userID int64) ([]domain.MerchantApplication, error)
	PayApplicationDeposit(ctx context.Context, userID, appID int64) (domain.MerchantApplication, error)
	GetShopByOwner(ctx context.Context, userID int64) (domain.Shop, error)
	GetShopByID(ctx context.Context, shopID int64) (domain.Shop, error)
	GetShopBySlug(ctx context.Context, slug string) (domain.Shop, bool, int64, error)
	ToggleShopFollow(ctx context.Context, shopID, userID int64) (bool, int, error)
	ListAuthorizedCategories(ctx context.Context, shopID int64) ([]domain.ShopCategoryAuth, error)

	// Public & Merchant Catalog
	SearchPublicSPUs(ctx context.Context, filter SearchItemsFilter) ([]domain.SPU, int, error)
	ListShopSPUs(ctx context.Context, shopID int64, includeUnpublished bool) ([]domain.SPU, error)
	GetSPUDetail(ctx context.Context, spuID int64) (domain.SPU, domain.Shop, error)
	CreateSPU(ctx context.Context, spu domain.SPU) (domain.SPU, error)
	UpsertSKUs(ctx context.Context, shopID, spuID int64, skus []SKUInput) ([]domain.SKU, error)
	SubmitSPUAudit(ctx context.Context, shopID, spuID int64, autoApprove bool) (domain.AuditTask, error)
	SetSPUSaleStatus(ctx context.Context, shopID, spuID int64, saleStatus string) error
	ListSPUReviews(ctx context.Context, spuID int64) ([]domain.Review, error)
	CreateReview(ctx context.Context, buyerID, spuID int64, subOrderNo string, rating int, comment string) (domain.Review, error)

	// Cart, Coupons, Checkout & Orders
	ListCart(ctx context.Context, buyerID int64) ([]domain.CartItem, error)
	AddCartItem(ctx context.Context, buyerID, skuID int64, qty int) (domain.CartItem, error)
	UpdateCartItem(ctx context.Context, buyerID, itemID int64, qty *int, checked *bool) error
	DeleteCartItem(ctx context.Context, buyerID, itemID int64) error
	ListPublicCoupons(ctx context.Context, shopID int64) ([]domain.CouponTemplate, error)
	ClaimCoupon(ctx context.Context, buyerID, tplID int64) (domain.UserCoupon, error)
	ListBuyerCoupons(ctx context.Context, buyerID int64) ([]domain.UserCoupon, error)
	PreviewCheckout(ctx context.Context, buyerID int64, shopCouponIDs []int64, platformCouponID *int64) (domain.CheckoutPreview, error)
	CreateOrder(ctx context.Context, in CreateOrderInput) (domain.PayOrder, bool, error)
	PrepayPayOrder(ctx context.Context, buyerID int64, payOrderNo, channel string) (domain.PayOrder, error)
	HandlePaymentCallback(ctx context.Context, payOrderNo, channel string) (domain.PayOrder, error)
	ListBuyerOrders(ctx context.Context, buyerID int64) ([]domain.SubOrder, error)
	ConfirmReceipt(ctx context.Context, buyerID int64, subOrderNo string) (domain.SubOrder, error)
	CreateRefund(ctx context.Context, buyerID int64, subOrderNo string, orderItemID int64, refundQty int, reason string) (domain.RefundOrder, error)

	// Merchant Fulfillment & Finance
	ListMerchantOrders(ctx context.Context, shopID int64, status string) ([]domain.SubOrder, error)
	ShipSubOrder(ctx context.Context, shopID int64, subOrderNo, carrier, trackingNo string) (domain.SubOrder, error)
	DecideRefund(ctx context.Context, shopID, refundID int64, approve bool, note string) (domain.RefundOrder, *domain.DisputeCase, error)
	GetMerchantFinance(ctx context.Context, shopID int64) ([]domain.LedgerAccount, []domain.LedgerEntry, []domain.SettlementBill, []domain.Withdrawal, error)
	RequestWithdrawal(ctx context.Context, shopID int64, amountCent int64, bankMasked string) (domain.Withdrawal, error)

	// Platform Governance Admin
	ListAuditTasks(ctx context.Context, bizType, status string) ([]domain.AuditTask, error)
	DecideAuditTask(ctx context.Context, operatorID, taskID int64, decision, reason string) (domain.AuditTask, error)
	ListAuditLogs(ctx context.Context) ([]domain.AuditLog, error)
	GetFinanceDashboard(ctx context.Context) (domain.FinanceDashboard, error)
	ReconcileSettlements(ctx context.Context) (domain.FinanceDashboard, error)
	ListDisputes(ctx context.Context) ([]domain.DisputeCase, error)
	ArbitrateDispute(ctx context.Context, disputeID int64, winner string, punishLimitTraffic bool) (domain.DisputeCase, error)
	PunishShop(ctx context.Context, shopID int64, action, reason string) (domain.ShopPunishment, error)
}

// PGStore implements Store backed by PostgreSQL via pgxpool.
type PGStore struct {
	pool *pgxpool.Pool
}

// NewPGStore wraps a pgx connection pool.
func NewPGStore(pool *pgxpool.Pool) *PGStore {
	return &PGStore{pool: pool}
}

func mapPGError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505":
			return domain.ErrConflict
		case "23503", "23514":
			return domain.ErrInvalidInput
		}
	}
	return err
}
