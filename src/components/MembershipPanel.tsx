import React, { useState } from 'react';
import {
  Award,
  ShieldCheck,
  Upload,
  Check,
  X,
  Eye,
  Phone,
  Sparkles,
  QrCode,
} from 'lucide-react';
import type {
  Customer,
  KycDocType,
  MembershipRequest,
} from '../types';
import {
  compressProofImage,
  formatCurrency,
  formatDateTime,
  maskKycId,
  normalizePhone,
} from '../utils/storage';

/* 1. Customer Membership + Aadhaar/PAN KYC Upload Card */
interface CustomerMembershipCardProps {
  shopId: string;
  shopName: string;
  userEmail: string;
  userPhone: string;
  emailVerified: boolean;
  membershipFee: number;
  bonusPoints: number;
  pointsPer100: number;
  pointValue: number;
  paymentQrDataUrl?: string;
  upiId?: string;
  linkedCustomer?: Customer;
  activeRequest: MembershipRequest | null;
  onSubmitRequest: (params: {
    shopId: string;
    phone: string;
    docType: KycDocType;
    maskedId: string;
    imageDataUrl: string;
  }) => Promise<void>;
}

export const CustomerMembershipCard: React.FC<CustomerMembershipCardProps> = ({
  shopId,
  shopName,
  userEmail,
  userPhone,
  emailVerified,
  membershipFee,
  bonusPoints,
  pointsPer100,
  pointValue,
  paymentQrDataUrl,
  upiId,
  linkedCustomer,
  activeRequest,
  onSubmitRequest,
}) => {
  const [phone, setPhone] = useState(userPhone);
  const [docType, setDocType] = useState<KycDocType>('aadhaar');
  const [rawId, setRawId] = useState('');
  const [proofDataUrl, setProofDataUrl] = useState('');
  const [proofName, setProofName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isActive = linkedCustomer?.membershipStatus === 'active';
  const rewardPoints = linkedCustomer?.rewardPoints ?? 0;
  const rewardValue = Math.round(rewardPoints * pointValue * 100) / 100;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErr(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProofImage(file);
      setProofDataUrl(compressed);
      setProofName(file.name);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not process image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!emailVerified) {
      setErr(`Verify your email (${userEmail}) before applying for membership.`);
      return;
    }
    const cleanPhone = normalizePhone(phone || userPhone);
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      setErr('Enter a valid mobile number (10–15 digits).');
      return;
    }
    const masked = maskKycId(docType, rawId);
    if (!masked) {
      setErr(`Enter at least the last 4 characters of your ${docType === 'aadhaar' ? 'Aadhaar' : 'PAN'}.`);
      return;
    }
    if (!proofDataUrl) {
      setErr(`Please upload a clear photo of your ${docType === 'aadhaar' ? 'Aadhaar' : 'PAN'} card.`);
      return;
    }
    setBusy(true);
    try {
      await onSubmitRequest({
        shopId,
        phone: cleanPhone,
        docType,
        maskedId: masked,
        imageDataUrl: proofDataUrl,
      });
      setRawId('');
      setProofDataUrl('');
      setProofName('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not submit request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="surface"
      style={{
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        borderColor: isActive ? 'var(--status-ok-border)' : undefined,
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14, fontWeight: 600 }}>
            <Award size={15} />
            Membership &amp; Reward Points — {shopName}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Paid fee: <strong>{formatCurrency(membershipFee)}</strong> · First-time bonus:{' '}
            <strong>{bonusPoints} pts</strong> ({formatCurrency(bonusPoints * pointValue)}) · Earn{' '}
            <strong>{pointsPer100} pts</strong> per ₹100 spent. Required for Ledger / Pay-Next-Time accounts.
          </div>
        </div>

        {isActive ? (
          <span className="badge badge-ok" style={{ fontSize: 12 }}>
            <ShieldCheck size={12} /> Active Member · {rewardPoints} pts ({formatCurrency(rewardValue)})
          </span>
        ) : activeRequest?.status === 'pending' ? (
          <span className="badge badge-warn">
            Pending Shopkeeper Approval
          </span>
        ) : activeRequest?.status === 'declined' ? (
          <span className="badge badge-danger">Declined — reapply below</span>
        ) : (
          <span className="badge">Not a Member</span>
        )}
      </div>

      {isActive ? (
        <div className="summary-strip-3">
          <div className="summary-tile">
            <div className="summary-tile-label">Reward Points</div>
            <div className="summary-tile-value tabular-nums is-paid">
              {rewardPoints} pts
            </div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-label">Redeem Value</div>
            <div className="summary-tile-value tabular-nums">
              {formatCurrency(rewardValue)}
            </div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-label">KYC &amp; Phone</div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--status-ok-text)', marginTop: 3 }}>
              {linkedCustomer?.kycDocType?.toUpperCase() ?? 'ID'} Verified ({linkedCustomer?.kycMaskedId || '—'})
            </div>
          </div>
        </div>
      ) : activeRequest?.status === 'pending' ? (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, flex: '1 1 220px' }}>
            <div>
              Proof uploaded: <strong>{activeRequest.docType.toUpperCase()}</strong> ({activeRequest.maskedId}) for mobile{' '}
              <strong className="mono">{activeRequest.phone}</strong>.
            </div>
            <div style={{ color: 'var(--text-secondary)' }}>
              Share this 6-digit verification code with {shopName} after paying{' '}
              <strong>{formatCurrency(activeRequest.feeAmount)}</strong>:{' '}
              <strong className="mono" style={{ fontSize: 15, color: 'var(--status-warn-text)' }}>
                {activeRequest.verificationCode}
              </strong>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Membership is paid (mandatory before ledger activation). First-time bonus points are added once approved.
            </div>
          </div>

          {paymentQrDataUrl && (
            <div
              style={{
                background: '#ffffff',
                color: '#09090b',
                padding: 8,
                borderRadius: 8,
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, marginBottom: 4, letterSpacing: '0.03em' }}>
                PAY {formatCurrency(activeRequest.feeAmount)}
              </div>
              <img
                src={paymentQrDataUrl}
                alt={`Payment QR for ${shopName}`}
                style={{ width: 104, height: 104, objectFit: 'contain', display: 'block' }}
              />
              {upiId && (
                <div style={{ fontSize: 10, color: '#3f3f46', marginTop: 3 }}>
                  {upiId}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {paymentQrDataUrl && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  background: '#ffffff',
                  padding: 6,
                  borderRadius: 6,
                  flexShrink: 0,
                }}
              >
                <img
                  src={paymentQrDataUrl}
                  alt={`Payment QR for ${shopName}`}
                  style={{ width: 84, height: 84, objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', flex: '1 1 180px' }}>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <QrCode size={13} />
                  Pay {formatCurrency(membershipFee)} to {shopName}
                </div>
                <div style={{ marginTop: 3 }}>
                  Scan this shop&apos;s QR code to pay the required membership fee{upiId ? ` (UPI: ${upiId})` : ''}. Paid membership is mandatory for ledger accounts.
                </div>
              </div>
            </div>
          )}
          <div className="form-grid-2">
            <div>
              <label className="field-label">Mobile Number (linked to ID) *</label>
              <input
                type="tel"
                inputMode="numeric"
                className="input"
                placeholder="10-digit mobile number"
                value={phone || userPhone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label">Choose ID Proof *</label>
              <select
                className="select"
                value={docType}
                onChange={(e) => setDocType(e.target.value as KycDocType)}
              >
                <option value="aadhaar">Aadhaar Card</option>
                <option value="pan">PAN Card</option>
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label className="field-label">
                {docType === 'aadhaar' ? 'Aadhaar Number (auto-masked)' : 'PAN Number (auto-masked)'} *
              </label>
              <input
                type="text"
                className="input"
                placeholder={docType === 'aadhaar' ? 'Last 4 or 12 digits' : 'e.g. ABCDE1234F'}
                value={rawId}
                onChange={(e) => setRawId(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="field-label">
                Upload {docType === 'aadhaar' ? 'Aadhaar' : 'PAN'} Photo *
              </label>
              <label
                className="btn"
                style={{ width: '100%', justifyContent: 'center', cursor: 'pointer' }}
              >
                <Upload size={14} />
                {proofName ? `Uploaded: ${proofName.slice(0, 18)}` : 'Select Image'}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleFile(e)}
                />
              </label>
            </div>
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Only masked digits are stored on your profile. The compressed image is strictly private to you and {shopName} for ledger proof.
          </div>

          {err && (
            <div role="alert" style={{ fontSize: 12, color: 'var(--status-danger-text)' }}>
              {err}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              <Sparkles size={13} />
              {busy ? 'Uploading...' : `Apply for Membership (${formatCurrency(membershipFee)})`}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

/* 2. Shopkeeper Membership & KYC Approval Queue */
interface ShopkeeperMembershipQueueProps {
  shopName: string;
  paymentQrDataUrl?: string;
  upiId?: string;
  requests: MembershipRequest[];
  customers: Customer[];
  onApprove: (req: MembershipRequest, feePaid: number) => void;
  onDecline: (req: MembershipRequest) => void;
  onLoadProof: (uid: string) => Promise<string | null>;
}

export const ShopkeeperMembershipQueue: React.FC<ShopkeeperMembershipQueueProps> = ({
  shopName,
  paymentQrDataUrl,
  upiId,
  requests,
  customers,
  onApprove,
  onDecline,
  onLoadProof,
}) => {
  const [proofModal, setProofModal] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [feeInputs, setFeeInputs] = useState<Record<string, string>>({});
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pending = requests.filter((r) => r.status === 'pending');
  if (pending.length === 0) return null;

  return (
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
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--status-warn-text)',
          }}
        >
          <Award size={15} />
          Membership &amp; ID Proof Approvals ({pending.length})
        </div>
        {paymentQrDataUrl && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowQrModal(true)}
          >
            <QrCode size={13} />
            Show Payment QR
          </button>
        )}
      </div>

      {errorMsg && (
        <div role="alert" style={{ fontSize: 12, color: 'var(--status-danger-text)' }}>
          {errorMsg}
        </div>
      )}

      {pending.map((req) => {
        const feeVal = feeInputs[req.id] ?? String(req.feeAmount);
        const codeVal = codeInputs[req.id] ?? '';
        const isChecked = Boolean(checkedIds[req.id]);
        const existing = customers.find((c) => c.phone === req.phone);
        const existingEmail = existing?.customerEmail?.toLowerCase() ?? '';
        const hasDifferentEmail =
          Boolean(existingEmail) &&
          existingEmail !== req.customerEmail.toLowerCase();
        return (
          <div
            key={req.id}
            style={{
              padding: 12,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-base)',
              border: hasDifferentEmail
                ? '1px solid var(--status-danger-border)'
                : '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>{req.customerName || 'Customer'}</span>
                  <span className="badge mono">{req.docType.toUpperCase()} {req.maskedId}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Phone size={11} /> {req.phone}
                  </span>{' '}
                  · {req.customerEmail} · {formatDateTime(req.createdAt)}
                </div>
                {hasDifferentEmail && (
                  <div
                    role="alert"
                    style={{
                      marginTop: 4,
                      fontSize: 11.5,
                      color: 'var(--status-danger-text)',
                      fontWeight: 500,
                    }}
                  >
                    Warning: phone {req.phone} is already linked to {existingEmail}. Only approve if you verified this customer in person.
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const url = await onLoadProof(req.customerUid);
                  if (url) {
                    setProofModal({
                      title: `${req.customerName} — ${req.docType.toUpperCase()} (${req.maskedId})`,
                      url,
                    });
                  } else {
                    setErrorMsg('Could not load uploaded proof image.');
                  }
                }}
              >
                <Eye size={13} />
                View ID Proof
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 130px' }}>
                <label className="field-label">In-Person Code (6 digits) *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="input mono"
                  placeholder="Ask customer"
                  value={codeVal}
                  onChange={(e) => setCodeInputs((p) => ({ ...p, [req.id]: e.target.value.trim() }))}
                />
              </div>
              <div style={{ flex: '1 1 110px' }}>
                <label className="field-label">Fee Paid (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className="input"
                  value={feeVal}
                  onChange={(e) => setFeeInputs((p) => ({ ...p, [req.id]: e.target.value }))}
                />
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  paddingBottom: 8,
                }}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={(e) => setCheckedIds((p) => ({ ...p, [req.id]: e.target.checked }))}
                />
                ID &amp; fee verified
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Grants <strong>{req.bonusPoints} bonus pts</strong> on first activation.
              </span>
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
                  onClick={() => {
                    setErrorMsg(null);
                    const collected = Number(feeVal) || 0;
                    if (codeVal !== req.verificationCode) {
                      setErrorMsg(`Incorrect 6-digit phone verification code for ${req.phone}.`);
                      return;
                    }
                    if (collected <= 0 || collected < req.feeAmount) {
                      setErrorMsg(
                        `Membership is paid (${formatCurrency(req.feeAmount)}). Collect the full fee before activating.`
                      );
                      return;
                    }
                    if (!isChecked) {
                      setErrorMsg('Please confirm that ID proof and membership fee are verified.');
                      return;
                    }
                    onApprove(req, collected);
                  }}
                >
                  <Check size={14} />
                  Verify &amp; Activate
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    color: 'var(--status-danger-text)',
                    borderColor: 'var(--status-danger-border)',
                  }}
                  onClick={() => onDecline(req)}
                >
                  <X size={14} />
                  Decline
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {showQrModal && paymentQrDataUrl && (
        <div className="modal-backdrop" onClick={() => setShowQrModal(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 360 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">Payment QR — {shopName}</h3>
              <button
                type="button"
                className="btn-ghost btn-icon"
                onClick={() => setShowQrModal(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div
              className="modal-body"
              style={{ alignItems: 'center', textAlign: 'center', gap: 10 }}
            >
              <div style={{ background: '#ffffff', padding: 12, borderRadius: 10 }}>
                <img
                  src={paymentQrDataUrl}
                  alt={`Payment QR for ${shopName}`}
                  style={{ width: 220, height: 220, objectFit: 'contain', display: 'block' }}
                />
              </div>
              {upiId && (
                <div className="mono" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                  {upiId}
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Scan to pay membership fee to {shopName}
              </div>
            </div>
          </div>
        </div>
      )}

      {proofModal && (
        <div className="modal-backdrop" onClick={() => setProofModal(null)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 640 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 className="modal-title">{proofModal.title}</h3>
              <button
                type="button"
                className="btn-ghost btn-icon"
                onClick={() => setProofModal(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <img
                src={proofModal.url}
                alt={proofModal.title}
                style={{ width: '100%', borderRadius: 'var(--radius-sm)', display: 'block' }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
