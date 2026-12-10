# Spill The Beans — Rewrite Architecture Blueprint

**Target Stack:** SvelteKit (Svelte 5 Runes) · TypeScript · Drizzle ORM · Supabase PostgreSQL · Better Auth (RBAC) · Tailwind CSS v4 · shadcn-svelte · Lucide Icons (`lucide-svelte`) · Deployed on Netlify (`@sveltejs/adapter-netlify`)  
**Branches:** `battlefield` (Spill The Beans Battlefield Ltd, Glasgow) & `shawlands` (Spill The Beans Shawlands Ltd, Glasgow)

---

## 1. Complete Feature & Inventory Audit (from `web-app_original`)

### 1.1 Existing Modules, Tabs, Modals, Charts & Print Views

| Module (Legacy) | Views / Tabs | Modals & Drawers | Charts & Visuals | Print / Export Outputs |
| :--- | :--- | :--- | :--- | :--- |
| **Auth / Login** (`LoginScreen.tsx`) | 2-step Profile Picker (branch filter + search) → 4-digit PIN Keypad (5 attempts / 15s lockout, Remember Device toggle) | — | Live clock & online indicator | — |
| **App Shell** (`AppShell.tsx`) | Desktop sticky sidebar (`md:w-72`), Mobile top bar + bottom tab bar, Branch Switcher (`Battlefield` / `Shawlands` or locked badge), Access Review (Preview) sticky banner | — | Fridge alert badge counter | `.no-print` chrome hiding |
| **Overview Home** (`OverviewHome.tsx`) | Role-adaptive Hero + quick CTAs, 4 KPI cards (Today's Fridge AM/PM, Latest WDB Week / Handbook, Closing Bank Balance / Corrective Actions, Staff Sign-Offs), Module Grid, Scotland CookSafe Critical Temps strip, Branch Site Quick Reference | — | — | — |
| **Weekly Day Book — Interactive** (`src/wdb/*`) | **7 Tabs:** `Weekly Summary`, `WBD` (Main Sales, Cash Recon, collapsible 21 Categories, collapsible Other Till Info), `Hourly Figures` (17 time bands + forecast + auto-linked labour), `Expenses` (Petty Cash), `Wastage`, `Refund Breakdown`, `Goods Received` (11 Food + 4 Non-Food suppliers + True Food GP%) | Confirm dialog on Week Reset | 3 End-of-week health check banners | JSON export (`WDB_{branch}_WE_{date}.json`), Print stylesheet |
| **Staff Rota** (`RotaModule.tsx`) | **2 Modes:** `Edit Shifts & Hours` (3-row per-staff grid: Shift, Forecast Hrs, Actual Hrs) & `Schedule Board` (color-coded Open/Mid/Close/Hol/Sick/Off badges + "You" highlight); Week prev/next/date/saved-week picker | Confirm dialogs (Copy Prev Week, Reset Rota) | 4-KPI mini strip + 7 summary footer rows | CSV export (`Rota_{branch}_WE_{date}.csv`), Print board |
| **Fridge & Freezer Checks** (`FridgeCheckModule.tsx`) | **3 Views:** `Phone Check-In` (Day Mon–Sun + AM/PM selector + 10 unit cards grouped Food/Drinks/Freezer), `Weekly Sheet (EHO)` (Mon–Sun AM/PM × 10 units matrix + Manager Verification panel), `Corrective Actions` ledger | 1. Temp Entry & Mandatory HACCP Principle 5 Corrective Action Modal (`−0.5/+0.5` stepper, live status pill)<br>2. Customise Unit Names Modal | Live HACCP status pills (Pass / Caution / Critical) | **A4 Landscape EHO PDF Print View** (branded header, full 14-row × 10-unit matrix, probe calibration & manager sign-off block) |
| **H&S Manual & Quizzes** (`SafetyManualModule.tsx`) | **2 Tabs:** `10-Section Handbook` (search + 10 section cards → Chapter reader w/ specs, numbered steps, tip/legal/hazard callouts → Knowledge Check Quiz) & `Allergens & Quick Ref` (6 Critical Temps, 14 UK Legal Allergens, 7 Emergency & Site Contacts) | — | Section pass badges & score feedback | Printable manual view (to be upgraded from legacy HTML) |
| **Staff Sign-Off** (`StaffSignOffModule.tsx`) | Digital Induction Declaration form (Name, Role, legal bullets, agreement checkbox + quiz count) + Branch Sign-Off Compliance Register w/ Manager Verify button | — | Pass/Pending status pills | Printable compliance register |
| **Team & Access** (`TeamAccessModule.tsx`) | **3 Tabs:** `Profiles & Privileges` (Position Hierarchy bar, KPIs, tier filter, profile cards w/ PIN reveal, preview, activate/deactivate, delete), `Access & Activity Monitor` (Owner-only filterable audit trail), `Live Permissions Matrix` (click-to-toggle grid) | 1. Add/Edit Profile & Granular Privileges Modal<br>2. Quick PIN Reset Modal<br>3. Inline Delete Confirmation | 5-tier Hierarchy visual bar, 4 Owner KPIs / 3 Manager KPIs | Profiles JSON backup, Audit CSV export |
| **Business & Finance Dashboard** (`FinanceDashboard.tsx` → 1.94 MB `public/business-dashboard.html`) | **12 Business Tabs (to be rebuilt natively in SvelteKit):**<br>1. `pnl`: Money In & Out (P&L) Matrix + TTM/All period toggle + drill-to-ledger<br>2. `wdb`: Historical Daily Ops & Rota (61 weeks, Store/Month filters, Google WDB sync modal, Rota board, Goods/Petty Cash/Wastage/Refunds/Bank Recon)<br>3. `menu`: Menu & Margin Engine (64 items, inline editable prices/costs, repricing & inflation simulator)<br>4. `forecast`: 12-Month Forecast (Dec 2026–Nov 2027, 13 levers, 5 presets, inline cell overrides)<br>5. `hypothetical`: Hypothetical Forecast & Opening-Hours Analyzer (20 levers, 7 scenario presets, 7am–8pm hour-by-hour profitability, 4 opening-hours schedules)<br>6. `debt`: Debt & Liabilities (7 creditors, editable table, Avalanche/Snowball/Priority payoff simulator up to 60m, bank history)<br>7. `drivers`: Key Cost Drivers (ranked cost % of outflows & revenue, café benchmarks, monthly trend, staff payroll deep-dive)<br>8. `payroll`: Payroll & Workforce (27 runs, 283 staff-run lines, 10 holiday liability balances, tax year filters, duplicate toggle, employee timeline)<br>9. `suppliers`: Supplier & Price Tracker (price creep alerts, invoice timeline, supplier scorecard)<br>10. `ledger`: Reconciled Bank Transaction Ledger (1,612 txns, search + 4 filters)<br>11. `bookkeeping`: Double-Entry Books (5 sub-tabs: 12-Point Verification Matrix, Trial Balance, Balance Sheet & GL P&L, General Journal [3,444 lines] & T-Account Inspector, Post Manual Adjusting Entry & 42-acct UK FRS 105 CoA; Cash-Basis vs Accrual toggle)<br>12. `audit`: Reconciliation & Data Import (14 RBS statements penny-reconciled, Payroll & WDB workbook audits, Excluded files log [5], CSV statement quick-import) | 1. Google WDB Setup Modal<br>2. Employee Payroll Timeline Drawer/Card<br>3. Supplier Invoice Timeline Card<br>4. T-Account Inspector Card<br>5. Manual Adjusting Journal Entry Form | **12+ Interactive Charts (native SVG/LayerChart in SvelteKit):**<br>• Monthly Money In vs Outflows + Bank Balance combo<br>• Weekly Gross Takings (Card vs Cash) + Food GP% trend<br>• Hour × Day-of-Week Sales Intensity Heatmap<br>• Menu Category GP% Bar & Price-vs-Margin Scatter<br>• 12M Projected Cash Balance & Net Movement<br>• Multi-Scenario Closing Cash Trajectory + Opening-Hours Profit Bars<br>• 60-Month Debt Payoff Trajectory<br>• Cost Driver Revenue Share Stacked/Line Trend<br>• Fortnightly Employer Payroll Cost + Mon–Sun Staffing Rhythm + Sparklines | CSV Exports on every business tab: P&L, WDB Weekly, Petty Cash, Menu, Forecast, Hypothetical, Debt, Payroll Runs, Payroll Staff, Suppliers, Filtered Ledger, Trial Balance, General Journal, 12-Point Verification |

---

## 2. Core Business Rules & Domain Formulas

### 2.1 Weekly Day Book (WDB) & Till Reconciliation
- **UK Standard 20% VAT:** `vat = salesVat / 6` (exact UK VAT fraction `20 / 120`).
- **Gross Sales:** `grossSales = salesVat + salesNonVat + voucherSales`.
- **Sales Less Discounts:** `salesLessDiscounts = grossSales - discountsTill`.
- **Net Sales (excl. VAT & Vouchers):** `netSales = (salesVat - vat) + salesNonVat` (multi-purpose vouchers excluded until redeemed per HMRC VAT rules).
- **Expected Cash to Bank:** `cashToBank = grossSales - cardTakings - pettyCashByDay - vouchersRedeemed`.
- **Cash Variance:** `cashVariance = actualCashBanked - cashToBank` (`|variance| < £0.01` = BALANCED; `> 0` = OVER; `< 0` = SHORT).
- **Category & Hourly Cross-Checks:**
  - `categoryCheck = sum(21 categories) - grossSales` (target `£0.00`).
  - `hourlyCheck = sum(17 hourly slots) - grossSales` (target `£0.00`).
- **Petty Cash Auto-Split:** Receipts tagged `foodStock = 'Yes'` flow into Food & Drink Purchases; `foodStock = 'No'` flow into Non-Food Purchases; blank triggers a warning banner (`expensesMissingClassification > 0`).
- **True Food & Drink GP%:**
  - `foodPurchasesTotal = sum(foodSupplierDeliveries) + pettyCashFood`
  - `foodUsage = foodOpening + foodPurchasesTotal + foodTransfers - foodClosing`
  - `foodGpAmount = weeklyNetSales - foodUsage`
  - `trueFoodGpPct = weeklyNetSales > 0 ? (foodGpAmount / weeklyNetSales) * 100 : 0` (Target `≥ 70%`).
  - `nonFoodUsagePct = (nonFoodUsage / weeklyNetSales) * 100`; `totalPurchasesPct = ((foodPurchasesTotal + nonFoodPurchasesTotal) / weeklyNetSales) * 100`.
- **Labour Productivity (Synced with Staff Rota):**
  - `parseShiftHours("HH:MM-HH:MM")` supports `08:00-16:00`, `9-3`, `08:30–16:30`, `to`; returns `null` for `X`, `OFF`, `H`, `HOL`, `S`, `SICK` (setting forecast/actual hrs to `0`).
  - `cleaningHrs` = actual hours for roles containing `clean`; `trainingHrs` = actual hours for roles containing `train`.
  - `operationalHrs = max(0, actualHrs - cleaningHrs - trainingHrs)`.
  - `salesPerManHr = operationalHrs > 0 ? grossSales / operationalHrs : 0`.
  - Shift badge tones: Open (`start < 09:00`), Mid (`09:00–10:59`), Close (`≥ 11:00`), `H`/`HOL` Holiday, `S`/`SICK` Sick, `X`/`OFF` Off.

### 2.2 FSS CookSafe HACCP Temperature Thresholds (CCP-04)
- **Food Fridges (`fridge`, 5 default units/branch):** Target `0°C – 5°C`, Legal Critical Limit `8°C`.
  - `temp < -2` → `caution`; `temp <= 5` → `pass`; `temp <= 8` → `caution`; `temp > 8` → `critical`.
- **Drinks Chillers (`drinks`, 2 default units/branch):** Target `0°C – 8°C`, Critical Limit `10°C` (same rule using `targetMax=8, criticalLimit=10`).
- **Freezers (`freezer`, 3 default units/branch):** Target `≤ -18°C`, Critical Limit `-15°C`.
  - `temp <= -18` → `pass`; `temp <= -15` → `caution`; `temp > -15` → `critical`.
- **Mandatory HACCP Principle 5 Gate:** Any reading with `status !== 'pass'` CANNOT be saved without a non-empty `actionTaken` corrective action record (plus optional `recheckTemp`, `recheckTime`, and `foodDiscarded` boolean).
- **HACCP Principle 6 Weekly Verification:** Manager/Admin verifies the Mon–Sun week with `probeCalibrated` (0°C ice / 100°C boiling ±1°C) and audit notes.

### 2.3 Financial Forecasting, Menu Costing, Debt & Double-Entry Rules
- **Partial Months Exclusion:** `2025-10` (26 days) and `2026-11` (18 days) are flagged partial; default TTM KPIs use the 12 complete calendar months (`2025-11` to `2026-10`).
- **Menu Margin Engine:** `netPrice = includeVat ? priceIncVat / 1.2 : priceIncVat`; `gpPct = ((netPrice - estCost) / netPrice) * 100`; suggested price for target GP% `T`: `suggestedIncVat = (estCost / (1 - T/100)) * 1.2`.
- **12-Month & Hypothetical Forecast:** Projects 12 months (`2026-12` to `2027-11`) with quarterly rent spikes (`Dec, Mar, Jun, Sep` = `£7,000`), monthly electricity (`£1,650`) + non-elec utilities (`£260`), seasonality index per calendar month, payroll basis (`TTM` vs `Current Roster`), optional NEST pension (`rosterNestMo`), Director Gross/Net split + optional Director Employer NI (`£462/mo`), staff HMRC (`£2,640/mo`), and optional Debt service. Supports per-cell `YYYY-MM|field` overrides and 7 named scenario presets (`base`, `control`, `rota10`, `breakeven`, `full_fix`, `full_stress`, `old_pricing`).
- **Debt Payoff Engine:** Monthly interest `b * (APR / 100 / 12)`, negative amortization detection (`pmt <= b * r`), portfolio rollover simulation up to 60 months across `avalanche` (highest APR), `snowball` (lowest balance), and `priority` (`Critical > High > Medium > Low`).
- **Double-Entry Bookkeeping (UK FRS 105):** Integer-pence exact balancing (`DR === CR` strictly enforced on manual adjusting journals); 42 canonical accounts (`1000`–`7990`); Cash-Basis vs Full Accrual books; 12 automated verification checks (`CHK-01` through `CHK-12`).

---

## 3. Existing Bugs & Architectural Flaws in `web-app_original` → Rewrite Fixes

| # | Flaw / Bug in `web-app_original` | Severity | Fix in SvelteKit + PostgreSQL Rewrite |
| :-: | :--- | :--- | :--- |
| 1 | **Client-only `localStorage` persistence**: Fridge checks, WDB workbooks, rotas, sign-offs, quiz scores, and audit logs live per-browser and never sync across phones, kitchen tablets, and laptops. | Critical | All operational & financial state stored in Supabase PostgreSQL via Drizzle ORM; server-side load functions + form actions provide live multi-device sync. |
| 2 | **Insecure client-side plaintext 4-digit PINs**: PINs (`2288`, `1111`, `1234`) are shipped inside `workspaceData.json` and compared in client JS; sessions live in `localStorage`/`sessionStorage`. | Critical | Replace with **Better Auth** (scrypt-hashed email + password credentials, HTTP-only signed session cookies, server-verified `event.locals.user` & `event.locals.session`, plus optional fast PIN-unlock only as a secondary server-verified kiosk action if desired later). |
| 3 | **Unauthenticated Vite dev-server middleware (`localAccessProfilesPlugin.mjs`)**: `POST /api/access-profiles` & `/api/access-audit` write JSON files with zero auth and silently 404 in production. | Critical | Delete completely. All mutations go through authenticated, RBAC-guarded SvelteKit `+page.server.ts` actions & `+server.ts` endpoints writing to PostgreSQL. |
| 4 | **1.94 MB monolithic iframe (`public/business-dashboard.html`)**: Isolated DOM, fragile `postMessage` + CSS injection, stale 839 KB embedded `RAW_DATA`, separate `localStorage` keys, disconnected from active branch & live WDB. | High | Rebuild all 12 Business & Finance tabs as native SvelteKit routes under `/finance/*` backed by PostgreSQL tables and unified server stores. |
| 5 | **No URL routing**: Single `useState<NavSection>` in `App.tsx`; browser back/forward, bookmarks, deep links, and page reloads lose location. | High | File-based SvelteKit routing (`/`, `/fridge`, `/wdb`, `/rota`, `/manual`, `/signoff`, `/finance/*`, `/team`, `/auth/*`). |
| 6 | **Stale closure bug in `FridgeCheckModule.tsx` Weekly Matrix click**: Clicking a table cell calls `setSelectedDay(day); setSelectedShift(shift); openLogModal(u)` in one tick; `openLogModal` reads the *previous* day/shift reading. | High | Pass `(day, shift, unit)` directly into the modal opener state (`$state` rune) rather than reading indirect state. |
| 7 | **Fabricated AM fridge readings on first load (`loadTempReadings`)**: Silently seeds fake Battlefield AM temperatures for "today", risking false EHO compliance evidence. | High | Never fabricate temperature readings in production; empty slots clearly show "Not logged". Seed scripts only import verified historical data. |
| 8 | **Unreset form state in `FridgeCheckModule.tsx`**: `initialsInput`, `probeCalibrated`, and `verifyNotes` do not update when switching `weekCommencing`, `activeBranch`, or `activeProfile`. | Medium | Derive defaults reactively via Svelte 5 `$derived` / `$effect` keyed on `(branch, weekCommencing, currentVerification)`. |
| 9 | **Arbitrary date input keys for WDB & Fridge weeks**: Date pickers accept any weekday instead of snapping to Monday (`weekCommencing`) or Sunday (`weekEnding`), fragmenting records. | Medium | Snap dates server-side and client-side (`snapToMondayISO` / `snapToSundayISO`) and enforce canonical `DATE` columns with unique `(branch, week_date)` constraints. |
| 10 | **Disconnected WDB & Rota data models**: Live `WdbWorkbook` stores `rota` inline with hardcoded `DEFAULT_ROTA_STAFF`, completely disconnected from the 61 historical CSV WDB weeks and real staff accounts. | High | Normalize `wdb_weeks`, `wdb_daily_entries`, `wdb_petty_cash`, `wdb_wastage`, `wdb_refunds`, `wdb_goods_received`, and `rota_shifts` in PostgreSQL so live entries immediately feed Business Dashboard analytics. |
| 11 | **Quiz bank not randomized (`SafetyManualModule.tsx`)**: Hardcodes `.slice(0, 6)` so staff always see the exact same 6 of 18 questions per section. | Medium | Draw randomized 6-question quizzes server-side from all 18 questions per section (180 total), persisting attempt history (`quiz_attempts`). |
| 12 | **Branch data leak & copy bugs in `OverviewHome.tsx`**: Latest WDB card shows Battlefield data even when Shawlands is selected; Staff Sign-Off card hidden if user has finance access; text says "11-tab" for 12 tabs. | Medium | Filter all KPIs strictly by `activeBranch`; render all permitted module cards cleanly; accurate dynamic counts. |
| 13 | **Permission schema drift**: `localAccessProfilesPlugin.mjs` dropped `bookkeeping`, `rota_view`, `rota_manage` and clobbered `hs_manage`. | Medium | Single source of truth in `src/lib/auth/permissions.ts` shared by Better Auth `createAccessControl`, server guards, and UI nav. |
| 14 | **Memory/perf & bundle bloat**: `LoginScreen.tsx` re-registers `window.keydown` on every render (missing deps); `recharts` is installed but unused; `workspaceData.json` ships 280+ KB of data including plaintext PINs to every client. | Medium | Proper Svelte 5 `$effect` cleanup; remove unused packages; server-side pagination/filtering so clients only receive authorized data. |
| 15 | **Brand palette violation in legacy P&L chart**: `#C86432` terracotta bar in `business-dashboard.html` contradicts `GEMINI.md`. | Low | Strictly apply Deep Espresso-Pine & Botanical Sage tokens (`#C0322B` for negative/danger, `#23372F`/`#2E6F56` for series). |

---

## 4. Proposed SvelteKit Route Tree (`src/routes/`)

```text
src/routes/
├── +layout.server.ts                 # Loads session, user, role, branchAccess, activeBranch cookie, fridgeAlertCount
├── +layout.svelte                    # Root shell (Tailwind v4 tokens, Toaster, AppShell for authenticated routes)
├── auth/
│   ├── sign-in/
│   │   ├── +page.server.ts           # Redirect if signed in; server login action via Better Auth
│   │   └── +page.svelte              # Branded Deep Espresso-Pine Sign-In screen (Email + Password)
│   ├── sign-up/
│   │   ├── +page.server.ts           # Invite-aware or admin-bootstrapped sign-up (defaults new accounts to `staff`, pending/branch-scoped)
│   │   └── +page.svelte              # Branded Sign-Up screen
│   └── sign-out/
│       └── +server.ts                # POST sign-out + audit_log write + clear active branch cookie
├── api/
│   ├── auth/[...all]/+server.ts      # Better Auth SvelteKit handler
│   ├── branch/+server.ts             # POST switch active branch cookie (validated against user.branchAccess)
│   └── export/[resource]/+server.ts  # Authenticated CSV/JSON export endpoints (RBAC + branch verified)
├── +page.server.ts                   # Home Overview KPIs (branch-scoped & role-filtered)
├── +page.svelte                      # OverviewHome dashboard
├── fridge/
│   ├── +page.server.ts               # Load branch cold_units, week readings, corrective_actions, weekly_verification; actions: logReading, updateUnits, verifyWeek
│   ├── +page.svelte                  # Tabs: Phone Check-In | Weekly Sheet (EHO) | Corrective Actions + Modals
│   └── print/+page.svelte            # Dedicated clean A4 Landscape EHO Print View (zero app chrome)
├── wdb/
│   ├── +page.server.ts               # Load/upsert wdb_week + daily/category/hourly/expenses/wastage/refunds/goods + synced rota totals; actions per tab
│   └── +page.svelte                  # 7-tab interactive WDB workbook (Weekly Summary, WBD, Hourly, Expenses, Wastage, Refunds, Goods Received)
├── rota/
│   ├── +page.server.ts               # Load branch rota_weeks & rota_shifts; actions: saveShift, addStaffRow, removeStaffRow, copyPrevWeek, resetRota
│   └── +page.svelte                  # Edit Shifts & Hours + Schedule Board + Print/CSV
├── manual/
│   ├── +page.server.ts               # Load 10 manual_sections, user's quiz_attempts, branch site_quick_refs
│   ├── +page.svelte                  # Handbook search & section cards + Allergens & Quick Ref tab
│   └── [sectionId]/
│       ├── +page.server.ts           # Load chapters + randomized 6-Q quiz draw; action: submitQuiz
│       └── +page.svelte              # Chapter reader + interactive Knowledge Check Quiz
├── signoff/
│   ├── +page.server.ts               # Load branch staff_signoffs + user's passed quizzes; actions: submitSignOff, verifySignOff
│   └── +page.svelte                  # Digital Induction Declaration form + Compliance Register
├── finance/
│   ├── +layout.server.ts             # Guard: requires any finance permission (admin or explicitly permitted manager)
│   ├── +layout.svelte                # Unified Finance sub-navigation bar (12 tabs, permission-filtered)
│   ├── +page.server.ts               # Redirects to first allowed finance tab (default `/finance/pnl`)
│   ├── pnl/+page.{server.ts,svelte}          # 1. Money In & Out (P&L) + Combo Chart + Drill-down Matrix
│   ├── wdb/+page.{server.ts,svelte}          # 2. Historical Daily Ops & Rota Analytics (61+ weeks, Heatmap, Bank Recon)
│   ├── menu/+page.{server.ts,svelte}         # 3. Menu & Margin Engine (64 items, inline edit + repricing simulator)
│   ├── forecast/+page.{server.ts,svelte}     # 4. 12-Month Cashflow Forecast (13 levers + cell overrides)
│   ├── hypothetical/+page.{server.ts,svelte} # 5. Hypothetical Scenarios & Opening-Hours Analyzer
│   ├── debt/+page.{server.ts,svelte}         # 6. Debt & Liabilities + 60m Payoff Simulator (CRUD)
│   ├── drivers/+page.{server.ts,svelte}      # 7. Key Cost Drivers & Café Health Benchmarks
│   ├── payroll/+page.{server.ts,svelte}      # 8. Payroll & Workforce (27 runs, 283 staff lines, 10 holiday balances)
│   ├── suppliers/+page.{server.ts,svelte}    # 9. Supplier & Price Creep Tracker + Invoice Timeline
│   ├── ledger/+page.{server.ts,svelte}       # 10. Reconciled Bank Transaction Ledger (server-paginated 1,612+ txns)
│   ├── bookkeeping/+page.{server.ts,svelte}  # 11. Double-Entry Books (12-Pt Audit, TB, BS/P&L, Journal, T-Accts, Manual JE, CoA)
│   └── audit/+page.{server.ts,svelte}        # 12. Statement Penny Audit, Excluded Log & RBS CSV Import
└── team/
    ├── +page.server.ts               # Guard: admin or manager; actions: createUser, updateUser, setRole, setBranchAccess, toggleActive, deleteUser
    └── +page.svelte                  # Tabs: Team & Roles | Access & Activity Audit Log (Admin only) | Permissions Matrix
```

---

## 5. Brand & Visual Identity Tokens (from `c:\Cafe Finance\GEMINI.md`)

All routes, shadcn-svelte primitives, charts, and printable EHO/PDF views MUST use **Deep Espresso-Pine & Botanical Sage** (no legacy `#B45F2D` / `#C86432` / `#231915` coffee-brown accents):

| Token (`@theme` in `app.css`) | Hex | Usage |
| :--- | :--- | :--- |
| `--color-pine-dark` | `#17231E` | Primary dark banners, sidebar gradient start, active tab pills |
| `--color-pine-mid` | `#23372F` | Gradient midpoint, secondary table headers |
| `--color-pine-light` | `#2E4A3E` | Gradient end, dark borders, dark hover states |
| `--color-table-head` | `#1C2B25` | Print/screen `thead`, dark card headers |
| `--color-sage-accent` | `#2E6F56` | Primary buttons, links, active borders, section kickers |
| `--color-sage-hover` | `#235844` | Primary button hover/pressed state |
| `--color-sage-bright` | `#4A9477` | Accents & badges on dark forest surfaces |
| `--color-sage-muted` | `#3E6B58` | Subtitles / secondary accent text on light backgrounds |
| `--color-mint-soft` / `--color-mint-light` | `#C9E0D3` / `#D7EFE3` / `#B4DEC9` | Eyebrows, subtitles, pill text on dark forest headers |
| `--color-canvas` | `#F2F6F4` | Page background |
| `--color-surface-subtle` | `#F4F8F6` | Secondary card surfaces, zebra/total rows |
| `--color-surface-tint` | `#EAF2EE` | Callouts, soft active pills, section banners (`#DDECE4` for sub-banners) |
| `--color-border-sage` / `--color-border-strong` | `#D5E2DC` / `#7BB59D` / `#BACDC4` | Standard & emphasised borders |
| `--color-ink-primary` / `--color-ink-muted` / `--color-ink-light` | `#17221D` / `#4C6158` / `#748A80` | Body copy, metadata, helper text |
| **Semantic Status** | Pass `#147852` (`#E6F5EE`) · Danger `#C0322B` (`#FCEBEC`) · Warn `#B86E08` (`#FEF4E2`) · Info / Editable Cell `#225E8A` (`#E8F2FA` / `#EEF5FF`) | HACCP compliance, financial variance, editable WDB/Rota cells |

- **Print CSS (`@media print`)**: Preserve `@page { size: A4 landscape; margin: 8mm; }`, `-webkit-print-color-adjust: exact`, `.no-print` chrome hiding, and high-contrast `#1C2B25` headers for EHO inspection sheets and Rota boards.
