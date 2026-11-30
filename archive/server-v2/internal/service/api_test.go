package service_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/De3trvctions/Stallink/internal/auth"
	"github.com/De3trvctions/Stallink/internal/data"
	"github.com/De3trvctions/Stallink/internal/domain"
	"github.com/De3trvctions/Stallink/internal/server"
	"github.com/De3trvctions/Stallink/internal/service"
)

// TestMarketplaceFullLifecycle exercises the complete C/B/P flow over Kratos HTTP handlers:
// Platform rules -> Merchant 1 & 2 onboarding -> SPU/SKU publish & audit ->
// Cross-shop cart & coupon preview -> Idempotent split order -> Escrow payment ->
// Tenant isolation check -> Fulfillment & receipt -> Settlement & withdrawal -> Refund/Dispute arbitration.
func TestMarketplaceFullLifecycle(t *testing.T) {
	store := newMemStore()
	adminHash, _ := auth.HashPassword("adminpass123")
	if err := store.EnsurePlatformBootstrap(context.Background(), "platform", adminHash); err != nil {
		t.Fatalf("bootstrap: %v", err)
	}

	api := &service.API{
		Store:              store,
		RequireIdempotency: true,
		ServiceName:        "stallink-test",
	}
	httpSrv := server.NewHTTP(":0", api)
	ts := httptest.NewServer(httpSrv.Handler)
	defer ts.Close()

	// 0. Health check
	res := doReq(t, ts, http.MethodGet, "/api/health", nil, nil, nil)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("health status=%d", res.StatusCode)
	}

	// 1. Platform Admin logs in and versions a category rule
	adminCookies := loginUser(t, ts, "platform", "adminpass123")
	res = doReq(t, ts, http.MethodPut, "/api/v1/admin/back-categories/1/rules", map[string]any{
		"commissionRateBps": 500,
		"depositCent":       2000000,
		"settleDelayDays":   7,
	}, adminCookies, nil)
	assertStatus(t, res, http.StatusOK)

	// 2. Register Merchant 1 & Merchant 2 + Buyer
	m1Cookies := registerUser(t, ts, "merchant1", "pass123456", "星云老板")
	m2Cookies := registerUser(t, ts, "merchant2", "pass123456", "森屿老板")
	buyerCookies := registerUser(t, ts, "buyer1", "pass123456", "小明")

	// 3. Merchant 1 & Merchant 2 submit onboarding applications & pay deposit
	app1 := onboardShop(t, ts, m1Cookies, adminCookies, "星云数码旗舰店", "xingyun-digital", 1)
	app2 := onboardShop(t, ts, m2Cookies, adminCookies, "森屿家居官方店", "senyu-home", 4)
	if app1.ShopID == nil || app2.ShopID == nil {
		t.Fatalf("expected approved shops to have ShopIDs")
	}

	// 4. Merchant 1 & 2 create SPU + SKUs + submit audit + Platform admin approves
	sku1ID := publishApprovedProduct(t, ts, m1Cookies, adminCookies, 1, "降噪蓝牙耳机 Pro", "曜石黑", 24000, 10)
	sku2ID := publishApprovedProduct(t, ts, m2Cookies, adminCookies, 4, "人体工学记忆枕", "标准护颈款", 10000, 10)

	// 5. Buyer searches catalog & opens shop storefront
	res = doReq(t, ts, http.MethodGet, "/api/v1/search/items?q=蓝牙耳机", nil, nil, nil)
	assertStatus(t, res, http.StatusOK)
	var searchBody struct {
		Items []domain.SPU `json:"items"`
		Total int          `json:"total"`
	}
	decodeBody(t, res, &searchBody)
	if searchBody.Total != 1 {
		t.Fatalf("expected 1 search match, got %d", searchBody.Total)
	}

	res = doReq(t, ts, http.MethodGet, "/api/v1/shops/xingyun-digital", nil, nil, nil)
	assertStatus(t, res, http.StatusOK)

	// 6. Buyer adds address, adds both shops' SKUs to cart, claims shop + platform coupons
	res = doReq(t, ts, http.MethodPost, "/api/v1/me/addresses", map[string]any{
		"recipient": "陈小明", "phone": "13800138000", "province": "浙江省", "city": "杭州市", "detail": "西湖区文三路100号", "isDefault": true,
	}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var addr domain.Address
	decodeBody(t, res, &addr)

	res = doReq(t, ts, http.MethodPost, "/api/v1/cart/items", map[string]any{"skuId": sku1ID, "quantity": 1}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	res = doReq(t, ts, http.MethodPost, "/api/v1/cart/items", map[string]any{"skuId": sku2ID, "quantity": 1}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)

	// Query claimable coupons and claim platform coupon + Merchant 1 shop coupon
	res = doReq(t, ts, http.MethodGet, "/api/v1/coupons", nil, nil, nil)
	assertStatus(t, res, http.StatusOK)
	var couponList struct {
		Items []domain.CouponTemplate `json:"items"`
	}
	decodeBody(t, res, &couponList)
	var platTplID, shop1TplID int64
	for _, c := range couponList.Items {
		if c.IssuerType == domain.IssuerPlatform {
			platTplID = c.ID
		}
		if c.IssuerType == domain.IssuerShop && c.ShopID == *app1.ShopID {
			shop1TplID = c.ID
		}
	}
	if platTplID == 0 || shop1TplID == 0 {
		t.Fatalf("missing expected coupons: plat=%d shop1=%d", platTplID, shop1TplID)
	}

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/coupons/%d/claim", platTplID), map[string]any{}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var platUC domain.UserCoupon
	decodeBody(t, res, &platUC)

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/coupons/%d/claim", shop1TplID), map[string]any{}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var shop1UC domain.UserCoupon
	decodeBody(t, res, &shop1UC)

	// 7. Checkout preview: 24000 + 10000 = 34000; shop1 coupon -2000 -> 32000; platform coupon -4000 -> 28000
	res = doReq(t, ts, http.MethodPost, "/api/v1/trade/checkout/preview", map[string]any{
		"shopCouponIds":    []int64{shop1UC.ID},
		"platformCouponId": platUC.ID,
	}, buyerCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var prev domain.CheckoutPreview
	decodeBody(t, res, &prev)
	if prev.TotalPayCent != 28000 || len(prev.SubOrders) != 2 {
		t.Fatalf("unexpected preview: %+v", prev)
	}

	// 8. Idempotent cross-shop order creation
	idemKey := "11111111-1111-4111-8111-111111111111"
	orderPayload := map[string]any{
		"addressId":        addr.ID,
		"shopCouponIds":    []int64{shop1UC.ID},
		"platformCouponId": platUC.ID,
	}
	res = doReq(t, ts, http.MethodPost, "/api/v1/trade/orders", orderPayload, buyerCookies, map[string]string{"Idempotency-Key": idemKey})
	assertStatus(t, res, http.StatusCreated)
	var payOrder domain.PayOrder
	decodeBody(t, res, &payOrder)
	if len(payOrder.SubOrders) != 2 || payOrder.TotalPayCent != 28000 {
		t.Fatalf("unexpected payOrder: %+v", payOrder)
	}

	// Replay with same Idempotency-Key
	resReplay := doReq(t, ts, http.MethodPost, "/api/v1/trade/orders", orderPayload, buyerCookies, map[string]string{"Idempotency-Key": idemKey})
	assertStatus(t, resReplay, http.StatusOK)
	if resReplay.Header.Get("Idempotency-Replayed") != "true" {
		t.Fatal("expected Idempotency-Replayed header")
	}

	// 9. Escrow prepay & payment callback
	res = doReq(t, ts, http.MethodPost, "/api/v1/payments/callback/alipay", map[string]any{"payOrderNo": payOrder.PayOrderNo}, nil, nil)
	assertStatus(t, res, http.StatusOK)

	// 10. Tenant isolation check: Merchant 2 cannot ship Merchant 1's sub-order
	sub1No := payOrder.SubOrders[0].SubOrderNo
	sub2No := payOrder.SubOrders[1].SubOrderNo
	res = doReq(t, ts, http.MethodPost, "/api/v1/merchant/orders/"+sub1No+"/ship", map[string]any{
		"carrier": "顺丰速运", "trackingNo": "SF0001",
	}, m2Cookies, nil)
	if res.StatusCode != http.StatusForbidden && res.StatusCode != http.StatusUnprocessableEntity {
		t.Fatalf("expected cross-tenant rejection, got %d", res.StatusCode)
	}

	// Merchant 1 ships sub1, Merchant 2 ships sub2
	res = doReq(t, ts, http.MethodPost, "/api/v1/merchant/orders/"+sub1No+"/ship", map[string]any{
		"carrier": "顺丰速运", "trackingNo": "SF10001",
	}, m1Cookies, nil)
	assertStatus(t, res, http.StatusOK)

	res = doReq(t, ts, http.MethodPost, "/api/v1/merchant/orders/"+sub2No+"/ship", map[string]any{
		"carrier": "京东物流", "trackingNo": "JD20002",
	}, m2Cookies, nil)
	assertStatus(t, res, http.StatusOK)

	// 11. Buyer confirms receipt on sub1 -> triggers settlement -> Merchant 1 withdraws
	res = doReq(t, ts, http.MethodPost, "/api/v1/me/orders/"+sub1No+"/confirm-receipt", map[string]any{}, buyerCookies, nil)
	assertStatus(t, res, http.StatusOK)

	res = doReq(t, ts, http.MethodGet, "/api/v1/merchant/finance", nil, m1Cookies, nil)
	assertStatus(t, res, http.StatusOK)
	var fin struct {
		Accounts []domain.LedgerAccount `json:"accounts"`
		Bills    []domain.SettlementBill `json:"bills"`
	}
	decodeBody(t, res, &fin)
	if len(fin.Bills) != 1 {
		t.Fatalf("expected 1 settlement bill, got %d", len(fin.Bills))
	}

	res = doReq(t, ts, http.MethodPost, "/api/v1/merchant/withdrawals", map[string]any{
		"amountCent": 10000,
		"bankMasked": "招行 ****8888",
	}, m1Cookies, nil)
	assertStatus(t, res, http.StatusCreated)

	// 12. Buyer opens refund on sub2 -> Merchant 2 rejects -> opens dispute -> Platform arbitrates BUYER win
	res = doReq(t, ts, http.MethodGet, "/api/v1/me/orders", nil, buyerCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var buyerOrders struct {
		Items []domain.SubOrder `json:"items"`
	}
	decodeBody(t, res, &buyerOrders)
	var sub2ItemID int64
	for _, so := range buyerOrders.Items {
		if so.SubOrderNo == sub2No && len(so.Items) > 0 {
			sub2ItemID = so.Items[0].ID
		}
	}
	res = doReq(t, ts, http.MethodPost, "/api/v1/me/orders/"+sub2No+"/refunds", map[string]any{
		"orderItemId": sub2ItemID, "refundQty": 1, "reason": "收到包装破损",
	}, buyerCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var ref domain.RefundOrder
	decodeBody(t, res, &ref)

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/merchant/refunds/%d/decide", ref.ID), map[string]any{
		"approve": false, "note": "发货时完好",
	}, m2Cookies, nil)
	assertStatus(t, res, http.StatusOK)
	var decResp struct {
		Dispute *domain.DisputeCase `json:"dispute"`
	}
	decodeBody(t, res, &decResp)
	if decResp.Dispute == nil {
		t.Fatal("expected dispute opened upon refund rejection")
	}

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/admin/disputes/%d/arbitrate", decResp.Dispute.ID), map[string]any{
		"winner": "BUYER", "punishLimitTraffic": true,
	}, adminCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var resolved domain.DisputeCase
	decodeBody(t, res, &resolved)
	if resolved.Status != "RESOLVED" || resolved.DeductDepositCent == 0 {
		t.Fatalf("expected deposit deduction on arbitration, got %+v", resolved)
	}
}

// --- Test Helpers ---

func doReq(t *testing.T, ts *httptest.Server, method, path string, body any, cookies []*http.Cookie, headers map[string]string) *http.Response {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatalf("encode req: %v", err)
		}
	}
	req, err := http.NewRequest(method, ts.URL+path, &buf)
	if err != nil {
		t.Fatalf("new req: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	for _, c := range cookies {
		req.AddCookie(c)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("%s %s failed: %v", method, path, err)
	}
	return resp
}

