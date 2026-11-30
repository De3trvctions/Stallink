package domain

import (
	"encoding/json"
	"time"
)

// User roles.
const (
	RoleBuyer         = "buyer"
	RoleMerchant      = "merchant"
	RolePlatformAdmin = "platform_admin"
)

// Shop lifecycle statuses.
const (
	ShopStatusPending    = "PENDING"
	ShopStatusActive     = "ACTIVE"
	ShopStatusRestricted = "RESTRICTED"
	ShopStatusFrozen     = "FROZEN"
	ShopStatusClosed     = "CLOSED"
)

// Merchant application statuses.
const (
	AppStatusDraft    = "DRAFT"
	AppStatusAuditing = "AUDITING"
	AppStatusApproved = "APPROVED"
	AppStatusRejected = "REJECTED"
)

// Product audit and sale statuses.
const (
	AuditDraft    = "DRAFT"
	AuditPending  = "PENDING"
	AuditApproved = "APPROVED"
	AuditRejected = "REJECTED"

	SaleOffShelf = "OFF_SHELF"
	SaleOnSale   = "ON_SALE"
)

// SubOrder statuses.
const (
	SubOrderWaitPay   = "WAIT_PAY"
	SubOrderWaitShip  = "WAIT_SHIP"
	SubOrderShipped   = "SHIPPED"
	SubOrderCompleted = "COMPLETED"
	SubOrderCancelled = "CANCELLED"
)

// PayOrder statuses.
const (
	PayStatusUnpaid   = "UNPAID"
	PayStatusPaid     = "PAID"
	PayStatusClosed   = "CLOSED"
	PayStatusRefunded = "REFUNDED"
)

// Ledger account types.
const (
	AccountDeposit        = "DEPOSIT"
	AccountPendingSettle  = "PENDING_SETTLE"
	AccountAvailable      = "AVAILABLE"
	AccountPlatformEscrow = "PLATFORM_ESCROW"
	AccountPlatformComm   = "PLATFORM_COMMISSION"
	AccountPlatformSub    = "PLATFORM_SUBSIDY"
)

// Ledger entry directions.
const (
	DirDebit  = "DEBIT"
	DirCredit = "CREDIT"
)

// Coupon issuer types.
const (
	IssuerPlatform = "PLATFORM"
	IssuerShop     = "SHOP"
)

// User represents a platform account across buyer, merchant, and admin roles.
type User struct {
	ID           int64     `json:"id"`
	LoginName    string    `json:"loginName"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	ShopID       *int64    `json:"shopId,omitempty"`
	DisplayName  string    `json:"displayName"`
	Phone        string    `json:"phone"`
	IsEnabled    bool      `json:"isEnabled"`
	CreatedAt    time.Time `json:"createdAt"`
}

// Address represents a buyer shipping address.
type Address struct {
	ID        int64     `json:"id"`
	UserID    int64     `json:"userId"`
	Recipient string    `json:"recipient"`
	Phone     string    `json:"phone"`
	Province  string    `json:"province"`
	City      string    `json:"city"`
	Detail    string    `json:"detail"`
	IsDefault bool      `json:"isDefault"`
	CreatedAt time.Time `json:"createdAt"`
}

// FrontCategory is a consumer-facing navigation category mapped to backend leaf categories.
type FrontCategory struct {
	ID             int64   `json:"id"`
	ParentID       int64   `json:"parentId"`
	Name           string  `json:"name"`
	SortOrder      int     `json:"sortOrder"`
	BackCatIDs     []int64 `json:"backCatIds"`
}

// BackCategory is a standardized backend category node.
type BackCategory struct {
	ID       int64  `json:"id"`
	ParentID int64  `json:"parentId"`
	Name     string `json:"name"`
	IsLeaf   bool   `json:"isLeaf"`
}

// CertRequirement describes a required onboarding document for a category.
type CertRequirement struct {
	Code     string `json:"certCode"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
}

// CategoryRule holds versioned commission, deposit, and settlement policies for a leaf category.
type CategoryRule struct {
	ID                int64             `json:"id"`
	BackCatID         int64             `json:"backCatId"`
	BackCatName       string            `json:"backCatName"`
	CommissionRateBps int               `json:"commissionRateBps"`
	DepositCent       int64             `json:"depositCent"`
	SettleDelayDays   int               `json:"settleDelayDays"`
	RequiredCerts     []CertRequirement `json:"requiredCerts"`
	EffectiveAt       time.Time         `json:"effectiveAt"`
	Version           int               `json:"version"`
}

