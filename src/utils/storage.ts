import type {
  Bill,
  Customer,
  LedgerEntry,
  Product,
  ShopSettings,
  UnavailableRequest,
} from '../types';
import { DEFAULT_SETTINGS } from '../data/seed';

const KEYS = {
  products: 'billzy_products_v1',
  bills: 'billzy_bills_v1',
  customers: 'billzy_customers_v1',
  ledger: 'billzy_ledger_v1',
  requests: 'billzy_requests_v1',
  settings: 'billzy_settings_v1',
};

export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export const loadProducts = (): Product[] =>
  loadFromStorage<Product[]>(KEYS.products, []);
export const saveProducts = (products: Product[]): void =>
  saveToStorage(KEYS.products, products);

export const loadBills = (): Bill[] =>
  loadFromStorage<Bill[]>(KEYS.bills, []);
export const saveBills = (bills: Bill[]): void =>
  saveToStorage(KEYS.bills, bills);

export const loadCustomers = (): Customer[] =>
  loadFromStorage<Customer[]>(KEYS.customers, []);
export const saveCustomers = (customers: Customer[]): void =>
  saveToStorage(KEYS.customers, customers);

export const loadLedger = (): LedgerEntry[] =>
  loadFromStorage<LedgerEntry[]>(KEYS.ledger, []);
export const saveLedger = (entries: LedgerEntry[]): void =>
  saveToStorage(KEYS.ledger, entries);

export const loadRequests = (): UnavailableRequest[] =>
  loadFromStorage<UnavailableRequest[]>(KEYS.requests, []);
export const saveRequests = (requests: UnavailableRequest[]): void =>
  saveToStorage(KEYS.requests, requests);

export const loadSettings = (): ShopSettings =>
  loadFromStorage<ShopSettings>(KEYS.settings, DEFAULT_SETTINGS);
export const saveSettings = (settings: ShopSettings): void =>
  saveToStorage(KEYS.settings, settings);

/** Round currency amounts cleanly to 2 decimal places to avoid float drift. */
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Return local calendar date key (YYYY-MM-DD) instead of UTC. */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Strip keys whose values are `undefined` before writing to Firestore. */
export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) clean[k] = v;
  }
  return clean as Partial<T>;
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits.slice(0, 15);
}

export function buildWhatsAppNotifyUrl(
  phone: string,
  shopName: string,
  itemName: string
): string {
  const digits = normalizePhone(phone);
  const fullPhone = digits.length === 10 ? `91${digits}` : digits;
  const text = encodeURIComponent(
    `Hello! "${itemName}" is now back in stock at ${shopName}. You can check live stock and price anytime on Billzy.`
  );
  return `https://wa.me/${fullPhone}?text=${text}`;
}

export function buildWhatsAppOrderReadyUrl(
  phone: string,
  shopName: string,
  orderNumber: string
): string {
  const digits = normalizePhone(phone);
  const fullPhone = digits.length === 10 ? `91${digits}` : digits;
  const text = encodeURIComponent(
    `Hello! Your order ${orderNumber} is packed and ready for pickup at ${shopName}. See you soon!`
  );
  return `https://wa.me/${fullPhone}?text=${text}`;
}

export function generateOrderNumber(): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ORD-${y}${m}${day}-${rand}`;
}

export function playOrderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio autoplay blocks gracefully
  }
}

export function maskKycId(docType: 'aadhaar' | 'pan', raw: string): string {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  if (docType === 'aadhaar') {
    const digits = clean.replace(/\D/g, '');
    if (digits.length < 4) return '';
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  const alnum = clean.replace(/[^A-Z0-9]/g, '');
  if (alnum.length < 4) return '';
  return `XXXXX${alnum.slice(-4)}X`;
}

export function generateVerificationCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export const PHONE_AUTH_DOMAIN = 'phone.billzy.app';

export function isPhoneAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return new RegExp(`^[0-9]{10,15}@${PHONE_AUTH_DOMAIN.replace(/\./g, '\\.')}$`).test(
    email.trim().toLowerCase()
  );
}

export function phoneFromAuthEmail(email?: string | null): string {
  if (!isPhoneAuthEmail(email)) return '';
  return (email ?? '').trim().split('@')[0] ?? '';
}

export function formatAccountLabel(email?: string | null): string {
  if (!email) return '';
  if (isPhoneAuthEmail(email)) return phoneFromAuthEmail(email);
  return email.trim();
}

export function resolveAuthIdentifier(raw: string): {
  authEmail: string;
  isPhone: boolean;
  displayLabel: string;
  phone?: string;
} | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (clean.includes('@')) {
    const lower = clean.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) return null;
    return { authEmail: lower, isPhone: false, displayLabel: lower };
  }
  const digits = normalizePhone(clean);
  if (digits.length < 10 || digits.length > 15) return null;
  return {
    authEmail: `${digits}@${PHONE_AUTH_DOMAIN}`,
    isPhone: true,
    displayLabel: digits,
    phone: digits,
  };
}

export async function compressProofImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (JPG, PNG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('File is too large. Please select an image under 8 MB.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process image.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', 0.65);
  if (out.length > 350000) {
    return canvas.toDataURL('image/jpeg', 0.45);
  }
  return out;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? roundCurrency(amount) : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

/** Compress a shopkeeper's payment QR image while keeping it crisp and scannable (<= 250 KB). */
export async function compressQrImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload an image file (PNG, JPG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('QR image is too large. Please select an image under 8 MB.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the QR image file.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid QR image file.'));
    el.src = dataUrl;
  });
  const maxDim = 520;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Prefer crisp PNG if compact; fallback to high-quality JPEG so scanners stay happy
  const pngUrl = canvas.toDataURL('image/png');
  if (pngUrl.length <= 240_000) return pngUrl;
  for (const q of [0.92, 0.85, 0.75, 0.65]) {
    const jpgUrl = canvas.toDataURL('image/jpeg', q);
    if (jpgUrl.length <= 240_000) return jpgUrl;
  }
  throw new Error('QR image could not be compressed under 240 KB. Please crop tightly to the QR code.');
}

export function generateBillNumber(existingBills: Bill[]): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const prefix = `BZ-${y}${m}${day}-`;

  let maxSeq = 0;
  for (const b of existingBills) {
    if (b.billNumber.startsWith(prefix)) {
      const n = parseInt(b.billNumber.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
    }
  }
  const seq = String(maxSeq + 1).padStart(4, '0');
  return `${prefix}${seq}`;
}

export function exportProductsToCSV(products: Product[]): string {
  const headers = [
    'Name',
    'SKU',
    'Category',
    'Unit',
    'SellingPrice',
    'CostPrice',
    'Stock',
    'LowStockThreshold',
  ];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = products.map((p) =>
    [
      esc(p.name),
      esc(p.sku),
      esc(p.category),
      esc(p.unit),
      p.price,
      p.costPrice ?? 0,
      p.stock,
      p.lowStockThreshold,
    ].join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
