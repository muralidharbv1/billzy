import type { ShopSettings } from '../types';

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'Billzy',
  tagline: '',
  address: '',
  phone: '',
  gstin: '',
  defaultGstPercent: 0,
  printFormat: '80mm',
  receiptFooter: 'Thank you for shopping with us! Visit again.',
  isOpen: true,
  membershipFee: 199,
  membershipBonusPoints: 100,
  pointsPer100Spent: 5,
  pointValue: 1,
};
