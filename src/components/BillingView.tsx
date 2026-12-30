import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  PackagePlus,
  ShoppingBag,
  X,
  Phone,
  Award,
  ShieldCheck,
  Upload,
  QrCode,
} from 'lucide-react';
import type {
  CartItem,
  Customer,
  DiscountType,
  KycDocType,
  Product,
  SettlementType,
  ShopSettings,
} from '../types';
import {
  compressProofImage,
  formatCurrency,
  maskKycId,
  normalizePhone,
  roundCurrency,
} from '../utils/storage';

interface BillingViewProps {
  products: Product[];
  customers: Customer[];
  cart: CartItem[];
  settings: ShopSettings;
  initialCustomer?: {
    phone: string;
    name: string;
    email: string;
    note: string;
    orderNumber: string;
  } | null;
  onClearInitialCustomer?: () => void;
  onAddToCart: (product: Product) => void;
  onUpdateCartQty: (productId: string, qty: number) => void;
  onUpdateCartOffer: (
    productId: string,
    offerType: DiscountType,
    offerValue: number
  ) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;
  onFinalizeBill: (params: {
    customerPhone: string;
    customerName: string;
    customerEmail: string;
    discountType: DiscountType;
    discountValue: number;
    pointsRedeemed: number;
    gstEnabled: boolean;
    settlementType: SettlementType;
    amountPaid: number;
    customerNote: string;
  }) => void;
  onActivateMembershipAtBilling: (params: {
    phone: string;
    name: string;
    email: string;
    docType: KycDocType;
    maskedId: string;
    imageDataUrl: string;
    feePaid: number;
  }) => Promise<void>;
  onOpenUnavailableModal: (
    prefillName?: string,
    prefillPhone?: string,
    prefillCustomerName?: string
  ) => void;
  onOpenAddProduct?: () => void;
}

