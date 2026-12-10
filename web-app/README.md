# Spill The Beans — Unified Business & Staff PWA (`web-app/`)

A single React + TypeScript + Vite **Progressive Web App (PWA)** combining:
1. **Finance & Operations Dashboard** — P&L cashflow, 26 WDB weeks, 12-month forecast, payroll runs, 64-item menu costing, company debt, and RBS statement audit.
2. **CookSafe Fridge & Freezer Temperature Log** — Phone-first AM/PM temperature checks across 5 food fridges, 2 drinks chillers, and 3 freezers per branch (**Battlefield** & **Shawlands**), automatic HACCP alerts with mandatory Corrective Action logging, weekly Manager verification, and landscape A4 EHO PDF print export.
3. **Health & Safety Manual & Staff Sign-Off** — Searchable 10-section FSS CookSafe & Café Safety handbook (43 chapters, 180 quiz questions), Scotland Critical Temperatures & 14 UK Allergens quick reference, and digital Staff Induction Sign-Off register.

## Quick Commands

```powershell
# Refresh live data from 04_Exports_and_Data/ and 05_Health_and_Safety/
python web-app\scripts\sync_workspace_data.py

# Start dev server (accessible on your phone/tablet over the same Wi-Fi via Network URL)
cd web-app
npm.cmd run dev

# Build production PWA (generates service worker + manifest in dist/)
npm.cmd run build
```

## Staff Login & PIN Access
The app opens to a branded **Profile Picker + 4-Digit PIN** login screen synced with `05_Health_and_Safety/access_profiles.json`:
- **Owner** (`Graeme Blunn`) — Full Finance suite, multi-branch WDB & H&S, plus **Team & Access** management (add/edit staff, assign branches & roles, reset PINs).
- **Manager** (`Callum Mackey`) — Branch WDB Trading, Fridge Checks & Weekly Verification, H&S Manual, and Sign-Off Verification.
- **Staff** (`Front of House / Barista`, default PIN `1234`) — Phone-first Fridge Checks, H&S Manual + Quizzes, and Staff Sign-Off (Finance & WDB hidden).

Use **Lock / Switch User** in the sidebar (desktop) or top bar (mobile) to lock the terminal or switch staff profiles.