func assertStatus(t *testing.T, res *http.Response, want int) {
	t.Helper()
	if res.StatusCode != want {
		var buf bytes.Buffer
		_, _ = buf.ReadFrom(res.Body)
		t.Fatalf("expected status %d, got %d body=%s", want, res.StatusCode, buf.String())
	}
}

func decodeBody(t *testing.T, res *http.Response, dst any) {
	t.Helper()
	defer func() { _ = res.Body.Close() }()
	if err := json.NewDecoder(res.Body).Decode(dst); err != nil {
		t.Fatalf("decode body: %v", err)
	}
}

func registerUser(t *testing.T, ts *httptest.Server, login, password, display string) []*http.Cookie {
	t.Helper()
	res := doReq(t, ts, http.MethodPost, "/api/v1/auth/register", map[string]any{
		"loginName": login, "password": password, "displayName": display, "phone": "13800138000",
	}, nil, nil)
	assertStatus(t, res, http.StatusOK)
	return res.Cookies()
}

func loginUser(t *testing.T, ts *httptest.Server, login, password string) []*http.Cookie {
	t.Helper()
	res := doReq(t, ts, http.MethodPost, "/api/v1/auth/login", map[string]any{
		"loginName": login, "password": password,
	}, nil, nil)
	assertStatus(t, res, http.StatusOK)
	return res.Cookies()
}

