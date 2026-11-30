package domain

import "sort"

// CheckoutLineInput represents one checked SKU item entering cross-shop checkout calculation.
type CheckoutLineInput struct {
	SPUID             int64
	SKUID             int64
	ShopID            int64
	ShopName          string
	Title             string
	SpecLabel         string
	UnitPriceCent     int64
	Quantity          int
	CommissionRateBps int
}

// CheckoutItemAllocation holds the deterministic per-SKU discount and pay amounts.
type CheckoutItemAllocation struct {
	SPUID                int64 `json:"spuId"`
	SKUID                int64 `json:"skuId"`
	ShopID               int64 `json:"shopId"`
	Title                string `json:"title"`
	SpecLabel            string `json:"specLabel"`
	Quantity             int    `json:"quantity"`
	UnitPriceCent        int64  `json:"unitPriceCent"`
	OriginCent           int64  `json:"originCent"`
	ShopDiscountCent     int64  `json:"shopDiscountCent"`
	PlatformDiscountCent int64  `json:"platformDiscountCent"`
	PayCent              int64  `json:"payCent"`
}

// SubOrderPreview holds the per-shop split order totals and estimated settlement amounts.
type SubOrderPreview struct {
	ShopID              int64                    `json:"shopId"`
	ShopName            string                   `json:"shopName"`
	CommissionRateBps   int                      `json:"commissionRateBps"`
	OriginCent          int64                    `json:"originCent"`
	ShopDiscountCent    int64                    `json:"shopDiscountCent"`
	PlatformSubsidyCent int64                    `json:"platformSubsidyCent"`
	PayCent             int64                    `json:"payCent"`
	CommissionCent      int64                    `json:"commissionCent"`
	NetToShopCent       int64                    `json:"netToShopCent"`
	Items               []CheckoutItemAllocation `json:"items"`
}

// CheckoutPreview is the complete result of cross-shop coupon stacking and split calculation.
type CheckoutPreview struct {
	TotalOriginCent       int64             `json:"totalOriginCent"`
	ShopDiscountTotalCent int64             `json:"shopDiscountTotalCent"`
	PlatformDiscountCent  int64             `json:"platformDiscountTotalCent"`
	TotalPayCent          int64             `json:"totalPayCent"`
	SubOrders             []SubOrderPreview `json:"subOrders"`
}

