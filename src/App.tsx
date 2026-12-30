import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Receipt,
  Package,
  ClipboardList,
  BarChart3,
  Settings,
  CheckCircle2,
  Wallet,
  Store,
  User,
  LogOut,
  Share2,
  KeyRound,
  ShoppingBag,
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  deleteDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  changeUserPassword,
  db,
  logFirestoreError,
  OperationType,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
  signOutUser,
  signUpWithEmail,
} from './firebase';
import type {
  Bill,
  CartItem,
  Customer,
  CustomerOrder,
  DiscountType,
  KycDocType,
  LedgerEntry,
  MembershipRequest,
  OrderLineItem,
  OrderStatus,
  PhoneLinkRequest,
  PrintFormat,
  Product,
  RequestStatus,
  SettlementType,
  ShopRecord,
  ShopSettings,
  UnavailableRequest,
  UserRole,
} from './types';
import { DEFAULT_SETTINGS } from './data/seed';
import {
  formatAccountLabel,
  generateBillNumber,
  generateOrderNumber,
  generateVerificationCode,
  isPhoneAuthEmail,
  loadSettings,
  normalizePhone,
  playOrderChime,
  roundCurrency,
  saveSettings,
  stripUndefined,
} from './utils/storage';
import { AuthGate } from './components/AuthGate';
import { BillingView } from './components/BillingView';
import { InventoryView } from './components/InventoryView';
import { DemandLogView } from './components/DemandLogView';
import { SalesHistoryView } from './components/SalesHistoryView';
import { AccountsView } from './components/AccountsView';
import { OrdersView } from './components/OrdersView';
import {
  CustomerPortalView,
  type CrossShopBillItem,
  type CrossShopCustomerDue,
  type CrossShopLedgerItem,
  type CrossShopOrderItem,
} from './components/CustomerPortalView';
import { ReceiptView } from './components/ReceiptView';
import {
  ChangePasswordModal,
  ProductModal,
  ReceiptPreviewModal,
  SettingsModal,
  UnavailableRequestModal,
} from './components/Modals';

type ShopkeeperTab =
  | 'billing'
  | 'orders'
  | 'inventory'
  | 'demand'
  | 'accounts'
  | 'sales';

const PENDING_SHOP_KEY = 'billzy_pending_shop_visit';

function parseShopIdFromInput(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  try {
    if (clean.includes('://') || clean.includes('?shop=')) {
      const normalized = clean.includes('://') ? clean : `https://billzy.app/${clean.replace(/^\//, '')}`;
      const url = new URL(normalized);
      return (url.searchParams.get('shop') ?? '').trim();
    }
  } catch {
    // Fallback to raw shop ID below
  }
  return clean.replace(/[^a-zA-Z0-9_-]/g, '');
}

function getInitialShopParam(): string {
  if (typeof window === 'undefined') return '';
  const fromUrl = (new URLSearchParams(window.location.search).get('shop') ?? '').trim();
  if (fromUrl) {
    try {
      window.sessionStorage.setItem(PENDING_SHOP_KEY, fromUrl);
    } catch {
      // Ignore storage restrictions
    }
    return fromUrl;
  }
  try {
    return window.sessionStorage.getItem(PENDING_SHOP_KEY) ?? '';
  } catch {
    return '';
  }
}

