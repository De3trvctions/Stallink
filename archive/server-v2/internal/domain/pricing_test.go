package domain

import "testing"

func TestCalculateCheckout_CrossShopAllocation(t *testing.T) {
	lines := []CheckoutLineInput{
		{
			SPUID: 1, SKUID: 1001, ShopID: 201, ShopName: "星云数码旗舰店",
			Title: "降噪蓝牙耳机 Pro", SpecLabel: "曜石黑", UnitPriceCent: 24000, Quantity: 1, CommissionRateBps: 500,
		},
		{
			SPUID: 2, SKUID: 1002, ShopID: 201, ShopName: "星云数码旗舰店",
			Title: "磁吸快充线", SpecLabel: "2m", UnitPriceCent: 6000, Quantity: 1, CommissionRateBps: 500,
		},
		{
			SPUID: 3, SKUID: 2001, ShopID: 305, ShopName: "森屿家居官方店",
			Title: "人体工学记忆枕", SpecLabel: "标准款", UnitPriceCent: 10000, Quantity: 1, CommissionRateBps: 800,
		},
	}

	shopCoupons := map[int64]CouponTemplate{
		201: {ID: 1, IssuerType: IssuerShop, ShopID: 201, ThresholdCent: 20000, DiscountCent: 2000},
	}
	platformCoupon := &CouponTemplate{
		ID: 2, IssuerType: IssuerPlatform, ThresholdCent: 30000, DiscountCent: 4000,
	}

	prev, err := CalculateCheckout(lines, shopCoupons, platformCoupon)
	if err != nil {
		t.Fatalf("CalculateCheckout: %v", err)
	}

	if prev.TotalOriginCent != 40000 {
		t.Fatalf("expected total origin 40000, got %d", prev.TotalOriginCent)
	}
	if prev.ShopDiscountTotalCent != 2000 {
		t.Fatalf("expected shop discount 2000, got %d", prev.ShopDiscountTotalCent)
	}
	if prev.PlatformDiscountCent != 4000 {
		t.Fatalf("expected platform discount 4000, got %d", prev.PlatformDiscountCent)
	}
	if prev.TotalPayCent != 34000 {
		t.Fatalf("expected total pay 34000, got %d", prev.TotalPayCent)
	}
	if len(prev.SubOrders) != 2 {
		t.Fatalf("expected 2 sub-orders, got %d", len(prev.SubOrders))
	}

	// Verify zero cent drift across all sub-orders and items.
	var sumPay, sumShopDisc, sumPlatDisc int64
	for _, so := range prev.SubOrders {
		sumPay += so.PayCent
		sumShopDisc += so.ShopDiscountCent
		sumPlatDisc += so.PlatformSubsidyCent
		var itemPay int64
		for _, it := range so.Items {
			itemPay += it.PayCent
			if it.PayCent != it.OriginCent-it.ShopDiscountCent-it.PlatformDiscountCent {
				t.Fatalf("item %d math mismatch", it.SKUID)
			}
		}
		if itemPay != so.PayCent {
			t.Fatalf("sub-order %d item sum %d != pay %d", so.ShopID, itemPay, so.PayCent)
		}
	}
	if sumPay != prev.TotalPayCent || sumShopDisc != prev.ShopDiscountTotalCent || sumPlatDisc != prev.PlatformDiscountCent {
		t.Fatalf("sum mismatch: pay=%d shop=%d plat=%d", sumPay, sumShopDisc, sumPlatDisc)
	}
}

func TestCalculateCheckout_RoundingRemainderAndIneligible(t *testing.T) {
	// 3 equal items (10000 each) with 1000 discount -> 333 + 333 + 334 = 1000
	lines := []CheckoutLineInput{
		{SPUID: 1, SKUID: 1, ShopID: 1, UnitPriceCent: 10000, Quantity: 1, CommissionRateBps: 500},
		{SPUID: 2, SKUID: 2, ShopID: 2, UnitPriceCent: 10000, Quantity: 1, CommissionRateBps: 500},
		{SPUID: 3, SKUID: 3, ShopID: 3, UnitPriceCent: 10000, Quantity: 1, CommissionRateBps: 500},
	}
	plat := &CouponTemplate{IssuerType: IssuerPlatform, ThresholdCent: 30000, DiscountCent: 1000}
	prev, err := CalculateCheckout(lines, nil, plat)
	if err != nil {
		t.Fatalf("CalculateCheckout: %v", err)
	}
	if prev.TotalPayCent != 29000 || prev.PlatformDiscountCent != 1000 {
		t.Fatalf("unexpected totals: %+v", prev)
	}
	if prev.SubOrders[2].PlatformSubsidyCent != 334 {
		t.Fatalf("expected last item remainder 334, got %d", prev.SubOrders[2].PlatformSubsidyCent)
	}

	// Ineligible coupon threshold
	highPlat := &CouponTemplate{IssuerType: IssuerPlatform, ThresholdCent: 50000, DiscountCent: 5000}
	prev2, err := CalculateCheckout(lines, nil, highPlat)
	if err != nil {
		t.Fatalf("CalculateCheckout ineligible: %v", err)
	}
	if prev2.PlatformDiscountCent != 0 || prev2.TotalPayCent != 30000 {
		t.Fatalf("expected ineligible coupon ignored, got %+v", prev2)
	}
}

func TestCalculateRefundShare(t *testing.T) {
	item := OrderItem{Quantity: 2, PayCent: 18000, PlatformDiscountCent: 2000}
	pay, sub, err := CalculateRefundShare(item, 1)
	if err != nil {
		t.Fatalf("CalculateRefundShare: %v", err)
	}
	if pay != 9000 || sub != 1000 {
		t.Fatalf("expected 9000/1000, got %d/%d", pay, sub)
	}

	fullPay, fullSub, err := CalculateRefundShare(item, 2)
	if err != nil || fullPay != 18000 || fullSub != 2000 {
		t.Fatalf("expected full refund 18000/2000, got %d/%d err=%v", fullPay, fullSub, err)
	}

	if _, _, err := CalculateRefundShare(item, 3); err == nil {
		t.Fatal("expected error for refund qty > item qty")
	}
}
