import React from 'react';
import type { Bill, PrintFormat, ShopSettings } from '../types';
import { formatCurrency, formatDateTime } from '../utils/storage';

interface ReceiptViewProps {
  bill: Bill;
  settings: ShopSettings;
  formatOverride?: PrintFormat;
}

export const ReceiptView: React.FC<ReceiptViewProps> = ({
  bill,
  settings,
  formatOverride,
}) => {
  const fmt = formatOverride ?? settings.printFormat;

  return (
    <div className={`receipt-paper fmt-${fmt}`}>
      <div style={{ textAlign: 'center', marginBottom: 8 }}>
        <div
          style={{
            fontWeight: 700,
            fontSize: fmt === 'a4' ? 20 : fmt === '80mm' ? 15 : 13,
            letterSpacing: '0.02em',
          }}
        >
          {settings.shopName}
        </div>
        {settings.tagline && (
          <div style={{ fontSize: '0.88em', color: '#52525b' }}>
            {settings.tagline}
          </div>
        )}
        {settings.address && (
          <div style={{ fontSize: '0.85em', marginTop: 2 }}>
            {settings.address}
          </div>
        )}
        {settings.phone && (
          <div style={{ fontSize: '0.85em' }}>Ph: {settings.phone}</div>
        )}
        {settings.gstin && (
          <div style={{ fontSize: '0.85em' }}>GSTIN: {settings.gstin}</div>
        )}
      </div>

      <hr className="receipt-divider" />

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.88em',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span>
          <strong>Bill:</strong> {bill.billNumber}
        </span>
        <span>{formatDateTime(bill.createdAt)}</span>
      </div>
      {(bill.customerPhone || bill.customerName) && (
        <div style={{ fontSize: '0.88em', marginTop: 2 }}>
          <strong>Customer:</strong>{' '}
          {[bill.customerName, bill.customerPhone].filter(Boolean).join(' · ')}
        </div>
      )}
      {bill.customerNote && (
        <div style={{ fontSize: '0.88em', marginTop: 2 }}>
          <strong>Note:</strong> {bill.customerNote}
        </div>
      )}
      {bill.status === 'voided' && (
        <div
          style={{
            marginTop: 4,
            padding: '2px 6px',
            border: '1px solid #000',
            textAlign: 'center',
            fontWeight: 700,
          }}
        >
          VOIDED / CANCELLED
        </div>
      )}

      <hr className="receipt-divider" />

      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: '0.9em',
        }}
      >
        <thead>
          <tr style={{ borderBottom: '1px solid #71717a' }}>
            <th style={{ textAlign: 'left', paddingBottom: 4 }}>Item</th>
            <th style={{ textAlign: 'right', paddingBottom: 4 }}>Qty</th>
            <th style={{ textAlign: 'right', paddingBottom: 4 }}>Rate</th>
            <th style={{ textAlign: 'right', paddingBottom: 4 }}>Amt</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item) => (
            <tr key={item.productId}>
              <td style={{ padding: '4px 4px 4px 0', verticalAlign: 'top' }}>
                <div>{item.name}</div>
                <div style={{ fontSize: '0.82em', color: '#52525b' }}>
                  {item.unit}
                  {(item.offerAmount ?? 0) > 0
                    ? ` (Off -${formatCurrency(item.offerAmount ?? 0)})`
                    : ''}
                </div>
              </td>
              <td
                style={{
                  textAlign: 'right',
                  padding: '4px 4px',
                  verticalAlign: 'top',
                }}
              >
                {item.qty}
              </td>
              <td
                style={{
                  textAlign: 'right',
                  padding: '4px 4px',
                  verticalAlign: 'top',
                }}
              >
                {item.price.toFixed(2)}
              </td>
              <td
                style={{
                  textAlign: 'right',
                  padding: '4px 0 4px 4px',
                  verticalAlign: 'top',
                  fontWeight: 600,
                }}
              >
                {item.total.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <hr className="receipt-divider" />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>
            Subtotal ({bill.items.length} item{bill.items.length !== 1 ? 's' : ''})
          </span>
          <span>{formatCurrency(bill.subtotal)}</span>
        </div>

        {(bill.itemDiscountTotal ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Item Offers</span>
            <span>-{formatCurrency(bill.itemDiscountTotal ?? 0)}</span>
          </div>
        )}

        {(bill.pointsDiscount ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Points Redeemed ({bill.pointsRedeemed ?? 0})</span>
            <span>-{formatCurrency(bill.pointsDiscount ?? 0)}</span>
          </div>
        )}

        {(bill.pointsEarned ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88em' }}>
            <span>Points Earned</span>
            <span>+{bill.pointsEarned} pts</span>
          </div>
        )}

        {bill.discountAmount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>
              Discount
              {bill.discountType === 'percent'
                ? ` (${bill.discountValue}%)`
                : ''}
            </span>
            <span>-{formatCurrency(bill.discountAmount)}</span>
          </div>
        )}

        {bill.gstEnabled && bill.gstAmount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>GST ({bill.gstPercent}%)</span>
            <span>{formatCurrency(bill.gstAmount)}</span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontWeight: 700,
            fontSize: '1.15em',
            paddingTop: 5,
            marginTop: 3,
            borderTop: '1px solid #09090b',
          }}
        >
          <span>GRAND TOTAL</span>
          <span>{formatCurrency(bill.grandTotal)}</span>
        </div>

        {bill.creditAdded > 0 && (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.9em',
              }}
            >
              <span>Paid Now</span>
              <span>{formatCurrency(bill.amountPaid)}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.9em',
                fontWeight: 600,
              }}
            >
              <span>Added to Account (Due)</span>
              <span>{formatCurrency(bill.creditAdded)}</span>
            </div>
          </>
        )}
      </div>

      {settings.paymentQrDataUrl && (
        <div
          style={{
            marginTop: 10,
            padding: '8px 6px',
            borderTop: '1px dashed #a1a1aa',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.82em', fontWeight: 700, marginBottom: 5, letterSpacing: '0.03em' }}>
            SCAN TO PAY — {settings.shopName.toUpperCase()}
          </div>
          <img
            src={settings.paymentQrDataUrl}
            alt={`Payment QR for ${settings.shopName}`}
            style={{
              width: fmt === '58mm' ? 110 : fmt === '80mm' ? 132 : 148,
              height: fmt === '58mm' ? 110 : fmt === '80mm' ? 132 : 148,
              objectFit: 'contain',
              display: 'block',
              margin: '0 auto',
              background: '#ffffff',
              border: '1px solid #d4d4d8',
              borderRadius: 4,
              padding: 4,
            }}
          />
          {settings.upiId && (
            <div style={{ fontSize: '0.78em', color: '#3f3f46', marginTop: 4 }}>
              UPI: {settings.upiId}
            </div>
          )}
        </div>
      )}

      <hr className="receipt-divider" />

      <div
        style={{
          textAlign: 'center',
          fontSize: '0.86em',
          color: '#3f3f46',
          marginTop: 6,
        }}
      >
        {settings.receiptFooter}
      </div>
    </div>
  );
};
