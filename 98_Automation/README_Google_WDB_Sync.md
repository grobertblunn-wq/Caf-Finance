# Google Sheets WDB → Business Dashboard Sync Guide

This connects your Google Drive folder of weekly **Weekly Day Book (WDB)** Google Sheets (both **Battlefield** and **Shawlands**) directly to your Spill The Beans Business Dashboard (`app.py`).

Your Google Sheets remain **100% private** — nothing is made public, and no Google Cloud Console / OAuth JSON setup is required.

---

## One-Time Setup (3 Minutes)

### Step 1 — Organise Your WDB Google Drive Folder
1. Create (or pick) a Google Drive folder for your weekly WDB copies, e.g. `Spill The Beans — Weekly Day Books`.
2. You can place weekly copies directly inside it, or organise them into subfolders like `Battlefield/` and `Shawlands/` — the script scans subfolders automatically.
3. Open that folder in Google Drive and copy the **Folder ID** from the browser address bar:
   ```text
   https://drive.google.com/drive/folders/THIS_PART_IS_YOUR_FOLDER_ID
   ```

### Step 2 — Add the Apps Script Feed
1. Open your **WDB Template Google Sheet** (or go to [script.google.com](https://script.google.com) → **New project**).
2. If opening from the Sheet, click **Extensions → Apps Script**.
3. Delete any placeholder code in `Code.gs` and paste the entire contents of:
   `98_Automation/Google_WDB_Dashboard_Feed.gs`
   *(Tip: You can copy it with one click inside the Dashboard → **Tab 2: Daily Ops & Rota** → **⚙ Google WDB Setup**.)*
4. At the top of the script, fill in two lines:
   - `WDB_FOLDER_ID` → paste your Drive Folder ID from Step 1
   - `API_KEY` → invent any private secret password (e.g. `stb-wdb-2026-x9k4p2`)
5. Click **Save** (`Ctrl+S`).

### Step 3 — Authorise & Test
1. In the toolbar at the top of Apps Script, select `testFeed` in the function dropdown and click **Run**.
2. Google will ask you to review permissions → click **Review Permissions** → choose your Google account → **Advanced → Go to ... (unsafe)** → **Allow**. *(This is your own private script running under your own account.)*
3. Check the Execution Log to confirm your folder name and discovered WDB sheets appear.

### Step 4 — Deploy as a Web App
1. Click **Deploy → New deployment**.
2. Click the gear icon next to *Select type* → choose **Web app**.
3. Set:
   - **Description**: `Spill The Beans WDB Dashboard Feed`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` *(access is gated by your private `API_KEY`)*
4. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

### Step 5 — Connect in Your Business Dashboard
1. Launch `app.py` and open **Tab 2: Daily Ops & Rota (WDB)**.
2. Click **⚙ Google WDB Setup**.
3. Paste the **Web app URL** and your **API Key**, leave **Auto-sync on app launch** ticked, and click **Save & Sync Now**.

---

## Weekly Routine
1. Start of each week: open your WDB Template in Google Sheets → **File → Make a copy** into your WDB Drive folder (e.g. `WDB - Battlefield - WE 20 Dec 2026` or `WDB - Shawlands - WE 20 Dec 2026`).
2. Fill in `Weekly Summary` (`Store / Branch`, `Week Ending`) and your daily figures as usual.
3. Open your Business Dashboard — it **auto-syncs on launch**, or click **☁ Sync Google WDB** anytime for an instant live refresh!
