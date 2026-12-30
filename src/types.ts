export type PrintFormat = '80mm' | '58mm' | 'a4';
export type DiscountType = 'percent' | 'flat';
export type RequestStatus = 'pending' | 'ordered' | 'arrived' | 'stocked';
export type SettlementType = 'paid' | 'credit' | 'partial';
export type UserRole = 'shopkeeper' | 'customer';

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  price: number;
  costPrice?: number; // Shopkeeper-only, stored separately in /productCosts
  stock: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  price: number;
  qty: number;
  maxStock: number;
  offerType?: DiscountType;
  offerValue?: number;
}

export interface BillLineItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  price: number;
  qty: number;
  offerType?: DiscountType;
  offerValue?: number;
  offerAmount?: number;
  total: number;
}

export type MembershipStatus = 'none' | 'pending' | 'active' | 'declined';
export type KycDocType = 'aadhaar' | 'pan';

export interface Customer {
  phone: string;
  name: string;
  customerEmail?: string;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  visitCount: number;
  membershipStatus?: MembershipStatus;
  membershipPaidAmount?: number;
  membershipActivatedAt?: string;
  membershipBonusGranted?: boolean;
  rewardPoints?: number;
  kycDocType?: KycDocType;
  kycMaskedId?: string;
  kycVerified?: boolean;
  phoneVerified?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Bill {
  id: string;
  billNumber: string;
  customerPhone?: string;
  customerName?: string;
  customerEmail?: string;
  items: BillLineItem[];
  subtotal: number;
  itemDiscountTotal?: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  pointsRedeemed?: number;
  pointsDiscount?: number;
  pointsEarned?: number;
  gstEnabled: boolean;
  gstPercent: number;
  gstAmount: number;
  grandTotal: number;
  amountPaid: number;
  creditAdded: number;
  settlementType: SettlementType;
  customerNote?: string;
  status: 'completed' | 'voided';
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  customerPhone: string;
  customerName: string;
  customerEmail?: string;
  type: 'bill_credit' | 'payment' | 'void_reversal';
  amount: number;
  balanceAfter: number;
  billNumber?: string;
  note?: string;
  createdAt: string;
}

export interface UnavailableRequest {
  id: string;
  productName: string;
  variantOrBrand: string;
  requestedQty: string;
  customerPhone?: string;
  customerName?: string;
  customerEmail?: string;
  customerNote: string;
  demandCount: number;
  status: RequestStatus;
  notifiedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShopSettings {
  shopName: string;
  tagline: string;
  address: string;
  phone: string;
  gstin: string;
  defaultGstPercent: number;
  printFormat: PrintFormat;
  receiptFooter: string;
  isOpen?: boolean;
  statusUpdatedAt?: string;
  membershipFee?: number;
  membershipBonusPoints?: number;
  pointsPer100Spent?: number;
  pointValue?: number;
  upiId?: string;
  paymentQrDataUrl?: string;
}

export interface ShopRecord {
  id: string;
  name: string;
  tagline: string;
  address: string;
  phone: string;
  gstin: string;
  defaultGstPercent: number;
  printFormat: PrintFormat;
  receiptFooter: string;
  isOpen?: boolean;
  statusUpdatedAt?: string;
  membershipFee?: number;
  membershipBonusPoints?: number;
  pointsPer100Spent?: number;
  pointValue?: number;
  upiId?: string;
  paymentQrDataUrl?: string;
  ownerUid: string;
  createdAt: string;
  updatedAt: string;
}

export type PhoneLinkStatus = 'pending' | 'approved' | 'declined';

export interface PhoneLinkRequest {
  id: string;
  customerUid: string;
  customerEmail: string;
  customerName: string;
  phone: string;
  status: PhoneLinkStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipRequest {
  id: string;
  shopId: string;
  customerUid: string;
  customerEmail: string;
  customerName: string;
  phone: string;
  docType: KycDocType;
  maskedId: string;
  feeAmount: number;
  bonusPoints: number;
  verificationCode: string;
  phoneConfirmed: boolean;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
  updatedAt: string;
}

export interface KycProofDoc {
  customerUid: string;
  shopId: string;
  docType: KycDocType;
  maskedId: string;
  imageDataUrl: string;
  createdAt: string;
}

export type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export interface OrderLineItem {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  price: number;
  qty: number;
  total: number;
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  shopId: string;
  customerUid: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  items: OrderLineItem[];
  estimatedTotal: number;
  note?: string;
  status: OrderStatus;
  billNumber?: string;
  createdAt: string;
  updatedAt: string;
}
