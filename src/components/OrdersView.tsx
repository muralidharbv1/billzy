import React, { useMemo, useState } from 'react';
import {
  ShoppingBag,
  Clock,
  Phone,
  Check,
  PackageCheck,
  Receipt,
  MessageCircle,
  X,
} from 'lucide-react';
import type { CustomerOrder, OrderStatus } from '../types';
import {
  buildWhatsAppOrderReadyUrl,
  formatCurrency,
  formatDateTime,
} from '../utils/storage';

type OrderFilter =
  | 'active'
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

interface OrdersViewProps {
  orders: CustomerOrder[];
  shopName: string;
  onUpdateStatus: (order: CustomerOrder, status: OrderStatus) => void;
  onLoadIntoBilling: (order: CustomerOrder) => void;
}

const STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  pending: { label: 'New Order', badgeClass: 'badge badge-warn' },
  preparing: { label: 'Packing', badgeClass: 'badge' },
  ready: { label: 'Ready for Pickup', badgeClass: 'badge badge-ok' },
  completed: { label: 'Completed', badgeClass: 'badge badge-ok' },
  cancelled: { label: 'Cancelled', badgeClass: 'badge badge-danger' },
};

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  shopName,
  onUpdateStatus,
  onLoadIntoBilling,
}) => {
  const [filter, setFilter] = useState<OrderFilter>('active');

  const counts = useMemo(() => {
    const c = {
      pending: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const o of orders) {
      c[o.status]++;
    }
    return c;
  }, [orders]);

  const filtered = useMemo(() => {
    const list = orders.filter((o) => {
      if (filter === 'active') {
        return (
          o.status === 'pending' ||
          o.status === 'preparing' ||
          o.status === 'ready'
        );
      }
      return o.status === filter;
    });
    return [...list].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [orders, filter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">New Orders</div>
          <div
            className="kpi-value tabular-nums"
            style={{
              color:
                counts.pending > 0
                  ? 'var(--status-warn-text)'
                  : 'var(--text-primary)',
            }}
          >
            {counts.pending}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Packing</div>
          <div className="kpi-value tabular-nums">{counts.preparing}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Ready for Pickup</div>
          <div
            className="kpi-value tabular-nums"
            style={{
              color:
                counts.ready > 0
                  ? 'var(--status-ok-text)'
                  : 'var(--text-primary)',
            }}
          >
            {counts.ready}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Completed</div>
          <div className="kpi-value tabular-nums">{counts.completed}</div>
        </div>
      </div>

      <div className="category-pills">
        {(
          [
            [
              'active',
              `Active (${counts.pending + counts.preparing + counts.ready})`,
            ],
            ['pending', `New (${counts.pending})`],
            ['preparing', `Packing (${counts.preparing})`],
            ['ready', `Ready (${counts.ready})`],
            ['completed', `Completed (${counts.completed})`],
            ['cancelled', `Cancelled (${counts.cancelled})`],
          ] as Array<[OrderFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`pill ${filter === key ? 'active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div
          className="surface"
          style={{
            padding: '40px 20px',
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
            {filter === 'active'
              ? 'No active pickup orders right now. When a customer places an order from Customer View, you will be notified here instantly.'
              : `No ${filter} orders found.`}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filtered.map((order) => {
            const meta = STATUS_META[order.status];
            const validItems = Array.isArray(order.items)
              ? order.items.filter(
                  (item) =>
                    item &&
                    typeof item === 'object' &&
                    typeof item.name === 'string' &&
                    typeof item.qty === 'number' &&
                    Number.isFinite(item.qty) &&
                    item.qty > 0 &&
                    typeof item.price === 'number' &&
                    Number.isFinite(item.price) &&
                    typeof item.total === 'number' &&
                    Number.isFinite(item.total)
                )
              : [];
            const totalQty = validItems.reduce((s, i) => s + i.qty, 0);
            const safeEstTotal =
              typeof order.estimatedTotal === 'number' &&
              Number.isFinite(order.estimatedTotal)
                ? order.estimatedTotal
                : 0;
            const isActive =
              order.status === 'pending' ||
              order.status === 'preparing' ||
              order.status === 'ready';

            return (
              <section
                key={order.id}
                className="surface"
                style={{
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  borderColor:
                    order.status === 'pending'
                      ? 'var(--status-warn-border)'
                      : order.status === 'ready'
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
                      {order.billNumber && (
                        <span className="badge mono">
                          Bill {order.billNumber}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        marginTop: 5,
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <strong>{order.customerName || 'Customer'}</strong>
                      <span
                        className="mono"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Phone size={12} />
                        {order.customerPhone}
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: 'var(--text-muted)',
                          fontSize: 11.5,
                        }}
                      >
                        <Clock size={11} />
                        {formatDateTime(order.createdAt)}
                      </span>
                    </div>
                    {order.note && (
                      <div
                        style={{
                          marginTop: 6,
                          fontSize: 12,
                          color: 'var(--status-warn-text)',
                        }}
                      >
                        Pickup Note: {order.note}
                      </div>
                    )}
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                      }}
                    >
                      Est. Total ({totalQty} {totalQty === 1 ? 'unit' : 'units'})
                    </div>
                    <div
                      className="mono tabular-nums"
                      style={{ fontSize: 18, fontWeight: 700 }}
                    >
                      {formatCurrency(safeEstTotal)}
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
                      {validItems.map((item, idx) => (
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
                              {item.sku ? `${item.sku} · ` : ''}
                              {item.unit}
                            </div>
                          </td>
                          <td
                            className="mono tabular-nums"
                            style={{ textAlign: 'right', fontWeight: 600 }}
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

                {isActive && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onUpdateStatus(order, 'preparing')}
                        >
                          <ShoppingBag size={13} />
                          Start Packing
                        </button>
                      )}

                      {(order.status === 'pending' ||
                        order.status === 'preparing') && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{
                            background: 'var(--status-ok-bg)',
                            borderColor: 'var(--status-ok-border)',
                            color: 'var(--status-ok-text)',
                            fontWeight: 600,
                          }}
                          onClick={() => onUpdateStatus(order, 'ready')}
                        >
                          <PackageCheck size={14} />
                          Mark Ready
                        </button>
                      )}

                      {(order.status === 'preparing' ||
                        order.status === 'ready') && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onLoadIntoBilling(order)}
                        >
                          <Receipt size={13} />
                          Load into Billing
                        </button>
                      )}

                      {order.status === 'ready' && (
                        <>
                          <a
                            href={buildWhatsAppOrderReadyUrl(
                              order.customerPhone,
                              shopName,
                              order.orderNumber
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <MessageCircle size={13} />
                            WhatsApp Ready
                          </a>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onUpdateStatus(order, 'completed')}
                          >
                            <Check size={13} />
                            Mark Picked Up
                          </button>
                        </>
                      )}
                    </div>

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
                            `Cancel pickup order ${order.orderNumber}?`
                          )
                        ) {
                          onUpdateStatus(order, 'cancelled');
                        }
                      }}
                    >
                      <X size={13} />
                      Cancel
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
