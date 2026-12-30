import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  Download,
  Check,
  X,
} from 'lucide-react';
import type { Product } from '../types';
import {
  exportProductsToCSV,
  formatCurrency,
  getLocalDateKey,
  roundCurrency,
} from '../utils/storage';

interface InventoryViewProps {
  products: Product[];
  onQuickUpdateProduct: (id: string, patch: Partial<Product>) => void;
  onOpenAddProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
}

type StockFilter = 'all' | 'low' | 'out';

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  onQuickUpdateProduct,
  onOpenAddProduct,
  onOpenEditProduct,
  onDeleteProduct,
}) => {
  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPrice, setDraftPrice] = useState<string>('');
  const [draftStock, setDraftStock] = useState<string>('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'out' && p.stock > 0) return false;
      if (
        stockFilter === 'low' &&
        !(p.stock > 0 && p.stock <= p.lowStockThreshold)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, stockFilter]);

  const startInlineEdit = (p: Product) => {
    setEditingId(p.id);
    setDraftPrice(String(p.price));
    setDraftStock(String(p.stock));
  };

  const saveInlineEdit = (id: string) => {
    const nextPrice = roundCurrency(Math.max(0, Number(draftPrice) || 0));
    const nextStock = Math.max(0, Math.floor(Number(draftStock) || 0));
    onQuickUpdateProduct(id, {
      price: nextPrice,
      stock: nextStock,
      updatedAt: new Date().toISOString(),
    });
    setEditingId(null);
  };

  const handleExportCSV = () => {
    const csv = exportProductsToCSV(products);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `billzy-inventory-${getLocalDateKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
              id="inventory-search-input"
              type="text"
              className="input"
              placeholder="Search by name, SKU, or category..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="category-pills">
            {(['all', 'low', 'out'] as StockFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                className={`pill ${stockFilter === f ? 'active' : ''}`}
                onClick={() => setStockFilter(f)}
              >
                {f === 'all'
                  ? 'All Items'
                  : f === 'low'
                  ? 'Low Stock'
                  : 'Out of Stock'}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn" onClick={handleExportCSV}>
            <Download size={15} />
            Export CSV
          </button>
          <button
            id="add-product-btn"
            type="button"
            className="btn btn-primary"
            onClick={onOpenAddProduct}
          >
            <Plus size={15} />
            Add Item
          </button>
        </div>
      </div>

      <div className="surface table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th>Category</th>
              <th>Price (₹)</th>
              <th>Stock Qty</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 0 }}>
                  <div className="empty-state" style={{ padding: '40px 20px' }}>
                    {products.length === 0 ? (
                      <>
                        <h3 className="empty-state-title">No products yet</h3>
                        <p className="empty-state-desc">
                          Start adding items to track prices, stock levels, and enable instant customer billing.
                        </p>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ marginTop: 4 }}
                          onClick={onOpenAddProduct}
                        >
                          <Plus size={15} />
                          Add First Product
                        </button>
                      </>
                    ) : (
                      <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                        No inventory items match the current filter.
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const isEditing = editingId === p.id;
                const isOut = p.stock <= 0;
                const isLow =
                  p.stock > 0 && p.stock <= p.lowStockThreshold;

                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{p.name}</div>
                      <div
                        style={{ fontSize: 11.5, color: 'var(--text-muted)' }}
                      >
                        Unit: {p.unit}
                      </div>
                    </td>
                    <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                      {p.sku}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {p.category}
                    </td>
                    <td className="mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          className="inline-edit-input"
                          value={draftPrice}
                          onChange={(e) => setDraftPrice(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveInlineEdit(p.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                        />
                      ) : (
                        <span
                          style={{ cursor: 'pointer' }}
                          title="Click Quick Edit to update price"
                          onClick={() => startInlineEdit(p)}
                        >
                          {formatCurrency(p.price)}
                        </span>
                      )}
                    </td>
                    <td className="mono tabular-nums">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          className="inline-edit-input"
                          value={draftStock}
                          onChange={(e) => setDraftStock(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveInlineEdit(p.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                        />
                      ) : (
                        <span
                          style={{ cursor: 'pointer' }}
                          title="Click Quick Edit to update stock"
                          onClick={() => startInlineEdit(p)}
                        >
                          {p.stock}
                        </span>
                      )}
                    </td>
                    <td>
                      {isOut ? (
                        <span className="badge badge-danger">Out of Stock</span>
                      ) : isLow ? (
                        <span className="badge badge-warn">Low Stock</span>
                      ) : (
                        <span className="badge badge-ok">In Stock</span>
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
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => saveInlineEdit(p.id)}
                            >
                              <Check size={13} />
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel edit"
                            >
                              <X size={14} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => startInlineEdit(p)}
                            >
                              Quick Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => onOpenEditProduct(p)}
                              aria-label="Edit full item details"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => onDeleteProduct(p.id)}
                              aria-label="Delete item"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
