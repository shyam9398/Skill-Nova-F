# Skill Nova — Learning & Assessment Platform

Skill Nova runs on a **React + Vite** frontend, a **Vercel-compatible Node.js API** backend, and **Firebase (Spark FREE plan)** for Authentication, Cloud Firestore, and security rules (`skillnova-8c019`).

---

## Project Folder Structure

```text
Skill-Nova/
├── frontend/                 # React + TypeScript + Tailwind CSS web application
│   ├── src/                  # Components, pages, layouts, context, services, types
│   ├── public/               # Static public assets (favicon, Pyodide worker, etc.)
│   ├── index.html            # Vite HTML entry point
│   ├── vite.config.ts        # Vite config (outputs to root dist/, reads root .env)
│   ├── tsconfig.app.json     # Frontend TypeScript configuration
│   └── tsconfig.node.json    # Vite config TypeScript configuration
│
├── backend/                  # Node.js API implementation (Firebase Admin SDK)
│   └── server/
│       ├── skillnovaApi.mjs  # Core API actions, auth/role guards, quiz grading & locks
│       └── server.mjs        # Standalone local/Render HTTP server
│
├── api/
│   └── [action].mjs          # Thin Vercel Serverless Function entry point (/api/*)
│
├── database/                 # Firebase rules, indexes, migrations, and DB docs
│   ├── firestore.rules       # Firestore Security Rules
│   ├── firestore.indexes.json# Firestore composite indexes
│   ├── storage.rules         # Firebase Storage Security Rules
│   ├── migrations/           # Historical Supabase SQL migrations
│   └── docs/                 # Migration & security audit reports
│
├── tests/                    # Vitest unit, security rules, and Emulator E2E tests
├── scripts/                  # Backup & migration utility scripts
├── supabase/                 # Preserved local Supabase backups & Step 6 audits
├── package.json              # Root dependencies & npm scripts
├── vercel.json               # Vercel SPA + /api/* routing configuration
├── firebase.json             # Firebase CLI rules, indexes & emulator ports
└── .env.example              # Environment variable template
```

### Where Developers Should Work
- **Frontend developers** → `frontend/src/` (components, pages, layouts, `AuthContext.tsx`, `dataService.ts`).
- **Backend developers** → `backend/server/` (business logic & endpoints in `skillnovaApi.mjs`; local HTTP wrapper in `server.mjs`). Keep `api/[action].mjs` as a thin Vercel adapter.
- **Database developers** → `database/` (`firestore.rules`, `firestore.indexes.json`, `storage.rules`, `migrations/`).

---

## How Everything Connects

1. **Frontend → Firebase (Client SDK)**:
   - `frontend/src/services/firebase/` connects directly to Firebase Auth and Cloud Firestore for login, realtime listeners, and authorized reads/writes enforced by `database/firestore.rules`.
2. **Frontend → Backend API (`/api/*`)**:
   - Privileged actions (`createStudent`, `updateStudent`, `deleteStudent`, `createSubAdmin`, `submitQuizAttempt`, `getQuizLeaderboard`, `recordAuditEvent`, `toggleDiscussionLike`) call `callCloudFunction()` in `frontend/src/services/firebase/firestoreHelpers.ts`.
   - When `VITE_BACKEND_API_URL` is configured (e.g. `"/"` on Vercel or `"http://127.0.0.1:8787"` locally), requests go to `/api/<action>` with the user's Firebase ID token (`Authorization: Bearer <token>`).
3. **Backend → Firebase Admin SDK**:
   - `api/[action].mjs` (on Vercel) and `backend/server/server.mjs` (locally) initialize `firebase-admin` using server-side credentials (`FIREBASE_SERVICE_ACCOUNT_JSON` or local Emulator env vars) and delegate to `backend/server/skillnovaApi.mjs`.

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (never commit `.env`):
- Set your `VITE_FIREBASE_*` keys for `skillnova-8c019`.
- For local backend testing, set `VITE_BACKEND_API_URL=http://127.0.0.1:8787`.

### 3. Run the Frontend Locally
```bash
npm run dev
```

### 4. Run the Backend Locally (with Emulators or Credentials)
```bash
node backend/server/server.mjs
```
*(Listens on `http://127.0.0.1:8787/api` by default.)*

---

## Running Tests

- **Unit, Migration & Backup Tests**:
  ```bash
  npx vitest run tests/skillnovaApi.test.ts tests/migrate-supabase-to-firebase.test.ts tests/export-supabase-full-backup.test.ts tests/export-supabase-storage-files.test.ts
  ```
- **Firebase Rules & Stage 2 Emulator E2E Tests** (offline demo project):
  ```bash
  npx firebase-tools emulators:exec --project demo-skillnova-e2e --only auth,firestore,storage "npx vitest run tests/firebase.rules.test.ts tests/stage2.emulator.e2e.test.ts"
  ```

---

## Building for Vercel

```bash
npm run build
npm run lint
```
- `npm run build` type-checks `frontend/` (`tsc -b`) and bundles the Vite app into `dist/` at the repository root.
- `vercel.json` routes `/api/*` to `api/[action].mjs` and all other routes to `/index.html`.
- In Vercel Project Settings, configure server-only variables (`FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `ALLOWED_ORIGINS`, `CRON_SECRET`) and frontend build variable `VITE_BACKEND_API_URL=/`.
