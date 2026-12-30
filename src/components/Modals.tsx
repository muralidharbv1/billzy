import React, { useState } from 'react';
import { X, Printer, QrCode, Upload, Trash2 } from 'lucide-react';
import type {
  Bill,
  PrintFormat,
  Product,
  ShopSettings,
} from '../types';
import { compressQrImage, formatAccountLabel } from '../utils/storage';
import { ReceiptView } from './ReceiptView';

/* 1. Add / Edit Product Modal */
interface ProductModalProps {
  initial?: Partial<Product> | null;
  onClose: () => void;
  onSave: (data: Omit<Product, 'id' | 'updatedAt'>, existingId?: string) => void;
}

export const ProductModal: React.FC<ProductModalProps> = ({
  initial,
  onClose,
  onSave,
}) => {
  const isEdit = Boolean(initial?.id);
  const [name, setName] = useState(initial?.name ?? '');
  const [sku, setSku] = useState(initial?.sku ?? '');
  const [category, setCategory] = useState(initial?.category ?? 'General');
  const [unit, setUnit] = useState(initial?.unit ?? 'pcs');
  const [price, setPrice] = useState(
    initial?.price !== undefined ? String(initial.price) : ''
  );
  const [costPrice, setCostPrice] = useState(
    initial?.costPrice !== undefined ? String(initial.costPrice) : ''
  );
  const [stock, setStock] = useState(
    initial?.stock !== undefined ? String(initial.stock) : '10'
  );
  const [lowStockThreshold, setLowStockThreshold] = useState(
    initial?.lowStockThreshold !== undefined
      ? String(initial.lowStockThreshold)
      : '5'
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(
      {
        name: name.trim(),
        sku: sku.trim() || `SKU-${Math.floor(100 + Math.random() * 900)}`,
        category: category.trim() || 'General',
        unit: unit.trim() || 'pcs',
        price: Math.round((Math.max(0, Number(price) || 0) + Number.EPSILON) * 100) / 100,
        costPrice: Math.round((Math.max(0, Number(costPrice) || 0) + Number.EPSILON) * 100) / 100,
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
        lowStockThreshold: Math.max(
          0,
          Math.floor(Number(lowStockThreshold) || 0)
        ),
      },
      initial?.id
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {isEdit ? 'Edit Product' : 'Add New Product'}
          </h3>
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div>
              <label className="field-label">Product Name *</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. Aashirvaad Atta"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">SKU / Short Code</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. GR-101"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Category</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Staples, Dairy"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">Unit</label>
                <input
                  type="text"
                  className="input"
                  placeholder="pcs, 1kg, 500ml, pack"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Selling Price (₹) *</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="input"
                  placeholder="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">Current Stock Qty *</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="input"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label">Low Stock Alert At</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="input"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="field-label">Cost Price (₹, optional)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                className="input"
                placeholder="Used for internal tracking only"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {isEdit ? 'Save Changes' : 'Add to Inventory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 2. Log Unavailable Product Request Modal */
interface UnavailableModalProps {
  prefillName?: string;
  prefillPhone?: string;
  prefillCustomerName?: string;
  onClose: () => void;
  onSave: (data: {
    productName: string;
    variantOrBrand: string;
    requestedQty: string;
    customerPhone: string;
    customerName: string;
    customerNote: string;
  }) => void;
}

export const UnavailableRequestModal: React.FC<UnavailableModalProps> = ({
  prefillName = '',
  prefillPhone = '',
  prefillCustomerName = '',
  onClose,
  onSave,
}) => {
  const [productName, setProductName] = useState(prefillName);
  const [variantOrBrand, setVariantOrBrand] = useState('');
  const [requestedQty, setRequestedQty] = useState('1');
  const [customerPhone, setCustomerPhone] = useState(prefillPhone);
  const [customerName, setCustomerName] = useState(prefillCustomerName);
  const [customerNote, setCustomerNote] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim()) return;
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length > 0 && digits.length < 10) {
      setPhoneError('Enter a valid 10-digit phone number or leave it blank.');
      return;
    }
    setPhoneError(null);
    onSave({
      productName: productName.trim(),
      variantOrBrand: variantOrBrand.trim(),
      requestedQty: requestedQty.trim(),
      customerPhone: digits.slice(-10),
      customerName: customerName.trim(),
      customerNote: customerNote.trim(),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Add Item to Notify List</h3>
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <p
              style={{
                margin: 0,
                fontSize: 12.5,
                color: 'var(--text-secondary)',
              }}
            >
              Link this item to a customer&apos;s phone number so you can notify
              them as soon as stock arrives.
            </p>

            <div>
              <label className="field-label">Product Name *</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. Cold Pressed Coconut Oil"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">Customer Phone</label>
                <input
                  type="tel"
                  className="input"
                  placeholder="10-digit phone for alert"
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    if (phoneError) setPhoneError(null);
                  }}
                />
              </div>
              <div>
                <label className="field-label">Customer Name</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Optional"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            </div>

            {phoneError && (
              <div
                role="alert"
                style={{
                  fontSize: 12,
                  color: 'var(--status-danger-text)',
                  marginTop: -6,
                }}
              >
                {phoneError}
              </div>
            )}

            <div className="form-grid-2">
              <div>
                <label className="field-label">Brand / Size / Variant</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. Parachute 500ml"
                  value={variantOrBrand}
                  onChange={(e) => setVariantOrBrand(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Quantity Requested</label>
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. 2 bottles"
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="field-label">Note (Optional)</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. Call or message on arrival"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save to Notify List
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 3. Receipt Print Preview Modal */
interface ReceiptPreviewModalProps {
  bill: Bill;
  settings: ShopSettings;
  onClose: () => void;
  onPrint: (fmt: PrintFormat) => void;
}

export const ReceiptPreviewModal: React.FC<ReceiptPreviewModalProps> = ({
  bill,
  settings,
  onClose,
  onPrint,
}) => {
  const [format, setFormat] = useState<PrintFormat>(settings.printFormat);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card" role="dialog" aria-modal="true"
        style={{ maxWidth: format === 'a4' ? 740 : 440 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 className="modal-title">Bill Preview</h3>
            <select
              className="select"
              style={{ width: 125, padding: '4px 8px', fontSize: 12 }}
              value={format}
              onChange={(e) => setFormat(e.target.value as PrintFormat)}
              aria-label="Receipt print format"
            >
              <option value="80mm">80mm Thermal</option>
              <option value="58mm">58mm Thermal</option>
              <option value="a4">A4 Invoice</option>
            </select>
          </div>
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{ background: '#09090b', alignItems: 'center' }}
        >
          <ReceiptView bill={bill} settings={settings} formatOverride={format} />
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onPrint(format)}
          >
            <Printer size={15} />
            Print Bill
          </button>
        </div>
      </div>
    </div>
  );
};

/* 4. Shop Settings Modal */
interface SettingsModalProps {
  settings: ShopSettings;
  onClose: () => void;
  onSave: (next: ShopSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [qrError, setQrError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fee = Math.max(1, Number(form.membershipFee) || 0);
    onSave({
      ...form,
      shopName: form.shopName.trim() || 'Billzy',
      defaultGstPercent: Math.min(28, Math.max(0, Number(form.defaultGstPercent) || 0)),
      membershipFee: fee,
      upiId: form.upiId?.trim() || undefined,
      paymentQrDataUrl: form.paymentQrDataUrl || undefined,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Shop &amp; Receipt Settings</h3>
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div>
              <label className="field-label">Shop Name</label>
              <input
                type="text"
                className="input"
                value={form.shopName}
                onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                required
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">Tagline</label>
                <input
                  type="text"
                  className="input"
                  value={form.tagline}
                  onChange={(e) =>
                    setForm({ ...form, tagline: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="field-label">Phone</label>
                <input
                  type="text"
                  className="input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="field-label">Shop Address</label>
              <input
                type="text"
                className="input"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">GSTIN (Optional)</label>
                <input
                  type="text"
                  className="input"
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                />
              </div>
              <div>
                <label className="field-label">Default GST %</label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  className="input"
                  value={form.defaultGstPercent}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      defaultGstPercent: Math.min(
                        28,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    })
                  }
                />
              </div>
            </div>

            <div>
              <label className="field-label">Default Print Format</label>
              <select
                className="select"
                value={form.printFormat}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printFormat: e.target.value as PrintFormat,
                  })
                }
              >
                <option value="80mm">Thermal 80mm Roll</option>
                <option value="58mm">Thermal 58mm Roll</option>
                <option value="a4">Standard A4 Invoice</option>
              </select>
            </div>

            <div>
              <label className="field-label">Receipt Footer Message</label>
              <input
                type="text"
                className="input"
                value={form.receiptFooter}
                onChange={(e) =>
                  setForm({ ...form, receiptFooter: e.target.value })
                }
              />
            </div>

            <div
              style={{
                paddingTop: 10,
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                Paid Membership &amp; Reward Points
              </div>
              <div className="form-grid-2">
                <div>
                  <label className="field-label">Membership Fee (₹) *</label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    required
                    className="input"
                    value={form.membershipFee ?? 199}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        membershipFee: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="field-label">First-Time Bonus (pts)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="input"
                    value={form.membershipBonusPoints ?? 100}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        membershipBonusPoints: Math.max(
                          0,
                          Math.floor(Number(e.target.value) || 0)
                        ),
                      })
                    }
                  />
                </div>
              </div>
              <div className="form-grid-2">
                <div>
                  <label className="field-label">Earn Pts per ₹100 Spent</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    className="input"
                    value={form.pointsPer100Spent ?? 5}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        pointsPer100Spent: Math.min(
                          100,
                          Math.max(0, Number(e.target.value) || 0)
                        ),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="field-label">Value per Point (₹)</label>
                  <input
                    type="number"
                    min={0.1}
                    max={100}
                    step="0.1"
                    className="input"
                    value={form.pointValue ?? 1}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        pointValue: Math.min(
                          100,
                          Math.max(0.1, Number(e.target.value) || 1)
                        ),
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <QrCode size={14} />
                Shop Payment QR (Shown on Bills, Membership &amp; Dues)
              </div>
              <div>
                <label className="field-label">UPI ID (Optional)</label>
                <input
                  type="text"
                  className="input mono"
                  placeholder="e.g. yourshop@upi"
                  value={form.upiId ?? ''}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                {form.paymentQrDataUrl ? (
                  <div
                    style={{
                      background: '#ffffff',
                      padding: 6,
                      borderRadius: 8,
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src={form.paymentQrDataUrl}
                      alt="Shop Payment QR"
                      style={{ width: 92, height: 92, objectFit: 'contain', display: 'block' }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      width: 92,
                      height: 92,
                      borderRadius: 8,
                      border: '1px dashed var(--border-default)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                      padding: 6,
                      flexShrink: 0,
                    }}
                  >
                    No QR uploaded
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 180px' }}>
                  <label className="btn btn-sm" style={{ cursor: 'pointer', width: 'fit-content' }}>
                    <Upload size={13} />
                    {form.paymentQrDataUrl ? 'Replace Payment QR' : 'Upload Payment QR'}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          setQrError(null);
                          const qrUrl = await compressQrImage(file);
                          setForm((prev) => ({ ...prev, paymentQrDataUrl: qrUrl }));
                        } catch (err) {
                          setQrError(
                            err instanceof Error ? err.message : 'Could not load QR image.'
                          );
                        }
                      }}
                    />
                  </label>
                  {form.paymentQrDataUrl && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      style={{ width: 'fit-content' }}
                      onClick={() => setForm((prev) => ({ ...prev, paymentQrDataUrl: undefined }))}
                    >
                      <Trash2 size={13} />
                      Remove QR
                    </button>
                  )}
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Designated only for this shop across bills, receipts, membership payments, and customer dues.
                  </span>
                </div>
              </div>
              {qrError && (
                <div role="alert" style={{ fontSize: 12, color: 'var(--status-danger-text)' }}>
                  {qrError}
                </div>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 5. Change Password Modal (Logged-in users only) */
interface ChangePasswordModalProps {
  userEmail: string;
  onClose: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  userEmail,
  onClose,
  onChangePassword,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to change password.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        style={{ maxWidth: 420 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">Change Password</h3>
          <button
            type="button"
            className="btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="modal-body">
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Signed in as{' '}
              <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                {formatAccountLabel(userEmail)}
              </strong>
            </div>

            <div>
              <label className="field-label">Current Password *</label>
              <input
                id="change-current-password"
                type="password"
                className="input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div>
              <label className="field-label">New Password *</label>
              <input
                id="change-new-password"
                type="password"
                className="input"
                placeholder="Minimum 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="field-label">Confirm New Password *</label>
              <input
                id="change-confirm-password"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-danger-bg)',
                  border: '1px solid var(--status-danger-border)',
                  color: 'var(--status-danger-text)',
                  fontSize: 12.5,
                }}
              >
                {error}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              id="change-password-submit"
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
