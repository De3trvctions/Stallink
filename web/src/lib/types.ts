export type UserRole = "customer" | "sales" | "shop_admin" | "platform_admin";

export interface User {
  id: string;
  loginName: string;
  role: UserRole;
  shopId: string | null;
  shopSlug: string | null;
  displayName: string;
  contact: string;
}

export interface PriceTier {
  quantity: number;
  totalPriceMinor: number;
}

export interface GoodImage {
  id: string;
  url: string;
  sortOrder: number;
}

export interface PublicGood {
  listingId: string;
  goodId: string;
  eventId: string;
  eventName: string;
  name: string;
  description?: string;
  priceLabel: string;
  currency: string;
  unitPriceMinor: number;
  priceTiers: PriceTier[];
  remaining: number;
  soldOut: boolean;
  imageURL: string | null;
  images: GoodImage[];
  shopSlug?: string;
  shopName?: string;
}

export interface BundleComponent {
  goodId?: string;
  listingId?: string;
  name: string;
  quantity: number;
  unitPriceMinor: number;
  reviewStatus?: string;
  isListed?: boolean;
  remaining?: number;
  images?: GoodImage[];
}

export interface BundleOffer {
  bundleListingId: string;
  bundleId?: string;
  shopSlug?: string;
  eventId: string;
  eventName: string;
  name: string;
  description: string;
  currency: string;
  unitPriceMinor: number;
  priceLabel: string;
  priceTiers: PriceTier[];
  remaining: number;
  imageURL: string | null;
  images: GoodImage[];
  components: BundleComponent[];
}

export interface BoothEvent {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  city: string;
  venue: string;
  boothNumber: string;
  displayBoothNumber?: string;
  currency: string;
  status: "scheduled" | "live" | "ended" | string;
}

export interface Booth {
  id: string;
  name: string;
  notice: string;
  slug: string;
  events: {
    scheduled: BoothEvent[];
    live: BoothEvent[];
    ended: BoothEvent[];
  };
  featuredEventId?: string;
  goods: PublicGood[];
  bundles: BundleOffer[];
}

export interface StaffEvent {
  id: string;
  name: string;
  startsOn?: string;
  endsOn?: string;
  city?: string;
  venue?: string;
  boothNumber: string;
  currency: string;
  status: string;
}

export interface GoodListing {
  listingId: string;
  eventId: string;
  eventName: string;
  currency: string;
  unitPriceMinor: number;
  priceTiers: PriceTier[];
  soldQty: number;
  reservedQty: number;
  remaining: number;
  isListed: boolean;
}

export interface ShopGood {
  id: string;
  name: string;
  description: string;
  reviewStatus: string;
  reviewNote: string;
  revision: number;
  totalStock: number;
  soldQty: number;
  reservedQty: number;
  availableQty: number;
  listings: GoodListing[];
  images: GoodImage[];
  imageURL: string | null;
}

export interface StaffListing {
  listingId: string;
  goodId: string;
  name: string;
  description: string;
  currency: string;
  unitPriceMinor: number;
  priceLabel: string;
  priceTiers: PriceTier[];
  remaining: number;
  isListed: boolean;
  reviewStatus: string;
  reviewNote: string;
  imageURL: string | null;
}

export interface StaffBundle {
  bundleListingId: string;
  bundleId: string;
  eventId?: string;
  name: string;
  description: string;
  currency: string;
  unitPriceMinor: number;
  priceLabel: string;
  priceTiers: PriceTier[];
  remaining: number;
  isListed: boolean;
  reviewStatus: string;
  reviewNote: string;
  revision?: number;
  imageURL: string | null;
  components: BundleComponent[];
}

export interface PayCode {
  id: string;
  name: string;
  kind: "qr" | "cash";
  isDefault: boolean;
  isEnabled: boolean;
  currency: string | null;
  imageURL: string;
}

export interface QuoteGroup {
  kind: string;
  name: string;
  applications: number;
  totalMinor: number;
  lines: { name: string; quantity: number }[];
}

