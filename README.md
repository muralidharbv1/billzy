# Billzy

Billzy is a shop billing, inventory management, customer stock check, and credit ledger application built with React, TypeScript, Vite, and Firebase Firestore.

## Features

- **Role-Locked Sign-In**: Choose Shopkeeper or Customer at entry with Email/Password authentication, password change inside the app, and password reset by email.
- **Multi-Shop Isolation**: Each shopkeeper manages an isolated shop catalog, private cost prices, bills, customers, and accounts. Customers get strict read-only access to shop catalogs and can switch between multiple shops.
- **Billing Counter**: Search items by name, SKU, or category, adjust quantities, apply flat or percentage discounts, toggle GST, and print thermal (58mm / 80mm) or A4 bills.
- **Customer History & Accounts (Credit Ledger)**: Link bills to customer phone numbers (and optional email) to track visit count, full/partial/pay-next-time settlements, pending balances, and full payment/reversal ledgers.
- **Inventory & Price Updates**: Inline editing for item prices and stock quantities, private cost-price tracking, low-stock and out-of-stock indicators, and CSV export.
- **Unavailable Item Notify List**: Log out-of-stock requests against a customer's phone number, automatically mark them as arrived when stock is replenished, and send a WhatsApp notification in one click.
- **Customer Portal & Cross-Shop Dues**: Check live item availability, selling prices, and stock quantities before visiting any shop. After verifying their email, customers can view pending balances and ledger entries across all shops in one place.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Lucide Icons
- **Backend / Sync**: Firebase Authentication & Cloud Firestore
- **Mobile**: Capacitor (Android)

## Local Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

To sync the web build with the Android project:

```bash
npm run cap:sync
```