export const BillingView: React.FC<BillingViewProps> = ({
  products,
  customers,
  cart,
  settings,
  initialCustomer,
  onClearInitialCustomer,
  onAddToCart,
  onUpdateCartQty,
  onUpdateCartOffer,
  onRemoveFromCart,
  onClearCart,
  onFinalizeBill,
  onActivateMembershipAtBilling,
  onOpenUnavailableModal,
  onOpenAddProduct,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [customerPhone, setCustomerPhone] = useState(initialCustomer?.phone ?? '');
  const [customerName, setCustomerName] = useState(initialCustomer?.name ?? '');
  const [customerEmail, setCustomerEmail] = useState(initialCustomer?.email ?? '');
  const [showEmailField, setShowEmailField] = useState(false);
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [redeemPointsInput, setRedeemPointsInput] = useState<string>('');
  const [gstEnabled, setGstEnabled] = useState<boolean>(false);
  const [settlementType, setSettlementType] = useState<SettlementType>('paid');
  const [partialPaid, setPartialPaid] = useState<string>('');
  const [customerNote, setCustomerNote] = useState<string>(initialCustomer?.note ?? '');
  const finalizeBtnRef = useRef<HTMLButtonElement | null>(null);

  // Inline counter membership activation state (shown only when ledger is chosen for non-member)
  const [showMemberGrant, setShowMemberGrant] = useState(false);
  const [memberDocType, setMemberDocType] = useState<KycDocType>('aadhaar');
  const [memberRawId, setMemberRawId] = useState('');
  const [memberProofUrl, setMemberProofUrl] = useState('');
  const [memberProofName, setMemberProofName] = useState('');
  const [memberFeeInput, setMemberFeeInput] = useState(
    String(settings.membershipFee ?? 199)
  );
  const [memberConfirmed, setMemberConfirmed] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberBusy, setMemberBusy] = useState(false);
  const [showCheckoutQr, setShowCheckoutQr] = useState(false);

  const normalizedPhone = normalizePhone(customerPhone);
  const matchedCustomer = useMemo(
    () =>
      normalizedPhone.length >= 10
        ? customers.find((c) => c.phone === normalizedPhone) ?? null
        : null,
    [customers, normalizedPhone]
  );

  const isActiveMember = matchedCustomer?.membershipStatus === 'active';
  const isLedgerEligible = Boolean(
    isActiveMember &&
      matchedCustomer?.kycVerified &&
      matchedCustomer?.phoneVerified
  );
  const availablePoints = isActiveMember ? matchedCustomer?.rewardPoints ?? 0 : 0;
  const pointValue = settings.pointValue ?? 1;
  const pointsPer100 = settings.pointsPer100Spent ?? 5;

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat =
        selectedCategory === 'All' || p.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, selectedCategory]);

  const cartMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((c) => map.set(c.productId, c.qty));
    return map;
  }, [cart]);

  const { subtotal, itemDiscountTotal } = useMemo(() => {
    let rawSub = 0;
    let itemOff = 0;
    for (const item of cart) {
      const gross = roundCurrency(item.price * item.qty);
      const val = Math.max(0, item.offerValue ?? 0);
      const off =
        val <= 0
          ? 0
          : item.offerType === 'percent'
          ? roundCurrency(Math.min(gross, (gross * Math.min(100, val)) / 100))
          : roundCurrency(Math.min(gross, val));
      rawSub += gross;
      itemOff += off;
    }
    return {
      subtotal: roundCurrency(rawSub),
      itemDiscountTotal: roundCurrency(itemOff),
    };
  }, [cart]);

  const afterItemOffers = roundCurrency(Math.max(0, subtotal - itemDiscountTotal));

  const parsedDiscount = Math.max(0, Number(discountValue) || 0);
  const discountAmount = useMemo(() => {
    if (afterItemOffers <= 0 || parsedDiscount <= 0) return 0;
    if (discountType === 'percent') {
      return roundCurrency(
        Math.min(afterItemOffers, (afterItemOffers * Math.min(100, parsedDiscount)) / 100)
      );
    }
    return roundCurrency(Math.min(afterItemOffers, parsedDiscount));
  }, [afterItemOffers, discountType, parsedDiscount]);

  const afterBillDiscount = roundCurrency(Math.max(0, afterItemOffers - discountAmount));
  const maxRedeemablePts = Math.min(
    availablePoints,
    Math.floor(afterBillDiscount / Math.max(0.01, pointValue))
  );
  const pointsRedeemed = isActiveMember
    ? Math.min(maxRedeemablePts, Math.max(0, Math.floor(Number(redeemPointsInput) || 0)))
    : 0;
  const pointsDiscount = roundCurrency(
    Math.min(afterBillDiscount, pointsRedeemed * pointValue)
  );

  const taxableAmount = roundCurrency(Math.max(0, afterBillDiscount - pointsDiscount));
  const gstAmount = gstEnabled
    ? roundCurrency((taxableAmount * settings.defaultGstPercent) / 100)
    : 0;
  const grandTotal = roundCurrency(taxableAmount + gstAmount);
  const projectedPointsEarned =
    isActiveMember && pointsPer100 > 0
      ? Math.floor((grandTotal * pointsPer100) / 100)
      : 0;

  const effectivePaid =
    settlementType === 'paid'
      ? grandTotal
      : settlementType === 'credit'
      ? 0
      : roundCurrency(
          Math.min(grandTotal, Math.max(0, Number(partialPaid) || 0))
        );

  const balanceToAccount = roundCurrency(Math.max(0, grandTotal - effectivePaid));

  const needsPhoneForCredit =
    settlementType !== 'paid' && normalizedPhone.length < 10;
  const needsMembershipForLedger =
    settlementType !== 'paid' &&
    normalizedPhone.length >= 10 &&
    !isLedgerEligible;
  const invalidOptionalPhone =
    normalizedPhone.length > 0 &&
    (normalizedPhone.length < 10 || normalizedPhone.length > 15);

  const handleFinalize = () => {
    if (
      cart.length === 0 ||
      needsPhoneForCredit ||
      needsMembershipForLedger ||
      invalidOptionalPhone
    ) {
      return;
    }
    onFinalizeBill({
      customerPhone: normalizedPhone,
      customerName: customerName.trim() || matchedCustomer?.name || '',
      customerEmail: (customerEmail.trim() || matchedCustomer?.customerEmail || '').toLowerCase(),
      discountType,
      discountValue:
        discountType === 'percent'
          ? Math.min(100, parsedDiscount)
          : parsedDiscount,
      pointsRedeemed,
      gstEnabled,
      settlementType,
      amountPaid: effectivePaid,
      customerNote: customerNote.trim(),
    });
    setDiscountValue('');
    setRedeemPointsInput('');
    setCustomerNote('');
    setPartialPaid('');
    setCustomerEmail('');
    setShowEmailField(false);
    setSettlementType('paid');
    setShowMemberGrant(false);
    setMemberRawId('');
    setMemberProofUrl('');
    setMemberProofName('');
    setMemberConfirmed(false);
    setMemberError(null);
  };

  return (
    <div className="pos-grid">
      {/* Left: Catalog Search & Grid */}
      <section className="pos-catalog" aria-label="Product Catalog">
        <div className="pos-toolbar">
          <div className="input-with-icon" style={{ flex: 1, minWidth: 220 }}>
            <Search size={15} className="input-icon" />
            <input
              id="pos-search-input"
              type="text"
              className="input"
              placeholder="Search item by name, SKU, or category..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="btn-ghost btn-icon"
                style={{ position: 'absolute', right: 4 }}
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            id="pos-log-unavailable-btn"
            type="button"
            className="btn"
            onClick={() =>
              onOpenUnavailableModal(
                query.trim(),
                normalizedPhone,
                customerName.trim() || matchedCustomer?.name
              )
            }
          >
            <PackagePlus size={15} />
            Add to Notify List
          </button>
        </div>

        <div className="category-pills">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`pill ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {filteredProducts.length === 0 ? (
          products.length === 0 && !query.trim() ? (
            <div className="surface empty-state">
              <div className="empty-state-icon">
                <ShoppingBag size={20} />
              </div>
              <h3 className="empty-state-title">Your catalog is empty</h3>
              <p className="empty-state-desc">
                Add your first product with price and stock to start creating bills and sharing live stock with customers.
              </p>
              {onOpenAddProduct && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: 6 }}
                  onClick={onOpenAddProduct}
                >
                  <Plus size={15} />
                  Add First Product
                </button>
              )}
            </div>
          ) : (
            <div className="surface empty-state">
              <div style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                No matching products found for{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  &ldquo;{query || selectedCategory}&rdquo;
                </strong>
              </div>
              {query.trim() && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    onOpenUnavailableModal(
                      query.trim(),
                      normalizedPhone,
                      customerName.trim() || matchedCustomer?.name
                    )
                  }
                >
                  <PackagePlus size={15} />
                  Notify Customer When &ldquo;{query.trim()}&rdquo; Arrives
                </button>
              )}
            </div>
          )
        ) : (
          <div className="product-grid">
            {filteredProducts.map((product) => {
              const inCartQty = cartMap.get(product.id) ?? 0;
              const remaining = product.stock - inCartQty;
              const isOut = product.stock <= 0;
              const isLow =
                product.stock > 0 && product.stock <= product.lowStockThreshold;

              return (
                <button
                  key={product.id}
                  type="button"
                  className="product-card"
                  disabled={isOut || remaining <= 0}
                  onClick={() => onAddToCart(product)}
                >
                  <div className="product-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="product-name">{product.name}</div>
                      <div className="product-sku">
                        {product.sku} · {product.unit}
                      </div>
                    </div>
                    {inCartQty > 0 && (
                      <span
                        className="badge"
                        style={{
                          background: 'var(--accent-bg)',
                          color: 'var(--accent-text)',
                          borderColor: 'var(--accent-bg)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {inCartQty}
                      </span>
                    )}
                  </div>

                  <div className="product-card-bottom">
                    <div className="product-price tabular-nums">
                      {formatCurrency(product.price)}
                    </div>
                    {isOut ? (
                      <span className="badge badge-danger">Out of Stock</span>
                    ) : isLow ? (
                      <span className="badge badge-warn">
                        {product.stock} left
                      </span>
                    ) : (
                      <span className="product-unit tabular-nums">
                        {product.stock} in stock
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right: Active Bill Cart */}
      <aside className="surface cart-panel" aria-label="Current Bill">
        <div className="cart-header">
          <h2 className="cart-title">
            <ShoppingBag size={16} />
            Current Bill
            {cart.length > 0 && (
              <span className="nav-badge">{cart.length}</span>
            )}
          </h2>
          {cart.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClearCart}
            >
              Clear
            </button>
          )}
        </div>

        {/* Loaded Pickup Order Banner */}
        {initialCustomer && (
          <div
            style={{
              padding: '7px 16px',
              background: 'var(--status-ok-bg)',
              borderBottom: '1px solid var(--status-ok-border)',
              color: 'var(--status-ok-text)',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span>
              Billing Pickup Order <strong className="mono">{initialCustomer.orderNumber}</strong> (live prices applied)
            </span>
            {onClearInitialCustomer && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                style={{ padding: 0, color: 'inherit', fontSize: 11 }}
                onClick={onClearInitialCustomer}
              >
                Unlink
              </button>
            )}
          </div>
        )}

        {/* Customer Phone & Name Capture (Phone-first for effortless billing) */}
        <div
          style={{
            padding: '10px 16px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            background: 'rgba(255,255,255,0.015)',
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <div className="input-with-icon" style={{ flex: 1 }}>
              <Phone size={13} className="input-icon" />
              <input
                id="bill-customer-phone"
                type="tel"
                inputMode="numeric"
                className="input"
                style={{ paddingTop: 7, paddingBottom: 7, fontSize: 13 }}
                placeholder="10-digit phone number"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
            </div>
            <input
              id="bill-customer-name"
              type="text"
              className="input"
              style={{ width: 135, padding: '7px 10px', fontSize: 12.5 }}
              placeholder={matchedCustomer?.name || 'Name (optional)'}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>

          {matchedCustomer ? (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                fontSize: 11.5,
                color: 'var(--text-secondary)',
              }}
            >
              <span>
                Returning: <strong>{matchedCustomer.name || 'Customer'}</strong> ({matchedCustomer.visitCount} visit{matchedCustomer.visitCount !== 1 ? 's' : ''})
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {matchedCustomer.customerEmail ? (
                  <span className="badge badge-ok">Synced</span>
                ) : (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    style={{ padding: 0, fontSize: 11 }}
                    onClick={() => setShowEmailField((v) => !v)}
                  >
                    {showEmailField ? 'Hide email' : 'Add email'}
                  </button>
                )}
                {matchedCustomer.balanceDue > 0 && (
                  <span className="badge badge-warn">
                    Due: {formatCurrency(matchedCustomer.balanceDue)}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11,
                color: 'var(--text-muted)',
              }}
            >
              <span>Bills auto-sync once customer links this phone number.</span>
              <button
                type="button"
                className="btn-ghost btn-sm"
                style={{ padding: 0, fontSize: 11 }}
                onClick={() => setShowEmailField((v) => !v)}
              >
                {showEmailField ? 'Hide email' : 'Add email'}
              </button>
            </div>
          )}

          {showEmailField && !matchedCustomer?.customerEmail && (
            <input
              id="bill-customer-email"
              type="email"
              className="input"
              style={{ padding: '5px 10px', fontSize: 12 }}
              placeholder="Customer email (optional)"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
            />
          )}
        </div>

        <div className="cart-items">
          {cart.length === 0 ? (
            <div
              style={{
                padding: '24px 12px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13,
              }}
            >
              Click any item from the catalog to start billing.
            </div>
          ) : (
            cart.map((item) => {
              const gross = roundCurrency(item.price * item.qty);
              const offType = item.offerType ?? 'flat';
              const offVal = Math.max(0, item.offerValue ?? 0);
              const offAmt =
                offVal <= 0
                  ? 0
                  : offType === 'percent'
                  ? roundCurrency(Math.min(gross, (gross * Math.min(100, offVal)) / 100))
                  : roundCurrency(Math.min(gross, offVal));
              const lineNet = roundCurrency(Math.max(0, gross - offAmt));
              return (
              <div key={item.productId} className="cart-row" style={{ gridTemplateColumns: '1fr' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 500,
                        fontSize: 13,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.name}
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {formatCurrency(item.price)} / {item.unit}
                    </div>
                  </div>

                  <div className="qty-stepper">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCartQty(item.productId, item.qty - 1)
                      }
                      aria-label="Decrease quantity"
                    >
                      <Minus size={12} />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={item.maxStock}
                      value={item.qty}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val)) {
                          onUpdateCartQty(item.productId, val);
                        }
                      }}
                      aria-label="Quantity"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCartQty(item.productId, item.qty + 1)
                      }
                      aria-label="Increase quantity"
                    >
                      <Plus size={12} />
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <span
                      className="mono tabular-nums"
                      style={{
                        fontWeight: 600,
                        fontSize: 13,
                        minWidth: 60,
                        textAlign: 'right',
                      }}
                    >
                      {formatCurrency(lineNet)}
                    </span>
                    <button
                      type="button"
                      className="btn-ghost btn-icon"
                      onClick={() => onRemoveFromCart(item.productId)}
                      aria-label="Remove item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Offer:</span>
                  <select
                    className="select"
                    style={{ width: 58, padding: '3px 5px', fontSize: 11 }}
                    value={offType}
                    onChange={(e) =>
                      onUpdateCartOffer(
                        item.productId,
                        e.target.value as DiscountType,
                        offVal
                      )
                    }
                    aria-label={`Offer type for ${item.name}`}
                  >
                    <option value="flat">₹</option>
                    <option value="percent">%</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={offType === 'percent' ? 100 : gross}
                    step="0.5"
                    className="input"
                    style={{ width: 72, padding: '3px 7px', fontSize: 11 }}
                    placeholder="0"
                    value={item.offerValue ? String(item.offerValue) : ''}
                    onChange={(e) =>
                      onUpdateCartOffer(
                        item.productId,
                        offType,
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    aria-label={`Offer value for ${item.name}`}
                  />
                  {offAmt > 0 && (
                    <span
                      className="mono"
                      style={{ fontSize: 11, color: 'var(--status-ok-text)', marginLeft: 'auto' }}
                    >
                      -{formatCurrency(offAmt)}
                    </span>
                  )}
                </div>
              </div>
              );
            })
          )}
        </div>

        <div className="cart-footer">
          {/* Discount & GST Controls */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ display: 'flex', flex: 1, gap: 4 }}>
              <select
                className="select"
                style={{ width: 70, padding: '6px 8px' }}
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as DiscountType)
                }
                aria-label="Discount type"
              >
                <option value="flat">₹ Off</option>
                <option value="percent">% Off</option>
              </select>
              <input
                type="number"
                min={0}
                max={discountType === 'percent' ? 100 : undefined}
                step="0.5"
                className="input"
                style={{ padding: '6px 10px' }}
                placeholder={discountType === 'percent' ? 'Discount %' : 'Discount ₹'}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                aria-label="Discount value"
              />
            </div>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer',
                userSelect: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
              />
              GST ({settings.defaultGstPercent}%)
            </label>
          </div>

          {/* Settlement: Paid vs Pay Next Time (Account/Credit) */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <select
              id="bill-settlement-select"
              className="select"
              style={{ padding: '6px 10px', fontSize: 12.5, flex: 1 }}
              value={settlementType}
              onChange={(e) => {
                const next = e.target.value as SettlementType;
                setSettlementType(next);
                if (next !== 'paid') {
                  window.requestAnimationFrame(() => {
                    finalizeBtnRef.current?.scrollIntoView({
                      block: 'nearest',
                      behavior: 'smooth',
                    });
                  });
                }
              }}
              aria-label="Account settlement"
            >
              <option value="paid">Paid Now</option>
              <option value="credit">Pay Next Time (Add to Account)</option>
              <option value="partial">Partial Payment (Rest to Account)</option>
            </select>
            {settlementType === 'partial' && (
              <input
                type="number"
                min={0}
                max={grandTotal}
                step="0.01"
                className="input"
                style={{ width: 105, padding: '6px 8px', fontSize: 12.5 }}
                placeholder="Paid ₹"
                value={partialPaid}
                onChange={(e) => setPartialPaid(e.target.value)}
              />
            )}
          </div>

          {(needsPhoneForCredit || needsMembershipForLedger || invalidOptionalPhone) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11.5, color: 'var(--status-warn-text)' }}>
                {invalidOptionalPhone
                  ? 'Phone number must be 10–15 digits (or leave it empty).'
                  : needsMembershipForLedger
                  ? 'Ledger account requires active paid membership with Aadhaar/PAN proof & mobile verification.'
                  : 'Enter a 10-digit customer phone number above to add to their account.'}
              </div>

              {needsMembershipForLedger && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-base)',
                    border: '1px solid var(--status-warn-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <button
                    id="billing-grant-membership-btn"
                    type="button"
                    className="btn btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => {
                      setShowMemberGrant((prev) => !prev);
                      setMemberFeeInput(String(settings.membershipFee ?? 199));
                      setMemberError(null);
                      window.requestAnimationFrame(() => {
                        finalizeBtnRef.current?.scrollIntoView({
                          block: 'nearest',
                          behavior: 'smooth',
                        });
                      });
                    }}
                  >
                    <Award size={13} />
                    {showMemberGrant
                      ? 'Hide Membership Setup'
                      : 'Give Membership & Activate Ledger Here'}
                  </button>

                  {showMemberGrant && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        All items stay in your cart. Membership is paid (min{' '}
                        <strong>{formatCurrency(Math.max(1, settings.membershipFee ?? 199))}</strong>
                        , collected separately at the counter);{' '}
                        {matchedCustomer?.membershipBonusGranted
                          ? 'first-time bonus was already granted.'
                          : `+${Math.max(0, Math.floor(settings.membershipBonusPoints ?? 100))} bonus pts will be added immediately.`}
                      </div>

                      {settings.paymentQrDataUrl && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: 8,
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div style={{ background: '#ffffff', padding: 4, borderRadius: 6, flexShrink: 0 }}>
                            <img
                              src={settings.paymentQrDataUrl}
                              alt={`Payment QR for ${settings.shopName}`}
                              style={{ width: 68, height: 68, objectFit: 'contain', display: 'block' }}
                            />
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                              Scan to Pay {formatCurrency(Math.max(1, Number(memberFeeInput) || settings.membershipFee || 199))}
                            </div>
                            {settings.upiId && (
                              <div className="mono" style={{ marginTop: 2 }}>
                                {settings.upiId}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          aria-label="ID proof type"
                          className="select"
                          style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                          value={memberDocType}
                          onChange={(e) => setMemberDocType(e.target.value as KycDocType)}
                        >
                          <option value="aadhaar">Aadhaar Card</option>
                          <option value="pan">PAN Card</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          required
                          className="input"
                          style={{ width: 96, padding: '5px 8px', fontSize: 12 }}
                          placeholder="Fee ₹"
                          value={memberFeeInput}
                          onChange={(e) => setMemberFeeInput(e.target.value)}
                          aria-label="Membership fee collected"
                        />
                      </div>

                      <input
                        type="text"
                        className="input mono"
                        style={{ padding: '5px 8px', fontSize: 12 }}
                        placeholder={
                          memberDocType === 'aadhaar'
                            ? 'Aadhaar last 4 or 12 digits (auto-masked)'
                            : 'PAN number (auto-masked)'
                        }
                        value={memberRawId}
                        onChange={(e) => setMemberRawId(e.target.value)}
                        aria-label="Customer ID number"
                      />

                      <label
                        className="btn btn-sm"
                        style={{
                          justifyContent: 'center',
                          cursor: 'pointer',
                          fontWeight: 500,
                        }}
                      >
                        <Upload size={13} />
                        {memberProofName
                          ? `Proof Ready: ${memberProofName}`
                          : `Upload / Capture ${memberDocType.toUpperCase()} Photo *`}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              setMemberError(null);
                              const compressed = await compressProofImage(file);
                              setMemberProofUrl(compressed);
                              setMemberProofName(file.name.slice(0, 28));
                            } catch (err) {
                              setMemberError(
                                err instanceof Error
                                  ? err.message
                                  : 'Could not process ID proof image.'
                              );
                            }
                          }}
                        />
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 6,
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={memberConfirmed}
                          onChange={(e) => setMemberConfirmed(e.target.checked)}
                          style={{ marginTop: 2 }}
                        />
                        <span>
                          Verified mobile <strong className="mono">{normalizedPhone}</strong>{' '}
                          matches ID proof &amp; collected{' '}
                          <strong>{formatCurrency(Math.max(0, Number(memberFeeInput) || 0))}</strong>{' '}
                          fee.
                        </span>
                      </label>

                      {memberError && (
                        <div
                          role="alert"
                          style={{ fontSize: 11.5, color: 'var(--status-danger-text)' }}
                        >
                          {memberError}
                        </div>
                      )}

                      <button
                        id="billing-activate-member-btn"
                        type="button"
                        className="btn btn-sm"
                        disabled={memberBusy}
                        style={{
                          width: '100%',
                          justifyContent: 'center',
                          background: 'var(--status-ok-bg)',
                          borderColor: 'var(--status-ok-border)',
                          color: 'var(--status-ok-text)',
                          fontWeight: 600,
                        }}
                        onClick={async () => {
                          setMemberError(null);
                          const masked = maskKycId(memberDocType, memberRawId);
                          if (!masked || masked.length < 4) {
                            setMemberError(
                              memberDocType === 'aadhaar'
                                ? 'Enter valid Aadhaar digits (at least last 4).'
                                : 'Enter a valid PAN number.'
                            );
                            return;
                          }
                          if (!memberProofUrl) {
                            setMemberError('Upload or capture the Aadhaar/PAN photo first.');
                            return;
                          }
                          const requiredFee = Math.max(
                            1,
                            roundCurrency(settings.membershipFee ?? 199)
                          );
                          const feeVal = roundCurrency(Number(memberFeeInput) || 0);
                          if (feeVal <= 0 || feeVal < requiredFee) {
                            setMemberError(
                              `Membership is paid (${formatCurrency(requiredFee)}). Collect the full fee even for first-time activation.`
                            );
                            return;
                          }
                          if (!memberConfirmed) {
                            setMemberError(
                              'Confirm mobile verification and membership fee collection.'
                            );
                            return;
                          }
                          try {
                            setMemberBusy(true);
                            await onActivateMembershipAtBilling({
                              phone: normalizedPhone,
                              name: customerName.trim() || matchedCustomer?.name || '',
                              email: (
                                customerEmail.trim() ||
                                matchedCustomer?.customerEmail ||
                                ''
                              ).toLowerCase(),
                              docType: memberDocType,
                              maskedId: masked,
                              imageDataUrl: memberProofUrl,
                              feePaid: feeVal,
                            });
                            setShowMemberGrant(false);
                            setMemberRawId('');
                            setMemberProofUrl('');
                            setMemberProofName('');
                            setMemberConfirmed(false);
                            window.requestAnimationFrame(() => {
                              finalizeBtnRef.current?.scrollIntoView({
                                block: 'nearest',
                                behavior: 'smooth',
                              });
                            });
                          } catch (err) {
                            setMemberError(
                              err instanceof Error
                                ? err.message
                                : 'Could not activate membership.'
                            );
                          } finally {
                            setMemberBusy(false);
                          }
                        }}
                      >
                        <ShieldCheck size={14} />
                        {memberBusy
                          ? 'Activating...'
                          : 'Activate Membership & Unlock Ledger'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {isActiveMember && availablePoints > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <span style={{ color: 'var(--status-ok-text)', flex: 1 }}>
                Redeem Points ({availablePoints} avail, ₹{pointValue}/pt)
              </span>
              <input
                type="number"
                min={0}
                max={maxRedeemablePts}
                step={1}
                className="input"
                style={{ width: 82, padding: '4px 8px', fontSize: 12 }}
                placeholder="0 pts"
                value={redeemPointsInput}
                onChange={(e) => setRedeemPointsInput(e.target.value)}
                aria-label="Reward points to redeem"
              />
            </div>
          )}

          <input
            type="text"
            className="input"
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            placeholder="Bill note (optional)"
            value={customerNote}
            onChange={(e) => setCustomerNote(e.target.value)}
          />

          <div className="summary-row">
            <span>Subtotal</span>
            <span className="mono tabular-nums">{formatCurrency(subtotal)}</span>
          </div>

          {itemDiscountTotal > 0 && (
            <div className="summary-row">
              <span>Item Offers</span>
              <span className="mono tabular-nums" style={{ color: 'var(--status-ok-text)' }}>
                -{formatCurrency(itemDiscountTotal)}
              </span>
            </div>
          )}

          {discountAmount > 0 && (
            <div className="summary-row">
              <span>Bill Discount</span>
              <span className="mono tabular-nums">
                -{formatCurrency(discountAmount)}
              </span>
            </div>
          )}

          {pointsDiscount > 0 && (
            <div className="summary-row">
              <span>Points Redeemed ({pointsRedeemed} pts)</span>
              <span className="mono tabular-nums" style={{ color: 'var(--status-ok-text)' }}>
                -{formatCurrency(pointsDiscount)}
              </span>
            </div>
          )}

          {gstEnabled && (
            <div className="summary-row">
              <span>GST ({settings.defaultGstPercent}%)</span>
              <span className="mono tabular-nums">
                {formatCurrency(gstAmount)}
              </span>
            </div>
          )}

          <div className="summary-total">
            <span>Total</span>
            <span className="mono tabular-nums">
              {formatCurrency(grandTotal)}
            </span>
          </div>

          {isActiveMember && projectedPointsEarned > 0 && cart.length > 0 && (
            <div className="summary-row" style={{ fontSize: 11.5, color: 'var(--status-ok-text)' }}>
              <span>Points to Earn</span>
              <span className="mono tabular-nums">+{projectedPointsEarned} pts</span>
            </div>
          )}

          {settlementType === 'partial' && cart.length > 0 && (
            <div className="summary-row" style={{ fontSize: 12, color: 'var(--status-warn-text)' }}>
              <span>Balance Added to Account</span>
              <span className="mono tabular-nums">
                {formatCurrency(balanceToAccount)}
              </span>
            </div>
          )}

          {settings.paymentQrDataUrl && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setShowCheckoutQr((p) => !p)}
              >
                <QrCode size={13} />
                {showCheckoutQr ? 'Hide Payment QR' : `Show ${settings.shopName} Payment QR`}
              </button>
              {showCheckoutQr && (
                <div
                  style={{
                    background: '#ffffff',
                    color: '#09090b',
                    padding: 10,
                    borderRadius: 8,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
                    SCAN TO PAY {grandTotal > 0 ? formatCurrency(grandTotal) : ''}
                  </div>
                  <img
                    src={settings.paymentQrDataUrl}
                    alt={`Payment QR for ${settings.shopName}`}
                    style={{ width: 150, height: 150, objectFit: 'contain', display: 'block', margin: '0 auto' }}
                  />
                  {settings.upiId && (
                    <div style={{ fontSize: 11, color: '#3f3f46', marginTop: 4 }}>
                      UPI: {settings.upiId}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            ref={finalizeBtnRef}
            id="finalize-print-btn"
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px', marginTop: 2 }}
            disabled={
              cart.length === 0 ||
              needsPhoneForCredit ||
              needsMembershipForLedger ||
              invalidOptionalPhone
            }
            onClick={handleFinalize}
          >
            <Printer size={16} />
            Finalize &amp; Print Bill
          </button>
        </div>
      </aside>
    </div>
  );
};