export interface OrderQuote {
  id: string;
  eventId: string;
  cartVersion: number;
  catalogRevision: number;
  expiresAt: string;
  totalMinor: number;
  baseMinor: number;
  savingsMinor: number;
  itemCount: number;
  groups: QuoteGroup[];
}

export interface StaffOrderLine {
  goodName: string;
  qty: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface StaffOrder {
  id: string;
  number: string;
  status: string;
  boothName: string;
  currency: string;
  priceLabel: string;
  totalMinor: number;
  payCodeName: string | null;
  stateVersion: number;
  createdAt: string;
  reservationExpiresAt: string | null;
  refundedAt: string | null;
  openedByLogin: string | null;
  openedByRole: string | null;
  paidByLogin: string | null;
  paidByRole: string | null;
  eventId: string;
  eventName: string;
  lines: StaffOrderLine[];
}

export interface ShopSettings {
  id: string;
  name: string;
  notice: string;
  slug: string;
  isEnabled: boolean;
  contact: string;
  boothNumber: string;
  defaultCurrency: string | null;
  updatedAt?: string;
  onSaleCount?: number;
  featuredEvent?: {
    id: string;
    name: string;
    boothNumber?: string;
    currency?: string;
    status?: string;
  } | null;
}

export interface SalesAccount {
  id: string;
  loginName: string;
  enabled: boolean;
}

export interface AuditEntry {
  action: string;
  actorLogin: string;
  subjectType: string;
  subjectId: string;
  subjectLabel?: string;
  createdAt: string;
}

export interface ReportCurrencyRow {
  currency: string;
  orders: number;
  paidOrders: number;
  revenueMinor: number;
  discountMinor: number;
  refundMinor: number;
  cashOverShortMinor: number;
}

export interface ReportEventRow {
  eventId: string;
  name: string;
  currency: string;
  orders: number;
  revenueMinor: number;
  discountMinor: number;
}

export interface ReportGoodRow {
  currency: string;
  name: string;
  quantity: number;
  revenueMinor: number;
}

export interface ReportPayCodeRow {
  currency: string;
  name: string;
  orders: number;
  revenueMinor: number;
}

export interface DailyReport {
  date: string;
  generatedAt: string;
  source: string;
  currency: string;
  orders: number;
  paidOrders: number;
  pendingOrders: number;
  closedOrders: number;
  refundOrders: number;
  itemsSold: number;
  revenueMinor: number;
  discountMinor: number;
  refundMinor: number;
  cashOverShortMinor: number;
  averageMinor: number;
  currencies: ReportCurrencyRow[];
  events: ReportEventRow[];
  topGoods: ReportGoodRow[];
  payCodes: ReportPayCodeRow[];
}

export interface PlatformShop {
  id: string;
  name: string;
  slug: string;
  notice?: string;
  isEnabled: boolean;
}

export interface PlatformGood {
  id: string;
  name: string;
  description: string;
  reviewStatus: string;
  reviewNote: string;
  revision: number;
  totalStock: number;
  images: GoodImage[];
  listings: {
    listingId: string;
    eventName: string;
    currency: string;
    priceLabel: string;
    priceTiers: PriceTier[];
    remaining: number;
    reservedQty: number;
    isListed: boolean;
  }[];
}

export interface PlatformBundle {
  bundleId: string;
  bundleListingId: string;
  name: string;
  description: string;
  reviewStatus: string;
  reviewNote: string;
  revision: number;
  priceLabel: string;
  currency: string;
  unitPriceMinor: number;
  remaining: number;
  isListed: boolean;
  eventName: string;
  priceTiers: PriceTier[];
  images: GoodImage[];
  components: BundleComponent[];
}

export interface PlatformShopGroup {
  shopId: string;
  shopName: string;
  shopSlug: string;
  goods: PlatformGood[];
  bundles: PlatformBundle[];
}

export type StorefrontTheme = "classic" | "exhibition" | "shop" | "riso";

export interface PlatformAppearance {
  theme: StorefrontTheme;
  updatedAt?: string | null;
  updatedBy?: { id?: string; loginName?: string; displayName?: string } | null;
}