func onboardShop(t *testing.T, ts *httptest.Server, userCookies, adminCookies []*http.Cookie, name, slug string, catID int64) domain.MerchantApplication {
	t.Helper()
	res := doReq(t, ts, http.MethodPost, "/api/v1/merchant/applications", map[string]any{
		"entityType": "ENTERPRISE", "shopType": "FLAGSHIP", "companyName": name + "有限公司",
		"creditCode": "91330100MA2K00001X", "phone": "13800138000",
		"proposedShopName": name, "proposedSlug": slug, "backCatId": catID,
	}, userCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var app domain.MerchantApplication
	decodeBody(t, res, &app)

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/merchant/applications/%d/deposit-pay", app.ID), map[string]any{}, userCookies, nil)
	assertStatus(t, res, http.StatusOK)

	res = doReq(t, ts, http.MethodGet, "/api/v1/admin/audit-tasks?biz_type=MERCHANT_ONBOARD&status=PENDING", nil, adminCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var tasks struct{ Items []domain.AuditTask }
	decodeBody(t, res, &tasks)
	var taskID int64
	for _, tk := range tasks.Items {
		if tk.BizID == app.ID {
			taskID = tk.ID
		}
	}
	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/admin/audit-tasks/%d/decide", taskID), map[string]any{
		"decision": "APPROVED", "reason": "核验通过",
	}, adminCookies, nil)
	assertStatus(t, res, http.StatusOK)

	res = doReq(t, ts, http.MethodGet, "/api/v1/merchant/applications/mine", nil, userCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var mine struct{ Items []domain.MerchantApplication }
	decodeBody(t, res, &mine)
	return mine.Items[0]
}

func publishApprovedProduct(t *testing.T, ts *httptest.Server, merchantCookies, adminCookies []*http.Cookie, catID int64, title, spec string, priceCent int64, stock int) int64 {
	t.Helper()
	res := doReq(t, ts, http.MethodPost, "/api/v1/merchant/spus", map[string]any{
		"backCatId": catID, "title": title, "subtitle": "测试商品", "freightTemplate": "全国包邮",
	}, merchantCookies, nil)
	assertStatus(t, res, http.StatusCreated)
	var spu domain.SPU
	decodeBody(t, res, &spu)

	res = doReq(t, ts, http.MethodPut, fmt.Sprintf("/api/v1/merchant/spus/%d/skus", spu.ID), map[string]any{
		"skus": []map[string]any{{"specLabel": spec, "priceCent": priceCent, "stock": stock, "skuCode": "SKU-1"}},
	}, merchantCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var skuResp struct{ Items []domain.SKU }
	decodeBody(t, res, &skuResp)

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/merchant/spus/%d/submit-audit", spu.ID), map[string]any{}, merchantCookies, nil)
	assertStatus(t, res, http.StatusOK)
	var task domain.AuditTask
	decodeBody(t, res, &task)

	res = doReq(t, ts, http.MethodPost, fmt.Sprintf("/api/v1/admin/audit-tasks/%d/decide", task.ID), map[string]any{
		"decision": "APPROVED", "reason": "合规上架",
	}, adminCookies, nil)
	assertStatus(t, res, http.StatusOK)

	return skuResp.Items[0].ID
}

// --- In-Memory Store Implementation for Hermetic Integration Testing ---

type memStore struct {
	mu           sync.Mutex
	seq          int64
	users        map[int64]domain.User
	sessions     map[string]int64
	addresses    map[int64]domain.Address
	frontCats    []domain.FrontCategory
	backCats     []domain.BackCategory
	rules        map[int64][]domain.CategoryRule
	attrs        map[int64][]domain.CategoryAttrDef
	apps         map[int64]domain.MerchantApplication
	shops        map[int64]domain.Shop
	shopAuths    map[int64][]domain.ShopCategoryAuth
	follows      map[string]bool
	spus         map[int64]domain.SPU
	skus         map[int64]domain.SKU
	reviews      map[int64][]domain.Review
	cart         map[int64]domain.CartItem
	coupons      map[int64]domain.CouponTemplate
	userCoupons  map[int64]domain.UserCoupon
	payOrders    map[string]domain.PayOrder
	subOrders    map[string]domain.SubOrder
	orderItems   map[int64]domain.OrderItem
	refunds      map[int64]domain.RefundOrder
	accounts     map[string]domain.LedgerAccount
	entries      []domain.LedgerEntry
	bills        []domain.SettlementBill
	withdrawals  []domain.Withdrawal
	auditTasks   map[int64]domain.AuditTask
	auditLogs    []domain.AuditLog
	disputes     map[int64]domain.DisputeCase
	punishments  []domain.ShopPunishment
	idem         map[string]struct{ hash, payNo string }
}

func newMemStore() *memStore {
	return &memStore{
		users:       make(map[int64]domain.User),
		sessions:    make(map[string]int64),
		addresses:   make(map[int64]domain.Address),
		rules:       make(map[int64][]domain.CategoryRule),
		attrs:       make(map[int64][]domain.CategoryAttrDef),
		apps:        make(map[int64]domain.MerchantApplication),
		shops:       make(map[int64]domain.Shop),
		shopAuths:   make(map[int64][]domain.ShopCategoryAuth),
		follows:     make(map[string]bool),
		spus:        make(map[int64]domain.SPU),
		skus:        make(map[int64]domain.SKU),
		reviews:     make(map[int64][]domain.Review),
		cart:        make(map[int64]domain.CartItem),
		coupons:     make(map[int64]domain.CouponTemplate),
		userCoupons: make(map[int64]domain.UserCoupon),
		payOrders:   make(map[string]domain.PayOrder),
		subOrders:   make(map[string]domain.SubOrder),
		orderItems:  make(map[int64]domain.OrderItem),
		refunds:     make(map[int64]domain.RefundOrder),
		accounts:    make(map[string]domain.LedgerAccount),
		auditTasks:  make(map[int64]domain.AuditTask),
		disputes:    make(map[int64]domain.DisputeCase),
		idem:        make(map[string]struct{ hash, payNo string }),
	}
}

func (m *memStore) nextID() int64 {
	m.seq++
	return m.seq
}

func (m *memStore) accKey(shopID int64, typ string) string {
	return fmt.Sprintf("%d:%s", shopID, typ)
}

func (m *memStore) EnsurePlatformBootstrap(_ context.Context, adminLogin, adminPassHash string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	id := m.nextID()
	m.users[id] = domain.User{ID: id, LoginName: adminLogin, PasswordHash: adminPassHash, Role: domain.RolePlatformAdmin, DisplayName: "平台管理员", IsEnabled: true}
	for _, typ := range []string{domain.AccountPlatformEscrow, domain.AccountPlatformComm, domain.AccountPlatformSub} {
		aid := m.nextID()
		m.accounts[m.accKey(0, typ)] = domain.LedgerAccount{ID: aid, ShopID: 0, AccountType: typ}
	}
	m.backCats = []domain.BackCategory{
		{ID: 1, Name: "数码音频 > 蓝牙耳机", IsLeaf: true},
		{ID: 4, Name: "家居家纺 > 照明与护脊", IsLeaf: true},
	}
	m.frontCats = []domain.FrontCategory{
		{ID: 1, Name: "数码影音", SortOrder: 1, BackCatIDs: []int64{1}},
		{ID: 2, Name: "居家睡眠", SortOrder: 2, BackCatIDs: []int64{4}},
	}
	m.rules[1] = []domain.CategoryRule{{ID: 1, BackCatID: 1, BackCatName: "数码音频 > 蓝牙耳机", CommissionRateBps: 500, DepositCent: 2000000, SettleDelayDays: 7, Version: 1, EffectiveAt: time.Now()}}
	m.rules[4] = []domain.CategoryRule{{ID: 2, BackCatID: 4, BackCatName: "家居家纺 > 照明与护脊", CommissionRateBps: 800, DepositCent: 1000000, SettleDelayDays: 7, Version: 1, EffectiveAt: time.Now()}}
	m.coupons[1] = domain.CouponTemplate{ID: 1, IssuerType: domain.IssuerPlatform, ShopID: 0, Title: "跨店满300减40", ThresholdCent: 30000, DiscountCent: 4000, BudgetTotal: 100}
	return nil
}

func (m *memStore) CreateUser(_ context.Context, login, passHash, role, displayName, phone string) (domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, u := range m.users {
		if u.LoginName == login {
			return domain.User{}, domain.ErrConflict
		}
	}
	id := m.nextID()
	u := domain.User{ID: id, LoginName: login, PasswordHash: passHash, Role: role, DisplayName: displayName, Phone: phone, IsEnabled: true, CreatedAt: time.Now()}
	m.users[id] = u
	return u, nil
}

func (m *memStore) UserByLogin(_ context.Context, login string) (domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, u := range m.users {
		if u.LoginName == login {
			return u, nil
		}
	}
	return domain.User{}, domain.ErrNotFound
}

func (m *memStore) InsertSession(_ context.Context, userID int64, tokenHash []byte, _ time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[string(tokenHash)] = userID
	return nil
}

func (m *memStore) UserBySessionToken(_ context.Context, tokenHash []byte) (domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	uid, ok := m.sessions[string(tokenHash)]
	if !ok {
		return domain.User{}, domain.ErrNotFound
	}
	return m.users[uid], nil
}

func (m *memStore) DeleteSession(_ context.Context, tokenHash []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, string(tokenHash))
	return nil
}

func (m *memStore) ListAddresses(_ context.Context, userID int64) ([]domain.Address, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.Address
	for _, a := range m.addresses {
		if a.UserID == userID {
			out = append(out, a)
		}
	}
	return out, nil
}

func (m *memStore) CreateAddress(_ context.Context, userID int64, recipient, phone, province, city, detail string, isDefault bool) (domain.Address, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	id := m.nextID()
	a := domain.Address{ID: id, UserID: userID, Recipient: recipient, Phone: phone, Province: province, City: city, Detail: detail, IsDefault: isDefault}
	m.addresses[id] = a
	return a, nil
}

func (m *memStore) DeleteAddress(_ context.Context, userID, addrID int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	a, ok := m.addresses[addrID]
	if !ok || a.UserID != userID {
		return domain.ErrNotFound
	}
	delete(m.addresses, addrID)
	return nil
}

func (m *memStore) ListFrontCategories(_ context.Context) ([]domain.FrontCategory, error) {
	return m.frontCats, nil
}

func (m *memStore) ListBackCategories(_ context.Context) ([]domain.BackCategory, error) {
	return m.backCats, nil
}

func (m *memStore) GetCategoryRule(_ context.Context, backCatID int64) (domain.CategoryRule, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := m.rules[backCatID]
	if len(list) == 0 {
		return domain.CategoryRule{}, domain.ErrNotFound
	}
	return list[len(list)-1], nil
}

func (m *memStore) ListCategoryRules(_ context.Context) ([]domain.CategoryRule, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.CategoryRule
	for _, list := range m.rules {
		out = append(out, list[len(list)-1])
	}
	return out, nil
}

func (m *memStore) UpdateCategoryRule(_ context.Context, backCatID int64, bps int, dep int64, delay int, eff time.Time) (domain.CategoryRule, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := m.rules[backCatID]
	if len(list) == 0 {
		return domain.CategoryRule{}, domain.ErrNotFound
	}
	prev := list[len(list)-1]
	next := domain.CategoryRule{
		ID: m.nextID(), BackCatID: backCatID, BackCatName: prev.BackCatName,
		CommissionRateBps: bps, DepositCent: dep, SettleDelayDays: delay, EffectiveAt: eff, Version: prev.Version + 1,
	}
	m.rules[backCatID] = append(list, next)
	return next, nil
}

func (m *memStore) ListCategoryAttrs(_ context.Context, backCatID int64) ([]domain.CategoryAttrDef, error) {
	return m.attrs[backCatID], nil
}

func (m *memStore) CreateMerchantApplication(_ context.Context, app domain.MerchantApplication) (domain.MerchantApplication, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := m.rules[app.BackCatID]
	if len(list) == 0 {
		return domain.MerchantApplication{}, domain.ErrNotFound
	}
	app.ID = m.nextID()
	app.DepositCent = list[len(list)-1].DepositCent
	app.Status = domain.AppStatusAuditing
	app.CreatedAt = time.Now()
	m.apps[app.ID] = app
	tid := m.nextID()
	m.auditTasks[tid] = domain.AuditTask{ID: tid, BizType: "MERCHANT_ONBOARD", BizID: app.ID, TargetTitle: app.ProposedShopName, Status: "PENDING", RiskScore: 15}
	return app, nil
}

func (m *memStore) ListMyApplications(_ context.Context, userID int64) ([]domain.MerchantApplication, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.MerchantApplication
	for _, a := range m.apps {
		if a.ApplicantUserID == userID {
			out = append(out, a)
		}
	}
	return out, nil
}

func (m *memStore) PayApplicationDeposit(_ context.Context, userID, appID int64) (domain.MerchantApplication, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	a, ok := m.apps[appID]
	if !ok || a.ApplicantUserID != userID {
		return domain.MerchantApplication{}, domain.ErrNotFound
	}
	a.DepositPaid = true
	m.apps[appID] = a
	return a, nil
}

func (m *memStore) GetShopByOwner(_ context.Context, userID int64) (domain.Shop, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, sh := range m.shops {
		if sh.OwnerUserID == userID {
			return sh, nil
		}
	}
	return domain.Shop{}, domain.ErrNotFound
}

func (m *memStore) GetShopByID(_ context.Context, shopID int64) (domain.Shop, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sh, ok := m.shops[shopID]
	if !ok {
		return domain.Shop{}, domain.ErrNotFound
	}
	return sh, nil
}

func (m *memStore) GetShopBySlug(_ context.Context, slug string) (domain.Shop, bool, int64, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, sh := range m.shops {
		if sh.Slug == slug {
			return sh, false, int64(sh.FollowerCount), nil
		}
	}
	return domain.Shop{}, false, 0, domain.ErrNotFound
}

func (m *memStore) ToggleShopFollow(_ context.Context, shopID, userID int64) (bool, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sh, ok := m.shops[shopID]
	if !ok {
		return false, 0, domain.ErrNotFound
	}
	k := fmt.Sprintf("%d:%d", shopID, userID)
	if m.follows[k] {
		delete(m.follows, k)
		sh.FollowerCount--
	} else {
		m.follows[k] = true
		sh.FollowerCount++
	}
	m.shops[shopID] = sh
	return m.follows[k], sh.FollowerCount, nil
}

func (m *memStore) ListAuthorizedCategories(_ context.Context, shopID int64) ([]domain.ShopCategoryAuth, error) {
	return m.shopAuths[shopID], nil
}

func (m *memStore) SearchPublicSPUs(_ context.Context, f data.SearchItemsFilter) ([]domain.SPU, int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SPU
	for _, sp := range m.spus {
		sh := m.shops[sp.ShopID]
		if sp.AuditStatus == domain.AuditApproved && sp.SaleStatus == domain.SaleOnSale && sh.Status == domain.ShopStatusActive {
			if f.Query == "" || strings.Contains(sp.Title, f.Query) || strings.Contains(sh.Name, f.Query) {
				sp.ShopName = sh.Name
				sp.ShopSlug = sh.Slug
				out = append(out, sp)
			}
		}
	}
	return out, len(out), nil
}

func (m *memStore) ListShopSPUs(_ context.Context, shopID int64, includeUnpublished bool) ([]domain.SPU, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SPU
	for _, sp := range m.spus {
		if sp.ShopID == shopID && (includeUnpublished || (sp.AuditStatus == domain.AuditApproved && sp.SaleStatus == domain.SaleOnSale)) {
			out = append(out, sp)
		}
	}
	return out, nil
}

func (m *memStore) GetSPUDetail(_ context.Context, spuID int64) (domain.SPU, domain.Shop, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sp, ok := m.spus[spuID]
	if !ok {
		return domain.SPU{}, domain.Shop{}, domain.ErrNotFound
	}
	for _, sk := range m.skus {
		if sk.SPUID == spuID {
			sp.SKUs = append(sp.SKUs, sk)
		}
	}
	return sp, m.shops[sp.ShopID], nil
}

func (m *memStore) CreateSPU(_ context.Context, spu domain.SPU) (domain.SPU, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	spu.ID = m.nextID()
	spu.AuditStatus = domain.AuditDraft
	spu.SaleStatus = domain.SaleOffShelf
	m.spus[spu.ID] = spu
	return spu, nil
}

func (m *memStore) UpsertSKUs(_ context.Context, shopID, spuID int64, skus []data.SKUInput) ([]domain.SKU, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sp, ok := m.spus[spuID]
	if !ok {
		return nil, domain.ErrNotFound
	}
	if sp.ShopID != shopID {
		return nil, domain.ErrForbidden
	}
	var out []domain.SKU
	var minP int64
	for i, in := range skus {
		if i == 0 || in.PriceCent < minP {
			minP = in.PriceCent
		}
		sk := domain.SKU{
			ID: m.nextID(), SPUID: spuID, ShopID: shopID, Spec: in.Spec, SpecLabel: in.SpecLabel,
			PriceCent: in.PriceCent, StockAvailable: in.Stock, SKUCode: in.SKUCode,
		}
		m.skus[sk.ID] = sk
		out = append(out, sk)
	}
	sp.MinPriceCent = minP
	m.spus[spuID] = sp
	return out, nil
}

func (m *memStore) SubmitSPUAudit(_ context.Context, shopID, spuID int64, autoApprove bool) (domain.AuditTask, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sp, ok := m.spus[spuID]
	if !ok {
		return domain.AuditTask{}, domain.ErrNotFound
	}
	if sp.ShopID != shopID {
		return domain.AuditTask{}, domain.ErrForbidden
	}
	t := domain.AuditTask{ID: m.nextID(), BizType: "ITEM_PUBLISH", BizID: spuID, TargetTitle: sp.Title, Status: "PENDING", RiskScore: 12}
	if autoApprove {
		t.Status = "AUTO_APPROVED"
		sp.AuditStatus = domain.AuditApproved
		sp.SaleStatus = domain.SaleOnSale
	} else {
		sp.AuditStatus = domain.AuditPending
	}
	m.spus[spuID] = sp
	m.auditTasks[t.ID] = t
	return t, nil
}

func (m *memStore) SetSPUSaleStatus(_ context.Context, shopID, spuID int64, saleStatus string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	sp, ok := m.spus[spuID]
	if !ok || sp.ShopID != shopID {
		return domain.ErrForbidden
	}
	sp.SaleStatus = saleStatus
	m.spus[spuID] = sp
	return nil
}

func (m *memStore) ListSPUReviews(_ context.Context, spuID int64) ([]domain.Review, error) {
	return m.reviews[spuID], nil
}

func (m *memStore) CreateReview(_ context.Context, buyerID, spuID int64, subOrderNo string, rating int, comment string) (domain.Review, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	r := domain.Review{ID: m.nextID(), SPUID: spuID, SubOrderNo: subOrderNo, BuyerID: buyerID, Rating: rating, Comment: comment}
	m.reviews[spuID] = append(m.reviews[spuID], r)
	return r, nil
}

func (m *memStore) ListCart(_ context.Context, buyerID int64) ([]domain.CartItem, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.CartItem
	for _, ci := range m.cart {
		if ci.BuyerID == buyerID {
			out = append(out, ci)
		}
	}
	return out, nil
}

func (m *memStore) AddCartItem(_ context.Context, buyerID, skuID int64, qty int) (domain.CartItem, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sk, ok := m.skus[skuID]
	if !ok {
		return domain.CartItem{}, domain.ErrNotFound
	}
	sp := m.spus[sk.SPUID]
	sh := m.shops[sp.ShopID]
	rList := m.rules[sp.BackCatID]
	bps := rList[len(rList)-1].CommissionRateBps

	id := m.nextID()
	ci := domain.CartItem{
		ID: id, BuyerID: buyerID, ShopID: sh.ID, ShopName: sh.Name, SPUID: sp.ID,
		Title: sp.Title, SKUID: sk.ID, SpecLabel: sk.SpecLabel, PriceCent: sk.PriceCent,
		Quantity: qty, Checked: true, Commission: bps,
	}
	m.cart[id] = ci
	return ci, nil
}

func (m *memStore) UpdateCartItem(_ context.Context, buyerID, itemID int64, qty *int, checked *bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	ci, ok := m.cart[itemID]
	if !ok || ci.BuyerID != buyerID {
		return domain.ErrNotFound
	}
	if qty != nil {
		ci.Quantity = *qty
	}
	if checked != nil {
		ci.Checked = *checked
	}
	m.cart[itemID] = ci
	return nil
}

func (m *memStore) DeleteCartItem(_ context.Context, buyerID, itemID int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.cart, itemID)
	return nil
}

