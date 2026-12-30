import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ArrowDownLeft,
  RotateCcw,
  Receipt,
  Printer,
  Clock,
} from 'lucide-react';
import type { Bill, LedgerEntry } from '../types';
import { formatCurrency, formatDateTime, roundCurrency } from '../utils/storage';

export interface ScopedBill {
  shopId: string;
  shopName: string;
  bill: Bill;
}

export interface ScopedLedgerEntry {
  shopId: string;
  shopName: string;
  entry: LedgerEntry;
}

type HistoryCategory = 'all' | 'purchases' | 'payments' | 'reversals';

interface PurchaseRecord {
  key: string;
  shopId: string;
  shopName: string;
  billNumber: string;
  createdAt: string;
  isLegacyCredit: boolean;
  isVoided: boolean;
  bill?: Bill;
  note?: string;
  totalAmount: number;
  paidAtPurchase: number;
  laterPaymentsApplied: number;
  totalAmountPaid: number;
  amountPending: number;
  itemCount: number;
}

type TimelineItem =
  | { kind: 'purchase'; createdAt: string; key: string; data: PurchaseRecord }
  | {
      kind: 'payment';
      createdAt: string;
      key: string;
      shopName: string;
      entry: LedgerEntry;
    }
  | {
      kind: 'reversal';
      createdAt: string;
      key: string;
      shopName: string;
      entry: LedgerEntry;
    };

interface AccountHistoryPanelProps {
  bills: ScopedBill[];
  ledgerEntries: ScopedLedgerEntry[];
  showShopName?: boolean;
  onViewBill?: (bill: Bill) => void;
  emptyMessage?: string;
  maxHeight?: number;
}