// CategoryAttrDef defines a standardized attribute template on a backend leaf category.
type CategoryAttrDef struct {
	ID         int64    `json:"id"`
	BackCatID  int64    `json:"backCatId"`
	AttrName   string   `json:"attrName"`
	AttrType   string   `json:"attrType"` // KEY, SALE, NORMAL
	IsRequired bool     `json:"isRequired"`
	Options    []string `json:"options"`
}

// MerchantApplication tracks a seller onboarding request prior to shop activation.
type MerchantApplication struct {
	ID               int64           `json:"id"`
	ApplicantUserID  int64           `json:"applicantUserId"`
	EntityType       string          `json:"entityType"` // PERSONAL, INDIVIDUAL, ENTERPRISE
	ShopType         string          `json:"shopType"`   // PERSONAL, INDIVIDUAL, FLAGSHIP
	CompanyName      string          `json:"companyName"`
	CreditCode       string          `json:"creditCode"`
	Phone            string          `json:"phone"`
	ProposedShopName string          `json:"proposedShopName"`
	ProposedSlug     string          `json:"proposedSlug"`
	BackCatID        int64           `json:"backCatId"`
	CertFiles        json.RawMessage `json:"certFiles"`
	DepositCent      int64           `json:"depositCent"`
	DepositPaid      bool            `json:"depositPaid"`
	Status           string          `json:"status"`
	RejectReason     string          `json:"rejectReason,omitempty"`
	ShopID           *int64          `json:"shopId,omitempty"`
	CreatedAt        time.Time       `json:"createdAt"`
	UpdatedAt        time.Time       `json:"updatedAt"`
}

// Shop represents an onboarded merchant tenant.
type Shop struct {
	ID            int64     `json:"id"`
	OwnerUserID   int64     `json:"ownerUserId"`
	Name          string    `json:"name"`
	Slug          string    `json:"slug"`
	ShopType      string    `json:"shopType"`
	Description   string    `json:"description"`
	Rating        float64   `json:"rating"`
	DepositCent   int64     `json:"depositCent"`
	Status        string    `json:"status"`
	FollowerCount int       `json:"followerCount"`
	CreatedAt     time.Time `json:"createdAt"`
}

// ShopCategoryAuth records a shop's approved backend leaf category.
type ShopCategoryAuth struct {
	ShopID            int64  `json:"shopId"`
	BackCatID         int64  `json:"backCatId"`
	BackCatName       string `json:"backCatName"`
	CommissionRateBps int    `json:"commissionRateBps"`
	AuditStatus       string `json:"auditStatus"`
}

// SPU represents a standardized product listing belonging to one shop.
type SPU struct {
	ID           int64           `json:"id"`
	ShopID       int64           `json:"shopId"`
	ShopName     string          `json:"shopName,omitempty"`
	ShopSlug     string          `json:"shopSlug,omitempty"`
	BackCatID    int64           `json:"backCatId"`
	Title        string          `json:"title"`
	Subtitle     string          `json:"subtitle"`
	Images       []string        `json:"images"`
	KeyAttrs     json.RawMessage `json:"keyAttrs"`
	FreightTpl   string          `json:"freightTemplate"`
	AuditStatus  string          `json:"auditStatus"`
	SaleStatus   string          `json:"saleStatus"`
	MinPriceCent int64           `json:"minPriceCent"`
	Sales30d     int             `json:"sales30d"`
	SKUs         []SKU           `json:"skus,omitempty"`
	CreatedAt    time.Time       `json:"createdAt"`
}

// SKU represents a sellable variant with independent price and dual stock counters.
type SKU struct {
	ID             int64           `json:"id"`
	SPUID          int64           `json:"spuId"`
	ShopID         int64           `json:"shopId"`
	Spec           json.RawMessage `json:"spec"`
	SpecLabel      string          `json:"specLabel"`
	PriceCent      int64           `json:"priceCent"`
	StockAvailable int             `json:"stockAvailable"`
	StockLocked    int             `json:"stockLocked"`
	SKUCode        string          `json:"skuCode"`
}