func (m *memStore) ListPublicCoupons(_ context.Context, shopID int64) ([]domain.CouponTemplate, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.CouponTemplate
	for _, c := range m.coupons {
		if shopID == 0 || c.ShopID == shopID || c.IssuerType == domain.IssuerPlatform {
			out = append(out, c)
		}
	}
	return out, nil
}

func (m *memStore) ClaimCoupon(_ context.Context, buyerID, tplID int64) (domain.UserCoupon, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	tpl, ok := m.coupons[tplID]
	if !ok {
		return domain.UserCoupon{}, domain.ErrNotFound
	}
	uc := domain.UserCoupon{
		ID: m.nextID(), BuyerID: buyerID, TemplateID: tpl.ID, IssuerType: tpl.IssuerType,
		ShopID: tpl.ShopID, Title: tpl.Title, ThresholdCent: tpl.ThresholdCent, DiscountCent: tpl.DiscountCent, Status: "UNUSED",
	}
	m.userCoupons[uc.ID] = uc
	return uc, nil
}

func (m *memStore) ListBuyerCoupons(_ context.Context, buyerID int64) ([]domain.UserCoupon, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.UserCoupon
	for _, uc := range m.userCoupons {
		if uc.BuyerID == buyerID {
			out = append(out, uc)
		}
	}
	return out, nil
}

