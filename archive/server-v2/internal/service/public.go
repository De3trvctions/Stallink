package service

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/De3trvctions/Stallink/internal/data"
)

// FrontCategories returns consumer-facing navigation categories mapped to backend leaves.
func (a *API) FrontCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.Store.ListFrontCategories(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": cats})
}

// BackCategories returns standardized backend categories.
func (a *API) BackCategories(w http.ResponseWriter, r *http.Request) {
	cats, err := a.Store.ListBackCategories(r.Context())
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": cats})
}

// OnboardingRules returns the active qualification, deposit, and commission rules for a backend category.
func (a *API) OnboardingRules(w http.ResponseWriter, r *http.Request) {
	catID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	rule, err := a.Store.GetCategoryRule(r.Context(), catID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rule)
}

// CategoryAttrs returns the standardized attribute schema for a backend leaf category.
func (a *API) CategoryAttrs(w http.ResponseWriter, r *http.Request) {
	catID, ok := parseIDParam(w, r, "id")
	if !ok {
		return
	}
	attrs, err := a.Store.ListCategoryAttrs(r.Context(), catID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"attrs": attrs})
}

// SearchItems serves the multi-merchant storefront search and category feed.
func (a *API) SearchItems(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	frontCatID, _ := strconv.ParseInt(q.Get("front_cat_id"), 10, 64)
	backCatID, _ := strconv.ParseInt(q.Get("back_cat_id"), 10, 64)
	page, _ := strconv.Atoi(q.Get("page"))
	size, _ := strconv.Atoi(q.Get("size"))

	items, total, err := a.Store.SearchPublicSPUs(r.Context(), data.SearchItemsFilter{
		Query:      q.Get("q"),
		FrontCatID: frontCatID,
		BackCatID:  backCatID,
		Sort:       q.Get("sort"),
		Page:       page,
		Size:       size,
	})
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": total})
}

// ShopBySlug returns a shop's public storefront profile, active products, and claimable coupons.
func (a *API) ShopBySlug(w http.ResponseWriter, r *http.Request) {
	slug := strings.TrimSpace(r.PathValue("slug"))
	if slug == "" {
		writeErr(w, http.StatusBadRequest, "invalid_slug", "shop slug is required")
		return
	}
	shop, _, _, err := a.Store.GetShopBySlug(r.Context(), slug)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	spus, err := a.Store.ListShopSPUs(r.Context(), shop.ID, false)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	coupons, err := a.Store.ListPublicCoupons(r.Context(), shop.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"shop":    shop,
		"items":   spus,
		"coupons": coupons,
	})
}

// ToggleShopFollow follows or unfollows a shop for the authenticated buyer.
func (a *API) ToggleShopFollow(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	shopID, ok := parseIDParam(w, r, "shopID")
	if !ok {
		return
	}
	followed, count, err := a.Store.ToggleShopFollow(r.Context(), shopID, u.ID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"followed": followed, "followerCount": count})
}

// SPUDetail returns full SPU details, SKU variants, and shop summary.
func (a *API) SPUDetail(w http.ResponseWriter, r *http.Request) {
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	spu, shop, err := a.Store.GetSPUDetail(r.Context(), spuID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"spu": spu, "shop": shop})
}

// ListSPUReviews returns verified buyer reviews for a product.
func (a *API) ListSPUReviews(w http.ResponseWriter, r *http.Request) {
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	reviews, err := a.Store.ListSPUReviews(r.Context(), spuID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": reviews})
}

// CreateSPUReview submits a verified review for a completed sub-order.
func (a *API) CreateSPUReview(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	spuID, ok := parseIDParam(w, r, "spuID")
	if !ok {
		return
	}
	var body struct {
		SubOrderNo string `json:"subOrderNo"`
		Rating     int    `json:"rating"`
		Comment    string `json:"comment"`
	}
	if err := readJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid_json", "malformed request body")
		return
	}
	if body.Rating < 1 || body.Rating > 5 || strings.TrimSpace(body.Comment) == "" || strings.TrimSpace(body.SubOrderNo) == "" {
		writeErr(w, http.StatusBadRequest, "invalid_input", "subOrderNo, rating(1-5), and comment are required")
		return
	}
	rev, err := a.Store.CreateReview(r.Context(), u.ID, spuID, strings.TrimSpace(body.SubOrderNo), body.Rating, strings.TrimSpace(body.Comment))
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, rev)
}

// ListCoupons lists claimable platform and optional shop coupons.
func (a *API) ListCoupons(w http.ResponseWriter, r *http.Request) {
	shopID, _ := strconv.ParseInt(r.URL.Query().Get("shop_id"), 10, 64)
	coupons, err := a.Store.ListPublicCoupons(r.Context(), shopID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": coupons})
}

// ClaimCoupon claims a platform or shop coupon into the buyer's wallet.
func (a *API) ClaimCoupon(w http.ResponseWriter, r *http.Request) {
	u, ok := a.currentUser(w, r)
	if !ok {
		return
	}
	tplID, ok := parseIDParam(w, r, "tplID")
	if !ok {
		return
	}
	uc, err := a.Store.ClaimCoupon(r.Context(), u.ID, tplID)
	if err != nil {
		writeDomainErr(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, uc)
}