export function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userPhone, setUserPhone] = useState('');
  const [visitedShopIds, setVisitedShopIds] = useState<string[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [previewCustomerMode, setPreviewCustomerMode] = useState(false);
  const [activeTab, setActiveTab] = useState<ShopkeeperTab>('billing');

  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [selectedCustomerShopId, setSelectedCustomerShopId] = useState<string>(
    getInitialShopParam
  );

  // Start empty so stale or sample records never flash before live Firestore data loads
  const [products, setProducts] = useState<Product[]>([]);
  const [productCosts, setProductCosts] = useState<Record<string, number>>({});
  const [bills, setBills] = useState<Bill[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [requests, setRequests] = useState<UnavailableRequest[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loadedOrderForBilling, setLoadedOrderForBilling] =
    useState<CustomerOrder | null>(null);
  const [linkRequests, setLinkRequests] = useState<PhoneLinkRequest[]>([]);
  const [activeShopLinkRequest, setActiveShopLinkRequest] =
    useState<PhoneLinkRequest | null>(null);
  const [membershipRequests, setMembershipRequests] = useState<
    MembershipRequest[]
  >([]);
  const [activeShopMembershipRequest, setActiveShopMembershipRequest] =
    useState<MembershipRequest | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(loadSettings);
  const [cart, setCart] = useState<CartItem[]>([]);

  // Modal states
  const [productModalState, setProductModalState] = useState<{
    open: boolean;
    initial?: Partial<Product> | null;
    convertRequestId?: string;
  }>({ open: false });

  const [unavailableModal, setUnavailableModal] = useState<{
    open: boolean;
    prefillName?: string;
    prefillPhone?: string;
    prefillCustomerName?: string;
  }>({ open: false });

  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    bill: Bill;
    format: PrintFormat;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [rawShopDues, setRawShopDues] = useState<
    Array<{ shopId: string; customer: Customer }>
  >([]);
  const [rawLedgerItems, setRawLedgerItems] = useState<
    Array<{ shopId: string; entry: LedgerEntry }>
  >([]);
  const [rawCustomerBills, setRawCustomerBills] = useState<
    Array<{ shopId: string; bill: Bill }>
  >([]);
  const [rawCustomerOrders, setRawCustomerOrders] = useState<
    Array<{ shopId: string; order: CustomerOrder }>
  >([]);
  const authActionInFlightRef = useRef(false);
  const seenPendingOrderIdsRef = useRef<Set<string> | null>(null);

  const ownShopId = user && userRole === 'shopkeeper' ? `shop-${user.uid.slice(0, 10)}` : '';
  const isShopkeeper = Boolean(user && userRole === 'shopkeeper');

  // Intelligent "My Visited Shops": ONLY shops this customer has visited via link/code
  // OR interacted with (billed, linked, ledger entry, or order placed at least once).
  const customerShops = useMemo<ShopRecord[]>(() => {
    if (isShopkeeper) return [];
    const allowed = new Set<string>(visitedShopIds);
    for (const d of rawShopDues) allowed.add(d.shopId);
    for (const l of rawLedgerItems) allowed.add(l.shopId);
    for (const b of rawCustomerBills) allowed.add(b.shopId);
    for (const o of rawCustomerOrders) allowed.add(o.shopId);
    return shops.filter((s) => allowed.has(s.id));
  }, [isShopkeeper, visitedShopIds, rawShopDues, rawLedgerItems, rawCustomerBills, rawCustomerOrders, shops]);

  // Shopkeepers are strictly locked to their own shop even when previewing Customer View
  const activeShopId = isShopkeeper
    ? ownShopId
    : customerShops.some((s) => s.id === selectedCustomerShopId)
    ? selectedCustomerShopId
    : customerShops[0]?.id ?? '';

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3800);
  };

  const clearPrivateState = () => {
    setUserPhone('');
    setVisitedShopIds([]);
    setSelectedCustomerShopId('');
    setShops([]);
    setProducts([]);
    setProductCosts({});
    setBills([]);
    setCustomers([]);
    setLedger([]);
    setRequests([]);
    setOrders([]);
    setLoadedOrderForBilling(null);
    seenPendingOrderIdsRef.current = null;
    setLinkRequests([]);
    setActiveShopLinkRequest(null);
    setMembershipRequests([]);
    setActiveShopMembershipRequest(null);
    setCart([]);
    setRawShopDues([]);
    setRawLedgerItems([]);
    setRawCustomerBills([]);
    setRawCustomerOrders([]);
    setPreviewBill(null);
    setPrintTarget(null);
    setSettingsOpen(false);
    setChangePwOpen(false);
    setProductModalState({ open: false });
    setUnavailableModal({ open: false });
  };

  // Derive shopkeeper settings directly from live shop record (avoids setState in effect)
  const ownShopRecord = ownShopId ? shops.find((s) => s.id === ownShopId) : undefined;
  const effectiveSettings = useMemo<ShopSettings>(() => {
    if (isShopkeeper && ownShopRecord) {
      return {
        shopName: ownShopRecord.name,
        tagline: ownShopRecord.tagline,
        address: ownShopRecord.address,
        phone: ownShopRecord.phone,
        gstin: ownShopRecord.gstin,
        defaultGstPercent: ownShopRecord.defaultGstPercent,
        printFormat: ownShopRecord.printFormat,
        receiptFooter: ownShopRecord.receiptFooter,
        isOpen: ownShopRecord.isOpen ?? true,
        statusUpdatedAt: ownShopRecord.statusUpdatedAt,
        membershipFee: ownShopRecord.membershipFee ?? 199,
        membershipBonusPoints: ownShopRecord.membershipBonusPoints ?? 100,
        pointsPer100Spent: ownShopRecord.pointsPer100Spent ?? 5,
        pointValue: ownShopRecord.pointValue ?? 1,
        upiId: ownShopRecord.upiId,
        paymentQrDataUrl: ownShopRecord.paymentQrDataUrl,
      };
    }
    return settings;
  }, [isShopkeeper, ownShopRecord, settings]);

  // Merge private costPrice map onto public products only when viewing own shop
  const mergedProducts = useMemo<Product[]>(() => {
    if (!isShopkeeper || activeShopId !== ownShopId) {
      return products.map(({ costPrice: _ignored, ...pub }) => pub);
    }
    return products.map((p) => {
      const cost = productCosts[p.id];
      return cost !== undefined ? { ...p, costPrice: cost } : p;
    });
  }, [isShopkeeper, activeShopId, ownShopId, products, productCosts]);

  // Resolve shop names for cross-shop customer dues, ledger & bills without re-subscribing listeners
  const shopNameMap = useMemo(
    () => new Map(shops.map((s) => [s.id, s.name])),
    [shops]
  );

  const hasVerifiedEmail = Boolean(
    user?.email && (user.emailVerified || isPhoneAuthEmail(user.email))
  );

  const myShopDues = useMemo<CrossShopCustomerDue[]>(() => {
    if (!hasVerifiedEmail) return [];
    return rawShopDues.map((d) => ({
      shopId: d.shopId,
      shopName: shopNameMap.get(d.shopId) ?? d.shopId,
      customer: d.customer,
    }));
  }, [hasVerifiedEmail, rawShopDues, shopNameMap]);

  const myLedgerItems = useMemo<CrossShopLedgerItem[]>(() => {
    if (!hasVerifiedEmail) return [];
    return rawLedgerItems.map((l) => ({
      shopId: l.shopId,
      shopName: shopNameMap.get(l.shopId) ?? l.shopId,
      entry: l.entry,
    }));
  }, [hasVerifiedEmail, rawLedgerItems, shopNameMap]);

  const myBills = useMemo<CrossShopBillItem[]>(() => {
    if (!hasVerifiedEmail) return [];
    return rawCustomerBills.map((b) => ({
      shopId: b.shopId,
      shopName: shopNameMap.get(b.shopId) ?? b.shopId,
      bill: b.bill,
    }));
  }, [hasVerifiedEmail, rawCustomerBills, shopNameMap]);

  const myOrders = useMemo<CrossShopOrderItem[]>(() => {
    if (!user) return [];
    return rawCustomerOrders.map((o) => ({
      shopId: o.shopId,
      shopName: shopNameMap.get(o.shopId) ?? o.shopId,
      order: o.order,
    }));
  }, [user, rawCustomerOrders, shopNameMap]);

  // Persist only non-sensitive display/print preferences locally
  useEffect(() => saveSettings(effectiveSettings), [effectiveSettings]);

  // Listen to Firebase Auth + load role & phone from /users/{uid} (mount once)
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (authActionInFlightRef.current) return;

      if (!fbUser) {
        setUser(null);
        setUserRole(null);
        setPreviewCustomerMode(false);
        clearPrivateState();
        setAuthReady(true);
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, 'users', fbUser.uid));
        if (userSnap.exists()) {
          const data = userSnap.data() as {
            role?: UserRole;
            phone?: string;
            visitedShopIds?: string[];
          };
          setUserRole(data.role === 'shopkeeper' ? 'shopkeeper' : 'customer');
          setUserPhone(data.phone ?? '');
          setVisitedShopIds(
            Array.isArray(data.visitedShopIds) ? data.visitedShopIds : []
          );
        } else {
          setUserRole('customer');
          setUserPhone('');
          setVisitedShopIds([]);
        }
      } catch {
        setUserRole('customer');
        setUserPhone('');
        setVisitedShopIds([]);
      }
      setUser(fbUser);
      setAuthReady(true);
    });

    return () => {
      unsubAuth();
    };
  }, []);

  // Listen to authenticated shops directory (used only to resolve metadata for visited shops)
  useEffect(() => {
    if (!user) return;
    const unsubShops = onSnapshot(
      collection(db, 'shops'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ShopRecord, 'id'>),
        }));
        setShops(list);
      },
      (err) => {
        console.warn('Shops directory listener fallback:', err.message);
      }
    );

    return () => {
      unsubShops();
    };
  }, [user]);

  const recordVisitedShop = async (shopId: string) => {
    if (!user || isShopkeeper || !shopId) return;
    const cleanId = shopId.trim();
    if (!cleanId) return;
    setVisitedShopIds((prev) => (prev.includes(cleanId) ? prev : [...prev, cleanId]));
    setSelectedCustomerShopId(cleanId);
    const now = new Date().toISOString();
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      const existing = snap.exists()
        ? (snap.data() as Record<string, unknown>)
        : {
            uid: user.uid,
            role: 'customer',
            displayName: user.displayName ?? 'Customer',
            createdAt: now,
          };
      const prevIds = Array.isArray(existing.visitedShopIds)
        ? (existing.visitedShopIds as string[])
        : [];
      if (prevIds.includes(cleanId)) return;
      const nextIds = [...prevIds, cleanId].slice(-100);
      await setDoc(
        userRef,
        stripUndefined({
          ...existing,
          visitedShopIds: nextIds,
          updatedAt: now,
        })
      );
      setVisitedShopIds(nextIds);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  // Auto-add a shop to customer's visited list when they open a shop's shared link (?shop=<id>)
  useEffect(() => {
    if (!user || isShopkeeper || userRole !== 'customer') return;
    let pendingId = '';
    try {
      pendingId = window.sessionStorage.getItem(PENDING_SHOP_KEY) ?? '';
    } catch {
      pendingId = '';
    }
    if (!pendingId) return;
    const matchedShop = shops.find((s) => s.id === pendingId);
    if (!matchedShop) return;
    let cancelled = false;
    const cleanId = matchedShop.id;
    const now = new Date().toISOString();
    const userRef = doc(db, 'users', user.uid);
    void getDoc(userRef)
      .then(async (snap) => {
        const existing = snap.exists()
          ? (snap.data() as Record<string, unknown>)
          : {
              uid: user.uid,
              role: 'customer',
              displayName: user.displayName ?? 'Customer',
              createdAt: now,
            };
        const prevIds = Array.isArray(existing.visitedShopIds)
          ? (existing.visitedShopIds as string[])
          : [];
        const nextIds = prevIds.includes(cleanId)
          ? prevIds
          : [...prevIds, cleanId].slice(-100);
        if (!prevIds.includes(cleanId)) {
          await setDoc(
            userRef,
            stripUndefined({
              ...existing,
              visitedShopIds: nextIds,
              updatedAt: now,
            })
          );
        }
        if (cancelled) return;
        setVisitedShopIds(nextIds);
        setSelectedCustomerShopId(cleanId);
        try {
          window.sessionStorage.removeItem(PENDING_SHOP_KEY);
          if (window.location.search.includes('shop=')) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('shop');
            window.history.replaceState(
              {},
              '',
              cleanUrl.pathname + cleanUrl.search + cleanUrl.hash
            );
          }
        } catch {
          // Ignore history/storage restrictions
        }
      })
      .catch((err) => {
        logFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isShopkeeper, userRole, shops]);

  const handleAddVisitedShop = async (rawLinkOrId: string) => {
    if (!user || isShopkeeper) {
      throw new Error('Sign in as a customer to add a visited shop.');
    }
    const parsedId = parseShopIdFromInput(rawLinkOrId);
    if (!parsedId) {
      throw new Error('Paste a valid shop link or Shop ID.');
    }
    let found = shops.find((s) => s.id === parsedId);
    if (!found) {
      const snap = await getDoc(doc(db, 'shops', parsedId));
      if (!snap.exists()) {
        throw new Error('Shop not found. Double-check the link or Shop ID from the shopkeeper.');
      }
      found = { id: snap.id, ...(snap.data() as Omit<ShopRecord, 'id'>) };
      setShops((prev) => (prev.some((s) => s.id === found!.id) ? prev : [...prev, found!]));
    }
    await recordVisitedShop(found.id);
    showToast(`Added "${found.name}" to your visited shops!`);
  };

  // Listen to active shop's public catalog + shopkeeper's private collections
  useEffect(() => {
    if (!user || !activeShopId) return;

    const unsubProducts = onSnapshot(
      collection(db, 'shops', activeShopId, 'products'),
      (snap) => {
        setProducts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Product, 'id'>),
          }))
        );
      },
      (err) => console.warn('Catalog listener fallback:', err.message)
    );

    if (!isShopkeeper || activeShopId !== ownShopId) {
      return () => unsubProducts();
    }

    const unsubCosts = onSnapshot(
      collection(db, 'shops', ownShopId, 'productCosts'),
      (snap) => {
        const next: Record<string, number> = {};
        for (const d of snap.docs) {
          const data = d.data() as { productId?: string; costPrice?: number };
          if (typeof data.costPrice === 'number') {
            next[data.productId || d.id] = data.costPrice;
          }
        }
        setProductCosts(next);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/productCosts`);
      }
    );

    const unsubBills = onSnapshot(
      collection(db, 'shops', ownShopId, 'bills'),
      (snap) => {
        setBills(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Bill, 'id'>),
          }))
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/bills`);
        showToast('Could not load bills from cloud.');
      }
    );

    const unsubCustomers = onSnapshot(
      collection(db, 'shops', ownShopId, 'customers'),
      (snap) => {
        setCustomers(snap.docs.map((d) => d.data() as Customer));
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/customers`);
        showToast('Could not load customers from cloud.');
      }
    );

    const unsubLedger = onSnapshot(
      collection(db, 'shops', ownShopId, 'ledgerEntries'),
      (snap) => {
        setLedger(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LedgerEntry, 'id'>),
          }))
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/ledgerEntries`);
        showToast('Could not load ledger entries from cloud.');
      }
    );

    const unsubRequests = onSnapshot(
      collection(db, 'shops', ownShopId, 'requests'),
      (snap) => {
        setRequests(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<UnavailableRequest, 'id'>),
          }))
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/requests`);
        showToast('Could not load notify list from cloud.');
      }
    );

    const unsubLinkRequests = onSnapshot(
      collection(db, 'shops', ownShopId, 'linkRequests'),
      (snap) => {
        setLinkRequests(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PhoneLinkRequest, 'id'>),
          }))
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/linkRequests`);
      }
    );

    const unsubOrders = onSnapshot(
      collection(db, 'shops', ownShopId, 'orders'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CustomerOrder, 'id'>),
        }));
        setOrders(list);
        setLoadedOrderForBilling((curr) => {
          if (!curr) return null;
          const live = list.find((o) => o.id === curr.id);
          if (!live || live.status === 'cancelled' || live.status === 'completed') {
            return null;
          }
          return live;
        });

        // Notify shopkeeper with toast + subtle chime when a brand-new pending order arrives
        const currentPending = list.filter((o) => o.status === 'pending');
        if (seenPendingOrderIdsRef.current === null) {
          seenPendingOrderIdsRef.current = new Set(currentPending.map((o) => o.id));
        } else {
          const brandNew = currentPending.filter(
            (o) => !seenPendingOrderIdsRef.current?.has(o.id)
          );
          if (brandNew.length > 0) {
            for (const o of brandNew) {
              seenPendingOrderIdsRef.current.add(o.id);
            }
            const first = brandNew[0];
            showToast(
              brandNew.length === 1
                ? `New pickup order ${first.orderNumber} from ${first.customerName || 'Customer'}!`
                : `${brandNew.length} new pickup orders received!`
            );
            playOrderChime();
          }
        }
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/orders`);
      }
    );

    const unsubMembershipRequests = onSnapshot(
      collection(db, 'shops', ownShopId, 'membershipRequests'),
      (snap) => {
        setMembershipRequests(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MembershipRequest, 'id'>),
          }))
        );
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, `shops/${ownShopId}/membershipRequests`);
      }
    );

    return () => {
      unsubProducts();
      unsubCosts();
      unsubBills();
      unsubCustomers();
      unsubLedger();
      unsubRequests();
      unsubLinkRequests();
      unsubOrders();
      unsubMembershipRequests();
    };
  }, [user, activeShopId, isShopkeeper, ownShopId]);

  // Listen to signed-in customer's own pickup orders across ALL shops
  useEffect(() => {
    if (!user) return;
    const unsubMyOrders = onSnapshot(
      query(
        collectionGroup(db, 'orders'),
        where('customerUid', '==', user.uid)
      ),
      (snap) => {
        setRawCustomerOrders(
          snap.docs.map((d) => ({
            shopId: d.ref.parent.parent?.id ?? 'unknown',
            order: {
              id: d.id,
              ...(d.data() as Omit<CustomerOrder, 'id'>),
            },
          }))
        );
      },
      (err) => console.warn('Cross-shop orders listener:', err.message)
    );

    return () => unsubMyOrders();
  }, [user]);

  // Listen to signed-in customer's own phone link & membership request for the currently selected shop
  useEffect(() => {
    if (!user || isShopkeeper || !activeShopId) {
      return;
    }

    const unsubOwnLink = onSnapshot(
      doc(db, 'shops', activeShopId, 'linkRequests', user.uid),
      (snap) => {
        if (snap.exists()) {
          setActiveShopLinkRequest({
            id: snap.id,
            ...(snap.data() as Omit<PhoneLinkRequest, 'id'>),
          });
        } else {
          setActiveShopLinkRequest(null);
        }
      },
      (err) => {
        console.warn('Own link request listener:', err.message);
        setActiveShopLinkRequest(null);
      }
    );

    const unsubOwnMembership = onSnapshot(
      doc(db, 'shops', activeShopId, 'membershipRequests', user.uid),
      (snap) => {
        if (snap.exists()) {
          setActiveShopMembershipRequest({
            id: snap.id,
            ...(snap.data() as Omit<MembershipRequest, 'id'>),
          });
        } else {
          setActiveShopMembershipRequest(null);
        }
      },
      (err) => {
        console.warn('Own membership request listener:', err.message);
        setActiveShopMembershipRequest(null);
      }
    );

    return () => {
      unsubOwnLink();
      unsubOwnMembership();
    };
  }, [user, isShopkeeper, activeShopId]);

  // Listen to verified customer's (or phone-account's) own account dues & ledger across ALL shops
  useEffect(() => {
    if (!user?.email || (!user.emailVerified && !isPhoneAuthEmail(user.email))) {
      return;
    }

    const emailLower = user.email.toLowerCase();

    const unsubCrossCustomers = onSnapshot(
      query(
        collectionGroup(db, 'customers'),
        where('customerEmail', '==', emailLower)
      ),
      (snap) => {
        setRawShopDues(
          snap.docs.map((d) => ({
            shopId: d.ref.parent.parent?.id ?? 'unknown',
            customer: d.data() as Customer,
          }))
        );
      },
      (err) => console.warn('Cross-shop customer dues listener:', err.message)
    );

    const unsubCrossLedger = onSnapshot(
      query(
        collectionGroup(db, 'ledgerEntries'),
        where('customerEmail', '==', emailLower)
      ),
      (snap) => {
        setRawLedgerItems(
          snap.docs.map((d) => ({
            shopId: d.ref.parent.parent?.id ?? 'unknown',
            entry: {
              id: d.id,
              ...(d.data() as Omit<LedgerEntry, 'id'>),
            },
          }))
        );
      },
      (err) => console.warn('Cross-shop ledger listener:', err.message)
    );

    const unsubCrossBills = onSnapshot(
      query(
        collectionGroup(db, 'bills'),
        where('customerEmail', '==', emailLower)
      ),
      (snap) => {
        setRawCustomerBills(
          snap.docs.map((d) => ({
            shopId: d.ref.parent.parent?.id ?? 'unknown',
            bill: {
              id: d.id,
              ...(d.data() as Omit<Bill, 'id'>),
            },
          }))
        );
      },
      (err) => console.warn('Cross-shop bills listener:', err.message)
    );

    return () => {
      unsubCrossCustomers();
      unsubCrossLedger();
      unsubCrossBills();
    };
  }, [user?.email, user?.emailVerified]);

  /* Entry Gate Auth Handler (Role-Locked) */
  const handleEmailAuth = async ({
    role,
    mode,
    email,
    password,
    displayName,
    shopName,
    phone,
  }: {
    role: UserRole;
    mode: 'signin' | 'signup';
    email: string;
    password: string;
    displayName: string;
    shopName?: string;
    phone?: string;
  }) => {
    const now = new Date().toISOString();
    authActionInFlightRef.current = true;
    try {
      if (mode === 'signup') {
        const cred = await signUpWithEmail(email, password, displayName);
        const uid = cred.user.uid;
        const newShopId = role === 'shopkeeper' ? `shop-${uid.slice(0, 10)}` : undefined;

        await setDoc(
          doc(db, 'users', uid),
          stripUndefined({
            uid,
            role,
            displayName,
            ...(newShopId ? { shopId: newShopId } : {}),
            ...(phone ? { phone } : {}),
            createdAt: now,
            updatedAt: now,
          })
        );

        if (role === 'shopkeeper' && newShopId) {
          const chosenName = shopName?.trim() || 'My Shop';
          await setDoc(doc(db, 'shops', newShopId), {
            name: chosenName,
            tagline: '',
            address: '',
            phone: '',
            gstin: '',
            defaultGstPercent: 0,
            printFormat: DEFAULT_SETTINGS.printFormat,
            receiptFooter: DEFAULT_SETTINGS.receiptFooter,
            isOpen: true,
            statusUpdatedAt: now,
            membershipFee: DEFAULT_SETTINGS.membershipFee ?? 199,
            membershipBonusPoints: DEFAULT_SETTINGS.membershipBonusPoints ?? 100,
            pointsPer100Spent: DEFAULT_SETTINGS.pointsPer100Spent ?? 5,
            pointValue: DEFAULT_SETTINGS.pointValue ?? 1,
            ownerUid: uid,
            createdAt: now,
            updatedAt: now,
          });
          setSettings((prev) => ({
            ...prev,
            shopName: chosenName,
            tagline: '',
            address: '',
            phone: '',
            gstin: '',
            defaultGstPercent: 0,
            isOpen: true,
            statusUpdatedAt: now,
          }));
        }

        setUserRole(role);
        setUserPhone(phone ?? '');
        setUser(cred.user);
        setAuthReady(true);
        showToast(
          role === 'shopkeeper'
            ? `Welcome! Shop "${shopName?.trim() || 'My Shop'}" is ready.`
            : isPhoneAuthEmail(email)
            ? 'Customer account created! You can now browse shops and place orders.'
            : 'Customer account created! Verify your email to sync bills across shops.'
        );
        return;
      }

      // Sign In: verify password via Firebase Auth AND verify role in /users/{uid}
      const cred = await signInWithEmail(email, password);
      const uid = cred.user.uid;
      const userSnap = await getDoc(doc(db, 'users', uid));
      const userData = userSnap.exists()
        ? (userSnap.data() as { role?: UserRole; phone?: string })
        : {};
      const storedRole: UserRole = userData.role ?? 'customer';

      if (role === 'shopkeeper' && storedRole !== 'shopkeeper') {
        await signOutUser();
        throw new Error(
          'Access denied: this account is registered as a Customer account, not a Shopkeeper.'
        );
      }

      setUserRole(storedRole);
      setUserPhone(userData.phone ?? '');
      setUser(cred.user);
      setAuthReady(true);
      showToast('Signed in successfully');
    } finally {
      authActionInFlightRef.current = false;
    }
  };

  const handleSaveUserPhone = async (nextPhone: string) => {
    if (!user) return;
    const now = new Date().toISOString();
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const existing = snap.exists()
      ? (snap.data() as Record<string, unknown>)
      : {
          uid: user.uid,
          role: userRole ?? 'customer',
          displayName: user.displayName ?? 'Customer',
          createdAt: now,
        };
    await setDoc(
      userRef,
      stripUndefined({
        ...existing,
        phone: nextPhone,
        updatedAt: now,
      })
    );
    setUserPhone(nextPhone);
  };

  const handleSendLinkRequest = async (shopId: string, phone: string) => {
    if (!user || !user.email) {
      throw new Error('Please sign in first.');
    }
    if (!user.emailVerified && !isPhoneAuthEmail(user.email)) {
      throw new Error('Please verify your email address before linking your phone.');
    }
    const now = new Date().toISOString();
    const reqRef = doc(db, 'shops', shopId, 'linkRequests', user.uid);
    // Delete any pending/declined request first since identity fields are immutable on update
    const existing = await getDoc(reqRef);
    if (existing.exists()) {
      const data = existing.data() as { status?: string };
      if (data.status === 'approved') {
        throw new Error('Your phone is already linked to this shop.');
      }
      await deleteDoc(reqRef);
    }
    await setDoc(reqRef, {
      customerUid: user.uid,
      customerEmail: user.email.toLowerCase(),
      customerName: user.displayName || 'Customer',
      phone,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    void recordVisitedShop(shopId);
    showToast('Phone link request sent to shopkeeper.');
  };

  const handleApproveLinkRequest = async (req: PhoneLinkRequest) => {
    if (!isShopkeeper || !ownShopId) return;
    const now = new Date().toISOString();
    const emailLower = req.customerEmail.toLowerCase();
    const existingCust = customers.find((c) => c.phone === req.phone);
    const prevEmail = existingCust?.customerEmail?.toLowerCase() ?? '';
    const replacingExistingEmail = Boolean(prevEmail) && prevEmail !== emailLower;

    if (replacingExistingEmail) {
      const confirmed = window.confirm(
        `Phone ${req.phone} is already linked to ${prevEmail}.\n\nReplace it with ${emailLower}? Only proceed if you verified this customer in person.`
      );
      if (!confirmed) return;
    }

    try {
      // If replacing a previously linked email, revoke any old approved linkRequest for that phone
      if (replacingExistingEmail) {
        const oldApproved = linkRequests.filter(
          (lr) =>
            lr.id !== req.id &&
            lr.phone === req.phone &&
            lr.customerEmail.toLowerCase() === prevEmail &&
            lr.status === 'approved'
        );
        for (const old of oldApproved) {
          await setDoc(doc(db, 'shops', ownShopId, 'linkRequests', old.id), {
            customerUid: old.customerUid,
            customerEmail: old.customerEmail,
            customerName: old.customerName,
            phone: old.phone,
            status: 'declined',
            createdAt: old.createdAt,
            updatedAt: now,
          });
        }
      }

      await setDoc(doc(db, 'shops', ownShopId, 'linkRequests', req.id), {
        customerUid: req.customerUid,
        customerEmail: req.customerEmail,
        customerName: req.customerName,
        phone: req.phone,
        status: 'approved',
        createdAt: req.createdAt,
        updatedAt: now,
      });

      const nextCust: Customer = existingCust
        ? { ...existingCust, customerEmail: emailLower, updatedAt: now }
        : {
            phone: req.phone,
            name: req.customerName || 'Customer',
            customerEmail: emailLower,
            totalBilled: 0,
            totalPaid: 0,
            balanceDue: 0,
            visitCount: 0,
            createdAt: now,
            updatedAt: now,
          };

      setCustomers((prev) =>
        existingCust
          ? prev.map((c) => (c.phone === req.phone ? nextCust : c))
          : [nextCust, ...prev]
      );
      await syncCustomerToCloud(nextCust);

      // Backfill customerEmail onto unlinked bills/ledger entries (or previous owner's records only if explicitly confirmed)
      const matchingBills = bills.filter((b) => {
        if (b.customerPhone !== req.phone) return false;
        const bEmail = b.customerEmail?.toLowerCase() ?? '';
        if (!bEmail) return true;
        return replacingExistingEmail && bEmail === prevEmail;
      });
      if (matchingBills.length > 0) {
        const updatedBills = matchingBills.map((b) => ({
          ...b,
          customerEmail: emailLower,
        }));
        setBills((prev) =>
          prev.map((b) => updatedBills.find((u) => u.id === b.id) ?? b)
        );
        for (const ub of updatedBills) {
          void syncBillToCloud(ub);
        }
      }

      const matchingLedger = ledger.filter((l) => {
        if (l.customerPhone !== req.phone) return false;
        const lEmail = l.customerEmail?.toLowerCase() ?? '';
        if (!lEmail) return true;
        return replacingExistingEmail && lEmail === prevEmail;
      });
      if (matchingLedger.length > 0) {
        const updatedLedger = matchingLedger.map((l) => ({
          ...l,
          customerEmail: emailLower,
        }));
        setLedger((prev) =>
          prev.map((l) => updatedLedger.find((u) => u.id === l.id) ?? l)
        );
        for (const ul of updatedLedger) {
          void syncLedgerToCloud(ul);
        }
      }

      showToast(`Linked ${req.phone} — all past and future bills will now sync.`);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/linkRequests/${req.id}`);
      showToast('Could not approve phone link request.');
    }
  };

  const handleDeclineLinkRequest = async (req: PhoneLinkRequest) => {
    if (!isShopkeeper || !ownShopId) return;
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'shops', ownShopId, 'linkRequests', req.id), {
        customerUid: req.customerUid,
        customerEmail: req.customerEmail,
        customerName: req.customerName,
        phone: req.phone,
        status: 'declined',
        createdAt: req.createdAt,
        updatedAt: now,
      });
      showToast('Link request declined.');
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/linkRequests/${req.id}`);
      showToast('Could not decline request.');
    }
  };

  /* Customer Pickup Orders */
  const handlePlaceOrder = async ({
    shopId,
    customerName,
    customerPhone,
    note,
    items,
    estimatedTotal,
  }: {
    shopId: string;
    customerName: string;
    customerPhone: string;
    note: string;
    items: OrderLineItem[];
    estimatedTotal: number;
  }) => {
    if (!user || !user.email) {
      throw new Error('Please sign in to place an order.');
    }
    if (!user.emailVerified && !isPhoneAuthEmail(user.email)) {
      throw new Error('Please verify your email address before placing a pickup order.');
    }
    if (items.length === 0 || items.length > 50) {
      throw new Error('Orders must contain between 1 and 50 different items.');
    }
    const now = new Date().toISOString();
    const id = `ord-${Date.now()}`;
    const orderNumber = generateOrderNumber();
    const docData = stripUndefined({
      orderNumber,
      shopId,
      customerUid: user.uid,
      customerEmail: user.email.toLowerCase(),
      customerName,
      customerPhone,
      items,
      estimatedTotal: roundCurrency(estimatedTotal),
      ...(note ? { note } : {}),
      status: 'pending' as OrderStatus,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, 'shops', shopId, 'orders', id), docData);
    void recordVisitedShop(shopId);
    showToast(`Order ${orderNumber} sent to the shop!`);
  };

  const handleUpdateOrderStatus = async (
    order: CustomerOrder,
    status: OrderStatus,
    billNumber?: string
  ) => {
    if (!isShopkeeper || !ownShopId) return;
    const now = new Date().toISOString();
    try {
      const next: CustomerOrder = {
        ...order,
        status,
        ...(billNumber && status === 'completed' ? { billNumber } : {}),
        updatedAt: now,
      };
      const { id, ...rest } = next;
      await setDoc(
        doc(db, 'shops', ownShopId, 'orders', id),
        stripUndefined(rest as unknown as Record<string, unknown>)
      );
      const label =
        status === 'preparing'
          ? 'Marked as packing.'
          : status === 'ready'
          ? `Order ${order.orderNumber} marked Ready for Pickup!`
          : status === 'completed'
          ? `Order ${order.orderNumber} completed.`
          : `Order ${order.orderNumber} cancelled.`;
      showToast(label);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/orders/${order.id}`);
      showToast('Could not update order status.');
    }
  };

  const handleCancelOrder = async (order: CustomerOrder) => {
    if (!user) return;
    const now = new Date().toISOString();
    try {
      const { id, ...rest } = {
        ...order,
        status: 'cancelled' as OrderStatus,
        updatedAt: now,
      };
      await setDoc(
        doc(db, 'shops', order.shopId, 'orders', id),
        stripUndefined(rest as unknown as Record<string, unknown>)
      );
      showToast(`Order ${order.orderNumber} cancelled.`);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${order.shopId}/orders/${order.id}`);
      showToast('Could not cancel order (shop may already be packing it).');
    }
  };

  const handleLoadOrderIntoBilling = (order: CustomerOrder) => {
    if (!isShopkeeper || !Array.isArray(order.items)) return;
    const nextCart: CartItem[] = [];
    let skipped = 0;
    let clamped = 0;

    // Always use live catalog prices and clamp against live stock to prevent loss
    for (const item of order.items) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.productId !== 'string' ||
        typeof item.qty !== 'number' ||
        !Number.isFinite(item.qty) ||
        item.qty <= 0
      ) {
        skipped++;
        continue;
      }
      const live = mergedProducts.find((p) => p.id === item.productId);
      if (!live || live.stock <= 0) {
        skipped++;
        continue;
      }
      const qty = Math.min(Math.floor(item.qty), live.stock);
      if (qty <= 0) {
        skipped++;
        continue;
      }
      if (qty !== item.qty) clamped++;
      nextCart.push({
        productId: live.id,
        name: live.name,
        sku: live.sku,
        unit: live.unit,
        price: live.price,
        qty,
        maxStock: live.stock,
      });
    }

    if (nextCart.length === 0) {
      showToast('Ordered items are currently out of stock.');
      return;
    }

    setCart(nextCart);
    setLoadedOrderForBilling(order);
    setActiveTab('billing');

    if (skipped > 0 || clamped > 0) {
      showToast(
        `Order ${order.orderNumber} loaded with live prices/stock (${skipped} unavailable, ${clamped} adjusted).`
      );
    } else {
      showToast(`Order ${order.orderNumber} loaded into Billing with live prices.`);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setPreviewCustomerMode(false);
    clearPrivateState();
    showToast('Signed out');
  };

  const handleCopyCustomerLink = async () => {
    if (!ownShopId) return;
    const url = `${window.location.origin}/?shop=${ownShopId}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Customer stock-check link copied!');
    } catch {
      showToast(url);
    }
  };

  /* Cloud sync helpers (strictly scoped to signed-in Shopkeeper's ownShopId) */
  const syncProductToCloud = async (p: Product, hadCostBefore = false) => {
    if (!isShopkeeper || !ownShopId) return;
    try {
      const { costPrice, id, ...publicFields } = p;
      await setDoc(
        doc(db, 'shops', ownShopId, 'products', id),
        stripUndefined(publicFields)
      );
      if (costPrice !== undefined) {
        await setDoc(doc(db, 'shops', ownShopId, 'productCosts', id), {
          productId: id,
          costPrice: roundCurrency(costPrice),
          updatedAt: p.updatedAt,
        });
      } else if (hadCostBefore) {
        await deleteDoc(doc(db, 'shops', ownShopId, 'productCosts', id));
      }
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/products/${p.id}`);
      showToast('Could not sync product changes to cloud.');
    }
  };

  const syncCustomerToCloud = async (c: Customer) => {
    if (!isShopkeeper || !ownShopId) return;
    try {
      await setDoc(
        doc(db, 'shops', ownShopId, 'customers', c.phone),
        stripUndefined(c as unknown as Record<string, unknown>)
      );
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/customers/${c.phone}`);
      showToast('Could not sync customer record to cloud.');
    }
  };

  const syncBillToCloud = async (b: Bill) => {
    if (!isShopkeeper || !ownShopId) return;
    try {
      const { id, ...rest } = b;
      await setDoc(
        doc(db, 'shops', ownShopId, 'bills', id),
        stripUndefined(rest as unknown as Record<string, unknown>)
      );
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/bills/${b.id}`);
      showToast('Could not sync bill to cloud.');
    }
  };

  const syncLedgerToCloud = async (entry: LedgerEntry) => {
    if (!isShopkeeper || !ownShopId) return;
    try {
      const { id, ...rest } = entry;
      await setDoc(
        doc(db, 'shops', ownShopId, 'ledgerEntries', id),
        stripUndefined(rest as unknown as Record<string, unknown>)
      );
    } catch (err) {
      logFirestoreError(
        err,
        OperationType.WRITE,
        `shops/${ownShopId}/ledgerEntries/${entry.id}`
      );
      showToast('Could not sync ledger entry to cloud.');
    }
  };

  const syncRequestToCloud = async (req: UnavailableRequest) => {
    if (!isShopkeeper || !ownShopId) return;
    try {
      const { id, ...rest } = req;
      await setDoc(
        doc(db, 'shops', ownShopId, 'requests', id),
        stripUndefined(rest as unknown as Record<string, unknown>)
      );
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/requests/${req.id}`);
      showToast('Could not sync request to cloud.');
    }
  };

  /* Cart handlers */
  const handleAddToCart = (product: Product) => {
    if (!isShopkeeper || product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map((c) =>
          c.productId === product.id
            ? { ...c, qty: c.qty + 1, maxStock: product.stock }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          price: product.price,
          qty: 1,
          maxStock: product.stock,
        },
      ];
    });
  };

  const handleToggleShopOpen = async () => {
    if (!isShopkeeper || !ownShopId || !user || !ownShopRecord) return;
    const nextOpen = ownShopRecord.isOpen === false;
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'shops', ownShopId),
        stripUndefined({
          name: ownShopRecord.name,
          tagline: ownShopRecord.tagline,
          address: ownShopRecord.address,
          phone: ownShopRecord.phone,
          gstin: ownShopRecord.gstin,
          defaultGstPercent: ownShopRecord.defaultGstPercent,
          printFormat: ownShopRecord.printFormat,
          receiptFooter: ownShopRecord.receiptFooter,
          isOpen: nextOpen,
          statusUpdatedAt: now,
          membershipFee: ownShopRecord.membershipFee ?? 199,
          membershipBonusPoints: ownShopRecord.membershipBonusPoints ?? 100,
          pointsPer100Spent: ownShopRecord.pointsPer100Spent ?? 5,
          pointValue: ownShopRecord.pointValue ?? 1,
          upiId: ownShopRecord.upiId,
          paymentQrDataUrl: ownShopRecord.paymentQrDataUrl,
          ownerUid: user.uid,
          createdAt: ownShopRecord.createdAt,
          updatedAt: now,
        })
      );
      showToast(nextOpen ? 'Shop marked OPEN today.' : 'Shop marked CLOSED today.');
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}`);
      showToast('Could not update shop status.');
    }
  };

  const handleSubmitMembershipRequest = async ({
    shopId,
    phone,
    docType,
    maskedId,
    imageDataUrl,
  }: {
    shopId: string;
    phone: string;
    docType: KycDocType;
    maskedId: string;
    imageDataUrl: string;
  }) => {
    if (!user || !user.email) throw new Error('Please sign in first.');
    if (!user.emailVerified && !isPhoneAuthEmail(user.email)) {
      throw new Error('Please verify your email before applying for membership.');
    }
    const targetShop = shops.find((s) => s.id === shopId);
    const feeAmount = roundCurrency(targetShop?.membershipFee ?? 199);
    const bonusPoints = Math.max(0, Math.floor(targetShop?.membershipBonusPoints ?? 100));
    const now = new Date().toISOString();
    const reqRef = doc(db, 'shops', shopId, 'membershipRequests', user.uid);
    const proofRef = doc(db, 'shops', shopId, 'kycProofs', user.uid);

    const existingReq = await getDoc(reqRef);
    if (existingReq.exists()) {
      const st = (existingReq.data() as { status?: string }).status;
      if (st === 'approved') throw new Error('Your membership is already active.');
      await deleteDoc(reqRef);
    }
    const existingProof = await getDoc(proofRef);
    if (existingProof.exists()) {
      await deleteDoc(proofRef);
    }

    await setDoc(proofRef, {
      customerUid: user.uid,
      shopId,
      docType,
      maskedId,
      imageDataUrl,
      createdAt: now,
    });

    await setDoc(reqRef, {
      shopId,
      customerUid: user.uid,
      customerEmail: user.email.toLowerCase(),
      customerName: user.displayName || 'Customer',
      phone,
      docType,
      maskedId,
      feeAmount,
      bonusPoints,
      verificationCode: generateVerificationCode(),
      phoneConfirmed: false,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    void recordVisitedShop(shopId);
    showToast('Membership & ID proof submitted! Share the 6-digit code with the shopkeeper.');
  };

  const handleLoadKycProof = async (uid: string): Promise<string | null> => {
    if (!isShopkeeper || !ownShopId) return null;
    try {
      const snap = await getDoc(doc(db, 'shops', ownShopId, 'kycProofs', uid));
      if (!snap.exists()) return null;
      return (snap.data() as { imageDataUrl?: string }).imageDataUrl ?? null;
    } catch (err) {
      logFirestoreError(err, OperationType.GET, `shops/${ownShopId}/kycProofs/${uid}`);
      return null;
    }
  };

  const handleApproveMembership = async (req: MembershipRequest, feePaid: number) => {
    if (!isShopkeeper || !ownShopId) return;
    const requiredFee = Math.max(
      1,
      roundCurrency(req.feeAmount || ownShopRecord?.membershipFee || 199)
    );
    if (roundCurrency(feePaid) <= 0 || roundCurrency(feePaid) < requiredFee) {
      showToast(
        `Membership is paid (${requiredFee.toFixed(2)}). Collect the full fee before activating.`
      );
      return;
    }
    const now = new Date().toISOString();
    const emailLower = req.customerEmail.toLowerCase();
    const existingCust = customers.find((c) => c.phone === req.phone);
    if (
      existingCust?.customerEmail &&
      existingCust.customerEmail.toLowerCase() !== emailLower
    ) {
      const ok = window.confirm(
        `Phone ${req.phone} is already linked to ${existingCust.customerEmail}. Replace KYC/membership details for ${emailLower}?`
      );
      if (!ok) return;
    }

    const configuredBonus = Math.max(
      0,
      Math.floor(ownShopRecord?.membershipBonusPoints ?? 100)
    );
    try {
      await setDoc(doc(db, 'shops', ownShopId, 'membershipRequests', req.id), {
        shopId: req.shopId,
        customerUid: req.customerUid,
        customerEmail: req.customerEmail,
        customerName: req.customerName,
        phone: req.phone,
        docType: req.docType,
        maskedId: req.maskedId,
        feeAmount: roundCurrency(feePaid),
        bonusPoints: req.bonusPoints,
        verificationCode: req.verificationCode,
        phoneConfirmed: true,
        status: 'approved',
        createdAt: req.createdAt,
        updatedAt: now,
      });

      const alreadyGranted = Boolean(existingCust?.membershipBonusGranted);
      const grantedBonus = alreadyGranted ? 0 : configuredBonus;
      const nextPoints = (existingCust?.rewardPoints ?? 0) + grantedBonus;

      const nextCust: Customer = existingCust
        ? {
            ...existingCust,
            customerEmail: existingCust.customerEmail || emailLower,
            membershipStatus: 'active',
            membershipPaidAmount: roundCurrency(feePaid),
            membershipActivatedAt: now,
            membershipBonusGranted: true,
            rewardPoints: nextPoints,
            kycDocType: req.docType,
            kycMaskedId: req.maskedId,
            kycVerified: true,
            phoneVerified: true,
            updatedAt: now,
          }
        : {
            phone: req.phone,
            name: req.customerName || 'Customer',
            customerEmail: emailLower,
            totalBilled: 0,
            totalPaid: 0,
            balanceDue: 0,
            visitCount: 0,
            membershipStatus: 'active',
            membershipPaidAmount: roundCurrency(feePaid),
            membershipActivatedAt: now,
            membershipBonusGranted: true,
            rewardPoints: grantedBonus,
            kycDocType: req.docType,
            kycMaskedId: req.maskedId,
            kycVerified: true,
            phoneVerified: true,
            createdAt: now,
            updatedAt: now,
          };

      setCustomers((prev) =>
        existingCust
          ? prev.map((c) => (c.phone === req.phone ? nextCust : c))
          : [nextCust, ...prev]
      );
      await syncCustomerToCloud(nextCust);

      // Backfill customerEmail only on unlinked records for this phone
      const unlinkedBills = bills.filter(
        (b) => b.customerPhone === req.phone && !b.customerEmail
      );
      for (const ub of unlinkedBills) {
        const nextB = { ...ub, customerEmail: emailLower };
        setBills((prev) => prev.map((b) => (b.id === ub.id ? nextB : b)));
        void syncBillToCloud(nextB);
      }

      showToast(
        alreadyGranted
          ? `Membership verified for ${req.phone}. Ledger enabled!`
          : `Membership activated for ${req.phone}! +${grantedBonus} bonus pts granted.`
      );
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/membershipRequests/${req.id}`);
      showToast('Could not activate membership.');
    }
  };

  const handleDeclineMembership = async (req: MembershipRequest) => {
    if (!isShopkeeper || !ownShopId) return;
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'shops', ownShopId, 'membershipRequests', req.id), {
        shopId: req.shopId,
        customerUid: req.customerUid,
        customerEmail: req.customerEmail,
        customerName: req.customerName,
        phone: req.phone,
        docType: req.docType,
        maskedId: req.maskedId,
        feeAmount: req.feeAmount,
        bonusPoints: req.bonusPoints,
        verificationCode: req.verificationCode,
        phoneConfirmed: false,
        status: 'declined',
        createdAt: req.createdAt,
        updatedAt: now,
      });
      showToast('Membership request declined.');
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}/membershipRequests/${req.id}`);
      showToast('Could not decline membership request.');
    }
  };

  const handleActivateMembershipAtBilling = async ({
    phone,
    name,
    email,
    docType,
    maskedId,
    imageDataUrl,
    feePaid,
  }: {
    phone: string;
    name: string;
    email: string;
    docType: KycDocType;
    maskedId: string;
    imageDataUrl: string;
    feePaid: number;
  }) => {
    if (!isShopkeeper || !ownShopId) {
      throw new Error('Only the shop owner can activate membership.');
    }
    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 10 || cleanPhone.length > 15) {
      throw new Error('Enter a valid 10–15 digit mobile number.');
    }
    const requiredFee = Math.max(
      1,
      roundCurrency(ownShopRecord?.membershipFee ?? 199)
    );
    if (roundCurrency(feePaid) <= 0 || roundCurrency(feePaid) < requiredFee) {
      throw new Error(
        `Membership is paid (${requiredFee.toFixed(2)}). Collect the full fee before activating.`
      );
    }
    const emailLower = email.trim().toLowerCase();
    const existingCust = customers.find((c) => c.phone === cleanPhone);
    if (
      existingCust?.customerEmail &&
      emailLower &&
      existingCust.customerEmail.toLowerCase() !== emailLower
    ) {
      const ok = window.confirm(
        `Phone ${cleanPhone} is already linked to ${existingCust.customerEmail}. Update KYC/membership for ${emailLower}?`
      );
      if (!ok) {
        throw new Error('Cancelled: phone is already linked to a different email.');
      }
    }

    const now = new Date().toISOString();
    const proofDocId = `phone-${cleanPhone}`;
    const proofRef = doc(db, 'shops', ownShopId, 'kycProofs', proofDocId);
    const existingProof = await getDoc(proofRef);
    if (existingProof.exists()) {
      await deleteDoc(proofRef);
    }
    await setDoc(proofRef, {
      customerUid: proofDocId,
      shopId: ownShopId,
      docType,
      maskedId,
      imageDataUrl,
      createdAt: now,
    });

    const configuredBonus = Math.max(
      0,
      Math.floor(ownShopRecord?.membershipBonusPoints ?? 100)
    );
    const alreadyGranted = Boolean(existingCust?.membershipBonusGranted);
    const grantedBonus = alreadyGranted ? 0 : configuredBonus;
    const nextPoints = (existingCust?.rewardPoints ?? 0) + grantedBonus;
    const resolvedEmail = emailLower || existingCust?.customerEmail || '';

    const nextCust: Customer = existingCust
      ? {
          ...existingCust,
          name: name.trim() || existingCust.name,
          ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
          membershipStatus: 'active',
          membershipPaidAmount: roundCurrency(Math.max(0, feePaid)),
          membershipActivatedAt: now,
          membershipBonusGranted: true,
          rewardPoints: nextPoints,
          kycDocType: docType,
          kycMaskedId: maskedId,
          kycVerified: true,
          phoneVerified: true,
          updatedAt: now,
        }
      : {
          phone: cleanPhone,
          name: name.trim() || 'Customer',
          ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
          totalBilled: 0,
          totalPaid: 0,
          balanceDue: 0,
          visitCount: 0,
          membershipStatus: 'active',
          membershipPaidAmount: roundCurrency(Math.max(0, feePaid)),
          membershipActivatedAt: now,
          membershipBonusGranted: true,
          rewardPoints: grantedBonus,
          kycDocType: docType,
          kycMaskedId: maskedId,
          kycVerified: true,
          phoneVerified: true,
          createdAt: now,
          updatedAt: now,
        };

    setCustomers((prev) =>
      existingCust
        ? prev.map((c) => (c.phone === cleanPhone ? nextCust : c))
        : [nextCust, ...prev]
    );
    await syncCustomerToCloud(nextCust);

    // Clear matching pending online request (if same phone & matching email)
    const pendingMatch = membershipRequests.find(
      (r) =>
        r.phone === cleanPhone &&
        r.status === 'pending' &&
        (!resolvedEmail || r.customerEmail.toLowerCase() === resolvedEmail)
    );
    if (pendingMatch) {
      await setDoc(doc(db, 'shops', ownShopId, 'membershipRequests', pendingMatch.id), {
        shopId: pendingMatch.shopId,
        customerUid: pendingMatch.customerUid,
        customerEmail: pendingMatch.customerEmail,
        customerName: pendingMatch.customerName,
        phone: pendingMatch.phone,
        docType: pendingMatch.docType,
        maskedId: pendingMatch.maskedId,
        feeAmount: roundCurrency(Math.max(0, feePaid)),
        bonusPoints: pendingMatch.bonusPoints,
        verificationCode: pendingMatch.verificationCode,
        phoneConfirmed: true,
        status: 'approved',
        createdAt: pendingMatch.createdAt,
        updatedAt: now,
      });
    }

    if (resolvedEmail) {
      const unlinkedBills = bills.filter(
        (b) => b.customerPhone === cleanPhone && !b.customerEmail
      );
      for (const ub of unlinkedBills) {
        const nextB = { ...ub, customerEmail: resolvedEmail };
        setBills((prev) => prev.map((b) => (b.id === ub.id ? nextB : b)));
        void syncBillToCloud(nextB);
      }
    }

    showToast(
      alreadyGranted
        ? `Membership & KYC verified for ${cleanPhone}. You can finalize the bill now!`
        : `Membership activated for ${cleanPhone}! +${grantedBonus} bonus pts added. Ready to finalize!`
    );
  };

  const handleUpdateCartOffer = (
    productId: string,
    offerType: DiscountType,
    offerValue: number
  ) => {
    setCart((prev) =>
      prev.map((c) =>
        c.productId === productId ? { ...c, offerType, offerValue } : c
      )
    );
  };

  const handleUpdateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) =>
        c.productId === productId
          ? { ...c, qty: Math.min(qty, c.maxStock) }
          : c
      )
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  };

  /* Finalize Bill */
  const handleFinalizeBill = ({
    customerPhone,
    customerName,
    customerEmail,
    discountType,
    discountValue,
    pointsRedeemed,
    gstEnabled,
    settlementType,
    amountPaid,
    customerNote,
  }: {
    customerPhone: string;
    customerName: string;
    customerEmail: string;
    discountType: DiscountType;
    discountValue: number;
    pointsRedeemed: number;
    gstEnabled: boolean;
    settlementType: SettlementType;
    amountPaid: number;
    customerNote: string;
  }) => {
    if (!isShopkeeper || cart.length === 0) return;
    const now = new Date().toISOString();

    const existingCust = customerPhone
      ? customers.find((c) => c.phone === customerPhone)
      : undefined;

    // Hard server/client guard: ledger (credit/partial) strictly requires active paid membership + KYC + mobile verification
    const hasLedgerAccess =
      existingCust?.membershipStatus === 'active' &&
      existingCust?.kycVerified === true &&
      existingCust?.phoneVerified === true;

    if (settlementType !== 'paid' && !hasLedgerAccess) {
      showToast(
        'Ledger / Pay Next Time requires active paid membership with verified Aadhaar/PAN and mobile number.'
      );
      return;
    }

    // Clamp cart quantities against live product stock to prevent overselling
    let adjustedCount = 0;
    const validatedCart = cart
      .map((item) => {
        const live = mergedProducts.find((p) => p.id === item.productId);
        const liveStock = live ? live.stock : 0;
        const clampedQty = Math.min(item.qty, liveStock);
        if (clampedQty !== item.qty) adjustedCount++;
        return {
          ...item,
          price: live ? live.price : item.price,
          qty: clampedQty,
          maxStock: liveStock,
        };
      })
      .filter((item) => item.qty > 0);

    if (validatedCart.length === 0) {
      setCart([]);
      showToast('Items in the cart are now out of stock.');
      return;
    }

    if (adjustedCount > 0) {
      setCart(validatedCart);
      showToast('Cart quantities adjusted to match available stock.');
    }

    // Per-item offers
    const computedItems = validatedCart.map((c) => {
      const unitPrice = roundCurrency(c.price);
      const lineGross = roundCurrency(unitPrice * c.qty);
      const offerType: DiscountType = c.offerType ?? 'flat';
      const rawOfferVal = Math.max(0, c.offerValue ?? 0);
      const offerValue =
        offerType === 'percent' ? Math.min(100, rawOfferVal) : rawOfferVal;
      const offerAmount =
        offerValue > 0
          ? roundCurrency(
              offerType === 'percent'
                ? Math.min(lineGross, (lineGross * offerValue) / 100)
                : Math.min(lineGross, offerValue)
            )
          : 0;
      return {
        productId: c.productId,
        name: c.name,
        sku: c.sku,
        unit: c.unit,
        price: unitPrice,
        qty: c.qty,
        ...(offerAmount > 0 ? { offerType, offerValue, offerAmount } : {}),
        total: roundCurrency(Math.max(0, lineGross - offerAmount)),
      };
    });

    const subtotal = roundCurrency(
      validatedCart.reduce((sum, item) => sum + item.price * item.qty, 0)
    );
    const itemDiscountTotal = roundCurrency(
      computedItems.reduce((sum, item) => sum + (item.offerAmount ?? 0), 0)
    );
    const afterItemOffers = roundCurrency(
      Math.max(0, subtotal - itemDiscountTotal)
    );

    let discountAmount = 0;
    if (discountValue > 0) {
      discountAmount = roundCurrency(
        discountType === 'percent'
          ? Math.min(
              afterItemOffers,
              (afterItemOffers * Math.min(100, discountValue)) / 100
            )
          : Math.min(afterItemOffers, discountValue)
      );
    }

    const afterBillDiscount = roundCurrency(
      Math.max(0, afterItemOffers - discountAmount)
    );

    // Reward points redemption (active members only)
    const isActiveMember = existingCust?.membershipStatus === 'active';
    const availablePoints = isActiveMember
      ? Math.max(0, Math.floor(existingCust?.rewardPoints ?? 0))
      : 0;
    const pointValue = Math.max(0.01, effectiveSettings.pointValue ?? 1);
    const maxRedeemableByTotal = Math.floor(afterBillDiscount / pointValue);
    const safePointsRedeemed = isActiveMember
      ? Math.min(
          availablePoints,
          maxRedeemableByTotal,
          Math.max(0, Math.floor(pointsRedeemed || 0))
        )
      : 0;
    const pointsDiscount =
      safePointsRedeemed > 0
        ? roundCurrency(
            Math.min(afterBillDiscount, safePointsRedeemed * pointValue)
          )
        : 0;

    const taxable = roundCurrency(
      Math.max(0, afterBillDiscount - pointsDiscount)
    );
    const gstAmount = gstEnabled
      ? roundCurrency((taxable * effectiveSettings.defaultGstPercent) / 100)
      : 0;
    const grandTotal = roundCurrency(taxable + gstAmount);
    const paidNow = roundCurrency(
      settlementType === 'paid'
        ? grandTotal
        : Math.min(grandTotal, Math.max(0, amountPaid))
    );
    const creditAdded = roundCurrency(Math.max(0, grandTotal - paidNow));

    const pointsPer100 = Math.max(0, effectiveSettings.pointsPer100Spent ?? 5);
    const pointsEarned =
      isActiveMember && pointsPer100 > 0
        ? Math.floor((grandTotal * pointsPer100) / 100)
        : 0;

    const resolvedEmail = (
      customerEmail.trim() ||
      existingCust?.customerEmail ||
      ''
    ).toLowerCase();

    const newBill: Bill = {
      id: `bill-${Date.now()}`,
      billNumber: generateBillNumber(bills),
      customerPhone: customerPhone || undefined,
      customerName: customerName.trim() || undefined,
      ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
      items: computedItems,
      subtotal,
      ...(itemDiscountTotal > 0 ? { itemDiscountTotal } : {}),
      discountType,
      discountValue,
      discountAmount,
      ...(safePointsRedeemed > 0
        ? { pointsRedeemed: safePointsRedeemed, pointsDiscount }
        : {}),
      ...(pointsEarned > 0 ? { pointsEarned } : {}),
      gstEnabled,
      gstPercent: effectiveSettings.defaultGstPercent,
      gstAmount,
      grandTotal,
      amountPaid: paidNow,
      creditAdded,
      settlementType,
      customerNote: customerNote.trim() || undefined,
      status: 'completed',
      createdAt: now,
    };

    const nextProducts = mergedProducts.map((p) => {
      const billed = validatedCart.find((c) => c.productId === p.id);
      if (!billed) return p;
      const updated = {
        ...p,
        stock: Math.max(0, p.stock - billed.qty),
        updatedAt: now,
      };
      void syncProductToCloud(updated);
      return updated;
    });
    setProducts(nextProducts);

    if (customerPhone) {
      const updatedRewardPoints = isActiveMember
        ? Math.max(0, availablePoints - safePointsRedeemed + pointsEarned)
        : existingCust?.rewardPoints;
      const nextCustomer: Customer = existingCust
        ? {
            ...existingCust,
            name: customerName.trim() || existingCust.name,
            ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
            ...(updatedRewardPoints !== undefined
              ? { rewardPoints: updatedRewardPoints }
              : {}),
            totalBilled: roundCurrency(existingCust.totalBilled + grandTotal),
            totalPaid: roundCurrency(existingCust.totalPaid + paidNow),
            balanceDue: roundCurrency(existingCust.balanceDue + creditAdded),
            visitCount: existingCust.visitCount + 1,
            updatedAt: now,
          }
        : {
            phone: customerPhone,
            name: customerName.trim() || 'Customer',
            ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
            totalBilled: grandTotal,
            totalPaid: paidNow,
            balanceDue: creditAdded,
            visitCount: 1,
            createdAt: now,
            updatedAt: now,
          };

      setCustomers((prev) =>
        existingCust
          ? prev.map((c) => (c.phone === customerPhone ? nextCustomer : c))
          : [nextCustomer, ...prev]
      );
      void syncCustomerToCloud(nextCustomer);

      // If an email was linked for the first time, attach it to earlier bills & ledger entries for this phone
      if (resolvedEmail && existingCust?.customerEmail?.toLowerCase() !== resolvedEmail) {
        const missingBills = bills.filter(
          (b) => b.customerPhone === customerPhone && !b.customerEmail
        );
        if (missingBills.length > 0) {
          const updatedBills = missingBills.map((b) => ({
            ...b,
            customerEmail: resolvedEmail,
          }));
          setBills((prev) =>
            prev.map((b) => {
              const hit = updatedBills.find((u) => u.id === b.id);
              return hit ?? b;
            })
          );
          for (const ub of updatedBills) {
            void syncBillToCloud(ub);
          }
        }

        const missingLedger = ledger.filter(
          (l) => l.customerPhone === customerPhone && !l.customerEmail
        );
        if (missingLedger.length > 0) {
          const updatedLedger = missingLedger.map((l) => ({
            ...l,
            customerEmail: resolvedEmail,
          }));
          setLedger((prev) =>
            prev.map((l) => {
              const hit = updatedLedger.find((u) => u.id === l.id);
              return hit ?? l;
            })
          );
          for (const ul of updatedLedger) {
            void syncLedgerToCloud(ul);
          }
        }
      }

      if (creditAdded > 0) {
        const entry: LedgerEntry = {
          id: `led-${Date.now()}`,
          customerPhone,
          customerName: nextCustomer.name,
          ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
          type: 'bill_credit',
          amount: creditAdded,
          balanceAfter: nextCustomer.balanceDue,
          billNumber: newBill.billNumber,
          note: `Bill ${newBill.billNumber} (Pay Next Time)`,
          createdAt: now,
        };
        setLedger((lPrev) => [entry, ...lPrev]);
        void syncLedgerToCloud(entry);
      }
    }

    setBills((prev) => [newBill, ...prev]);
    void syncBillToCloud(newBill);
    if (loadedOrderForBilling) {
      const doneOrder = loadedOrderForBilling;
      setLoadedOrderForBilling(null);
      if (doneOrder.status === 'preparing' || doneOrder.status === 'ready') {
        void handleUpdateOrderStatus(doneOrder, 'completed', newBill.billNumber);
      }
    }
    setCart([]);
    setPreviewBill(newBill);
    showToast(`Bill ${newBill.billNumber} generated.`);
  };

  const triggerPrint = (bill: Bill, format: PrintFormat) => {
    setPrintTarget({ bill, format });
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const autoNotifyWaitingCustomers = (productName: string, newStock: number) => {
    if (newStock <= 0) return;
    const now = new Date().toISOString();
    const targetName = productName.toLowerCase();
    let notifiedCount = 0;

    const nextRequests = requests.map((r) => {
      if (
        r.status !== 'arrived' &&
        r.status !== 'stocked' &&
        r.productName.toLowerCase().includes(targetName)
      ) {
        notifiedCount++;
        const updated: UnavailableRequest = {
          ...r,
          status: 'arrived',
          notifiedAt: now,
          updatedAt: now,
        };
        void syncRequestToCloud(updated);
        return updated;
      }
      return r;
    });

    if (notifiedCount > 0) {
      setRequests(nextRequests);
      showToast(
        `Stock arrived! ${notifiedCount} customer request${notifiedCount === 1 ? '' : 's'} marked as arrived.`
      );
    }
  };

  const handleQuickUpdateProduct = (id: string, patch: Partial<Product>) => {
    if (!isShopkeeper) return;
    const target = mergedProducts.find((p) => p.id === id);
    if (!target) return;
    const updated = { ...target, ...patch };
    setProducts((prev) => prev.map((p) => (p.id === id ? updated : p)));
    void syncProductToCloud(updated, target.costPrice !== undefined);

    if (target.stock <= 0 && updated.stock > 0) {
      autoNotifyWaitingCustomers(updated.name, updated.stock);
    } else {
      showToast('Product updated.');
    }
  };

  const handleSaveProduct = (
    data: Omit<Product, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (!isShopkeeper) return;
    const now = new Date().toISOString();
    if (existingId) {
      const target = mergedProducts.find((p) => p.id === existingId);
      if (!target) return;
      const updated = { ...target, ...data, updatedAt: now };
      setProducts((prev) => prev.map((p) => (p.id === existingId ? updated : p)));
      setProductCosts((prev) => {
        const next = { ...prev };
        if (data.costPrice !== undefined) {
          next[existingId] = roundCurrency(data.costPrice);
        } else {
          delete next[existingId];
        }
        return next;
      });
      void syncProductToCloud(updated, target.costPrice !== undefined);
      if (target.stock <= 0 && updated.stock > 0) {
        autoNotifyWaitingCustomers(updated.name, updated.stock);
      } else {
        showToast(`Updated "${data.name}".`);
      }
    } else {
      const created: Product = {
        ...data,
        id: `p-${Date.now()}`,
        updatedAt: now,
      };
      setProducts((prev) => [created, ...prev]);
      if (data.costPrice !== undefined) {
        setProductCosts((prev) => ({
          ...prev,
          [created.id]: roundCurrency(data.costPrice as number),
        }));
      }
      void syncProductToCloud(created);

      if (productModalState.convertRequestId) {
        const reqTarget = requests.find(
          (r) => r.id === productModalState.convertRequestId
        );
        if (reqTarget) {
          const updatedReq: UnavailableRequest = {
            ...reqTarget,
            status: 'arrived',
            notifiedAt: now,
            updatedAt: now,
          };
          setRequests((prev) =>
            prev.map((r) => (r.id === reqTarget.id ? updatedReq : r))
          );
          void syncRequestToCloud(updatedReq);
        }
      }
      showToast(`Added "${data.name}" to inventory.`);
    }
    setProductModalState({ open: false });
  };

  const handleDeleteProduct = (id: string) => {
    if (!isShopkeeper || !ownShopId) return;
    setProducts((prev) => prev.filter((p) => p.id !== id));
    setProductCosts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setCart((prev) => prev.filter((c) => c.productId !== id));
    void deleteDoc(doc(db, 'shops', ownShopId, 'products', id)).catch((err) => {
      logFirestoreError(err, OperationType.DELETE, `shops/${ownShopId}/products/${id}`);
    });
    void deleteDoc(doc(db, 'shops', ownShopId, 'productCosts', id)).catch(() => {
      // Cost doc may not exist for products without a recorded cost price
    });
    showToast('Item removed from inventory.');
  };

  const handleSaveUnavailableRequest = (data: {
    productName: string;
    variantOrBrand: string;
    requestedQty: string;
    customerPhone: string;
    customerName: string;
    customerNote: string;
  }) => {
    if (!isShopkeeper) return;
    const now = new Date().toISOString();
    const productName = data.productName.trim();
    const variantOrBrand = data.variantOrBrand.trim();
    const requestedQty = data.requestedQty.trim();
    const customerNote = data.customerNote.trim();
    const normalized = productName.toLowerCase();
    const existing = requests.find(
      (r) =>
        r.productName.toLowerCase() === normalized &&
        (r.customerPhone ?? '') === data.customerPhone &&
        r.status !== 'stocked'
    );

    if (existing) {
      const updated: UnavailableRequest = {
        ...existing,
        demandCount: existing.demandCount + 1,
        variantOrBrand: variantOrBrand || existing.variantOrBrand,
        customerNote: customerNote || existing.customerNote,
        updatedAt: now,
      };
      setRequests((prev) =>
        prev.map((r) => (r.id === existing.id ? updated : r))
      );
      void syncRequestToCloud(updated);
      showToast(`Updated demand for "${existing.productName}".`);
    } else {
      const newReq: UnavailableRequest = {
        id: `req-${Date.now()}`,
        productName,
        variantOrBrand,
        requestedQty,
        customerPhone: data.customerPhone || undefined,
        customerName: data.customerName.trim() || undefined,
        customerNote,
        demandCount: 1,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      setRequests((prev) => [newReq, ...prev]);
      void syncRequestToCloud(newReq);
      showToast(`Added "${productName}" to notify list.`);
    }
    setUnavailableModal({ open: false });
  };

  const handleIncrementDemand = (id: string) => {
    if (!isShopkeeper) return;
    const target = requests.find((r) => r.id === id);
    if (!target) return;
    const updated = {
      ...target,
      demandCount: target.demandCount + 1,
      updatedAt: new Date().toISOString(),
    };
    setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
    void syncRequestToCloud(updated);
  };

  const handleUpdateRequestStatus = (id: string, status: RequestStatus) => {
    if (!isShopkeeper) return;
    const target = requests.find((r) => r.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    const updated: UnavailableRequest = {
      ...target,
      status,
      notifiedAt: status === 'arrived' ? now : target.notifiedAt,
      updatedAt: now,
    };
    setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
    void syncRequestToCloud(updated);
    if (status === 'arrived') {
      showToast('Marked as arrived — the customer can now be notified.');
    }
  };

  const handleConvertToInventory = (req: UnavailableRequest) => {
    if (!isShopkeeper) return;
    setProductModalState({
      open: true,
      initial: {
        name: req.productName,
        unit: req.variantOrBrand || 'pcs',
        stock: 10,
        lowStockThreshold: 5,
      },
      convertRequestId: req.id,
    });
  };

  const handleDeleteRequest = (id: string) => {
    if (!isShopkeeper || !ownShopId) return;
    setRequests((prev) => prev.filter((r) => r.id !== id));
    void deleteDoc(doc(db, 'shops', ownShopId, 'requests', id)).catch((err) => {
      logFirestoreError(err, OperationType.DELETE, `shops/${ownShopId}/requests/${id}`);
    });
    showToast('Request removed.');
  };

  const handleRecordPayment = (phone: string, amount: number, note: string) => {
    if (!isShopkeeper || amount <= 0) return;
    const target = customers.find((c) => c.phone === phone);
    if (!target) return;
    const now = new Date().toISOString();
    const applied = roundCurrency(Math.min(target.balanceDue, amount));
    if (applied <= 0) return;
    const nextBalance = roundCurrency(Math.max(0, target.balanceDue - applied));
    const updated: Customer = {
      ...target,
      totalPaid: roundCurrency(target.totalPaid + applied),
      balanceDue: nextBalance,
      updatedAt: now,
    };

    setCustomers((prev) => prev.map((c) => (c.phone === phone ? updated : c)));
    void syncCustomerToCloud(updated);

    const entry: LedgerEntry = {
      id: `led-${Date.now()}`,
      customerPhone: phone,
      customerName: target.name,
      ...(target.customerEmail
        ? { customerEmail: target.customerEmail.toLowerCase() }
        : {}),
      type: 'payment',
      amount: applied,
      balanceAfter: nextBalance,
      note: note.trim(),
      createdAt: now,
    };
    setLedger((lPrev) => [entry, ...lPrev]);
    void syncLedgerToCloud(entry);

    showToast('Payment recorded and account updated.');
  };

  const handleVoidBill = (billId: string) => {
    if (!isShopkeeper) return;
    const target = bills.find((b) => b.id === billId);
    if (!target || target.status === 'voided') return;
    const now = new Date().toISOString();

    const voidedBill: Bill = { ...target, status: 'voided' };
    setBills((prev) => prev.map((b) => (b.id === billId ? voidedBill : b)));
    void syncBillToCloud(voidedBill);

    setProducts((prev) =>
      prev.map((p) => {
        const line = target.items.find((i) => i.productId === p.id);
        if (!line) return p;
        const cost = productCosts[p.id];
        const withCost = cost !== undefined ? { ...p, costPrice: cost } : p;
        const updated = { ...withCost, stock: p.stock + line.qty, updatedAt: now };
        void syncProductToCloud(updated);
        return updated;
      })
    );

    if (target.customerPhone) {
      const cust = customers.find((c) => c.phone === target.customerPhone);
      if (cust) {
        const nextBilled = roundCurrency(
          Math.max(0, cust.totalBilled - target.grandTotal)
        );
        const nextPaid = roundCurrency(
          Math.max(0, cust.totalPaid - target.amountPaid)
        );
        const nextDue = roundCurrency(
          Math.max(0, cust.balanceDue - target.creditAdded)
        );
        const hadPointsChange =
          (target.pointsEarned ?? 0) > 0 || (target.pointsRedeemed ?? 0) > 0;
        const nextRewardPoints = hadPointsChange
          ? Math.max(
              0,
              Math.floor(
                (cust.rewardPoints ?? 0) -
                  (target.pointsEarned ?? 0) +
                  (target.pointsRedeemed ?? 0)
              )
            )
          : cust.rewardPoints;
        const updated: Customer = {
          ...cust,
          totalBilled: nextBilled,
          totalPaid: nextPaid,
          balanceDue: nextDue,
          ...(nextRewardPoints !== undefined
            ? { rewardPoints: nextRewardPoints }
            : {}),
          updatedAt: now,
        };
        setCustomers((prev) =>
          prev.map((c) => (c.phone === cust.phone ? updated : c))
        );
        void syncCustomerToCloud(updated);

        if (target.creditAdded > 0) {
          const reversal: LedgerEntry = {
            id: `led-${Date.now()}`,
            customerPhone: cust.phone,
            customerName: cust.name,
            ...(cust.customerEmail
              ? { customerEmail: cust.customerEmail.toLowerCase() }
              : {}),
            type: 'void_reversal',
            amount: roundCurrency(target.creditAdded),
            balanceAfter: nextDue,
            billNumber: target.billNumber,
            note: `Voided bill ${target.billNumber}`,
            createdAt: now,
          };
          setLedger((lPrev) => [reversal, ...lPrev]);
          void syncLedgerToCloud(reversal);
        }
      }
    }

    showToast(`Bill ${target.billNumber} voided and stock restored.`);
  };

  const handleSaveShopSettings = (next: ShopSettings) => {
    if (!isShopkeeper || !ownShopId || !user) return;
    setSettings(next);
    setSettingsOpen(false);
    const now = new Date().toISOString();
    const existing = shops.find((s) => s.id === ownShopId);
    void setDoc(
      doc(db, 'shops', ownShopId),
      stripUndefined({
        name: next.shopName.trim(),
        tagline: next.tagline.trim(),
        address: next.address.trim(),
        phone: next.phone.trim(),
        gstin: next.gstin.trim(),
        defaultGstPercent: Math.min(28, Math.max(0, next.defaultGstPercent)),
        printFormat: next.printFormat,
        receiptFooter: next.receiptFooter.trim(),
        isOpen: next.isOpen ?? existing?.isOpen ?? true,
        statusUpdatedAt: next.statusUpdatedAt ?? existing?.statusUpdatedAt ?? now,
        membershipFee: Math.max(1, roundCurrency(Number(next.membershipFee ?? 199))),
        membershipBonusPoints: Math.max(0, Math.floor(Number(next.membershipBonusPoints ?? 100))),
        pointsPer100Spent: Math.max(0, Number(next.pointsPer100Spent ?? 5)),
        pointValue: Math.max(0.01, Number(next.pointValue ?? 1)),
        upiId: next.upiId?.trim() || undefined,
        paymentQrDataUrl: next.paymentQrDataUrl || undefined,
        ownerUid: user.uid,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      })
    )
      .then(() => {
        showToast('Shop settings saved.');
      })
      .catch((err) => {
        logFirestoreError(err, OperationType.WRITE, `shops/${ownShopId}`);
        showToast('Could not save shop settings. Please try again.');
      });
  };

  if (!authReady) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-base)',
          color: 'var(--text-muted)',
          fontSize: 13,
        }}
      >
        Loading Billzy...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onEmailAuth={handleEmailAuth}
        onResetPassword={sendPasswordReset}
      />
    );
  }

  const activeShopRecord = shops.find((s) => s.id === activeShopId);
  const displayShopName =
    isShopkeeper && !previewCustomerMode
      ? effectiveSettings.shopName
      : activeShopRecord?.name ?? 'Billzy';

  const showShopkeeperUI = isShopkeeper && !previewCustomerMode;

  const pendingDemandCount = requests.filter(
    (r) => r.status === 'pending' || r.status === 'arrived'
  ).length;
  const lowStockCount = mergedProducts.filter(
    (p) => p.stock <= p.lowStockThreshold
  ).length;
  const pendingLinkCount = linkRequests.filter(
    (r) => r.status === 'pending'
  ).length;
  const activeOrdersCount = orders.filter(
    (o) =>
      o.status === 'pending' ||
      o.status === 'preparing' ||
      o.status === 'ready'
  ).length;
  const pendingMembershipCount = membershipRequests.filter(
    (r) => r.status === 'pending'
  ).length;
  const dueAccountsCount = customers.filter((c) => c.balanceDue > 0).length;
  const accountsBadgeCount =
    dueAccountsCount + pendingLinkCount + pendingMembershipCount;

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      showToast('Verification email sent. Please check your inbox.');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Could not send verification email.'
      );
    }
  };

  return (
    <>
      <div className="app-shell no-print">
        <header className="topbar">
          <div className="brand">
            <img src="/logo.png" alt="Billzy" className="brand-mark" />
            <div className="brand-text">
              <h1 className="brand-title">{displayShopName}</h1>
              <span className="brand-subtitle">
                {showShopkeeperUI
                  ? 'Billing · Orders · Inventory · Accounts'
                  : 'Live Stock & Pickup Orders'}
              </span>
            </div>
          </div>

          {showShopkeeperUI && (
            <nav className="nav-tabs" aria-label="Main Navigation">
              <button
                id="nav-billing"
                type="button"
                className={`nav-tab ${activeTab === 'billing' ? 'active' : ''}`}
                onClick={() => setActiveTab('billing')}
              >
                <Receipt size={15} />
                Billing
              </button>
              <button
                id="nav-orders"
                type="button"
                className={`nav-tab ${activeTab === 'orders' ? 'active' : ''}`}
                onClick={() => setActiveTab('orders')}
              >
                <ShoppingBag size={15} />
                Orders
                {activeOrdersCount > 0 && (
                  <span className="nav-badge">{activeOrdersCount}</span>
                )}
              </button>
              <button
                id="nav-inventory"
                type="button"
                className={`nav-tab ${
                  activeTab === 'inventory' ? 'active' : ''
                }`}
                onClick={() => setActiveTab('inventory')}
              >
                <Package size={15} />
                Inventory
                {lowStockCount > 0 && (
                  <span className="nav-badge">{lowStockCount}</span>
                )}
              </button>
              <button
                id="nav-demand"
                type="button"
                className={`nav-tab ${activeTab === 'demand' ? 'active' : ''}`}
                onClick={() => setActiveTab('demand')}
              >
                <ClipboardList size={15} />
                Notify List
                {pendingDemandCount > 0 && (
                  <span className="nav-badge">{pendingDemandCount}</span>
                )}
              </button>
              <button
                id="nav-accounts"
                type="button"
                className={`nav-tab ${
                  activeTab === 'accounts' ? 'active' : ''
                }`}
                onClick={() => setActiveTab('accounts')}
              >
                <Wallet size={15} />
                Accounts
                {accountsBadgeCount > 0 && (
                  <span className="nav-badge">{accountsBadgeCount}</span>
                )}
              </button>
              <button
                id="nav-sales"
                type="button"
                className={`nav-tab ${activeTab === 'sales' ? 'active' : ''}`}
                onClick={() => setActiveTab('sales')}
              >
                <BarChart3 size={15} />
                Sales
              </button>
            </nav>
          )}

          <div className="topbar-actions">
            {isShopkeeper && (
              <>
                <div
                  className="nav-tabs"
                  style={{ padding: 3 }}
                  aria-label="View Mode"
                >
                  <button
                    id="mode-shopkeeper-btn"
                    type="button"
                    className={`nav-tab ${!previewCustomerMode ? 'active' : ''}`}
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => setPreviewCustomerMode(false)}
                  >
                    <Store size={13} />
                    Shopkeeper
                  </button>
                  <button
                    id="mode-customer-btn"
                    type="button"
                    className={`nav-tab ${previewCustomerMode ? 'active' : ''}`}
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => setPreviewCustomerMode(true)}
                  >
                    <User size={13} />
                    Customer View
                  </button>
                </div>

                <button
                  id="toggle-shop-open-btn"
                  type="button"
                  className={`btn btn-sm ${
                    effectiveSettings.isOpen === false
                      ? 'btn-danger'
                      : 'btn-primary'
                  }`}
                  onClick={() => void handleToggleShopOpen()}
                  title="Toggle whether your shop is open or closed today for customers"
                >
                  {effectiveSettings.isOpen === false ? 'Closed Today' : 'Open Today'}
                </button>

                <button
                  id="share-shop-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleCopyCustomerLink()}
                  title="Copy read-only customer link for your shop"
                >
                  <Share2 size={13} />
                  Share Link
                </button>

                <button
                  id="open-settings-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Settings size={14} />
                  Settings
                </button>
              </>
            )}

            <button
              id="change-password-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => setChangePwOpen(true)}
            >
              <KeyRound size={13} />
              Password
            </button>

            <button
              id="signout-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => void handleSignOut()}
              title={`Signed in as ${formatAccountLabel(user.email)}`}
            >
              <LogOut size={13} />
              Sign Out
            </button>
          </div>
        </header>

        <main className="main-container">
          {!showShopkeeperUI ? (
            <CustomerPortalView
              shops={
                isShopkeeper
                  ? ownShopRecord
                    ? [ownShopRecord]
                    : []
                  : customerShops
              }
              activeShopId={activeShopId}
              onSelectShop={(id) => {
                if (!isShopkeeper) setSelectedCustomerShopId(id);
              }}
              onAddVisitedShop={isShopkeeper ? undefined : handleAddVisitedShop}
              products={mergedProducts}
              shopName={displayShopName}
              userEmail={user.email ?? ''}
              userName={user.displayName ?? ''}
              userPhone={userPhone}
              emailVerified={hasVerifiedEmail}
              onResendVerification={handleResendVerification}
              onSaveUserPhone={handleSaveUserPhone}
              activeShopLinkRequest={activeShopLinkRequest}
              onSendLinkRequest={handleSendLinkRequest}
              activeShopMembershipRequest={activeShopMembershipRequest}
              onSubmitMembershipRequest={handleSubmitMembershipRequest}
              myShopDues={
                isShopkeeper
                  ? myShopDues.filter((d) => d.shopId === ownShopId)
                  : myShopDues
              }
              myLedgerItems={
                isShopkeeper
                  ? myLedgerItems.filter((l) => l.shopId === ownShopId)
                  : myLedgerItems
              }
              myBills={
                isShopkeeper
                  ? myBills.filter((b) => b.shopId === ownShopId)
                  : myBills
              }
              myOrders={
                isShopkeeper
                  ? orders.map((order) => ({
                      shopId: ownShopId,
                      shopName: effectiveSettings.shopName,
                      order,
                    }))
                  : myOrders
              }
              onPlaceOrder={handlePlaceOrder}
              onCancelOrder={handleCancelOrder}
              isShopkeeperPreview={isShopkeeper}
            />
          ) : (
            <>
              {activeTab === 'billing' && (
                <BillingView
                  key={loadedOrderForBilling?.id ?? 'default'}
                  products={mergedProducts}
                  customers={customers}
                  cart={cart}
                  settings={effectiveSettings}
                  initialCustomer={
                    loadedOrderForBilling
                      ? {
                          phone: loadedOrderForBilling.customerPhone,
                          name: loadedOrderForBilling.customerName,
                          email: '',
                          note: loadedOrderForBilling.note
                            ? `Order ${loadedOrderForBilling.orderNumber}: ${loadedOrderForBilling.note}`
                            : `Order ${loadedOrderForBilling.orderNumber}`,
                          orderNumber: loadedOrderForBilling.orderNumber,
                        }
                      : null
                  }
                  onClearInitialCustomer={() => setLoadedOrderForBilling(null)}
                  onAddToCart={handleAddToCart}
                  onUpdateCartQty={handleUpdateCartQty}
                  onUpdateCartOffer={handleUpdateCartOffer}
                  onRemoveFromCart={handleRemoveFromCart}
                  onClearCart={() => {
                    setCart([]);
                    setLoadedOrderForBilling(null);
                  }}
                  onFinalizeBill={handleFinalizeBill}
                  onActivateMembershipAtBilling={handleActivateMembershipAtBilling}
                  onOpenUnavailableModal={(
                    prefillName,
                    prefillPhone,
                    prefillCustomerName
                  ) =>
                    setUnavailableModal({
                      open: true,
                      prefillName,
                      prefillPhone,
                      prefillCustomerName,
                    })
                  }
                  onOpenAddProduct={() =>
                    setProductModalState({ open: true, initial: null })
                  }
                />
              )}

              {activeTab === 'orders' && (
                <OrdersView
                  orders={orders}
                  shopName={effectiveSettings.shopName}
                  onUpdateStatus={(order, status) =>
                    void handleUpdateOrderStatus(order, status)
                  }
                  onLoadIntoBilling={handleLoadOrderIntoBilling}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView
                  products={mergedProducts}
                  onQuickUpdateProduct={handleQuickUpdateProduct}
                  onOpenAddProduct={() =>
                    setProductModalState({ open: true, initial: null })
                  }
                  onOpenEditProduct={(product) =>
                    setProductModalState({ open: true, initial: product })
                  }
                  onDeleteProduct={handleDeleteProduct}
                />
              )}

              {activeTab === 'demand' && (
                <DemandLogView
                  requests={requests}
                  shopName={effectiveSettings.shopName}
                  onOpenNewRequest={() => setUnavailableModal({ open: true })}
                  onIncrementDemand={handleIncrementDemand}
                  onUpdateStatus={handleUpdateRequestStatus}
                  onConvertToInventory={handleConvertToInventory}
                  onDeleteRequest={handleDeleteRequest}
                />
              )}

              {activeTab === 'accounts' && (
                <AccountsView
                  shopId={ownShopId}
                  shopName={effectiveSettings.shopName}
                  paymentQrDataUrl={effectiveSettings.paymentQrDataUrl}
                  upiId={effectiveSettings.upiId}
                  customers={customers}
                  bills={bills}
                  ledger={ledger}
                  linkRequests={linkRequests}
                  membershipRequests={membershipRequests}
                  onApproveMembership={(req, fee) =>
                    void handleApproveMembership(req, fee)
                  }
                  onDeclineMembership={(req) =>
                    void handleDeclineMembership(req)
                  }
                  onLoadKycProof={handleLoadKycProof}
                  onApproveLinkRequest={(req) => void handleApproveLinkRequest(req)}
                  onDeclineLinkRequest={(req) => void handleDeclineLinkRequest(req)}
                  onRecordPayment={handleRecordPayment}
                  onViewBill={(bill) => setPreviewBill(bill)}
                />
              )}

              {activeTab === 'sales' && (
                <SalesHistoryView
                  bills={bills}
                  products={mergedProducts}
                  onViewBill={(bill) => setPreviewBill(bill)}
                  onVoidBill={handleVoidBill}
                />
              )}
            </>
          )}
        </main>

        {/* Modals (Shopkeeper only) */}
        {showShopkeeperUI && productModalState.open && (
          <ProductModal
            initial={productModalState.initial}
            onClose={() => setProductModalState({ open: false })}
            onSave={handleSaveProduct}
          />
        )}

        {showShopkeeperUI && unavailableModal.open && (
          <UnavailableRequestModal
            prefillName={unavailableModal.prefillName}
            prefillPhone={unavailableModal.prefillPhone}
            prefillCustomerName={unavailableModal.prefillCustomerName}
            onClose={() => setUnavailableModal({ open: false })}
            onSave={handleSaveUnavailableRequest}
          />
        )}

        {showShopkeeperUI && previewBill && (
          <ReceiptPreviewModal
            bill={previewBill}
            settings={effectiveSettings}
            onClose={() => setPreviewBill(null)}
            onPrint={(fmt) => triggerPrint(previewBill, fmt)}
          />
        )}

        {showShopkeeperUI && settingsOpen && (
          <SettingsModal
            settings={effectiveSettings}
            onClose={() => setSettingsOpen(false)}
            onSave={handleSaveShopSettings}
          />
        )}

        {changePwOpen && user.email && (
          <ChangePasswordModal
            userEmail={user.email}
            onClose={() => setChangePwOpen(false)}
            onChangePassword={async (curr, next) => {
              await changeUserPassword(curr, next);
              showToast('Password updated successfully.');
            }}
          />
        )}

        {toast && (
          <div className="toast" role="status" aria-live="polite">
            <CheckCircle2 size={15} />
            {toast}
          </div>
        )}
      </div>

      {/* Dedicated Print-Only Container */}
      <div className="print-only-root">
        {printTarget && (
          <ReceiptView
            bill={printTarget.bill}
            settings={effectiveSettings}
            formatOverride={printTarget.format}
          />
        )}
      </div>
    </>
  );
}

export default App;
