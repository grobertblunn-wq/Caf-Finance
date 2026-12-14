# Domain & Data Model Architecture (Narrow Surface, Deep Truth)

> **Status:** Active Blueprint (Phase 1)  
> **Principle:** Domain-Driven → Data-Model-Driven → Test-Driven → Role-Native User Journeys

---

## 1. The 3 Pillars + 1 Brain

Every small business—regardless of industry—operates across **three core domains** feeding **one prioritized intelligence engine**:

1. **People & Execution**
   - Team profiles, roles, **Earned Autonomy** (`competency_tier`: `onboarding` | `independent` | `mentor`), shift patterns, rotas, recurring duties (`requirement_level`: `guidance` | `operational` | `statutory`), inspections, training/SOPs, and staff-authored duty feedback.
2. **Resources & Offerings**
   - **Suppliers** (`org_suppliers`), **Inventory & Holdings** (`inventory_items`: stock counts, par levels, reorder points, unit cost), **Offerings** (`menu_items` → generalized product/service catalog + bill of materials), **Monitored Assets** (`cold_units` → generalized equipment/compliance assets), **Commitments** (`business_commitments`: building leases, utilities, insurance, break clauses), and **Market Intelligence** (`price_observations`: supplier price drift & competitor pricing).
3. **Business Finance**
   - Daily/weekly trading (`wdb_weeks`), bank ingestion & classification (`bank_transactions`), double-entry ledger (`journal_entries`, `journal_lines`), payroll (`payroll_runs`), debt (`company_debts`), tax/VAT, and forecasting (`forecast_months`, `forecast_scenarios`).
4. **The Brain: Focus & Rules Engine** (`src/lib/domain/andon.ts` + `src/lib/domain/autonomy.ts`)
   - Pure, deterministic rules + AI commercial signals that rank every issue by **Statutory/Safety > Margin/Cashflow Leak > Operational Friction > Optimisation** and route each item to the exact role that owns it.

---

## 2. Earned Autonomy (Anti-Micromanagement Psychology)

To ally with experienced staff rather than alienate them:

| Competency Tier | Default UI Density | What They Must Tap | Special Rights |
| :--- | :--- | :--- | :--- |
| **`onboarding`** | Guided (full steps, tutorials, photos) | `statutory`, `operational`, `guidance` | Guided onboarding flow |
| **`independent`** | Compact (high-trust summary) | `statutory`, `operational` only (`guidance` collapsed on demand) | Flag blockers, suggest duty edits |
| **`mentor`** | Compact (high-trust summary) | `statutory`, `operational` only | Author/edit SOPs & onboarding steps, sign off trainees |

*Default for existing staff on migration:* `independent` (never demote experienced staff into an onboarding checklist).

---

## 3. Role-Native Workspaces & Data Visibility Matrix

Each role receives a **narrow, purpose-built sidebar (3–4 items)** designed around *why* they logged in:

| Role | Top-Level Nav (Narrow) | Can See / Edit | Strictly Hidden (API + UI) |
| :--- | :--- | :--- | :--- |
| **Staff** (*My Shift*) | 1. Today (Shift & Duties)<br>2. My Rota<br>3. My Training | Own shifts, assigned duties (at their `competency_tier` density), SOPs, blocker reporting | Other staff pay/contracts, stock costs, suppliers, leases, trading figures, P&L |
| **Manager** (*Run the Floor*) | 1. Focus (Today's Exceptions)<br>2. People & Rota<br>3. Floor & Stock<br>4. Daily Trading | Rota, team onboarding/competency, duties/inspections, stock **quantities & par levels**, daily trading input | **Supplier unit costs**, **Commitments/Leases**, **P&L**, **Bank Ledger**, **Payroll totals**, **Tax/Debt** |
| **Owner** (*Dashboard & Drill*) | 1. Dashboard (Pulse + Escalated Focus)<br>2. Finance<br>3. Resources<br>4. People | Full 3-pillar executive overview + infinite drill-down to any shift, asset, supplier, or journal line | Nothing hidden—details are **drilled into on demand**, never dumped on the landing screen |

---

## 4. Expand-and-Contract Migration Strategy

Because current production data volume is small, all schema evolution follows zero-downtime **expand-and-contract**:

1. **Phase 1 (Now — Expand):**
   - Add `competency_tier` to `user` (default `'independent'`).
   - Add `requirement_level` (default `'operational'`) and `authored_by_user_id` to `check_templates`.
   - Create `duty_feedback`, `inventory_items`, `business_commitments`, and `price_observations`.
   - Zero destructive changes; all existing routes and tests stay green.
2. **Phase 2–3 (Rules & Role-Native UI):**
   - Route `andon.ts` signals through priority scoring + role routing.
   - Refactor `AppShell.svelte` into 3 role-native navigation layouts (`Staff`, `Manager`, `Owner`).
3. **Phase 4 (Generalize & Backfill):**
   - Generalize `cold_units` → `monitored_assets` and `menu_items` → `offerings` via idempotent backfill scripts before deprecating legacy names.