// Review represents a verified buyer product review.
type Review struct {
	ID          int64     `json:"id"`
	SPUID       int64     `json:"spuId"`
	SubOrderNo  string    `json:"subOrderNo"`
	BuyerID     int64     `json:"buyerId"`
	BuyerAlias  string    `json:"buyerAlias"`
	SpecLabel   string    `json:"specLabel"`
	Rating      int       `json:"rating"`
	Comment     string    `json:"comment"`
	MerchantRep string    `json:"merchantReply,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
}

// CartItem is one SKU entry in a buyer's cross-shop cart.
type CartItem struct {
	ID         int64  `json:"id"`
	BuyerID    int64  `json:"buyerId"`
	ShopID     int64  `json:"shopId"`
	ShopName   string `json:"shopName"`
	SPUID      int64  `json:"spuId"`
	Title      string `json:"title"`
	Image      string `json:"image"`
	SKUID      int64  `json:"skuId"`
	SpecLabel  string `json:"specLabel"`
	PriceCent  int64  `json:"priceCent"`
	Quantity   int    `json:"quantity"`
	Checked    bool   `json:"checked"`
	Commission int    `json:"commissionRateBps"`
}

// CouponTemplate defines a platform or shop coupon.
type CouponTemplate struct {
	ID            int64  `json:"id"`
	IssuerType    string `json:"issuerType"` // PLATFORM | SHOP
	ShopID        int64  `json:"shopId"`     // 0 for PLATFORM
	Title         string `json:"title"`
	ThresholdCent int64  `json:"thresholdCent"`
	DiscountCent  int64  `json:"discountCent"`
	BudgetTotal   int    `json:"budgetTotal"`
	BudgetUsed    int    `json:"budgetUsed"`
}

// UserCoupon is a claimed coupon instance owned by a buyer.
type UserCoupon struct {
	ID            int64  `json:"id"`
	BuyerID       int64  `json:"buyerId"`
	TemplateID    int64  `json:"templateId"`
	IssuerType    string `json:"issuerType"`
	ShopID        int64  `json:"shopId"`
	Title         string `json:"title"`
	ThresholdCent int64  `json:"thresholdCent"`
	DiscountCent  int64  `json:"discountCent"`
	Status        string `json:"status"` // UNUSED, LOCKED, USED
}

// PayOrder is the single parent checkout payment order across N shops.
type PayOrder struct {
	PayOrderNo     string     `json:"payOrderNo"`
	BuyerID        int64      `json:"buyerId"`
	TotalPayCent   int64      `json:"totalPayCent"`
	PayStatus      string     `json:"payStatus"`
	PaymentChannel string     `json:"paymentChannel,omitempty"`
	PaidAt         *time.Time `json:"paidAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
	SubOrders      []SubOrder `json:"subOrders,omitempty"`
}

// SubOrder is one merchant's fulfillment order split from a PayOrder.
type SubOrder struct {
	SubOrderNo          string      `json:"subOrderNo"`
	PayOrderNo          string      `json:"payOrderNo"`
	BuyerID             int64       `json:"buyerId"`
	ShopID              int64       `json:"shopId"`
	ShopName            string      `json:"shopName,omitempty"`
	RecipientSnapshot   string      `json:"recipientSnapshot"`
	Status              string      `json:"status"`
	OriginCent          int64       `json:"originCent"`
	ShopDiscountCent    int64       `json:"shopDiscountCent"`
	PlatformSubsidyCent int64       `json:"platformSubsidyCent"`
	PayCent             int64       `json:"payCent"`
	CommissionRateBps   int         `json:"commissionRateBps"`
	Carrier             string      `json:"carrier,omitempty"`
	TrackingNo          string      `json:"trackingNo,omitempty"`
	ShippedAt           *time.Time  `json:"shippedAt,omitempty"`
	CompletedAt         *time.Time  `json:"completedAt,omitempty"`
	CreatedAt           time.Time   `json:"createdAt"`
	Items               []OrderItem `json:"items,omitempty"`
}

// OrderItem holds frozen price and per-SKU discount allocation snapshots.
type OrderItem struct {
	ID                   int64  `json:"id"`
	SubOrderNo           string `json:"subOrderNo"`
	SPUID                int64  `json:"spuId"`
	SKUID                int64  `json:"skuId"`
	Title                string `json:"title"`
	SpecLabel            string `json:"specLabel"`
	Quantity             int    `json:"quantity"`
	UnitPriceCent        int64  `json:"unitPriceCent"`
	OriginCent           int64  `json:"originCent"`
	ShopDiscountCent     int64  `json:"shopDiscountCent"`
	PlatformDiscountCent int64  `json:"platformDiscountCent"`
	PayCent              int64  `json:"payCent"`
}

// RefundOrder tracks a partial or full refund request against a sub-order item.
type RefundOrder struct {
	ID          int64     `json:"id"`
	SubOrderNo  string    `json:"subOrderNo"`
	OrderItemID int64     `json:"orderItemId"`
	BuyerID     int64     `json:"buyerId"`
	ShopID      int64     `json:"shopId"`
	RefundQty   int       `json:"refundQty"`
	RefundCent  int64     `json:"refundCent"`
	Reason      string    `json:"reason"`
	Status      string    `json:"status"` // PENDING, APPROVED, REJECTED, ARBITRATED
	CreatedAt   time.Time `json:"createdAt"`
}

