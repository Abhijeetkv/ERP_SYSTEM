# Shiv Furniture Works — ERP System

A full-stack Enterprise Resource Planning (ERP) web application for furniture manufacturing and retail operations. It unifies product & vendor management, GST sales invoicing, purchase orders, Bills of Materials (BoMs), manufacturing & work orders, stock ledger tracking, automated MTS/MTO procurement, live dashboard KPIs, and audit logging under role-based access control.

---

## Architecture

The application uses a decoupled **React SPA + Express REST API + PostgreSQL (Prisma)** architecture:

```text
┌────────────────────────────────────────────────────────────────────┐
│                    Frontend (React 19 + Vite 6)                    │
│  App.jsx + ProtectedRoute (RBAC) ─▶ Pages ─▶ api/*.js ─▶ axios.js  │
│  AuthContext (JWT + user session)                                  │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ HTTPS / JSON + Bearer JWT
                                  ▼
┌────────────────────────────────────────────────────────────────────┐
│                  Backend (Node.js + Express 4)                     │
│  server.js (env CORS, JSON, error handler)                         │
│     └─▶ routes/* ─▶ authMiddleware (authenticate + authorize)      │
│            └─▶ controllers/* (validation via lib/validation.js)    │
│                   └─▶ services/* (Prisma transactions & domain)    │
│                          ├─ salesService / manufacturingService    │
│                          ├─ procurementService (auto PO / MO)      │
│                          ├─ inventoryService (StockLedger)         │
│                          └─ dashboardService / auditService        │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ Prisma Client (lib/prisma.js)
                                  ▼
┌────────────────────────────────────────────────────────────────────┐
│                 PostgreSQL Database (Prisma ORM)                   │
│  14 tables: users, vendors, products, sales_orders (+ lines),      │
│  purchase_orders (+ lines), boms (+ components, operations),       │
│  manufacturing_orders, work_orders, stock_ledger, audit_logs       │
└────────────────────────────────────────────────────────────────────┘
```

- **Layered Backend (`routes` → `controllers` → `services`):** Routes apply JWT & role guards, controllers validate inputs/IDs, and services run core business logic.
- **Transactional Integrity:** Stock reservations, deliveries, receipts, and manufacturing completions execute inside `prisma.$transaction(...)` alongside `StockLedger` and `AuditLog` entries.
- **Two-Phase Auto-Procurement:** Confirming `MTO` sales orders or manufacturing orders reserves available stock in-transaction and automatically creates Purchase Orders or Manufacturing Orders for shortfalls.
- **Stateless JWT & RBAC:** Both backend middleware and frontend `ProtectedRoute` enforce permissions across 7 user roles.

---

## Tech Stack

### Backend (`backend/`)
- **Runtime & Framework:** Node.js, Express 4
- **ORM & Database:** Prisma 6, PostgreSQL
- **Authentication & Security:** JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `cors`

### Frontend (`frontend/`)
- **Framework:** React 19, Vite 6
- **Styling:** Tailwind CSS v4
- **Routing & HTTP:** React Router v7, Axios
- **UI & Notifications:** `react-icons`, `react-hot-toast`

---

## Project Structure

```text
ERP system/
├── backend/
│   ├── prisma/
│   │   ├── migrations/       # Database migrations
│   │   ├── schema.prisma     # Prisma schema & enums
│   │   └── seed.js           # Initial users, vendor, products, BoM & stock seed
│   ├── src/
│   │   ├── controllers/      # Route handlers
│   │   ├── lib/              # Prisma client & shared validation helpers
│   │   ├── middleware/       # JWT auth & role-based authorization
│   │   ├── routes/           # Express API routers
│   │   ├── services/         # Business logic, transactions & auto-procurement
│   │   └── server.js         # Express app entry point
│   └── package.json
└── frontend/
    ├── public/               # Static assets
    ├── src/
    │   ├── api/              # Axios instance & API modules
    │   ├── components/       # Reusable UI & layout components
    │   ├── context/          # AuthContext & token session management
    │   ├── pages/            # Route pages
    │   ├── App.jsx           # Router & role-based route protection
    │   └── main.jsx          # App entry point
    ├── eslint.config.js      # ESLint 9 flat config
    ├── vercel.json           # SPA rewrite rules for Vercel
    ├── vite.config.js        # Vite config & /api dev proxy
    └── package.json
```

---

## Key Features

