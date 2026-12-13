# Trading & Cash-Up Redesign — Rationale & Risk-Mitigation Record

## Context
The café owner inherited an Excel Weekly Day Book (`WDB`) workbook and does not claim deep accounting expertise. Because any change to financial workflows feels risky when the underlying spreadsheet isn't fully understood, the redesign must **reduce daily cognitive load and errors without altering or discarding any underlying financial calculation, storage, or audit guarantee**.

---

## Why This Two-Step Approach Is Safe & High-Value

### 1. Zero Data Loss & Zero Formula Changes
- Every existing database table, UK 20% VAT calculation (`Sales VAT ÷ 6`), Cash Variance (`Actual Cash Banked − Expected Cash`), Food & Drink GP%, 21-category Z-read breakdown, 17 hourly slots, petty cash tagging, wastage, refunds, and supplier goods ledger remains **100% intact**.
- Managers and accountants can still open **Full Weekly Sheet** at any time to view or edit the full 7-day spreadsheet layout or export CSV/JSON for external accountants.

### 2. Separates "Close Day" Entry from "Week Review"
Previously, closing a single evening meant navigating 7 spreadsheet tabs containing 350+ weekly cells (`21 categories × 7`, `17 hourly slots × 7`, `15 suppliers × 7`) and mixing daily till counts with weekly margin analysis.
- **`Close Day`** focuses a shift manager on **one day at a time** (defaulting to today / latest active day):
  1. **Till Z-Read & Cash Count** — 6 clear inputs with instant live Cash Variance feedback.
  2. **Daily Petty Cash, Deliveries, Wastage & Refunds** — targeted entry for that single day, enforcing `Food Stock: Yes / No` at entry so *"untagged petty cash receipts"* cannot accumulate silently.
- **`Week Review`** surfaces the week's exceptions (`AndonPageStrip`), headline KPIs, daily charts, and Mon–Sun summary rollup without exposing manual entry clutter.

### 3. POS / Till Sync Ready (Stops Manual Breakdown Entry)
- Until the café's till/POS (e.g. Square, SumUp, Zettle, Epos Now) is connected via CSV import or API, staff should not have to hand-type 266 category/hourly breakdown cells off paper Z-reads.
- Moving **Hourly Breakdown** into **Full Weekly Sheet (Advanced)** keeps the database pipeline ready for future POS automation while removing daily visual noise.

### 4. Strict 1:1 Sidebar Notification Honesty
- Previously, **Trading & Cash-Up** (`/wdb`) rendered the **Rota Hours & Sales/Man-Hr** (`URGENT` red) alert inside its summary tab even though that signal belongs to **Rota & Shifts** (`/rota`) — causing `/wdb` to display **2** alerts (including a red `URGENT`) while the sidebar showed an amber **`1`** on Trading & Cash-Up and a red **`1`** on Rota & Shifts.
- Enforcing strict 1:1 section ownership:
  - `/wdb` shows only `wdb`-owned alerts (matching its sidebar badge count & severity 1:1).
  - `/rota` owns `Rota Hours & Sales/Man-Hr` (keeping a non-alert KPI link to Rota on Trading & Cash-Up for context).
  - `/finance/wdb` focuses exclusively on **multi-week & cross-branch trends** (removing the duplicate single-period alert banner).
