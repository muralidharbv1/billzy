import React, { useMemo, useState } from 'react';
import { Search, Printer, RotateCcw } from 'lucide-react';
import type { Bill, Product } from '../types';
import {
  formatCurrency,
  formatDateTime,
  getLocalDateKey,
} from '../utils/storage';

interface SalesHistoryViewProps {
  bills: Bill[];
  products: Product[];
  onViewBill: (bill: Bill) => void;
  onVoidBill: (billId: string) => void;
}

export const SalesHistoryView: React.FC<SalesHistoryViewProps> = ({
  bills,
  products,
  onViewBill,
  onVoidBill,
}) => {
  const [query, setQuery] = useState('');
  const [todayKey] = useState(() => getLocalDateKey());

  const todayStats = useMemo(() => {
    const completedToday = bills.filter(
      (b) =>
        b.status === 'completed' &&
        getLocalDateKey(new Date(b.createdAt)) === todayKey
    );
    const revenue = completedToday.reduce((sum, b) => sum + b.grandTotal, 0);
    const itemsSold = completedToday.reduce(
      (sum, b) => sum + b.items.reduce((s, i) => s + i.qty, 0),
      0
    );
    const lowStockCount = products.filter(
      (p) => p.stock <= p.lowStockThreshold
    ).length;

    return {
      revenue,
      billCount: completedToday.length,
      itemsSold,
      lowStockCount,
    };
  }, [bills, products, todayKey]);

  const filteredBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...bills]
      .filter((b) => {
        if (!q) return true;
        return (
          b.billNumber.toLowerCase().includes(q) ||
          (b.customerName ?? '').toLowerCase().includes(q) ||
          (b.customerPhone ?? '').toLowerCase().includes(q) ||
          (b.customerNote ?? '').toLowerCase().includes(q) ||
          b.items.some((i) => i.name.toLowerCase().includes(q))
        );
      })
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [bills, query]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Today&apos;s Revenue</div>
          <div className="kpi-value tabular-nums">
            {formatCurrency(todayStats.revenue)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Bills Generated Today</div>
          <div className="kpi-value tabular-nums">{todayStats.billCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Units Sold Today</div>
          <div className="kpi-value tabular-nums">{todayStats.itemsSold}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Low / Out-of-Stock Items</div>
          <div className="kpi-value tabular-nums">
            {todayStats.lowStockCount}
          </div>
        </div>
      </div>

      <div className="input-with-icon" style={{ maxWidth: 380 }}>
        <Search size={15} className="input-icon" />
        <input
          id="bills-search-input"
          type="text"
          className="input"
          placeholder="Search by bill number, customer, or item..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="surface table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Bill No.</th>
              <th>Date &amp; Time</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredBills.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{
                    textAlign: 'center',
                    padding: '32px 16px',
                    color: 'var(--text-muted)',
                  }}
                >
                  No bills recorded yet. Finalize a bill in Billing to see it
                  here.
                </td>
              </tr>
            ) : (
              filteredBills.map((bill) => (
                <tr key={bill.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {bill.billNumber}
                  </td>
                  <td
                    style={{
                      color: 'var(--text-secondary)',
                      fontSize: 12.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatDateTime(bill.createdAt)}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {bill.customerName || bill.customerPhone || bill.customerNote || 'Walk-in'}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {bill.items.length} item{bill.items.length !== 1 ? 's' : ''}
                  </td>
                  <td className="mono tabular-nums" style={{ fontWeight: 600 }}>
                    {formatCurrency(bill.grandTotal)}
                  </td>
                  <td>
                    {bill.status === 'voided' ? (
                      <span className="badge badge-danger">Voided</span>
                    ) : (
                      <span className="badge badge-ok">Completed</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onViewBill(bill)}
                      >
                        <Printer size={13} />
                        View / Print
                      </button>
                      {bill.status === 'completed' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Void bill ${bill.billNumber}? Stock will be restored and any linked account balance will be adjusted.`
                              )
                            ) {
                              onVoidBill(bill.id);
                            }
                          }}
                          title="Void bill and restore stock"
                        >
                          <RotateCcw size={13} />
                          Void
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
