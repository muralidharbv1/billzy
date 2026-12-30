import React, { useMemo, useState } from 'react';
import {
  Search,
  Wallet,
  Store,
  Phone,
  Link2,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  X,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import type {
  Bill,
  Customer,
  CustomerOrder,
  KycDocType,
  LedgerEntry,
  MembershipRequest,
  OrderLineItem,
  OrderStatus,
  PhoneLinkRequest,
  Product,
  ShopRecord,
} from '../types';
import {
  formatAccountLabel,
  formatCurrency,
  formatDateTime,
  normalizePhone,
  roundCurrency,
} from '../utils/storage';
import {
  AccountHistoryPanel,
  type ScopedBill,
  type ScopedLedgerEntry,
} from './AccountHistoryPanel';
import { CustomerMembershipCard } from './MembershipPanel';

export interface CrossShopCustomerDue {
  shopId: string;
  shopName: string;
  customer: Customer;
}

export interface CrossShopLedgerItem {
  shopId: string;
  shopName: string;
  entry: LedgerEntry;
}

export interface CrossShopBillItem {
  shopId: string;
  shopName: string;
  bill: Bill;
}

export interface CrossShopOrderItem {
  shopId: string;
  shopName: string;
  order: CustomerOrder;
}

interface CustomerPortalViewProps {
  shops: ShopRecord[];
  activeShopId: string;
  onSelectShop: (shopId: string) => void;
  onAddVisitedShop?: (rawLinkOrId: string) => Promise<void>;
  products: Product[];
  shopName: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  emailVerified: boolean;
  onResendVerification: () => Promise<void>;
  onSaveUserPhone: (phone: string) => Promise<void>;
  activeShopLinkRequest: PhoneLinkRequest | null;
  onSendLinkRequest: (shopId: string, phone: string) => Promise<void>;
  activeShopMembershipRequest: MembershipRequest | null;
  onSubmitMembershipRequest: (params: {
    shopId: string;
    phone: string;
    docType: KycDocType;
    maskedId: string;
    imageDataUrl: string;
  }) => Promise<void>;
  myShopDues: CrossShopCustomerDue[];
  myLedgerItems: CrossShopLedgerItem[];
  myBills: CrossShopBillItem[];
  myOrders: CrossShopOrderItem[];
  onPlaceOrder: (params: {
    shopId: string;
    customerName: string;
    customerPhone: string;
    note: string;
    items: OrderLineItem[];
    estimatedTotal: number;
  }) => Promise<void>;
  onCancelOrder: (order: CustomerOrder) => Promise<void>;
  isShopkeeperPreview?: boolean;
}

const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending: { label: 'Sent to Shop', badgeClass: 'badge badge-warn' },
  preparing: { label: 'Packing Items', badgeClass: 'badge' },
  ready: { label: 'Ready for Pickup', badgeClass: 'badge badge-ok' },
  completed: { label: 'Picked Up', badgeClass: 'badge badge-ok' },
  cancelled: { label: 'Cancelled', badgeClass: 'badge badge-danger' },
};