func (m *memStore) resolveCouponsLocked(buyerID int64, shopCouponIDs []int64, platformCouponID *int64) (map[int64]domain.CouponTemplate, *domain.CouponTemplate, error) {
	shopMap := make(map[int64]domain.CouponTemplate)
	for _, ucID := range shopCouponIDs {
		uc, ok := m.userCoupons[ucID]
		if !ok || uc.BuyerID != buyerID || uc.Status != "UNUSED" || uc.IssuerType != domain.IssuerShop {
			return nil, nil, domain.ErrCouponIneligible
		}
		shopMap[uc.ShopID] = domain.CouponTemplate{ID: uc.TemplateID, IssuerType: uc.IssuerType, ShopID: uc.ShopID, ThresholdCent: uc.ThresholdCent, DiscountCent: uc.DiscountCent}
	}
	var plat *domain.CouponTemplate
	if platformCouponID != nil && *platformCouponID > 0 {
		uc, ok := m.userCoupons[*platformCouponID]
		if !ok || uc.BuyerID != buyerID || uc.Status != "UNUSED" || uc.IssuerType != domain.IssuerPlatform {
			return nil, nil, domain.ErrCouponIneligible
		}
		plat = &domain.CouponTemplate{ID: uc.TemplateID, IssuerType: uc.IssuerType, ThresholdCent: uc.ThresholdCent, DiscountCent: uc.DiscountCent}
	}
	return shopMap, plat, nil
}

