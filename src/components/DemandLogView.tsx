import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  TrendingUp,
  PackageCheck,
  Trash2,
  BellRing,
  MessageCircle,
} from 'lucide-react';
import type { RequestStatus, UnavailableRequest } from '../types';
import { buildWhatsAppNotifyUrl, formatDateTime } from '../utils/storage';

interface DemandLogViewProps {
  requests: UnavailableRequest[];
  shopName: string;
  onOpenNewRequest: () => void;
  onIncrementDemand: (id: string) => void;
  onUpdateStatus: (id: string, status: RequestStatus) => void;
  onConvertToInventory: (req: UnavailableRequest) => void;
  onDeleteRequest: (id: string) => void;
}

export const DemandLogView: React.FC<DemandLogViewProps> = ({
  requests,
  shopName,
  onOpenNewRequest,
  onIncrementDemand,
  onUpdateStatus,
  onConvertToInventory,
  onDeleteRequest,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...requests]
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.productName.toLowerCase().includes(q) ||
          r.variantOrBrand.toLowerCase().includes(q) ||
          (r.customerPhone ?? '').toLowerCase().includes(q) ||
          (r.customerName ?? '').toLowerCase().includes(q) ||
          r.customerNote.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.demandCount - a.demandCount);
  }, [requests, query, statusFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flex: 1,
            minWidth: 260,
          }}
        >
          <div className="input-with-icon" style={{ flex: 1, maxWidth: 360 }}>
            <Search size={15} className="input-icon" />
            <input
              id="demand-search-input"
              type="text"
              className="input"
              placeholder="Search by item, phone, or customer..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="category-pills">
            {(['all', 'pending', 'ordered', 'arrived', 'stocked'] as const).map(
              (s) => (
                <button
                  key={s}
                  type="button"
                  className={`pill ${statusFilter === s ? 'active' : ''}`}
                  onClick={() => setStatusFilter(s)}
                >
                  {s === 'all'
                    ? 'All'
                    : s === 'pending'
                    ? 'Pending'
                    : s === 'ordered'
                    ? 'Ordered'
                    : s === 'arrived'
                    ? 'Arrived'
                    : 'In Stock'}
                </button>
              )
            )}
          </div>
        </div>

        <button
          id="new-demand-btn"
          type="button"
          className="btn btn-primary"
          onClick={onOpenNewRequest}
        >
          <Plus size={15} />
          Add to Notify List
        </button>
      </div>

      <div className="surface table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Requested Product</th>
              <th>Customer Phone</th>
              <th>Variant / Qty</th>
              <th>Demand</th>
              <th>Status</th>
              <th>Updated</th>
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
                  No unavailable item requests logged yet.
                </td>
              </tr>
            ) : (
              filtered.map((req) => (
                <tr key={req.id}>
                  <td>
                    <div style={{ fontWeight: 500 }}>{req.productName}</div>
                    {req.customerNote && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {req.customerNote}
                      </div>
                    )}
                  </td>
                  <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                    {req.customerPhone ? (
                      <div>
                        <div>{req.customerPhone}</div>
                        {req.customerName && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {req.customerName}
                          </div>
                        )}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {req.variantOrBrand || '—'}
                    {req.requestedQty ? ` · ${req.requestedQty}` : ''}
                  </td>
                  <td>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span className="badge mono">
                        <TrendingUp size={11} />
                        {req.demandCount}×
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Increment demand count (+1 customer)"
                        onClick={() => onIncrementDemand(req.id)}
                      >
                        +1
                      </button>
                    </div>
                  </td>
                  <td>
                    <select
                      className="select"
                      style={{ width: 138, padding: '5px 8px', fontSize: 12 }}
                      value={req.status}
                      onChange={(e) =>
                        onUpdateStatus(req.id, e.target.value as RequestStatus)
                      }
                      aria-label="Request status"
                    >
                      <option value="pending">Pending</option>
                      <option value="ordered">Ordered</option>
                      <option value="arrived">Arrived</option>
                      <option value="stocked">In Stock</option>
                    </select>
                  </td>
                  <td
                    style={{
                      color: 'var(--text-muted)',
                      fontSize: 12,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatDateTime(req.updatedAt)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {req.status !== 'arrived' && req.status !== 'stocked' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onUpdateStatus(req.id, 'arrived')}
                          title="Mark as arrived to notify the customer"
                        >
                          <BellRing size={13} />
                          Mark Arrived
                        </button>
                      )}
                      {req.customerPhone && req.status === 'arrived' && (
                        <a
                          href={buildWhatsAppNotifyUrl(
                            req.customerPhone,
                            shopName,
                            req.productName
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <MessageCircle size={13} />
                          WhatsApp
                        </a>
                      )}
                      {req.status !== 'stocked' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onConvertToInventory(req)}
                        >
                          <PackageCheck size={13} />
                          Add to Stock
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => onDeleteRequest(req.id)}
                        aria-label="Delete request"
                      >
                        <Trash2 size={14} />
                      </button>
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