// LedgerAccount represents a virtual sub-account for a shop or platform pool.
type LedgerAccount struct {
	ID          int64  `json:"id"`
	ShopID      int64  `json:"shopId"` // 0 for platform-level accounts
	AccountType string `json:"accountType"`
	BalanceCent int64  `json:"balanceCent"`
	FrozenCent  int64  `json:"frozenCent"`
}

// LedgerEntry records one side of a double-entry financial transaction.
type LedgerEntry struct {
	EntryNo    string    `json:"entryNo"`
	AccountID  int64     `json:"accountId"`
	ShopID     int64     `json:"shopId"`
	Direction  string    `json:"direction"` // DEBIT | CREDIT
	AmountCent int64     `json:"amountCent"`
	BizType    string    `json:"bizType"`
	BizNo      string    `json:"bizNo"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"createdAt"`
}

// SettlementBill records the exact T+7 clearing calculation for one SubOrder.
type SettlementBill struct {
	ID                  int64     `json:"id"`
	SubOrderNo          string    `json:"subOrderNo"`
	ShopID              int64     `json:"shopId"`
	BuyerPayCent        int64     `json:"buyerPayCent"`
	PlatformSubsidyCent int64     `json:"platformSubsidyCent"`
	RefundCent          int64     `json:"refundCent"`
	CommissionCent      int64     `json:"commissionCent"`
	NetToShopCent       int64     `json:"netToShopCent"`
	Status              string    `json:"status"` // PENDING, SETTLED
	CreatedAt           time.Time `json:"createdAt"`
}

// Withdrawal represents a merchant payout request from AVAILABLE balance.
type Withdrawal struct {
	ID          int64     `json:"id"`
	WithdrawNo  string    `json:"withdrawNo"`
	ShopID      int64     `json:"shopId"`
	AmountCent  int64     `json:"amountCent"`
	BankMasked  string    `json:"bankMasked"`
	Status      string    `json:"status"` // PROCESSING, COMPLETED
	CreatedAt   time.Time `json:"createdAt"`
}

// AuditTask represents an item or merchant onboarding review task.
type AuditTask struct {
	ID          int64     `json:"id"`
	BizType     string    `json:"bizType"` // MERCHANT_ONBOARD, ITEM_PUBLISH
	BizID       int64     `json:"bizId"`
	TargetTitle string    `json:"targetTitle"`
	Detail      string    `json:"detail"`
	RiskScore   int       `json:"riskScore"`
	HitRules    []string  `json:"hitRules"`
	Status      string    `json:"status"` // PENDING, AUTO_APPROVED, APPROVED, REJECTED
	CreatedAt   time.Time `json:"createdAt"`
}

// AuditLog is an immutable audit record for governance decisions.
type AuditLog struct {
	ID         int64     `json:"id"`
	TaskID     int64     `json:"taskId"`
	OperatorID int64     `json:"operatorId"`
	Decision   string    `json:"decision"`
	Reason     string    `json:"reason"`
	CreatedAt  time.Time `json:"createdAt"`
}

// DisputeCase represents a platform arbitration case when buyer and shop disagree.
type DisputeCase struct {
	ID                int64     `json:"id"`
	SubOrderNo        string    `json:"subOrderNo"`
	RefundOrderID     int64     `json:"refundOrderId"`
	ShopID            int64     `json:"shopId"`
	ShopName          string    `json:"shopName"`
	AmountCent        int64     `json:"amountCent"`
	BuyerClaim        string    `json:"buyerClaim"`
	MerchantResp      string    `json:"merchantResponse"`
	Winner            string    `json:"winner,omitempty"` // BUYER, SHOP
	DeductDepositCent int64     `json:"deductDepositCent"`
	Status            string    `json:"status"` // OPEN, RESOLVED
	CreatedAt         time.Time `json:"createdAt"`
}

// ShopPunishment records a traffic limit, freeze, or closure action on a shop.
type ShopPunishment struct {
	ID        int64     `json:"id"`
	ShopID    int64     `json:"shopId"`
	Action    string    `json:"action"` // LIMIT_TRAFFIC, FREEZE, CLOSE
	Reason    string    `json:"reason"`
	CreatedAt time.Time `json:"createdAt"`
}

// FinanceDashboard aggregates platform-wide escrow and settlement totals.
type FinanceDashboard struct {
	EscrowPoolCent       int64  `json:"escrowPoolCent"`
	PendingSettleCent    int64  `json:"pendingSettleCent"`
	PlatformCommCent     int64  `json:"platformCommissionCent"`
	PlatformSubsidyCent  int64  `json:"platformSubsidyCent"`
	ReconcileStatus      string `json:"reconcileStatus"`
	LastReconciledDate   string `json:"lastReconciledDate"`
}