func (m *memStore) PreviewCheckout(_ context.Context, buyerID int64, shopCouponIDs []int64, platformCouponID *int64) (domain.CheckoutPreview, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var lines []domain.CheckoutLineInput
	for _, ci := range m.cart {
		if ci.BuyerID == buyerID && ci.Checked {
			lines = append(lines, domain.CheckoutLineInput{
				SPUID: ci.SPUID, SKUID: ci.SKUID, ShopID: ci.ShopID, ShopName: ci.ShopName,
				Title: ci.Title, SpecLabel: ci.SpecLabel, UnitPriceCent: ci.PriceCent, Quantity: ci.Quantity, CommissionRateBps: ci.Commission,
			})
		}
	}
	sc, pc, err := m.resolveCouponsLocked(buyerID, shopCouponIDs, platformCouponID)
	if err != nil {
		return domain.CheckoutPreview{}, err
	}
	return domain.CalculateCheckout(lines, sc, pc)
}

func (m *memStore) CreateOrder(_ context.Context, in data.CreateOrderInput) (domain.PayOrder, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if in.IdempotencyKey != "" {
		k := fmt.Sprintf("%d:%s", in.BuyerID, in.IdempotencyKey)
		if rec, ok := m.idem[k]; ok {
			if rec.hash != in.RequestHash {
				return domain.PayOrder{}, false, domain.ErrIdempotencyConflict
			}
			return m.payOrders[rec.payNo], true, nil
		}
	}

	var lines []domain.CheckoutLineInput
	var cartIDs []int64
	for id, ci := range m.cart {
		if ci.BuyerID == in.BuyerID && ci.Checked {
			sk := m.skus[ci.SKUID]
			if sk.StockAvailable < ci.Quantity {
				return domain.PayOrder{}, false, domain.ErrInsufficientStock
			}
			lines = append(lines, domain.CheckoutLineInput{
				SPUID: ci.SPUID, SKUID: ci.SKUID, ShopID: ci.ShopID, ShopName: ci.ShopName,
				Title: ci.Title, SpecLabel: ci.SpecLabel, UnitPriceCent: ci.PriceCent, Quantity: ci.Quantity, CommissionRateBps: ci.Commission,
			})
			cartIDs = append(cartIDs, id)
		}
	}
	sc, pc, err := m.resolveCouponsLocked(in.BuyerID, in.ShopCouponIDs, in.PlatformCouponID)
	if err != nil {
		return domain.PayOrder{}, false, err
	}
	prev, err := domain.CalculateCheckout(lines, sc, pc)
	if err != nil {
		return domain.PayOrder{}, false, err
	}

	poNo := fmt.Sprintf("PO%d", m.nextID())
	po := domain.PayOrder{PayOrderNo: poNo, BuyerID: in.BuyerID, TotalPayCent: prev.TotalPayCent, PayStatus: domain.PayStatusUnpaid}
	for idx, soPrev := range prev.SubOrders {
		subNo := fmt.Sprintf("SO%d-%d", m.nextID(), idx+1)
		so := domain.SubOrder{
			SubOrderNo: subNo, PayOrderNo: poNo, BuyerID: in.BuyerID, ShopID: soPrev.ShopID, ShopName: soPrev.ShopName,
			Status: domain.SubOrderWaitPay, OriginCent: soPrev.OriginCent, ShopDiscountCent: soPrev.ShopDiscountCent,
			PlatformSubsidyCent: soPrev.PlatformSubsidyCent, PayCent: soPrev.PayCent, CommissionRateBps: soPrev.CommissionRateBps,
		}
		for _, it := range soPrev.Items {
			oiID := m.nextID()
			oi := domain.OrderItem{
				ID: oiID, SubOrderNo: subNo, SPUID: it.SPUID, SKUID: it.SKUID, Title: it.Title, SpecLabel: it.SpecLabel,
				Quantity: it.Quantity, UnitPriceCent: it.UnitPriceCent, OriginCent: it.OriginCent,
				ShopDiscountCent: it.ShopDiscountCent, PlatformDiscountCent: it.PlatformDiscountCent, PayCent: it.PayCent,
			}
			m.orderItems[oiID] = oi
			so.Items = append(so.Items, oi)
		}
		m.subOrders[subNo] = so
		po.SubOrders = append(po.SubOrders, so)
	}
	for _, id := range cartIDs {
		delete(m.cart, id)
	}
	m.payOrders[poNo] = po
	if in.IdempotencyKey != "" {
		m.idem[fmt.Sprintf("%d:%s", in.BuyerID, in.IdempotencyKey)] = struct{ hash, payNo string }{in.RequestHash, poNo}
	}
	return po, false, nil
}