export const AccountHistoryPanel: React.FC<AccountHistoryPanelProps> = ({
  bills,
  ledgerEntries,
  showShopName = false,
  onViewBill,
  emptyMessage = 'No purchase or payment history yet.',
  maxHeight,
}) => {
  const [category, setCategory] = useState<HistoryCategory>('all');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const { purchases, payments, reversals, timeline } = useMemo(() => {
    // Group by shopId so FIFO payment allocation stays strictly isolated per shop
    const shopIds = new Set<string>();
    for (const b of bills) shopIds.add(b.shopId);
    for (const l of ledgerEntries) shopIds.add(l.shopId);

    const allPurchases: PurchaseRecord[] = [];
    const allPayments: Array<{
      key: string;
      shopId: string;
      shopName: string;
      entry: LedgerEntry;
    }> = [];
    const allReversals: Array<{
      key: string;
      shopId: string;
      shopName: string;
      entry: LedgerEntry;
    }> = [];

    for (const shopId of shopIds) {
      const shopBills = bills.filter((b) => b.shopId === shopId);
      const shopEntries = ledgerEntries.filter((l) => l.shopId === shopId);

      // Total payment pool for this shop (sum of all payment ledger entries)
      let remainingPaymentPool = roundCurrency(
        shopEntries
          .filter((l) => l.entry.type === 'payment')
          .reduce((sum, l) => sum + Math.max(0, l.entry.amount), 0)
      );

      for (const l of shopEntries) {
        if (l.entry.type === 'payment') {
          allPayments.push({
            key: `pay-${shopId}-${l.entry.id}`,
            shopId,
            shopName: l.shopName,
            entry: l.entry,
          });
        } else if (l.entry.type === 'void_reversal') {
          allReversals.push({
            key: `rev-${shopId}-${l.entry.id}`,
            shopId,
            shopName: l.shopName,
            entry: l.entry,
          });
        }
      }

      const billNumbersInDocs = new Set(
        shopBills.map((b) => b.bill.billNumber)
      );

      // Collect both real bills and legacy bill_credit entries (without a matching bill doc)
      type RawPurchase = {
        key: string;
        shopId: string;
        shopName: string;
        billNumber: string;
        createdAt: string;
        isLegacyCredit: boolean;
        isVoided: boolean;
        bill?: Bill;
        note?: string;
        totalAmount: number;
        paidAtPurchase: number;
        creditAmount: number;
        itemCount: number;
      };

      const rawList: RawPurchase[] = [];

      for (const b of shopBills) {
        const qtyTotal = b.bill.items.reduce((s, item) => s + item.qty, 0);
        rawList.push({
          key: `bill-${shopId}-${b.bill.id}`,
          shopId,
          shopName: b.shopName,
          billNumber: b.bill.billNumber,
          createdAt: b.bill.createdAt,
          isLegacyCredit: false,
          isVoided: b.bill.status === 'voided',
          bill: b.bill,
          note: b.bill.customerNote,
          totalAmount: roundCurrency(b.bill.grandTotal),
          paidAtPurchase: roundCurrency(b.bill.amountPaid),
          creditAmount: roundCurrency(Math.max(0, b.bill.creditAdded)),
          itemCount: qtyTotal,
        });
      }

      for (const l of shopEntries) {
        if (l.entry.type !== 'bill_credit') continue;
        if (l.entry.billNumber && billNumbersInDocs.has(l.entry.billNumber)) {
          continue;
        }
        const creditAmt = roundCurrency(Math.max(0, l.entry.amount));
        rawList.push({
          key: `legacy-${shopId}-${l.entry.id}`,
          shopId,
          shopName: l.shopName,
          billNumber: l.entry.billNumber || 'Account Charge',
          createdAt: l.entry.createdAt,
          isLegacyCredit: true,
          isVoided: false,
          note: l.entry.note,
          totalAmount: creditAmt,
          paidAtPurchase: 0,
          creditAmount: creditAmt,
          itemCount: 0,
        });
      }

      // Allocate later payments oldest-first (FIFO) across non-voided credit balances
      rawList.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

      for (const p of rawList) {
        if (p.isVoided) {
          allPurchases.push({
            key: p.key,
            shopId: p.shopId,
            shopName: p.shopName,
            billNumber: p.billNumber,
            createdAt: p.createdAt,
            isLegacyCredit: p.isLegacyCredit,
            isVoided: true,
            bill: p.bill,
            note: p.note,
            totalAmount: p.totalAmount,
            paidAtPurchase: 0,
            laterPaymentsApplied: 0,
            totalAmountPaid: 0,
            amountPending: 0,
            itemCount: p.itemCount,
          });
          continue;
        }

        const laterPaid =
          p.creditAmount > 0 && remainingPaymentPool > 0
            ? roundCurrency(Math.min(p.creditAmount, remainingPaymentPool))
            : 0;
        remainingPaymentPool = roundCurrency(
          Math.max(0, remainingPaymentPool - laterPaid)
        );

        const totalPaid = roundCurrency(
          Math.min(p.totalAmount, p.paidAtPurchase + laterPaid)
        );
        const pending = roundCurrency(Math.max(0, p.totalAmount - totalPaid));

        allPurchases.push({
          key: p.key,
          shopId: p.shopId,
          shopName: p.shopName,
          billNumber: p.billNumber,
          createdAt: p.createdAt,
          isLegacyCredit: p.isLegacyCredit,
          isVoided: false,
          bill: p.bill,
          note: p.note,
          totalAmount: p.totalAmount,
          paidAtPurchase: p.paidAtPurchase,
          laterPaymentsApplied: laterPaid,
          totalAmountPaid: totalPaid,
          amountPending: pending,
          itemCount: p.itemCount,
        });
      }
    }

    const byNewest = (a: { createdAt: string }, b: { createdAt: string }) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

    allPurchases.sort(byNewest);
    allPayments.sort((a, b) =>
      new Date(b.entry.createdAt).getTime() -
      new Date(a.entry.createdAt).getTime()
    );
    allReversals.sort((a, b) =>
      new Date(b.entry.createdAt).getTime() -
      new Date(a.entry.createdAt).getTime()
    );

    const unified: TimelineItem[] = [
      ...allPurchases.map((p): TimelineItem => ({
        kind: 'purchase',
        createdAt: p.createdAt,
        key: p.key,
        data: p,
      })),
      ...allPayments.map((p): TimelineItem => ({
        kind: 'payment',
        createdAt: p.entry.createdAt,
        key: p.key,
        shopName: p.shopName,
        entry: p.entry,
      })),
      ...allReversals.map((r): TimelineItem => ({
        kind: 'reversal',
        createdAt: r.entry.createdAt,
        key: r.key,
        shopName: r.shopName,
        entry: r.entry,
      })),
    ].sort(byNewest);

    return {
      purchases: allPurchases,
      payments: allPayments,
      reversals: allReversals,
      timeline: unified,
    };
  }, [bills, ledgerEntries]);

  const visibleItems = useMemo(() => {
    if (category === 'purchases') {
      return timeline.filter((t) => t.kind === 'purchase' && !t.data.isVoided);
    }
    if (category === 'payments') {
      return timeline.filter((t) => t.kind === 'payment');
    }
    if (category === 'reversals') {
      return timeline.filter(
        (t) =>
          t.kind === 'reversal' || (t.kind === 'purchase' && t.data.isVoided)
      );
    }
    return timeline;
  }, [timeline, category]);

  const activePurchaseCount = purchases.filter((p) => !p.isVoided).length;
  const reversalCount =
    reversals.length + purchases.filter((p) => p.isVoided).length;

  const renderPurchaseCard = (p: PurchaseRecord) => {
    const isOpen = Boolean(expandedKeys[p.key]);
    const statusBadge = p.isVoided ? (
      <span className="badge badge-danger">Voided</span>
    ) : p.amountPending <= 0 ? (
      <span className="badge badge-ok">Paid</span>
    ) : p.totalAmountPaid > 0 ? (
      <span className="badge badge-warn">Partial</span>
    ) : (
      <span className="badge badge-warn">Pending</span>
    );

    return (
      <div
        key={p.key}
        className={`purchase-card ${isOpen ? 'is-open' : ''}`}
      >
        <button
          type="button"
          className="purchase-card-btn"
          onClick={() => toggleExpand(p.key)}
          aria-expanded={isOpen}
        >
          <div className="purchase-card-meta">
            <div className="purchase-card-title">
              {isOpen ? (
                <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
              ) : (
                <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
              )}
              <Receipt size={13} style={{ color: 'var(--text-secondary)' }} />
              <span className="mono">{p.billNumber}</span>
              {statusBadge}
              {showShopName && (
                <span
                  className="badge"
                  style={{ fontWeight: 500, fontSize: 11 }}
                >
                  {p.shopName}
                </span>
              )}
            </div>
            <div className="purchase-card-sub">
              <span
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Clock size={11} />
                {formatDateTime(p.createdAt)}
              </span>
              {p.bill && (
                <span>
                  · {p.bill.items.length} line
                  {p.bill.items.length === 1 ? '' : 's'} ({p.itemCount}{' '}
                  {p.itemCount === 1 ? 'unit' : 'units'})
                </span>
              )}
              {p.isLegacyCredit && <span>· Previous account bill</span>}
            </div>
          </div>

          <div className="purchase-amounts">
            <div className="purchase-amt">
              <span className="purchase-amt-label">Total Amount</span>
              <span className="purchase-amt-val tabular-nums">
                {formatCurrency(p.totalAmount)}
              </span>
            </div>
            <div className="purchase-amt">
              <span className="purchase-amt-label">Total Paid</span>
              <span className="purchase-amt-val tabular-nums is-paid">
                {formatCurrency(p.totalAmountPaid)}
              </span>
            </div>
            <div className="purchase-amt">
              <span className="purchase-amt-label">Pending</span>
              <span
                className={`purchase-amt-val tabular-nums ${
                  p.amountPending > 0 ? 'is-pending' : ''
                }`}
              >
                {formatCurrency(p.amountPending)}
              </span>
            </div>
          </div>
        </button>

        {isOpen && (
          <div className="purchase-detail">
            {p.bill && p.bill.items.length > 0 ? (
              <div className="table-wrap" style={{ margin: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Item Purchased</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Unit Price</th>
                      <th style={{ textAlign: 'right' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.bill.items.map((item, idx) => (
                      <tr key={`${item.productId}-${idx}`}>
                        <td>
                          <div style={{ fontWeight: 500, fontSize: 12.5 }}>
                            {item.name}
                          </div>
                          <div
                            className="mono"
                            style={{ fontSize: 11, color: 'var(--text-muted)' }}
                          >
                            {item.sku ? `${item.sku} · ` : ''}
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
            ) : (
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                  padding: '6px 2px',
                }}
              >
                Itemized product list is not available for this earlier entry.
                {p.note ? ` Note: ${p.note}` : ''}
              </div>
            )}

            <div className="purchase-breakdown">
              {p.bill && (
                <>
                  <div className="purchase-breakdown-row">
                    <span>Subtotal</span>
                    <span className="mono tabular-nums">
                      {formatCurrency(p.bill.subtotal)}
                    </span>
                  </div>
                  {p.bill.discountAmount > 0 && (
                    <div className="purchase-breakdown-row">
                      <span>
                        Discount
                        {p.bill.discountType === 'percent'
                          ? ` (${p.bill.discountValue}%)`
                          : ''}
                      </span>
                      <span className="mono tabular-nums">
                        -{formatCurrency(p.bill.discountAmount)}
                      </span>
                    </div>
                  )}
                  {p.bill.gstEnabled && p.bill.gstAmount > 0 && (
                    <div className="purchase-breakdown-row">
                      <span>GST ({p.bill.gstPercent}%)</span>
                      <span className="mono tabular-nums">
                        {formatCurrency(p.bill.gstAmount)}
                      </span>
                    </div>
                  )}
                </>
              )}

              <div className="purchase-breakdown-row is-total">
                <span>Total Amount</span>
                <span className="mono tabular-nums">
                  {formatCurrency(p.totalAmount)}
                </span>
              </div>
              {!p.isVoided && p.paidAtPurchase > 0 && p.laterPaymentsApplied > 0 && (
                <>
                  <div className="purchase-breakdown-row">
                    <span>Paid at Purchase</span>
                    <span className="mono tabular-nums">
                      {formatCurrency(p.paidAtPurchase)}
                    </span>
                  </div>
                  <div className="purchase-breakdown-row">
                    <span>Later Payments Applied</span>
                    <span className="mono tabular-nums">
                      {formatCurrency(p.laterPaymentsApplied)}
                    </span>
                  </div>
                </>
              )}
              <div className="purchase-breakdown-row">
                <span>Total Amount Paid</span>
                <span
                  className="mono tabular-nums"
                  style={{ color: 'var(--status-ok-text)', fontWeight: 600 }}
                >
                  {formatCurrency(p.totalAmountPaid)}
                </span>
              </div>
              <div className="purchase-breakdown-row">
                <span>Amount Pending</span>
                <span
                  className="mono tabular-nums"
                  style={{
                    color:
                      p.amountPending > 0
                        ? 'var(--status-warn-text)'
                        : 'var(--text-primary)',
                    fontWeight: 600,
                  }}
                >
                  {formatCurrency(p.amountPending)}
                </span>
              </div>
              {p.note && p.bill && (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  Note: {p.note}
                </div>
              )}
            </div>

            {p.bill && onViewBill && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onViewBill(p.bill as Bill)}
                >
                  <Printer size={13} />
                  View / Print Receipt
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="category-pills" role="tablist" aria-label="History category">
        <button
          type="button"
          role="tab"
          aria-selected={category === 'all'}
          className={`pill ${category === 'all' ? 'active' : ''}`}
          onClick={() => setCategory('all')}
        >
          All History
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={category === 'purchases'}
          className={`pill ${category === 'purchases' ? 'active' : ''}`}
          onClick={() => setCategory('purchases')}
        >
          Purchases ({activePurchaseCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={category === 'payments'}
          className={`pill ${category === 'payments' ? 'active' : ''}`}
          onClick={() => setCategory('payments')}
        >
          Payments ({payments.length})
        </button>
        {reversalCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={category === 'reversals'}
            className={`pill ${category === 'reversals' ? 'active' : ''}`}
            onClick={() => setCategory('reversals')}
          >
            Voided / Reversals ({reversalCount})
          </button>
        )}
      </div>

      <div
        className="ledger-list"
        style={
          maxHeight
            ? { maxHeight, overflowY: 'auto', paddingRight: 2 }
            : undefined
        }
      >
        {visibleItems.length === 0 ? (
          <div
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 13,
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-base)',
            }}
          >
            {emptyMessage}
          </div>
        ) : (
          visibleItems.map((item) => {
            if (item.kind === 'purchase') {
              return renderPurchaseCard(item.data);
            }

            if (item.kind === 'payment') {
              return (
                <div key={item.key} className="ledger-event-row">
                  <div className="purchase-card-meta">
                    <div className="purchase-card-title">
                      <ArrowDownLeft
                        size={14}
                        style={{ color: 'var(--status-ok-text)' }}
                      />
                      <span>Payment Received</span>
                      <span className="badge badge-ok">Payment</span>
                      {showShopName && (
                        <span
                          className="badge"
                          style={{ fontWeight: 500, fontSize: 11 }}
                        >
                          {item.shopName}
                        </span>
                      )}
                    </div>
                    <div className="purchase-card-sub">
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Clock size={11} />
                        {formatDateTime(item.entry.createdAt)}
                      </span>
                      {item.entry.note && (
                        <span>· {item.entry.note}</span>
                      )}
                    </div>
                  </div>
                  <div
                    className="purchase-amounts"
                    style={{ gridTemplateColumns: 'repeat(2, minmax(96px, auto))' }}
                  >
                    <div className="purchase-amt">
                      <span className="purchase-amt-label">Amount Paid</span>
                      <span className="purchase-amt-val tabular-nums is-paid">
                        +{formatCurrency(item.entry.amount)}
                      </span>
                    </div>
                    <div className="purchase-amt">
                      <span className="purchase-amt-label">Balance After</span>
                      <span className="purchase-amt-val tabular-nums">
                        {formatCurrency(item.entry.balanceAfter)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={item.key} className="ledger-event-row">
                <div className="purchase-card-meta">
                  <div className="purchase-card-title">
                    <RotateCcw
                      size={13}
                      style={{ color: 'var(--status-danger-text)' }}
                    />
                    <span>
                      {item.entry.note ||
                        `Reversal for ${item.entry.billNumber ?? 'bill'}`}
                    </span>
                    <span className="badge badge-danger">Reversal</span>
                    {showShopName && (
                      <span
                        className="badge"
                        style={{ fontWeight: 500, fontSize: 11 }}
                      >
                        {item.shopName}
                      </span>
                    )}
                  </div>
                  <div className="purchase-card-sub">
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Clock size={11} />
                      {formatDateTime(item.entry.createdAt)}
                    </span>
                  </div>
                </div>
                <div
                  className="purchase-amounts"
                  style={{ gridTemplateColumns: 'repeat(2, minmax(96px, auto))' }}
                >
                  <div className="purchase-amt">
                    <span className="purchase-amt-label">Reversed</span>
                    <span className="purchase-amt-val tabular-nums">
                      -{formatCurrency(item.entry.amount)}
                    </span>
                  </div>
                  <div className="purchase-amt">
                    <span className="purchase-amt-label">Balance After</span>
                    <span className="purchase-amt-val tabular-nums">
                      {formatCurrency(item.entry.balanceAfter)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
