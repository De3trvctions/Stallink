// Package server registers HTTP routes on Kratos transport for the Marketplace v2 API.
package server

import (
	"net/http"
	"time"

	"github.com/De3trvctions/Stallink/internal/logging"
	"github.com/De3trvctions/Stallink/internal/service"
	khttp "github.com/go-kratos/kratos/v2/transport/http"
)

const (
	handlerTimeout    = 30 * time.Second
	readHeaderTimeout = 10 * time.Second
	readTimeout       = 60 * time.Second
	writeTimeout      = 60 * time.Second
	idleTimeout       = 120 * time.Second
)

// NewHTTP constructs a Kratos HTTP server wired with all C/B/P marketplace endpoints.
func NewHTTP(addr string, api *service.API) *khttp.Server {
	srv := khttp.NewServer(
		khttp.Address(addr),
		khttp.Timeout(handlerTimeout),
		khttp.Filter(logging.RequestFilter),
	)
	srv.ReadHeaderTimeout = readHeaderTimeout
	srv.ReadTimeout = readTimeout
	srv.WriteTimeout = writeTimeout
	srv.IdleTimeout = idleTimeout

	srv.HandleFunc("/api/health", api.Health)

	r := srv.Route("/")

	// Auth & Buyer Profile
	route(r, http.MethodPost, "/api/v1/auth/register", api.Register)
	route(r, http.MethodPost, "/api/v1/auth/login", api.Login)
	route(r, http.MethodPost, "/api/v1/auth/logout", api.Logout)
	route(r, http.MethodGet, "/api/v1/auth/me", api.Me)
	route(r, http.MethodGet, "/api/v1/me/addresses", api.ListAddresses)
	route(r, http.MethodPost, "/api/v1/me/addresses", api.CreateAddress)
	route(r, http.MethodDelete, "/api/v1/me/addresses/{id}", api.DeleteAddress, "id")

	// Public C-end Storefront & Category Standards
	route(r, http.MethodGet, "/api/v1/platform/front-categories", api.FrontCategories)
	route(r, http.MethodGet, "/api/v1/platform/back-categories", api.BackCategories)
	route(r, http.MethodGet, "/api/v1/platform/back-categories/{id}/onboarding-rules", api.OnboardingRules, "id")
	route(r, http.MethodGet, "/api/v1/platform/back-categories/{id}/attr-schema", api.CategoryAttrs, "id")
	route(r, http.MethodGet, "/api/v1/search/items", api.SearchItems)
	route(r, http.MethodGet, "/api/v1/shops/{slug}", api.ShopBySlug, "slug")
	route(r, http.MethodPost, "/api/v1/shops/{shopID}/follow", api.ToggleShopFollow, "shopID")
	route(r, http.MethodGet, "/api/v1/spus/{spuID}", api.SPUDetail, "spuID")
	route(r, http.MethodGet, "/api/v1/spus/{spuID}/reviews", api.ListSPUReviews, "spuID")
	route(r, http.MethodPost, "/api/v1/spus/{spuID}/reviews", api.CreateSPUReview, "spuID")
	route(r, http.MethodGet, "/api/v1/coupons", api.ListCoupons)
	route(r, http.MethodPost, "/api/v1/coupons/{tplID}/claim", api.ClaimCoupon, "tplID")

	// C-end Cross-Shop Cart, Checkout, Escrow Payment & Orders
	route(r, http.MethodGet, "/api/v1/cart", api.ListCart)
	route(r, http.MethodPost, "/api/v1/cart/items", api.AddCartItem)
	route(r, http.MethodPatch, "/api/v1/cart/items/{id}", api.UpdateCartItem, "id")
	route(r, http.MethodDelete, "/api/v1/cart/items/{id}", api.DeleteCartItem, "id")
	route(r, http.MethodPost, "/api/v1/trade/checkout/preview", api.PreviewCheckout)
	route(r, http.MethodPost, "/api/v1/trade/orders", api.CreateOrder)
	route(r, http.MethodPost, "/api/v1/payments/pay-orders/{payOrderNo}/prepay", api.PrepayPayOrder, "payOrderNo")
	route(r, http.MethodPost, "/api/v1/payments/callback/{channel}", api.PaymentCallback, "channel")
	route(r, http.MethodGet, "/api/v1/me/orders", api.BuyerOrders)
	route(r, http.MethodPost, "/api/v1/me/orders/{subOrderNo}/confirm-receipt", api.ConfirmReceipt, "subOrderNo")
	route(r, http.MethodPost, "/api/v1/me/orders/{subOrderNo}/refunds", api.CreateRefund, "subOrderNo")

	// B-end Merchant Onboarding & Console
	route(r, http.MethodPost, "/api/v1/merchant/applications", api.CreateApplication)
	route(r, http.MethodGet, "/api/v1/merchant/applications/mine", api.MyApplications)
	route(r, http.MethodPost, "/api/v1/merchant/applications/{id}/deposit-pay", api.PayApplicationDeposit, "id")
	route(r, http.MethodGet, "/api/v1/merchant/shop", api.MerchantShop)
	route(r, http.MethodGet, "/api/v1/merchant/authorized-categories", api.AuthorizedCategories)
	route(r, http.MethodGet, "/api/v1/merchant/spus", api.MerchantSPUs)
	route(r, http.MethodPost, "/api/v1/merchant/spus", api.CreateSPU)
	route(r, http.MethodPut, "/api/v1/merchant/spus/{spuID}/skus", api.UpsertSKUs, "spuID")
	route(r, http.MethodPost, "/api/v1/merchant/spus/{spuID}/submit-audit", api.SubmitSPUAudit, "spuID")
	route(r, http.MethodPatch, "/api/v1/merchant/spus/{spuID}/sale-status", api.SetSPUSaleStatus, "spuID")
	route(r, http.MethodGet, "/api/v1/merchant/orders", api.MerchantOrders)
	route(r, http.MethodPost, "/api/v1/merchant/orders/{subOrderNo}/ship", api.ShipSubOrder, "subOrderNo")
	route(r, http.MethodPost, "/api/v1/merchant/refunds/{id}/decide", api.DecideRefund, "id")
	route(r, http.MethodGet, "/api/v1/merchant/finance", api.MerchantFinance)
	route(r, http.MethodPost, "/api/v1/merchant/withdrawals", api.RequestWithdrawal)

	// P-end Platform Governance Admin
	route(r, http.MethodGet, "/api/v1/admin/category-rules", api.ListCategoryRules)
	route(r, http.MethodPut, "/api/v1/admin/back-categories/{id}/rules", api.UpdateCategoryRule, "id")
	route(r, http.MethodGet, "/api/v1/admin/audit-tasks", api.ListAuditTasks)
	route(r, http.MethodPost, "/api/v1/admin/audit-tasks/{id}/decide", api.DecideAuditTask, "id")
	route(r, http.MethodGet, "/api/v1/admin/audit-logs", api.ListAuditLogs)
	route(r, http.MethodGet, "/api/v1/admin/review/auto-approve", api.AutoApproveSetting)
	route(r, http.MethodPatch, "/api/v1/admin/review/auto-approve", api.SetAutoApproveSetting)
	route(r, http.MethodGet, "/api/v1/admin/finance/dashboard", api.FinanceDashboard)
	route(r, http.MethodPost, "/api/v1/admin/finance/settlements/reconcile", api.ReconcileSettlements)
	route(r, http.MethodGet, "/api/v1/admin/disputes", api.ListDisputes)
	route(r, http.MethodPost, "/api/v1/admin/disputes/{id}/arbitrate", api.ArbitrateDispute, "id")
	route(r, http.MethodPost, "/api/v1/admin/shops/{shopID}/punish", api.PunishShop, "shopID")

	return srv
}

func route(r *khttp.Router, method, path string, h http.HandlerFunc, keys ...string) {
	handler := func(ctx khttp.Context) error {
		req := ctx.Request().WithContext(ctx)
		vars := ctx.Vars()
		for _, key := range keys {
			req.SetPathValue(key, vars.Get(key))
		}
		h(ctx.Response(), req)
		return nil
	}
	switch method {
	case http.MethodGet:
		r.GET(path, handler)
	case http.MethodPost:
		r.POST(path, handler)
	case http.MethodPut:
		r.PUT(path, handler)
	case http.MethodPatch:
		r.PATCH(path, handler)
	case http.MethodDelete:
		r.DELETE(path, handler)
	default:
		r.GET(path, handler)
	}
}