func (m *memStore) PrepayPayOrder(_ context.Context, buyerID int64, payOrderNo, channel string) (domain.PayOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.payOrders[payOrderNo]
	if !ok || po.BuyerID != buyerID {
		return domain.PayOrder{}, domain.ErrNotFound
	}
	po.PaymentChannel = channel
	return po, nil
}

func (m *memStore) HandlePaymentCallback(_ context.Context, payOrderNo, channel string) (domain.PayOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	po, ok := m.payOrders[payOrderNo]
	if !ok {
		return domain.PayOrder{}, domain.ErrNotFound
	}
	po.PayStatus = domain.PayStatusPaid
	po.PaymentChannel = channel
	for i := range po.SubOrders {
		so := m.subOrders[po.SubOrders[i].SubOrderNo]
		so.Status = domain.SubOrderWaitShip
		m.subOrders[so.SubOrderNo] = so
		po.SubOrders[i] = so

		pend := m.accounts[m.accKey(so.ShopID, domain.AccountPendingSettle)]
		pend.BalanceCent += so.PayCent + so.PlatformSubsidyCent
		m.accounts[m.accKey(so.ShopID, domain.AccountPendingSettle)] = pend
	}
	esc := m.accounts[m.accKey(0, domain.AccountPlatformEscrow)]
	esc.BalanceCent += po.TotalPayCent
	m.accounts[m.accKey(0, domain.AccountPlatformEscrow)] = esc
	m.payOrders[payOrderNo] = po
	return po, nil
}

func (m *memStore) ListBuyerOrders(_ context.Context, buyerID int64) ([]domain.SubOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SubOrder
	for _, so := range m.subOrders {
		if so.BuyerID == buyerID {
			out = append(out, so)
		}
	}
	return out, nil
}

func (m *memStore) ListMerchantOrders(_ context.Context, shopID int64, _ string) ([]domain.SubOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.SubOrder
	for _, so := range m.subOrders {
		if so.ShopID == shopID {
			out = append(out, so)
		}
	}
	return out, nil
}

func (m *memStore) ShipSubOrder(_ context.Context, shopID int64, subOrderNo, carrier, trackingNo string) (domain.SubOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	so, ok := m.subOrders[subOrderNo]
	if !ok {
		return domain.SubOrder{}, domain.ErrNotFound
	}
	if so.ShopID != shopID {
		return domain.SubOrder{}, domain.ErrForbidden
	}
	so.Status = domain.SubOrderShipped
	so.Carrier = carrier
	so.TrackingNo = trackingNo
	m.subOrders[subOrderNo] = so
	return so, nil
}

func (m *memStore) ConfirmReceipt(_ context.Context, buyerID int64, subOrderNo string) (domain.SubOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	so, ok := m.subOrders[subOrderNo]
	if !ok {
		return domain.SubOrder{}, domain.ErrNotFound
	}
	if so.BuyerID != buyerID {
		return domain.SubOrder{}, domain.ErrForbidden
	}
	so.Status = domain.SubOrderCompleted
	m.subOrders[subOrderNo] = so

	gross := so.PayCent + so.PlatformSubsidyCent
	comm := (gross*int64(so.CommissionRateBps) + 5000) / 10000
	net := gross - comm
	m.bills = append(m.bills, domain.SettlementBill{
		ID: m.nextID(), SubOrderNo: so.SubOrderNo, ShopID: so.ShopID,
		BuyerPayCent: so.PayCent, PlatformSubsidyCent: so.PlatformSubsidyCent,
		CommissionCent: comm, NetToShopCent: net, Status: "SETTLED",
	})
	avail := m.accounts[m.accKey(so.ShopID, domain.AccountAvailable)]
	avail.BalanceCent += net
	m.accounts[m.accKey(so.ShopID, domain.AccountAvailable)] = avail
	return so, nil
}

func (m *memStore) CreateRefund(_ context.Context, buyerID int64, subOrderNo string, orderItemID int64, refundQty int, reason string) (domain.RefundOrder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	so := m.subOrders[subOrderNo]
	it := m.orderItems[orderItemID]
	payCent, _, err := domain.CalculateRefundShare(it, refundQty)
	if err != nil {
		return domain.RefundOrder{}, err
	}
	ro := domain.RefundOrder{
		ID: m.nextID(), SubOrderNo: subOrderNo, OrderItemID: orderItemID,
		BuyerID: buyerID, ShopID: so.ShopID, RefundQty: refundQty, RefundCent: payCent, Reason: reason, Status: "PENDING",
	}
	m.refunds[ro.ID] = ro
	return ro, nil
}

func (m *memStore) DecideRefund(_ context.Context, shopID, refundID int64, approve bool, note string) (domain.RefundOrder, *domain.DisputeCase, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	ro := m.refunds[refundID]
	if ro.ShopID != shopID {
		return domain.RefundOrder{}, nil, domain.ErrForbidden
	}
	if approve {
		ro.Status = "APPROVED"
		m.refunds[refundID] = ro
		return ro, nil, nil
	}
	ro.Status = "REJECTED"
	m.refunds[refundID] = ro
	d := domain.DisputeCase{
		ID: m.nextID(), SubOrderNo: ro.SubOrderNo, RefundOrderID: ro.ID, ShopID: ro.ShopID,
		ShopName: m.shops[ro.ShopID].Name, AmountCent: ro.RefundCent, BuyerClaim: ro.Reason, MerchantResp: note, Status: "OPEN",
	}
	m.disputes[d.ID] = d
	return ro, &d, nil
}