- **Role-Based Access Control (RBAC):** Supports `ADMIN`, `BUSINESS_OWNER`, `SALES_USER`, `PURCHASE_USER`, `MANUFACTURING_USER`, `INVENTORY_MANAGER`, and `PRODUCT_MANAGER`, with role-specific default landing routes and route/API guards.
- **Dashboard:** Order status breakdowns (Sales & Purchase), pending deliveries, active manufacturing orders, low-stock alerts, and recent activity feed.
- **Sales Orders & Invoicing:** Full invoice creation/editing with GST calculation, discounts, payment tracking & partial payments, stock reservation on confirmation, partial/full delivery, printable/PDF GST invoices, and cancellation with stock unreservation.
- **Customer & Vendor Management:** Dedicated customer directory with order histories alongside vendor GST/registration management.
- **Procurement (MTS / MTO):** Automatic Purchase Order or Manufacturing Order generation when confirming Make-To-Order (`MTO`) sales orders or manufacturing orders with component shortfalls.
- **Bill of Materials (BoM) & Manufacturing:** Multi-component BoMs with sequenced routing operations, auto-generated Work Orders, assignee tracking, component stock reservation/consumption, and finished-goods production.
- **Inventory & Stock Ledger:** Real-time `onHandQty`, `reservedQty`, `freeToUseQty`, movement tracking (`SALE`, `PURCHASE_RECEIPT`, `MFG_IN`, `MFG_OUT`, `ADJUSTMENT`), and manual stock adjustments.
- **Reports & Exports:** Sales, Purchase, Inventory Valuation, GST Summary, Manufacturing, Low-Stock, and Payments/Outstanding reports with CSV, Excel (`.xlsx`), and PDF export.
- **User Management & Audit Logging:** Admin user/role management (create, edit, activate/deactivate, password reset) and searchable transactional audit trail with before/after JSON diffing.

---

## Local Setup

### Prerequisites
- Node.js 18+ and npm
- PostgreSQL database

### 1. Backend Setup

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require"
JWT_SECRET="your-secret-key"
PORT=5000
CORS_ORIGIN="http://localhost:5173"
```

Generate the Prisma client, sync the database schema, seed initial data, and start the server:

```bash
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```

### 2. Frontend Setup

```bash
cd frontend
npm install
```

Create `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:5000/api
VITE_APP_NAME=Shiv Furniture Works ERP
```

Start the Vite development server:

```bash
npm run dev
```

The frontend runs at `http://localhost:5173` and the backend API runs at `http://localhost:5000/api`.

---

## Available Scripts

### Backend (`backend/`)
- `npm run dev` — Start the Express server (`node src/server.js`)
- `npm run seed` — Seed initial users, vendor, products, BoM, and stock ledger entries
- `npm test` — Run backend integration test suite (`node --test tests/*.test.js`)

### Frontend (`frontend/`)
- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle to `dist/`
- `npm run lint` — Run ESLint across `frontend/`
- `npm run preview` — Preview production build locally

---

## API Overview

| Base Route | Description |
| :--- | :--- |
| `GET /api/health` | Health check |
| `/api/auth` | Login (`POST /login`) & current user (`GET /me`) |
| `/api/dashboard` | Aggregated metrics, low-stock alerts & recent audit logs |
| `/api/products` | Product catalog & stock quantities |
| `/api/vendors` | Vendor management |
| `/api/customers` | Customer management & order history |
| `/api/users` | Admin user/role management & manufacturing assignees |
| `/api/sales-orders` | Sales orders CRUD, `confirm`, `deliver`, `cancel`, `payments` |
| `/api/purchase-orders` | Purchase orders CRUD, `confirm`, `receive` |
| `/api/boms` | Bill of Materials CRUD |
| `/api/manufacturing-orders` | Manufacturing orders CRUD, `confirm`, `start`, `complete`, `work-orders/:woId` |
| `/api/stock-ledger` | Stock movement history & manual `adjust` |
| `/api/reports` | Sales, purchases, inventory valuation, GST, manufacturing, low-stock & payments reports |
| `/api/audit-logs` | Filterable audit log records (`ADMIN` only) |

---

## Deployment (Vercel)

- **Frontend:** Uses [frontend/vercel.json](frontend/vercel.json) to rewrite client-side routes to `/index.html`. Set `VITE_API_BASE_URL` to your deployed backend API URL (e.g., `https://your-backend.vercel.app/api`).
- **Backend:** Set `DATABASE_URL`, `JWT_SECRET`, and `CORS_ORIGIN` (comma-separated allowed frontend origins, e.g., `https://your-frontend.vercel.app`) in Vercel Environment Variables.
