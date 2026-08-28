# PreviC Investments - Multi-Shop Inventory Management

A React Native (Expo) inventory management app with AI Vision integration, RBAC, and multi-tenant shop isolation.

## Features

- **Manager Flow**: Camera scan products → AI identification → Auto-upsert inventory
- **Seller Flow**: View inventory → Mark items sold → Capture proof of sale
- **Barcode Scanner**: Scan product barcodes/QR codes for instant inventory lookup
- **Multi-Tenant**: Dynamic shop management with complete data isolation via RLS
- **RBAC**: Manager (global access) vs Seller (shop-specific)
- **Dark Mode**: Sleek, modern dark UI with brutalist/retro form design and animations
- **AI Vision**: DeepSeek V4 Vision (11x cheaper than OpenAI) or GPT-4o
- **Social Login**: Google, Apple, Facebook sign-in support
- **Security**: CIA triad implementation with defense in depth

## Security Features

- **CIA Triad**: Confidentiality, Integrity, Availability at every layer
- **Defense in Depth**: Client-side validation → Server-side RLS → Database constraints → Audit logging
- **Audit Logging**: All data modifications tracked with user, action, and timestamps
- **Rate Limiting**: Client-side and server-side rate limiting for API protection
- **Input Sanitization**: All user inputs validated and sanitized
- **Password Policy**: Strong passwords required (8+ chars, uppercase, lowercase, number)
- **Session Management**: Secure session handling with auto-refresh
- **HTTPS Enforcement**: All connections encrypted with TLS 1.3

## Tech Stack

- **Frontend**: React Native (Expo SDK 57), NativeWind v4 (Tailwind CSS)
- **Backend**: Supabase (PostgreSQL, Auth, Storage)
- **State**: Zustand
- **Navigation**: React Navigation 7
- **AI Vision**: DeepSeek V4 Flash Vision or OpenAI GPT-4o Vision
- **Barcode**: expo-barcode-scanner (EAN, UPC, QR, Data Matrix)

## Setup

### 1. Install Dependencies

```bash
cd inventory-app
npm install
```

### 2. Create Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a project
2. Run the SQL schema in the SQL Editor:
   - Open `sql/schema.sql` and paste it into the Supabase SQL Editor
   - Execute the script
3. Run the seed data:
   - Open `sql/seed.sql`, replace UUIDs with actual auth user IDs
   - Execute the script

### 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
# Required - at least one AI API key
EXPO_PUBLIC_DEEPSEEK_API_KEY=sk-your-deepseek-key

# Supabase
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

**Getting a DeepSeek API Key (recommended):**
1. Go to [platform.deepseek.com](https://platform.deepseek.com)
2. Sign up and top up your balance ($5 lasts thousands of scans)
3. Create an API key and paste it in `.env`

### 4. Create Test Users

In Supabase Dashboard > Authentication > Users, create:

| Email | Password | Role |
|-------|----------|------|
| manager@shop.com | pass123 | manager |
| seller1@shop.com | pass123 | seller (Shop 1) |
| seller2@shop.com | pass123 | seller (Shop 2) |

Then run `sql/seed.sql` to create profiles (replace UUIDs first).

### 5. Run the App

```bash
npx expo start
```

## Project Structure

```
inventory-app/
├── App.tsx                          # Entry point
├── global.css                       # Tailwind directives
├── metro.config.js                  # NativeWind metro config
├── tailwind.config.js               # Tailwind config
├── sql/
│   ├── schema.sql                   # Full database schema (security enhanced)
│   └── seed.sql                     # Minimal seed data
└── src/
    ├── components/
    │   └── UI.tsx                   # Reusable UI (GlowButton, GlassCard, etc.)
    ├── lib/
    │   └── supabase.ts              # Supabase client with security helpers
    ├── types/
    │   └── database.ts              # TypeScript types
    ├── stores/
    │   ├── authStore.ts             # Auth state (Zustand) with security
    │   └── inventoryStore.ts        # Inventory state (Zustand) with validation
    ├── services/
    │   ├── aiVision.ts              # DeepSeek/OpenAI vision API with security
    │   └── storage.ts               # Supabase Storage uploads with validation
    ├── screens/
    │   ├── LoginScreen.tsx          # Login with retro/brutalist form design
    │   ├── SignUpScreen.tsx         # Sign up with password strength validation
    │   ├── PendingApprovalScreen.tsx # Waiting for manager approval
    │   ├── AdminDashboard.tsx       # Manager dashboard with dynamic shops
    │   ├── ManagerCameraScan.tsx    # AI camera scan + upsert
    │   ├── ManagerInventory.tsx     # Shop inventory view
    │   ├── SalesProofsFeed.tsx      # Manager proof review
    │   ├── SellerDashboard.tsx      # Seller inventory + sell
    │   ├── SellerRecentSales.tsx    # Seller sales history
    │   ├── BarcodeScanner.tsx       # Barcode/QR scanner
    │   └── SettingsScreen.tsx       # Profile, API config, security info, logout
    └── navigation/
        ├── RootNavigator.tsx        # Auth-based routing
        ├── ManagerTabs.tsx          # Manager tab navigator (dynamic shops)
        └── SellerTabs.tsx           # Seller tab navigator (4 tabs)
```

## Database Schema

### Key Tables
- **shops**: Shop definitions (dynamically managed)
- **users**: User profiles with role + shop assignment
- **inventory**: Items with unique constraint on (shop_id, item_name)
- **sales_proof**: Sale deductions with proof images
- **audit_log**: Tracks all data modifications for security
- **rate_limits**: Prevents abuse through rate limiting

### Critical Features
- **UPSERT function**: Prevents duplicate items, auto-increments quantity
- **DEDUCT function**: Safe decrement with proof creation
- **RLS policies**: Complete data isolation between shops
- **Audit triggers**: Automatic logging of all data changes
- **Rate limiting**: Server-side abuse prevention
- **Input validation**: Database-level constraints for data integrity

## AI Vision Integration

Uses **DeepSeek V4 Flash Vision** by default ($0.22/1M tokens — 11x cheaper than OpenAI).

The API is OpenAI-compatible, so switching providers is just a key change:

| Provider | Model | Cost (1M tokens) |
|----------|-------|-------------------|
| DeepSeek | deepseek-v4-flash-vision-exp | $0.22 input / $0.66 output |
| OpenAI | gpt-4o | $2.50 input / $10.00 output |

## License

MIT