export const CustomerPortalView: React.FC<CustomerPortalViewProps> = ({
  shops,
  activeShopId,
  onSelectShop,
  onAddVisitedShop,
  products,
  shopName,
  userEmail,
  userName,
  userPhone,
  emailVerified,
  onResendVerification,
  onSaveUserPhone,
  activeShopLinkRequest,
  onSendLinkRequest,
  activeShopMembershipRequest,
  onSubmitMembershipRequest,
  myShopDues,
  myLedgerItems,
  myBills,
  myOrders,
  onPlaceOrder,
  onCancelOrder,
  isShopkeeperPreview = false,
}) => {
  const activeShopRecord = shops.find((s) => s.id === activeShopId);
  const [showAddShopBar, setShowAddShopBar] = useState(false);
  const [addShopInput, setAddShopInput] = useState('');
  const [addShopBusy, setAddShopBusy] = useState(false);
  const [addShopError, setAddShopError] = useState<string | null>(null);
  const isShopOpen = activeShopRecord?.isOpen !== false;
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeSection, setActiveSection] = useState<'stock' | 'orders' | 'dues'>('stock');
  const [duesShopFilter, setDuesShopFilter] = useState<string>('all');
  const [sendingVerify, setSendingVerify] = useState(false);
  const [linkPhoneInput, setLinkPhoneInput] = useState(userPhone);
  const [linkingBusy, setLinkingBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Pickup Order Cart (strictly scoped to activeShopId)
  const [cartShopId, setCartShopId] = useState(activeShopId);
  const [cartItems, setCartItems] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [orderName, setOrderName] = useState(userName);
  const [orderPhone, setOrderPhone] = useState(userPhone);
  const [orderNote, setOrderNote] = useState('');
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Reset cart when switching shops so items never mix across shops
  const effectiveCart = useMemo(
    () => (cartShopId === activeShopId ? cartItems : {}),
    [cartShopId, activeShopId, cartItems]
  );

  const handleSelectShopClean = (nextShopId: string) => {
    if (nextShopId !== cartShopId) {
      setCartShopId(nextShopId);
      setCartItems({});
      setCartOpen(false);
    }
    onSelectShop(nextShopId);
  };

  const addToPickupCart = (product: Product) => {
    if (product.stock <= 0 || isShopkeeperPreview) return;
    setCartShopId(activeShopId);
    setCartItems((prev) => {
      const base = cartShopId === activeShopId ? prev : {};
      const curr = base[product.id] ?? 0;
      if (curr >= product.stock) return base;
      return { ...base, [product.id]: curr + 1 };
    });
  };

  const updatePickupQty = (product: Product, nextQty: number) => {
    setCartShopId(activeShopId);
    setCartItems((prev) => {
      const base = cartShopId === activeShopId ? { ...prev } : {};
      if (nextQty <= 0) {
        delete base[product.id];
      } else {
        base[product.id] = Math.min(nextQty, product.stock);
      }
      return base;
    });
  };

  const cartLines = useMemo<OrderLineItem[]>(() => {
    const lines: OrderLineItem[] = [];
    for (const [productId, rawQty] of Object.entries(effectiveCart)) {
      const product = products.find((p) => p.id === productId);
      if (!product || product.stock <= 0) continue;
      const qty = Math.min(rawQty, product.stock);
      if (qty <= 0) continue;
      lines.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        price: roundCurrency(product.price),
        qty,
        total: roundCurrency(product.price * qty),
      });
    }
    return lines;
  }, [effectiveCart, products]);

  const cartTotalUnits = useMemo(
    () => cartLines.reduce((sum, l) => sum + l.qty, 0),
    [cartLines]
  );

  const cartEstimatedTotal = useMemo(
    () => roundCurrency(cartLines.reduce((sum, l) => sum + l.total, 0)),
    [cartLines]
  );

  const activeOrderBadgeCount = useMemo(
    () =>
      myOrders.filter(
        (o) =>
          o.order.status === 'pending' ||
          o.order.status === 'preparing' ||
          o.order.status === 'ready'
      ).length,
    [myOrders]
  );

  const sortedOrders = useMemo(
    () =>
      [...myOrders].sort(
        (a, b) =>
          new Date(b.order.createdAt).getTime() -
          new Date(a.order.createdAt).getTime()
      ),
    [myOrders]
  );

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, selectedCategory]);

  const activeDuesShopFilter = isShopkeeperPreview
    ? activeShopId
    : duesShopFilter;

  const filteredShopDues = useMemo(() => {
    if (activeDuesShopFilter === 'all') return myShopDues;
    return myShopDues.filter((d) => d.shopId === activeDuesShopFilter);
  }, [myShopDues, activeDuesShopFilter]);

  const scopedBills = useMemo<ScopedBill[]>(() => {
    return activeDuesShopFilter === 'all'
      ? myBills
      : myBills.filter((b) => b.shopId === activeDuesShopFilter);
  }, [myBills, activeDuesShopFilter]);

  const scopedLedger = useMemo<ScopedLedgerEntry[]>(() => {
    return activeDuesShopFilter === 'all'
      ? myLedgerItems
      : myLedgerItems.filter((l) => l.shopId === activeDuesShopFilter);
  }, [myLedgerItems, activeDuesShopFilter]);

  const totals = useMemo(() => {
    const totalAmount = filteredShopDues.reduce(
      (sum, d) => sum + d.customer.totalBilled,
      0
    );
    const totalPaid = filteredShopDues.reduce(
      (sum, d) => sum + d.customer.totalPaid,
      0
    );
    const totalPending = filteredShopDues.reduce(
      (sum, d) => sum + Math.max(0, d.customer.balanceDue),
      0
    );
    return { totalAmount, totalPaid, totalPending };
  }, [filteredShopDues]);

  const totalPendingAllLinked = useMemo(
    () =>
      myShopDues.reduce(
        (sum, d) => sum + Math.max(0, d.customer.balanceDue),
        0
      ),
    [myShopDues]
  );

  const handlePlaceOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0 || !activeShopId || orderBusy) return;
    setOrderError(null);
    if (!emailVerified) {
      setOrderError(
        'Please verify your email address before placing a pickup order.'
      );
      return;
    }
    if (cartLines.length > 50) {
      setOrderError('You can include up to 50 different items per pickup order.');
      return;
    }
    const cleanPhone = normalizePhone(orderPhone || userPhone);
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      setOrderError('Please enter a valid mobile number (10–15 digits).');
      return;
    }

    setOrderBusy(true);
    try {
      if (cleanPhone !== userPhone) {
        await onSaveUserPhone(cleanPhone);
      }
      await onPlaceOrder({
        shopId: activeShopId,
        customerName: (orderName.trim() || userName || 'Customer').slice(0, 100),
        customerPhone: cleanPhone,
        note: orderNote.trim().slice(0, 200),
        items: cartLines,
        estimatedTotal: cartEstimatedTotal,
      });
      setCartItems({});
      setOrderNote('');
      setCartOpen(false);
      setActiveSection('orders');
    } catch (err) {
      setOrderError(
        err instanceof Error ? err.message : 'Could not place order.'
      );
    } finally {
      setOrderBusy(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        paddingBottom: !isShopkeeperPreview && cartLines.length > 0 ? 78 : 0,
      }}
    >
      {/* Customer Portal Sub-Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="nav-tabs" style={{ padding: 4 }}>
          <button
            id="customer-tab-stock"
            type="button"
            className={`nav-tab ${activeSection === 'stock' ? 'active' : ''}`}
            onClick={() => setActiveSection('stock')}
          >
            <Store size={14} />
            Live Shop Stock
          </button>
          <button
            id="customer-tab-orders"
            type="button"
            className={`nav-tab ${activeSection === 'orders' ? 'active' : ''}`}
            onClick={() => setActiveSection('orders')}
          >
            <ShoppingBag size={14} />
            My Orders
            {activeOrderBadgeCount > 0 && (
              <span className="nav-badge">{activeOrderBadgeCount}</span>
            )}
          </button>
          <button
            id="customer-tab-dues"
            type="button"
            className={`nav-tab ${activeSection === 'dues' ? 'active' : ''}`}
            onClick={() => setActiveSection('dues')}
          >
            <Wallet size={14} />
            My Account Dues &amp; History
            {totalPendingAllLinked > 0 && (
              <span className="nav-badge">
                {formatCurrency(totalPendingAllLinked)}
              </span>
            )}
          </button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Signed in as{' '}
          <strong style={{ color: 'var(--text-secondary)' }}>
            {formatAccountLabel(userEmail)}
          </strong>
        </div>
      </div>

      {activeSection === 'orders' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section className="surface" style={{ padding: 16 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
              {isShopkeeperPreview
                ? `Customer Orders — ${shopName}`
                : 'My Pickup Orders'}
            </h2>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: 12.5,
                color: 'var(--text-muted)',
              }}
            >
              {isShopkeeperPreview
                ? 'Preview mode: customers track orders they placed for pickup here.'
                : 'Order items ahead so the shopkeeper can keep them packed and ready before you arrive. Pay at the shop on pickup.'}
            </p>
          </section>

          {sortedOrders.length === 0 ? (
            <div
              className="surface"
              style={{
                padding: '36px 20px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 13.5,
              }}
            >
              <ShoppingBag
                size={24}
                style={{ marginBottom: 8, opacity: 0.5 }}
              />
              <div>
                No pickup orders yet. Add items from{' '}
                <strong>Live Shop Stock</strong> to place an order ahead.
              </div>
            </div>
          ) : (
            sortedOrders.map(({ shopName: oShopName, order }) => {
              const meta = ORDER_STATUS_META[order.status];
              return (
                <section
                  key={`${order.shopId}-${order.id}`}
                  className="surface"
                  style={{
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    borderColor:
                      order.status === 'ready'
                        ? 'var(--status-ok-border)'
                        : undefined,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          className="mono"
                          style={{ fontSize: 14, fontWeight: 700 }}
                        >
                          {order.orderNumber}
                        </span>
                        <span className={meta.badgeClass}>{meta.label}</span>
                        {!isShopkeeperPreview && (
                          <span className="badge" style={{ fontSize: 11 }}>
                            {oShopName}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 12,
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Clock size={11} />
                          {formatDateTime(order.createdAt)}
                        </span>
                        <span>· {order.customerPhone}</span>
                      </div>
                      {order.status === 'ready' && (
                        <div
                          style={{
                            marginTop: 6,
                            fontSize: 12.5,
                            color: 'var(--status-ok-text)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontWeight: 500,
                          }}
                        >
                          <CheckCircle2 size={14} />
                          Your items are packed and ready for pickup at{' '}
                          {oShopName}!
                        </div>
                      )}
                      {order.note && (
                        <div
                          style={{
                            marginTop: 4,
                            fontSize: 12,
                            color: 'var(--text-secondary)',
                          }}
                        >
                          Note: {order.note}
                        </div>
                      )}
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontSize: 10.5,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                        }}
                      >
                        Est. Total
                      </div>
                      <div
                        className="mono tabular-nums"
                        style={{ fontSize: 16, fontWeight: 700 }}
                      >
                        {formatCurrency(order.estimatedTotal)}
                      </div>
                    </div>
                  </div>

                  <div
                    className="table-wrap"
                    style={{
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-base)',
                    }}
                  >
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th style={{ textAlign: 'right' }}>Qty</th>
                          <th style={{ textAlign: 'right' }}>Price</th>
                          <th style={{ textAlign: 'right' }}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.items.map((item, idx) => (
                          <tr key={`${item.productId}-${idx}`}>
                            <td>
                              <div style={{ fontWeight: 500, fontSize: 12.5 }}>
                                {item.name}
                              </div>
                              <div
                                className="mono"
                                style={{
                                  fontSize: 11,
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {item.unit}
                              </div>
                            </td>
                            <td
                              className="mono tabular-nums"
                              style={{ textAlign: 'right' }}
                            >
                              {item.qty}
                            </td>
                            <td
                              className="mono tabular-nums"
                              style={{ textAlign: 'right' }}
                            >
                              {formatCurrency(item.price)}
                            </td>
                            <td
                              className="mono tabular-nums"
                              style={{ textAlign: 'right', fontWeight: 600 }}
                            >
                              {formatCurrency(item.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {!isShopkeeperPreview && order.status === 'pending' && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          color: 'var(--status-danger-text)',
                          borderColor: 'var(--status-danger-border)',
                        }}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Cancel order ${order.orderNumber}?`
                            )
                          ) {
                            void onCancelOrder(order);
                          }
                        }}
                      >
                        <X size={13} />
                        Cancel Order
                      </button>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      ) : activeSection === 'dues' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!emailVerified && (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--status-warn-bg)',
                border: '1px solid var(--status-warn-border)',
                color: 'var(--status-warn-text)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span>
                Please verify your email address ({formatAccountLabel(userEmail)}) to securely load
                your purchases, payments, and pending dues.
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={sendingVerify}
                onClick={async () => {
                  setSendingVerify(true);
                  try {
                    await onResendVerification();
                  } finally {
                    setSendingVerify(false);
                  }
                }}
              >
                {sendingVerify ? 'Sending...' : 'Resend Verification Email'}
              </button>
            </div>
          )}

          {!isShopkeeperPreview && activeShopId && (
            <CustomerMembershipCard
              shopId={activeShopId}
              shopName={shopName}
              userEmail={formatAccountLabel(userEmail)}
              userPhone={userPhone}
              emailVerified={emailVerified}
              membershipFee={activeShopRecord?.membershipFee ?? 199}
              bonusPoints={activeShopRecord?.membershipBonusPoints ?? 100}
              pointsPer100={activeShopRecord?.pointsPer100Spent ?? 5}
              pointValue={activeShopRecord?.pointValue ?? 1}
              paymentQrDataUrl={activeShopRecord?.paymentQrDataUrl}
              upiId={activeShopRecord?.upiId}
              linkedCustomer={myShopDues.find((d) => d.shopId === activeShopId)?.customer}
              activeRequest={activeShopMembershipRequest}
              onSubmitRequest={onSubmitMembershipRequest}
            />
          )}

          {activeShopRecord?.paymentQrDataUrl && (
            <section
              className="surface"
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  background: '#ffffff',
                  padding: 7,
                  borderRadius: 8,
                  flexShrink: 0,
                }}
              >
                <img
                  src={activeShopRecord.paymentQrDataUrl}
                  alt={`Payment QR for ${shopName}`}
                  style={{ width: 96, height: 96, objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div style={{ flex: '1 1 200px', fontSize: 12.5 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                  Pay {shopName} Directly
                </div>
                <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
                  Scan this shop&apos;s official payment QR for bills, dues settlement, or membership payments.
                </div>
                {activeShopRecord.upiId && (
                  <div className="mono" style={{ fontSize: 12, color: 'var(--text-primary)', marginTop: 5 }}>
                    UPI ID: {activeShopRecord.upiId}
                  </div>
                )}
              </div>
            </section>
          )}

          {!isShopkeeperPreview && emailVerified && activeShopId && (
            <section
              className="surface"
              style={{
                padding: '14px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 13.5,
                      fontWeight: 600,
                    }}
                  >
                    <Link2 size={14} />
                    Sync Bills by Phone Number — {shopName}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      marginTop: 2,
                    }}
                  >
                    Shopkeepers only need your 10-digit number. Send a one-time
                    link request to sync all past and future bills from{' '}
                    {shopName}.
                  </div>
                </div>

                {activeShopLinkRequest?.status === 'pending' && (
                  <span className="badge badge-warn">
                    Waiting for {shopName} approval ({activeShopLinkRequest.phone})
                  </span>
                )}
                {activeShopLinkRequest?.status === 'approved' && (
                  <span className="badge badge-ok">
                    Linked ({activeShopLinkRequest.phone})
                  </span>
                )}
                {activeShopLinkRequest?.status === 'declined' && (
                  <span className="badge badge-danger">
                    Request declined — verify number &amp; resend
                  </span>
                )}
              </div>

              {activeShopLinkRequest?.status !== 'approved' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setLinkError(null);
                    const normalized = normalizePhone(linkPhoneInput || userPhone);
                    if (normalized.length < 10 || normalized.length > 15) {
                      setLinkError(
                        'Please enter a valid mobile number (10–15 digits).'
                      );
                      return;
                    }
                    setLinkingBusy(true);
                    try {
                      if (normalized !== userPhone) {
                        await onSaveUserPhone(normalized);
                      }
                      await onSendLinkRequest(activeShopId, normalized);
                    } catch (err) {
                      setLinkError(
                        err instanceof Error
                          ? err.message
                          : 'Could not send link request.'
                      );
                    } finally {
                      setLinkingBusy(false);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    className="input-with-icon"
                    style={{ flex: '1 1 200px', maxWidth: 260 }}
                  >
                    <Phone size={14} className="input-icon" />
                    <input
                      id="customer-link-phone-input"
                      type="tel"
                      inputMode="numeric"
                      className="input"
                      placeholder="10-digit mobile number"
                      value={linkPhoneInput || userPhone}
                      onChange={(e) => setLinkPhoneInput(e.target.value)}
                      required
                    />
                  </div>
                  <button
                    id="customer-link-phone-btn"
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={linkingBusy}
                  >
                    <Link2 size={13} />
                    {linkingBusy
                      ? 'Sending...'
                      : activeShopLinkRequest?.status === 'pending'
                      ? 'Update Request'
                      : 'Link My Phone'}
                  </button>
                  {shops.length > 1 && (
                    <select
                      className="select"
                      style={{ width: 180, padding: '6px 10px', fontSize: 12.5 }}
                      value={activeShopId}
                      onChange={(e) => handleSelectShopClean(e.target.value)}
                      aria-label="Choose shop to link"
                    >
                      {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </form>
              )}

              {linkError && (
                <div
                  role="alert"
                  style={{ fontSize: 12, color: 'var(--status-danger-text)' }}
                >
                  {linkError}
                </div>
              )}
            </section>
          )}

          {/* 3-card summary: Total Amount, Total Amount Paid, Amount Pending */}
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="kpi-card">
              <div className="kpi-label">Total Amount</div>
              <div className="kpi-value tabular-nums">
                {formatCurrency(totals.totalAmount)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Amount Paid</div>
              <div
                className="kpi-value tabular-nums"
                style={{ color: 'var(--status-ok-text)' }}
              >
                {formatCurrency(totals.totalPaid)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Amount Pending</div>
              <div
                className="kpi-value tabular-nums"
                style={{
                  color:
                    totals.totalPending > 0
                      ? 'var(--status-warn-text)'
                      : 'var(--text-primary)',
                }}
              >
                {formatCurrency(totals.totalPending)}
              </div>
            </div>
          </div>

          <section className="surface table-wrap">
            <div
              style={{
                padding: '14px 16px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 14 }}>
                {isShopkeeperPreview
                  ? `Account Summary — ${shopName}`
                  : 'Account Balances by Shop'}
              </span>
              {!isShopkeeperPreview && myShopDues.length > 1 && (
                <div className="category-pills">
                  <button
                    type="button"
                    className={`pill ${duesShopFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setDuesShopFilter('all')}
                  >
                    All Shops
                  </button>
                  {myShopDues.map((d) => (
                    <button
                      key={d.shopId}
                      type="button"
                      className={`pill ${
                        duesShopFilter === d.shopId ? 'active' : ''
                      }`}
                      onClick={() => setDuesShopFilter(d.shopId)}
                    >
                      {d.shopName}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Shop Name</th>
                  <th>Phone</th>
                  <th>Visits</th>
                  <th>Total Amount</th>
                  <th>Total Amount Paid</th>
                  <th>Amount Pending</th>
                </tr>
              </thead>
              <tbody>
                {filteredShopDues.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        textAlign: 'center',
                        padding: '28px 16px',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {isShopkeeperPreview
                        ? `Preview mode: when a customer signs in with an email linked to a bill at ${shopName}, their balances and itemized purchases appear here.`
                        : `No account balances found for ${formatAccountLabel(userEmail)}. When a shopkeeper links your email or phone to a bill, your purchases, payments, and dues will appear here in real time.`}
                    </td>
                  </tr>
                ) : (
                  filteredShopDues.map((d) => (
                    <tr
                      key={`${d.shopId}-${d.customer.phone}`}
                      style={
                        !isShopkeeperPreview && myShopDues.length > 1
                          ? { cursor: 'pointer' }
                          : undefined
                      }
                      onClick={() => {
                        if (!isShopkeeperPreview && myShopDues.length > 1) {
                          setDuesShopFilter((curr) =>
                            curr === d.shopId ? 'all' : d.shopId
                          );
                        }
                      }}
                    >
                      <td style={{ fontWeight: 500 }}>{d.shopName}</td>
                      <td
                        className="mono"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {d.customer.phone}
                      </td>
                      <td className="mono tabular-nums">
                        {d.customer.visitCount}
                      </td>
                      <td className="mono tabular-nums">
                        {formatCurrency(d.customer.totalBilled)}
                      </td>
                      <td
                        className="mono tabular-nums"
                        style={{ color: 'var(--status-ok-text)' }}
                      >
                        {formatCurrency(d.customer.totalPaid)}
                      </td>
                      <td className="mono tabular-nums">
                        {d.customer.balanceDue > 0 ? (
                          <span className="badge badge-warn">
                            Due {formatCurrency(d.customer.balanceDue)}
                          </span>
                        ) : (
                          <span className="badge badge-ok">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <section
            className="surface"
            style={{
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
                Purchase &amp; Payment History
              </h3>
              <p
                style={{
                  margin: '3px 0 0',
                  fontSize: 12,
                  color: 'var(--text-muted)',
                }}
              >
                Click any purchase below to view every item, quantity, unit
                price, and payment breakdown.
              </p>
            </div>

            <AccountHistoryPanel
              bills={scopedBills}
              ledgerEntries={scopedLedger}
              showShopName={!isShopkeeperPreview && activeDuesShopFilter === 'all'}
              emptyMessage="No purchase or payment history yet."
            />
          </section>
        </div>
      ) : !isShopkeeperPreview && shops.length === 0 ? (
        <section className="surface empty-state" style={{ padding: '48px 24px' }}>
          <div className="empty-state-icon">
            <Store size={20} />
          </div>
          <h2 className="empty-state-title">No visited shops yet</h2>
          <p className="empty-state-desc" style={{ maxWidth: 440 }}>
            Only shops you have visited appear here. When a shopkeeper bills your account
            {userPhone ? ` (${userPhone})` : ''}, or when you open a shop&apos;s shared link or paste
            its Shop ID below, it will be added automatically.
          </p>
          {onAddVisitedShop && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!addShopInput.trim() || addShopBusy) return;
                setAddShopError(null);
                setAddShopBusy(true);
                try {
                  await onAddVisitedShop(addShopInput);
                  setAddShopInput('');
                } catch (err) {
                  setAddShopError(
                    err instanceof Error ? err.message : 'Could not add shop.'
                  );
                } finally {
                  setAddShopBusy(false);
                }
              }}
              style={{
                display: 'flex',
                gap: 8,
                width: '100%',
                maxWidth: 440,
                marginTop: 8,
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <input
                id="empty-add-shop-input"
                type="text"
                className="input"
                style={{ flex: '1 1 240px' }}
                placeholder="Paste shop link or Shop ID (e.g. shop-...)"
                value={addShopInput}
                onChange={(e) => setAddShopInput(e.target.value)}
              />
              <button
                id="empty-add-shop-btn"
                type="submit"
                className="btn btn-primary"
                disabled={addShopBusy || !addShopInput.trim()}
              >
                <Plus size={14} />
                {addShopBusy ? 'Adding...' : 'Add Shop'}
              </button>
              {addShopError && (
                <div
                  role="alert"
                  style={{
                    width: '100%',
                    fontSize: 12,
                    color: 'var(--status-danger-text)',
                  }}
                >
                  {addShopError}
                </div>
              )}
            </form>
          )}
        </section>
      ) : (
        /* Live Shop Stock View + Pickup Order Cart */
        <>
          <section className="surface" style={{ padding: 16 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>{shopName} — Live Stock &amp; Pickup Orders</span>
                  <span className={isShopOpen ? 'badge badge-ok' : 'badge badge-danger'}>
                    {isShopOpen ? 'Open Today' : 'Closed Today'}
                  </span>
                </h2>
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: 12.5,
                    color: isShopOpen ? 'var(--text-secondary)' : 'var(--status-danger-text)',
                  }}
                >
                  {!isShopOpen
                    ? `${shopName} is currently closed today${activeShopRecord?.statusUpdatedAt ? ` (updated ${formatDateTime(activeShopRecord.statusUpdatedAt)})` : ''}. Pickup orders are paused until the shop reopens.`
                    : isShopkeeperPreview
                    ? 'Previewing your shop as customers see it (read-only).'
                    : 'Check live prices and add items to your cart so the shopkeeper can keep your order ready before you arrive.'}
                </p>
              </div>

              {!isShopkeeperPreview && shops.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                  }}
                >
                  <Store size={14} style={{ color: 'var(--text-muted)' }} />
                  <select
                    id="customer-shop-select"
                    className="select"
                    style={{ width: 190, padding: '6px 10px', fontSize: 12.5 }}
                    value={activeShopId}
                    onChange={(e) => handleSelectShopClean(e.target.value)}
                    aria-label="My visited shops"
                    title="Only shops you have visited appear here"
                  >
                    {shops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  {onAddVisitedShop && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setShowAddShopBar((p) => !p);
                        setAddShopError(null);
                      }}
                      title="Add another shop you visited via share link or Shop ID"
                    >
                      <Plus size={13} />
                      Add Shop
                    </button>
                  )}
                </div>
              )}
            </div>

            {!isShopkeeperPreview && showAddShopBar && onAddVisitedShop && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!addShopInput.trim() || addShopBusy) return;
                  setAddShopError(null);
                  setAddShopBusy(true);
                  try {
                    await onAddVisitedShop(addShopInput);
                    setAddShopInput('');
                    setShowAddShopBar(false);
                  } catch (err) {
                    setAddShopError(
                      err instanceof Error ? err.message : 'Could not add shop.'
                    );
                  } finally {
                    setAddShopBusy(false);
                  }
                }}
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ flex: '1 1 240px', padding: '6px 10px', fontSize: 12.5 }}
                  placeholder="Paste shop link or Shop ID to add a shop you visited"
                  value={addShopInput}
                  onChange={(e) => setAddShopInput(e.target.value)}
                  autoFocus
                />
                <button
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={addShopBusy || !addShopInput.trim()}
                >
                  {addShopBusy ? 'Adding...' : 'Add'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setShowAddShopBar(false)}
                >
                  Cancel
                </button>
                {addShopError && (
                  <div
                    role="alert"
                    style={{ width: '100%', fontSize: 12, color: 'var(--status-danger-text)' }}
                  >
                    {addShopError}
                  </div>
                )}
              </form>
            )}

            {!isShopkeeperPreview && shops.length > 1 && (
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  My Visited Shops:
                </span>
                {shops.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`pill ${activeShopId === s.id ? 'active' : ''}`}
                    onClick={() => handleSelectShopClean(s.id)}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="pos-toolbar">
              <div
                className="input-with-icon"
                style={{ flex: 1, minWidth: 220 }}
              >
                <Search size={15} className="input-icon" />
                <input
                  id="customer-stock-search"
                  type="text"
                  className="input"
                  placeholder="Search items by name or category..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {!isShopkeeperPreview && cartLines.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setOrderPhone((curr) => curr || userPhone);
                    setOrderName((curr) => curr || userName);
                    setCartOpen(true);
                  }}
                >
                  <ShoppingBag size={15} />
                  Cart ({cartTotalUnits}) · {formatCurrency(cartEstimatedTotal)}
                </button>
              )}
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
              <div
                className="surface"
                style={{
                  padding: '32px 20px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 13.5,
                }}
              >
                No matching items found in {shopName}.
              </div>
            ) : (
              <div className="product-grid">
                {filteredProducts.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.lowStockThreshold;
                  const inCart = effectiveCart[p.id] ?? 0;

                  return (
                    <div
                      key={p.id}
                      className="product-card"
                      style={{ cursor: 'default' }}
                    >
                      <div>
                        <div className="product-name">{p.name}</div>
                        <div className="product-sku">
                          {p.category} · {p.unit}
                        </div>
                      </div>
                      <div
                        className="product-card-bottom"
                        style={{ alignItems: 'center' }}
                      >
                        <div>
                          <div className="product-price tabular-nums">
                            {formatCurrency(p.price)}
                          </div>
                          {isOut ? (
                            <span
                              className="badge badge-danger"
                              style={{ marginTop: 4 }}
                            >
                              Out of Stock
                            </span>
                          ) : isLow ? (
                            <span
                              className="badge badge-warn"
                              style={{ marginTop: 4 }}
                            >
                              {p.stock} left
                            </span>
                          ) : (
                            <span
                              className="badge badge-ok"
                              style={{ marginTop: 4 }}
                            >
                              {p.stock} available
                            </span>
                          )}
                        </div>

                        {!isShopkeeperPreview && !isOut && isShopOpen && (
                          <div>
                            {inCart === 0 ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => addToPickupCart(p)}
                                aria-label={`Add ${p.name} to cart`}
                              >
                                <Plus size={13} />
                                Add
                              </button>
                            ) : (
                              <div className="qty-stepper">
                                <button
                                  type="button"
                                  onClick={() => updatePickupQty(p, inCart - 1)}
                                  aria-label="Decrease quantity"
                                >
                                  <Minus size={12} />
                                </button>
                                <span
                                  className="mono tabular-nums"
                                  style={{
                                    minWidth: 26,
                                    textAlign: 'center',
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                  }}
                                >
                                  {inCart}
                                </span>
                                <button
                                  type="button"
                                  disabled={inCart >= p.stock}
                                  onClick={() => updatePickupQty(p, inCart + 1)}
                                  aria-label="Increase quantity"
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sticky Bottom Pickup Cart Bar */}
          {!isShopkeeperPreview && cartLines.length > 0 && (
            <div
              style={{
                position: 'fixed',
                bottom: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 40,
                width: 'min(calc(100% - 32px), 560px)',
                padding: '10px 14px',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.65)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>
                  {cartTotalUnits} {cartTotalUnits === 1 ? 'item' : 'items'} in
                  Pickup Cart
                </div>
                <div
                  className="mono tabular-nums"
                  style={{ fontSize: 12, color: 'var(--text-secondary)' }}
                >
                  Est. {formatCurrency(cartEstimatedTotal)} · {shopName}
                </div>
              </div>
              <button
                id="customer-open-cart-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setOrderPhone((curr) => curr || userPhone);
                  setOrderName((curr) => curr || userName);
                  setCartOpen(true);
                }}
              >
                <ShoppingBag size={15} />
                Review &amp; Order
              </button>
            </div>
          )}

          {/* Pickup Order Checkout Modal */}
          {cartOpen && !isShopkeeperPreview && (
            <div
              className="modal-backdrop"
              onClick={() => setCartOpen(false)}
            >
              <div
                className="modal-card"
                role="dialog"
                aria-modal="true"
                aria-label="Pickup Order Cart"
                style={{ maxWidth: 540 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="modal-header">
                  <div>
                    <h3 className="modal-title">Pickup Order — {shopName}</h3>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      No online payment — pay when you pick up at the shop.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost btn-icon"
                    onClick={() => setCartOpen(false)}
                    aria-label="Close"
                  >
                    <X size={16} />
                  </button>
                </div>

                <form onSubmit={(e) => void handlePlaceOrderSubmit(e)}>
                  <div className="modal-body">
                    {cartLines.length === 0 ? (
                      <div
                        style={{
                          padding: 20,
                          textAlign: 'center',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Your pickup cart is empty.
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            maxHeight: 210,
                            overflowY: 'auto',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '4px 12px',
                            background: 'var(--bg-base)',
                          }}
                        >
                          {cartLines.map((line) => {
                            const product = products.find(
                              (p) => p.id === line.productId
                            );
                            if (!product) return null;
                            return (
                              <div key={line.productId} className="cart-row">
                                <div style={{ minWidth: 0 }}>
                                  <div
                                    style={{ fontWeight: 500, fontSize: 13 }}
                                  >
                                    {line.name}
                                  </div>
                                  <div
                                    className="mono"
                                    style={{
                                      fontSize: 11,
                                      color: 'var(--text-muted)',
                                    }}
                                  >
                                    {formatCurrency(line.price)} / {line.unit}
                                  </div>
                                </div>
                                <div className="qty-stepper">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updatePickupQty(product, line.qty - 1)
                                    }
                                    aria-label="Decrease quantity"
                                  >
                                    <Minus size={12} />
                                  </button>
                                  <span
                                    className="mono tabular-nums"
                                    style={{
                                      minWidth: 26,
                                      textAlign: 'center',
                                      fontSize: 12.5,
                                    }}
                                  >
                                    {line.qty}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={line.qty >= product.stock}
                                    onClick={() =>
                                      updatePickupQty(product, line.qty + 1)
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
                                    gap: 6,
                                  }}
                                >
                                  <span
                                    className="mono tabular-nums"
                                    style={{
                                      fontWeight: 600,
                                      fontSize: 13,
                                      minWidth: 56,
                                      textAlign: 'right',
                                    }}
                                  >
                                    {formatCurrency(line.total)}
                                  </span>
                                  <button
                                    type="button"
                                    className="btn-ghost btn-icon"
                                    onClick={() => updatePickupQty(product, 0)}
                                    aria-label="Remove item"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="form-grid-2">
                          <div>
                            <label className="field-label">Your Name</label>
                            <input
                              type="text"
                              className="input"
                              placeholder="Enter your full name"
                              value={orderName}
                              onChange={(e) => setOrderName(e.target.value)}
                            />
                          </div>
                          <div>
                            <label className="field-label">
                              Mobile Number *
                            </label>
                            <input
                              id="customer-order-phone"
                              type="tel"
                              inputMode="numeric"
                              className="input"
                              placeholder="10-digit mobile number"
                              value={orderPhone}
                              onChange={(e) => setOrderPhone(e.target.value)}
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="field-label">
                            Pickup Note (Optional)
                          </label>
                          <input
                            id="customer-order-note"
                            type="text"
                            className="input"
                            placeholder="e.g. Coming at 6:30 pm, pack separately"
                            value={orderNote}
                            onChange={(e) => setOrderNote(e.target.value)}
                            maxLength={200}
                          />
                        </div>

                        <div className="summary-total">
                          <span>Estimated Total</span>
                          <span className="mono tabular-nums">
                            {formatCurrency(cartEstimatedTotal)}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                          }}
                        >
                          Final bill will be generated by {shopName} using live
                          prices and stock at pickup.
                        </div>
                      </>
                    )}

                    {!emailVerified && (
                      <div
                        role="alert"
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--status-warn-bg)',
                          border: '1px solid var(--status-warn-border)',
                          color: 'var(--status-warn-text)',
                          fontSize: 12,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>
                          Verify your email ({formatAccountLabel(userEmail)}) to place a pickup
                          order.
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={sendingVerify}
                          onClick={async () => {
                            setSendingVerify(true);
                            try {
                              await onResendVerification();
                            } finally {
                              setSendingVerify(false);
                            }
                          }}
                        >
                          {sendingVerify ? 'Sending...' : 'Resend Email'}
                        </button>
                      </div>
                    )}

                    {orderError && (
                      <div
                        role="alert"
                        style={{
                          fontSize: 12.5,
                          color: 'var(--status-danger-text)',
                        }}
                      >
                        {orderError}
                      </div>
                    )}
                  </div>

                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setCartOpen(false)}
                    >
                      Continue Browsing
                    </button>
                    <button
                      id="customer-place-order-btn"
                      type="submit"
                      className="btn btn-primary"
                      disabled={
                        cartLines.length === 0 ||
                        orderBusy ||
                        !emailVerified ||
                        !isShopOpen
                      }
                    >
                      <ShoppingBag size={14} />
                      {orderBusy ? 'Sending Order...' : 'Place Pickup Order'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
