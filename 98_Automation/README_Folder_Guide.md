# Cafe Finance — Folder Structure & Auto-Organisation Guide

## Folder Layout
- `Spill_The_Beans_Finance_Management.html` — Your main interactive business management workbook (kept at the root for one-click access).
- `00_Inbox_Drop_New_Statements\` — Drop any newly downloaded RBS PDFs, supplier invoices, receipts, HMRC notices, or CSVs here (or directly into `c:\Cafe Finance`).
- `01_Bank_Statements\`
  - `Business_19241641\<Year>\` — Chronological ISO-named RBS Business Current Account statements (`YYYY-MM-DD_to_YYYY-MM-DD__RBS_19241641.pdf`).
  - `Personal_10997085\<Year>\` — Personal Reward Account statements kept cleanly separated from business P&L.
- `02_Invoices_and_Receipts\`
  - `Food_and_Drink_Suppliers\` — Lomond, JB Frozen, Italian Aroma, Fife Creamery, Adamsons, Graham's Dairy, Booker, Sysco, Costco, ABPAC, Alliance, etc.
  - `Utilities_and_Rent\` — Ruby Energy, British Gas, BT Business, Change Waste, Versicolor Lawyer (rent), SW Cleaning.
  - `Equipment_and_Maintenance\` — Sims Automatics, Nisbets, plumbers, glaziers, signage, repairs.
  - `General\` — Other invoices, bills, and receipts.
- `03_Tax_HMRC_and_Payroll\` — HMRC, VAT, PAYE, payslips, NEST pensions, rates.
- `04_Exports_and_Data\` — Reconciled CSV transaction & statement audit exports (automatically refreshed whenever the dashboard rebuilds).
- `98_Automation\` — Auto-organisation scripts, dashboard rebuild engine, one-click `.bat` launchers, and audit log (`organisation_log.txt`).
- `99_Duplicates_Quarantine\` — Safe quarantine for duplicate statement periods and exact duplicate files. **Files are never deleted automatically.**

## How to Run Auto-Organisation
1. **One-Click Run:** Double-click `98_Automation\Organise_Now.bat` anytime after downloading new bank statements. It files all new PDFs, quarantines duplicates, and automatically refreshes `Spill_The_Beans_Finance_Management.html` + CSV exports.
2. **Live Real-Time Watcher:** Double-click `98_Automation\Start_Auto_Watcher.bat` to keep a lightweight live watcher running in the background — any new statement dropped into `c:\Cafe Finance` or `00_Inbox_Drop_New_Statements` is filed and added to the dashboard within 2 seconds.
3. **Dry-Run Preview:** Run `powershell -ExecutionPolicy Bypass -File "c:\Cafe Finance\98_Automation\Organise-CafeFinance.ps1" -WhatIf` to preview changes without moving any files.
