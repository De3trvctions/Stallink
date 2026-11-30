package service

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/De3trvctions/Stallink/internal/data"
	"github.com/De3trvctions/Stallink/internal/domain"
)

// CreateApplication submits a merchant onboarding application.
func (a *API) CreateApplication(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	var body struct {
		EntityType       string          `json:"entityType"`
		ShopType         string          `json:"shopType"`
		CompanyName      string          `json:"companyName"`
		CreditCode       string          `json:"creditCode"`
		Phone            string          `json:"phone"`
		ProposedShopName string          `json:"proposedShopName"`
		ProposedSlug     string          `json:"proposedSlug"`
		BackCatID        int64           `json:"backCatId"`
		CertFiles        json.RawMessage `json:"certFiles"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if strings.TrimSpace(body.CompanyName) == "" || strings.TrimSpace(body.CreditCode) == "" ||
		strings.TrimSpace(body.ProposedShopName) == "" || strings.TrimSpace(body.ProposedSlug) == "" || body.BackCatID <= 0 {
		writeErr(w, http.StatusBadRequest, "invalid_input", "missing required onboarding fields")
		return
	}
	app, err := a.Store.CreateMerchantApplication(r.Context(), domain.MerchantApplication{
		ApplicantUserID:  u.ID,
		EntityType:       body.EntityType,
		ShopType:         body.ShopType,
		CompanyName:      strings.TrimSpace(body.CompanyName),
		CreditCode:       strings.TrimSpace(body.CreditCode),
		Phone:            strings.TrimSpace(body.Phone),
		ProposedShopName: strings.TrimSpace(body.ProposedShopName),
		ProposedSlug:     strings.TrimSpace(body.ProposedSlug),
		BackCatID:        body.BackCatID,
		CertFiles:        body.CertFiles,
	})
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, app)
}

// MyApplications lists onboarding applications submitted by the current user.
func (a *API) MyApplications(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	apps, err := a.Store.ListMyApplications(r.Context(), u.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": apps})
}

// PayApplicationDeposit marks the onboarding category deposit as paid & frozen.
func (a *API) PayApplicationDeposit(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	appID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	app, err := a.Store.PayApplicationDeposit(r.Context(), u.ID, appID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, app)
}

// MerchantShop returns the authenticated merchant's shop profile.
func (a *API) MerchantShop(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	shop, err := a.Store.GetShopByID(r.Context(), shopID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, shop)
}

// AuthorizedCategories lists backend leaf categories the merchant shop is authorized to sell in.
func (a *API) AuthorizedCategories(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	cats, err := a.Store.ListAuthorizedCategories(r.Context(), shopID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": cats})
}

// MerchantSPUs lists all SPUs belonging to the merchant's shop.
func (a *API) MerchantSPUs(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	spus, err := a.Store.ListShopSPUs(r.Context(), shopID, true)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": spus})
}

// CreateSPU creates a draft SPU in an authorized backend category.
func (a *API) CreateSPU(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	var body struct {
		BackCatID  int64           `json:"backCatId"`
		Title      string          `json:"title"`
		Subtitle   string          `json:"subtitle"`
		Images     []string        `json:"images"`
		KeyAttrs   json.RawMessage `json:"keyAttrs"`
		FreightTpl string          `json:"freightTemplate"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.BackCatID <= 0 || strings.TrimSpace(body.Title) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "backCatId and title are required")
		return
	}
	spu, err := a.Store.CreateSPU(r.Context(), domain.SPU{
		ShopID:     shopID,
		BackCatID:  body.BackCatID,
		Title:      strings.TrimSpace(body.Title),
		Subtitle:   strings.TrimSpace(body.Subtitle),
		Images:     body.Images,
		KeyAttrs:   body.KeyAttrs,
		FreightTpl: strings.TrimSpace(body.FreightTpl),
	})
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, spu)
}

// UpsertSKUs replaces/saves the SKU variant matrix for a shop-owned SPU.
func (a *API) UpsertSKUs(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	var body struct {
		SKUs []data.SKUInput `json:"skus"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	skus, err := a.Store.UpsertSKUs(r.Context(), shopID, spuID, body.SKUs)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": skus})
}

// SubmitSPUAudit submits an SPU for platform review (or auto-approves when Redis flag is enabled).
func (a *API) SubmitSPUAudit(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	autoApprove := false
	if a.ReviewSwitch != nil {
		if enabled, err := a.ReviewSwitch.Enabled(r.Context()); err == nil {
			autoApprove = enabled
		}
	}
	task, err := a.Store.SubmitSPUAudit(r.Context(), shopID, spuID, autoApprove)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, task)
}

// SetSPUSaleStatus toggles an approved SPU between ON_SALE and OFF_SHELF.
func (a *API) SetSPUSaleStatus(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	var body struct {
		SaleStatus string `json:"saleStatus"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if err := a.Store.SetSPUSaleStatus(r.Context(), shopID, spuID, strings.TrimSpace(body.SaleStatus)); err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// MerchantOrders lists shop-scoped sub-orders split from buyer checkouts.
func (a *API) MerchantOrders(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	orders, err := a.Store.ListMerchantOrders(r.Context(), shopID, strings.TrimSpace(r.URL.Query().Get("status")))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": orders})
}

// ShipSubOrder marks a WAIT_SHIP sub-order as SHIPPED with carrier & tracking number.
func (a *API) ShipSubOrder(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	subNo := strings.TrimSpace(r.PathValue("subOrderNo"))
	var body struct {
		Carrier    string `json:"carrier"`
		TrackingNo string `json:"trackingNo"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if subNo == "" || strings.TrimSpace(body.Carrier) == "" || strings.TrimSpace(body.TrackingNo) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "carrier and trackingNo are required")
		return
	}
	so, err := a.Store.ShipSubOrder(r.Context(), shopID, subNo, strings.TrimSpace(body.Carrier), strings.TrimSpace(body.TrackingNo))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, so)
}

// DecideRefund lets a merchant approve or reject a refund (rejection opens a platform dispute).
func (a *API) DecideRefund(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	refundID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	var body struct {
		Approve bool   `json:"approve"`
		Note    string `json:"note"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	ro, dispute, err := a.Store.DecideRefund(r.Context(), shopID, refundID, body.Approve, strings.TrimSpace(body.Note))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"refund": ro, "dispute": dispute})
}

// MerchantFinance returns the shop's 3-account ledger, settlement bills, and withdrawals.
func (a *API) MerchantFinance(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	accounts, entries, bills, withdrawals, err := a.Store.GetMerchantFinance(r.Context(), shopID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"accounts":    accounts,
		"entries":     entries,
		"bills":       bills,
		"withdrawals": withdrawals,
	})
}

// RequestWithdrawal creates a withdrawal from the shop's AVAILABLE ledger balance.
func (a *API) RequestWithdrawal(w http.ResponseWriter, r *http.Request) {
	_, shopID, ok := a.requireMerchantShop(w, r)
	if !ok {
		return
	}
	var body struct {
		AmountCent int64  `json:"amountCent"`
		BankMasked string `json:"bankMasked"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.AmountCent <= 0 || strings.TrimSpace(body.BankMasked) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "amountCent > 0 and bankMasked are required")
		return
	}
	wd, err := a.Store.RequestWithdrawal(r.Context(), shopID, body.AmountCent, strings.TrimSpace(body.BankMasked))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, wd)
}
