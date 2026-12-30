import React, { useMemo, useState } from 'react';
import { Search, Wallet, Phone, Mail, X, Check, Link2, ShieldCheck } from 'lucide-react';
import type {
  Bill,
  Customer,
  LedgerEntry,
  MembershipRequest,
  PhoneLinkRequest,
} from '../types';
import { formatCurrency, formatDateTime } from '../utils/storage';
import {
  AccountHistoryPanel,
  type ScopedBill,
  type ScopedLedgerEntry,
} from './AccountHistoryPanel';
import { ShopkeeperMembershipQueue } from './MembershipPanel';

interface AccountsViewProps {
  shopId: string;
  shopName: string;
  paymentQrDataUrl?: string;
  upiId?: string;
  customers: Customer[];
  bills: Bill[];
  ledger: LedgerEntry[];
  linkRequests: PhoneLinkRequest[];
  membershipRequests: MembershipRequest[];
  onApproveMembership: (req: MembershipRequest, feePaid: number) => void;
  onDeclineMembership: (req: MembershipRequest) => void;
  onLoadKycProof: (uid: string) => Promise<string | null>;
  onApproveLinkRequest: (req: PhoneLinkRequest) => void;
  onDeclineLinkRequest: (req: PhoneLinkRequest) => void;
  onRecordPayment: (phone: string, amount: number, note: string) => void;
  onViewBill: (bill: Bill) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  shopId,
  shopName,
  paymentQrDataUrl,
  upiId,
  customers,
  bills,
  ledger,
  linkRequests,
  membershipRequests,
  onApproveMembership,
  onDeclineMembership,
  onLoadKycProof,
  onApproveLinkRequest,
  onDeclineLinkRequest,
  onRecordPayment,
  onViewBill,
}) => {
  const [query, setQuery] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');

  const pendingLinks = useMemo(
    () => linkRequests.filter((r) => r.status === 'pending'),
    [linkRequests]
  );

  const stats = useMemo(() => {
    const totalAmount = customers.reduce((sum, c) => sum + c.totalBilled, 0);
    const totalPaid = customers.reduce((sum, c) => sum + c.totalPaid, 0);
    const totalPending = customers.reduce(
      (sum, c) => sum + Math.max(0, c.balanceDue),
      0
    );
    const dueCustomers = customers.filter((c) => c.balanceDue > 0).length;
    return { totalAmount, totalPaid, totalPending, dueCustomers };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...customers]
      .filter((c) => {
        if (onlyDue && c.balanceDue <= 0) return false;
        if (!q) return true;
        return (
          c.phone.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          (c.customerEmail?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [customers, query, onlyDue]);

  const activeCustomer = useMemo(
    () => customers.find((c) => c.phone === selectedPhone) ?? null,
    [customers, selectedPhone]
  );

  const customerBills = useMemo<ScopedBill[]>(() => {
    if (!selectedPhone) return [];
    return bills
      .filter((b) => b.customerPhone === selectedPhone)
      .map((bill) => ({ shopId, shopName, bill }));
  }, [bills, selectedPhone, shopId, shopName]);

  const customerLedger = useMemo<ScopedLedgerEntry[]>(() => {
    if (!selectedPhone) return [];
    return ledger
      .filter((l) => l.customerPhone === selectedPhone)
      .map((entry) => ({ shopId, shopName, entry }));
  }, [ledger, selectedPhone, shopId, shopName]);

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    const amt = Math.max(0, Number(payAmount) || 0);
    if (amt <= 0) return;
    onRecordPayment(
      activeCustomer.phone,
      amt,
      payNote.trim() || 'Payment received at counter'
    );
    setPayAmount('');
    setPayNote('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ShopkeeperMembershipQueue
        shopName={shopName}
        paymentQrDataUrl={paymentQrDataUrl}
        upiId={upiId}
        requests={membershipRequests}
        customers={customers}
        onApprove={onApproveMembership}
        onDecline={onDeclineMembership}
        onLoadProof={onLoadKycProof}
      />

      {pendingLinks.length > 0 && (
        <section
          className="surface"
          style={{
            padding: 16,
            borderColor: 'var(--status-warn-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--status-warn-text)',
            }}
          >
            <Link2 size={15} />
            Customer Phone Link Requests ({pendingLinks.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pendingLinks.map((req) => {
              const existing = customers.find((c) => c.phone === req.phone);
              const existingEmail = existing?.customerEmail?.toLowerCase() ?? '';
              const hasDifferentEmail =
                Boolean(existingEmail) &&
                existingEmail !== req.customerEmail.toLowerCase();
              return (
                <div
                  key={req.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-base)',
                    border: hasDifferentEmail
                      ? '1px solid var(--status-danger-border)'
                      : '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 16,
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                      }}
                    >
                      {req.phone}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {req.customerName || 'Customer'} ·{' '}
                      <span className="mono">{req.customerEmail}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      Requested {formatDateTime(req.createdAt)}
                    </div>
                    {hasDifferentEmail && (
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 11.5,
                          color: 'var(--status-danger-text)',
                          fontWeight: 500,
                        }}
                      >
                        Warning: already linked to {existingEmail}. Only approve
                        if you verified this customer in person.
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'var(--status-ok-bg)',
                        borderColor: 'var(--status-ok-border)',
                        color: 'var(--status-ok-text)',
                        fontWeight: 600,
                      }}
                      onClick={() => onApproveLinkRequest(req)}
                    >
                      <Check size={14} />
                      Approve
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'var(--status-danger-bg)',
                        borderColor: 'var(--status-danger-border)',
                        color: 'var(--status-danger-text)',
                      }}
                      onClick={() => onDeclineLinkRequest(req)}
                    >
                      <X size={14} />
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Total Amount</div>
          <div className="kpi-value tabular-nums">
            {formatCurrency(stats.totalAmount)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Amount Paid</div>
          <div
            className="kpi-value tabular-nums"
            style={{ color: 'var(--status-ok-text)' }}
          >
            {formatCurrency(stats.totalPaid)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Amount Pending</div>
          <div
            className="kpi-value tabular-nums"
            style={{
              color:
                stats.totalPending > 0
                  ? 'var(--status-warn-text)'
                  : 'var(--text-primary)',
            }}
          >
            {formatCurrency(stats.totalPending)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Customers with Due</div>
          <div className="kpi-value tabular-nums">{stats.dueCustomers}</div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="input-with-icon" style={{ flex: 1, maxWidth: 380 }}>
          <Search size={15} className="input-icon" />
          <input
            id="accounts-search-input"
            type="text"
            className="input"
            placeholder="Search customer by name, phone, or email..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="category-pills">
          <button
            type="button"
            className={`pill ${!onlyDue ? 'active' : ''}`}
            onClick={() => setOnlyDue(false)}
          >
            All Customers
          </button>
          <button
            type="button"
            className={`pill ${onlyDue ? 'active' : ''}`}
            onClick={() => setOnlyDue(true)}
          >
            Pending Dues Only
          </button>
        </div>
      </div>

      <div className="surface table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Visits</th>
              <th>Total Amount</th>
              <th>Total Amount Paid</th>
              <th>Amount Pending</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{
                    textAlign: 'center',
                    padding: '32px 16px',
                    color: 'var(--text-muted)',
                  }}
                >
                  No customer accounts found. Enter a customer&apos;s phone
                  number on a bill to create one automatically.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.phone}>
                  <td>
                    <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>{c.name || 'Customer'}</span>
                      {c.membershipStatus === 'active' && (
                        <span className="badge badge-ok" style={{ fontSize: 10.5 }}>
                          <ShieldCheck size={10} />
                          Member · {c.rewardPoints ?? 0} pts
                        </span>
                      )}
                    </div>
                    {c.customerEmail && (
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-muted)',
                          marginTop: 1,
                        }}
                      >
                        {c.customerEmail}
                      </div>
                    )}
                  </td>
                  <td
                    className="mono"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {c.phone}
                  </td>
                  <td className="mono tabular-nums">{c.visitCount}</td>
                  <td className="mono tabular-nums">
                    {formatCurrency(c.totalBilled)}
                  </td>
                  <td
                    className="mono tabular-nums"
                    style={{ color: 'var(--status-ok-text)' }}
                  >
                    {formatCurrency(c.totalPaid)}
                  </td>
                  <td className="mono tabular-nums">
                    {c.balanceDue > 0 ? (
                      <span className="badge badge-warn">
                        Due {formatCurrency(c.balanceDue)}
                      </span>
                    ) : (
                      <span className="badge badge-ok">Settled</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSelectedPhone(c.phone);
                        setPayAmount(
                          c.balanceDue > 0 ? String(c.balanceDue) : ''
                        );
                        setPayNote('');
                      }}
                    >
                      <Wallet size={13} />
                      {c.balanceDue > 0 ? 'Settle / History' : 'View History'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {activeCustomer && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedPhone(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={`${activeCustomer.name || 'Customer'}'s Account History`}
            style={{ maxWidth: 780 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 className="modal-title">
                  {activeCustomer.name || 'Customer'}&apos;s Account History
                </h3>
                <div
                  className="mono"
                  style={{
                    fontSize: 12,
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    marginTop: 3,
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Phone size={11} />
                    {activeCustomer.phone}
                  </span>
                  {activeCustomer.customerEmail && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Mail size={11} />
                      {activeCustomer.customerEmail}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost btn-icon"
                onClick={() => setSelectedPhone(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="summary-strip-3">
                <div className="summary-tile">
                  <div className="summary-tile-label">Total Amount</div>
                  <div className="summary-tile-value tabular-nums">
                    {formatCurrency(activeCustomer.totalBilled)}
                  </div>
                </div>
                <div className="summary-tile">
                  <div className="summary-tile-label">Total Amount Paid</div>
                  <div className="summary-tile-value tabular-nums is-paid">
                    {formatCurrency(activeCustomer.totalPaid)}
                  </div>
                </div>
                <div className="summary-tile">
                  <div className="summary-tile-label">Amount Pending</div>
                  <div
                    className={`summary-tile-value tabular-nums ${
                      activeCustomer.balanceDue > 0 ? 'is-pending' : ''
                    }`}
                  >
                    {formatCurrency(activeCustomer.balanceDue)}
                  </div>
                </div>
              </div>

              {activeCustomer.balanceDue > 0 && (
                <form
                  onSubmit={handlePaySubmit}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-end',
                    flexWrap: 'wrap',
                    padding: 12,
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-base)',
                  }}
                >
                  <div style={{ flex: '1 1 130px' }}>
                    <label className="field-label">Receive Payment (₹)</label>
                    <input
                      type="number"
                      min={0.01}
                      max={activeCustomer.balanceDue}
                      step="0.01"
                      className="input"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ flex: '2 1 200px' }}>
                    <label className="field-label">
                      Payment Mode / Note (Optional)
                    </label>
                    <input
                      type="text"
                      className="input"
                      placeholder="e.g. Cash / UPI paid at counter"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary">
                    <Check size={14} />
                    Record Payment
                  </button>
                </form>
              )}

              <AccountHistoryPanel
                bills={customerBills}
                ledgerEntries={customerLedger}
                onViewBill={(bill) => {
                  setSelectedPhone(null);
                  onViewBill(bill);
                }}
                emptyMessage="No purchases or payments recorded for this customer yet."
                maxHeight={360}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
