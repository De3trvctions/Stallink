package service

import (
	"net/http"
	"strings"

	"github.com/De3trvctions/Stallink/internal/data"
	"github.com/google/uuid"
)

// ListCart returns the buyer's cart items along with shop grouping metadata.
func (a *API) ListCart(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	items, err := a.Store.ListCart(r.Context(), u.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

// AddCartItem adds or increments a SKU in the buyer's cross-shop cart.
func (a *API) AddCartItem(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	var body struct {
		SKUID    int64 `json:"skuId"`
		Quantity int   `json:"quantity"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.SKUID <= 0 || body.Quantity <= 0 {
		writeErr(w, http.StatusBadRequest, "invalid_input", "skuId and quantity > 0 are required")
		return
	}
	item, err := a.Store.AddCartItem(r.Context(), u.ID, body.SKUID, body.Quantity)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, item)
}

// UpdateCartItem updates quantity or checked state on a cart line.
func (a *API) UpdateCartItem(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	itemID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	var body struct {
		Quantity *int  `json:"quantity"`
		Checked  *bool `json:"checked"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if err := a.Store.UpdateCartItem(r.Context(), u.ID, itemID, body.Quantity, body.Checked); err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// DeleteCartItem removes one line from the buyer's cart.
func (a *API) DeleteCartItem(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	itemID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	if err := a.Store.DeleteCartItem(r.Context(), u.ID, itemID); err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// PreviewCheckout calculates cross-shop coupon stacking and per-SKU allocations without locking inventory.
func (a *API) PreviewCheckout(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	var body struct {
		ShopCouponIDs    []int64 `json:"shopCouponIds"`
		PlatformCouponID *int64  `json:"platformCouponId"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	preview, err := a.Store.PreviewCheckout(r.Context(), u.ID, body.ShopCouponIDs, body.PlatformCouponID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, preview)
}

// CreateOrder atomically locks inventory, splits 1 PayOrder into N SubOrders, and enforces Idempotency-Key.
func (a *API) CreateOrder(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idemKey == "" && a.RequireIdempotency {
		writeErr(w, http.StatusBadRequest, "idempotency_key_required", "Idempotency-Key header is required")
		return
	}
	if idemKey != "" {
		if _, err := uuid.Parse(idemKey); err != nil {
			writeErr(w, http.StatusBadRequest, "invalid_idempotency_key", "Idempotency-Key must be a valid UUID")
			return
		}
	}

	var body struct {
		AddressID        int64   `json:"addressId"`
		ShopCouponIDs    []int64 `json:"shopCouponIds"`
		PlatformCouponID *int64  `json:"platformCouponId"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.AddressID <= 0 {
		writeErr(w, http.StatusBadRequest, "invalid_input", "addressId is required")
		return
	}

	po, replayed, err := a.Store.CreateOrder(r.Context(), data.CreateOrderInput{
		BuyerID:          u.ID,
		AddressID:        body.AddressID,
		IdempotencyKey:   idemKey,
		RequestHash:      hashPayload(body),
		ShopCouponIDs:    body.ShopCouponIDs,
		PlatformCouponID: body.PlatformCouponID,
	})
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	if replayed {
		w.Header().Set("Idempotency-Replayed", "true")
		writeJSON(w, http.StatusOK, po)
		return
	}
	writeJSON(w, http.StatusCreated, po)
}

// PrepayPayOrder prepares unified cashier parameters for a PayOrder.
func (a *API) PrepayPayOrder(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	payOrderNo := strings.TrimSpace(r.PathValue("payOrderNo"))
	var body struct {
		Channel string `json:"channel"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if payOrderNo == "" || strings.TrimSpace(body.Channel) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "payOrderNo and channel are required")
		return
	}
	po, err := a.Store.PrepayPayOrder(r.Context(), u.ID, payOrderNo, strings.TrimSpace(body.Channel))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"payOrder": po, "channel": body.Channel})
}

// PaymentCallback settles payment into the platform escrow pool and moves sub-orders to WAIT_SHIP.
func (a *API) PaymentCallback(w http.ResponseWriter, r *http.Request) {
	channel := strings.TrimSpace(r.PathValue("channel"))
	var body struct {
		PayOrderNo string `json:"payOrderNo"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if channel == "" || strings.TrimSpace(body.PayOrderNo) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "channel and payOrderNo are required")
		return
	}
	po, err := a.Store.HandlePaymentCallback(r.Context(), strings.TrimSpace(body.PayOrderNo), channel)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, po)
}

// BuyerOrders lists all sub-orders belonging to the authenticated buyer.
func (a *API) BuyerOrders(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	orders, err := a.Store.ListBuyerOrders(r.Context(), u.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": orders})
}

// ConfirmReceipt confirms delivery on a SHIPPED sub-order and settles funds to the merchant.
func (a *API) ConfirmReceipt(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	subNo := strings.TrimSpace(r.PathValue("subOrderNo"))
	so, err := a.Store.ConfirmReceipt(r.Context(), u.ID, subNo)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, so)
}

// CreateRefund submits a partial or full refund request against one OrderItem.
func (a *API) CreateRefund(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	subNo := strings.TrimSpace(r.PathValue("subOrderNo"))
	var body struct {
		OrderItemID int64  `json:"orderItemId"`
		RefundQty   int    `json:"refundQty"`
		Reason      string `json:"reason"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.OrderItemID <= 0 || body.RefundQty <= 0 || strings.TrimSpace(body.Reason) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "orderItemId, refundQty > 0, and reason are required")
		return
	}
	ro, err := a.Store.CreateRefund(r.Context(), u.ID, subNo, body.OrderItemID, body.RefundQty, strings.TrimSpace(body.Reason))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, ro)
}