// CalculateCheckout computes shop-level and platform-level discounts, allocating every cent
// deterministically down to each SKU line (with the final item absorbing integer division remainders).
func CalculateCheckout(lines []CheckoutLineInput, shopCoupons map[int64]CouponTemplate, platformCoupon *CouponTemplate) (CheckoutPreview, error) {
	if len(lines) == 0 {
		return CheckoutPreview{}, ErrInvalidInput
	}

	// Sort deterministically by (ShopID, SKUID) so rounding remainders never depend on slice order.
	sorted := make([]CheckoutLineInput, len(lines))
	copy(sorted, lines)
	sort.Slice(sorted, func(i, j int) bool {
		if sorted[i].ShopID != sorted[j].ShopID {
			return sorted[i].ShopID < sorted[j].ShopID
		}
		return sorted[i].SKUID < sorted[j].SKUID
	})

	type workingLine struct {
		in               CheckoutLineInput
		originCent       int64
		shopDiscountCent int64
		platDiscountCent int64
	}

	work := make([]workingLine, 0, len(sorted))
	shopOrigin := make(map[int64]int64)
	shopIndices := make(map[int64][]int)
	var totalOrigin int64

	for _, l := range sorted {
		if l.Quantity <= 0 || l.UnitPriceCent <= 0 {
			return CheckoutPreview{}, ErrInvalidInput
		}
		origin := l.UnitPriceCent * int64(l.Quantity)
		idx := len(work)
		work = append(work, workingLine{in: l, originCent: origin})
		shopOrigin[l.ShopID] += origin
		shopIndices[l.ShopID] = append(shopIndices[l.ShopID], idx)
		totalOrigin += origin
	}

	// Step 1: Apply each eligible shop coupon within its shop.
	var shopDiscountTotal int64
	for shopID, cpn := range shopCoupons {
		subTotal := shopOrigin[shopID]
		if subTotal <= 0 || subTotal < cpn.ThresholdCent || cpn.DiscountCent <= 0 {
			continue
		}
		disc := cpn.DiscountCent
		if disc > subTotal {
			disc = subTotal
		}
		indices := shopIndices[shopID]
		var allocated int64
		for k, idx := range indices {
			var share int64
			if k == len(indices)-1 {
				share = disc - allocated
			} else {
				share = (disc * work[idx].originCent) / subTotal
				allocated += share
			}
			work[idx].shopDiscountCent = share
		}
		shopDiscountTotal += disc
	}

	// Step 2: Apply eligible platform cross-shop coupon on post-shop-discount subtotal.
	afterShopTotal := totalOrigin - shopDiscountTotal
	var platformDiscountTotal int64
	if platformCoupon != nil && afterShopTotal >= platformCoupon.ThresholdCent && platformCoupon.DiscountCent > 0 && afterShopTotal > 0 {
		disc := platformCoupon.DiscountCent
		if disc > afterShopTotal {
			disc = afterShopTotal
		}
		var allocated int64
		for i := range work {
			base := work[i].originCent - work[i].shopDiscountCent
			var share int64
			if i == len(work)-1 {
				share = disc - allocated
			} else {
				share = (disc * base) / afterShopTotal
				allocated += share
			}
			work[i].platDiscountCent = share
		}
		platformDiscountTotal = disc
	}

	// Step 3: Assemble sub-orders in sorted shop order.
	shopOrder := make([]int64, 0, len(shopIndices))
	for shopID := range shopIndices {
		shopOrder = append(shopOrder, shopID)
	}
	sort.Slice(shopOrder, func(i, j int) bool { return shopOrder[i] < shopOrder[j] })

	subOrders := make([]SubOrderPreview, 0, len(shopOrder))
	for _, shopID := range shopOrder {
		idxs := shopIndices[shopID]
		first := work[idxs[0]].in
		so := SubOrderPreview{
			ShopID:            shopID,
			ShopName:          first.ShopName,
			CommissionRateBps: first.CommissionRateBps,
			Items:             make([]CheckoutItemAllocation, 0, len(idxs)),
		}
		for _, idx := range idxs {
			w := work[idx]
			pay := w.originCent - w.shopDiscountCent - w.platDiscountCent
			so.OriginCent += w.originCent
			so.ShopDiscountCent += w.shopDiscountCent
			so.PlatformSubsidyCent += w.platDiscountCent
			so.PayCent += pay
			so.Items = append(so.Items, CheckoutItemAllocation{
				SPUID:                w.in.SPUID,
				SKUID:                w.in.SKUID,
				ShopID:               w.in.ShopID,
				Title:                w.in.Title,
				SpecLabel:            w.in.SpecLabel,
				Quantity:             w.in.Quantity,
				UnitPriceCent:        w.in.UnitPriceCent,
				OriginCent:           w.originCent,
				ShopDiscountCent:     w.shopDiscountCent,
				PlatformDiscountCent: w.platDiscountCent,
				PayCent:              pay,
			})
		}
		// Merchant revenue base includes buyer payment + platform coupon subsidy.
		grossMerchant := so.PayCent + so.PlatformSubsidyCent
		so.CommissionCent = (grossMerchant*int64(so.CommissionRateBps) + 5000) / 10000
		so.NetToShopCent = grossMerchant - so.CommissionCent
		subOrders = append(subOrders, so)
	}

	return CheckoutPreview{
		TotalOriginCent:       totalOrigin,
		ShopDiscountTotalCent: shopDiscountTotal,
		PlatformDiscountCent:  platformDiscountTotal,
		TotalPayCent:          totalOrigin - shopDiscountTotal - platformDiscountTotal,
		SubOrders:             subOrders,
	}, nil
}

// CalculateRefundShare computes the exact refundable cash and platform subsidy reversal
// for refunding refundQty units of an OrderItem using its frozen pay_cent.
func CalculateRefundShare(item OrderItem, refundQty int) (refundPayCent int64, subsidyReversalCent int64, err error) {
	if refundQty <= 0 || refundQty > item.Quantity || item.Quantity <= 0 {
		return 0, 0, ErrInvalidInput
	}
	if refundQty == item.Quantity {
		return item.PayCent, item.PlatformDiscountCent, nil
	}
	refundPayCent = (item.PayCent * int64(refundQty)) / int64(item.Quantity)
	subsidyReversalCent = (item.PlatformDiscountCent * int64(refundQty)) / int64(item.Quantity)
	return refundPayCent, subsidyReversalCent, nil
}