func (m *memStore) GetMerchantFinance(_ context.Context, shopID int64) ([]domain.LedgerAccount, []domain.LedgerEntry, []domain.SettlementBill, []domain.Withdrawal, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	accs := []domain.LedgerAccount{
		m.accounts[m.accKey(shopID, domain.AccountDeposit)],
		m.accounts[m.accKey(shopID, domain.AccountPendingSettle)],
		m.accounts[m.accKey(shopID, domain.AccountAvailable)],
	}
	var bills []domain.SettlementBill
	for _, b := range m.bills {
		if b.ShopID == shopID {
			bills = append(bills, b)
		}
	}
	return accs, m.entries, bills, m.withdrawals, nil
}

func (m *memStore) RequestWithdrawal(_ context.Context, shopID int64, amountCent int64, bankMasked string) (domain.Withdrawal, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	avail := m.accounts[m.accKey(shopID, domain.AccountAvailable)]
	if avail.BalanceCent < amountCent {
		return domain.Withdrawal{}, domain.ErrInsufficientBalance
	}
	avail.BalanceCent -= amountCent
	m.accounts[m.accKey(shopID, domain.AccountAvailable)] = avail
	wd := domain.Withdrawal{ID: m.nextID(), WithdrawNo: fmt.Sprintf("WD%d", m.nextID()), ShopID: shopID, AmountCent: amountCent, BankMasked: bankMasked, Status: "PROCESSING"}
	m.withdrawals = append(m.withdrawals, wd)
	return wd, nil
}

func (m *memStore) ListAuditTasks(_ context.Context, bizType, status string) ([]domain.AuditTask, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.AuditTask
	for _, t := range m.auditTasks {
		if (bizType == "" || t.BizType == bizType) && (status == "" || t.Status == status) {
			out = append(out, t)
		}
	}
	return out, nil
}

func (m *memStore) DecideAuditTask(_ context.Context, operatorID, taskID int64, decision, reason string) (domain.AuditTask, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.auditTasks[taskID]
	if !ok {
		return domain.AuditTask{}, domain.ErrNotFound
	}
	t.Status = decision
	m.auditTasks[taskID] = t
	m.auditLogs = append(m.auditLogs, domain.AuditLog{ID: m.nextID(), TaskID: taskID, OperatorID: operatorID, Decision: decision, Reason: reason})

	if t.BizType == "MERCHANT_ONBOARD" && decision == domain.AuditApproved {
		app := m.apps[t.BizID]
		shopID := m.nextID()
		sh := domain.Shop{ID: shopID, OwnerUserID: app.ApplicantUserID, Name: app.ProposedShopName, Slug: app.ProposedSlug, ShopType: app.ShopType, DepositCent: app.DepositCent, Status: domain.ShopStatusActive}
		m.shops[shopID] = sh
		m.shopAuths[shopID] = []domain.ShopCategoryAuth{{ShopID: shopID, BackCatID: app.BackCatID, AuditStatus: "APPROVED"}}

		u := m.users[app.ApplicantUserID]
		u.Role = domain.RoleMerchant
		u.ShopID = &shopID
		m.users[u.ID] = u

		m.accounts[m.accKey(shopID, domain.AccountDeposit)] = domain.LedgerAccount{ID: m.nextID(), ShopID: shopID, AccountType: domain.AccountDeposit, BalanceCent: app.DepositCent, FrozenCent: app.DepositCent}
		m.accounts[m.accKey(shopID, domain.AccountPendingSettle)] = domain.LedgerAccount{ID: m.nextID(), ShopID: shopID, AccountType: domain.AccountPendingSettle}
		m.accounts[m.accKey(shopID, domain.AccountAvailable)] = domain.LedgerAccount{ID: m.nextID(), ShopID: shopID, AccountType: domain.AccountAvailable}

		cid := m.nextID()
		m.coupons[cid] = domain.CouponTemplate{ID: cid, IssuerType: domain.IssuerShop, ShopID: shopID, Title: sh.Name + "满200减20", ThresholdCent: 20000, DiscountCent: 2000, BudgetTotal: 100}
		app.Status = domain.AppStatusApproved
		app.ShopID = &shopID
		m.apps[app.ID] = app
	} else if t.BizType == "ITEM_PUBLISH" && decision == domain.AuditApproved {
		sp := m.spus[t.BizID]
		sp.AuditStatus = domain.AuditApproved
		sp.SaleStatus = domain.SaleOnSale
		m.spus[sp.ID] = sp
	}
	return t, nil
}

func (m *memStore) ListAuditLogs(_ context.Context) ([]domain.AuditLog, error) {
	return m.auditLogs, nil
}

func (m *memStore) GetFinanceDashboard(_ context.Context) (domain.FinanceDashboard, error) {
	return domain.FinanceDashboard{ReconcileStatus: "BALANCED"}, nil
}

func (m *memStore) ReconcileSettlements(_ context.Context) (domain.FinanceDashboard, error) {
	return domain.FinanceDashboard{ReconcileStatus: "BALANCED"}, nil
}

func (m *memStore) ListDisputes(_ context.Context) ([]domain.DisputeCase, error) {
	var out []domain.DisputeCase
	for _, d := range m.disputes {
		out = append(out, d)
	}
	return out, nil
}

func (m *memStore) ArbitrateDispute(_ context.Context, disputeID int64, winner string, punishLimitTraffic bool) (domain.DisputeCase, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	d, ok := m.disputes[disputeID]
	if !ok {
		return domain.DisputeCase{}, domain.ErrNotFound
	}
	if winner == "BUYER" {
		dep := m.accounts[m.accKey(d.ShopID, domain.AccountDeposit)]
		ded := d.AmountCent
		if ded > dep.BalanceCent {
			ded = dep.BalanceCent
		}
		dep.BalanceCent -= ded
		m.accounts[m.accKey(d.ShopID, domain.AccountDeposit)] = dep
		d.DeductDepositCent = ded
		if punishLimitTraffic {
			sh := m.shops[d.ShopID]
			sh.Status = domain.ShopStatusRestricted
			m.shops[d.ShopID] = sh
		}
	}
	d.Winner = winner
	d.Status = "RESOLVED"
	m.disputes[disputeID] = d
	return d, nil
}

func (m *memStore) PunishShop(_ context.Context, shopID int64, action, reason string) (domain.ShopPunishment, error) {
	p := domain.ShopPunishment{ID: m.nextID(), ShopID: shopID, Action: action, Reason: reason}
	m.punishments = append(m.punishments, p)
	return p, nil
}
