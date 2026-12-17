# Spill The Beans — Till Z-Report Auto-Sync Guide (Step-by-Step)

This guide walks you through connecting your **Sam4s Sapphire S660 (Samtouch)** tills directly to the Spill The Beans web app — **without paying for a cloud back-office subscription**.

---

## How Battlefield vs Shawlands Location Is Solved

You do **not** have to rely on staff picking a branch or hope the till guesses its own location.

Instead, the web app issues a **separate, branch-locked API token** for each till:
- **Battlefield's till** gets a Battlefield token → every Z-report it sends is **automatically filed under Battlefield**.
- **Shawlands's till** gets a Shawlands token → every Z-report it sends is **automatically filed under Shawlands**.
- If a receipt header ever contradicts the token's branch (e.g. a Shawlands header sent with a Battlefield token), the server **rejects it (`409 Conflict`)** and flags it in Settings.
- Tokens are stored as **SHA-256 hashes** (never plaintext), rate-limited, logged in the Audit Log, and can be **revoked with 1 click** if a till is replaced.

---

## Phase 1: Run the 15-Second Recon USB on the Till (Read-Only)

> **100% Safe for a Live Till:** This script makes **zero changes** to Windows or Samtouch. It only reads folder names, ports, and printer info, and saves text files back onto your USB stick.

### On your laptop:
1. Plug in a USB stick.
2. Open the folder `98_Automation\till_recon_usb\` in this project.
3. Copy **both** files onto the USB stick:
   - `1_inspect_till.bat`
   - `inspect_till.ps1`
4. Safely eject the USB stick.

### On the till (takes ~15–20 seconds):
1. Plug the USB stick into the Sapphire S660 till.
2. Open the USB stick in Windows File Explorer.
3. **Double-click `1_inspect_till.bat`**.
   - A black window will appear and run 5 quick checks (`[1/5]` to `[5/5]`).
   - Wait until it says **`Done! You can safely eject the USB stick now.`**
4. Press any key to close the window, then eject the USB stick.
5. *(If you are checking both cafés with the same USB stick:)* Back on your laptop, rename the `till_report` folder on the USB to `till_report_battlefield` before running it on the Shawlands till (so the second run doesn't overwrite the first).

### Back on your laptop:
- Copy the `till_report` folder off the USB stick and share it with Antigravity — we'll use it to build your exact 1-click Samtouch Z-report sync installer (**Phase 4**).

---

## Phase 2: Set Up the Web App & Generate Branch Tokens

### 1. Apply the latest database migration
From the project root in PowerShell, run:

```powershell
npm run db:migrate
```

*(This creates the `till_devices` table safely without touching any existing data.)*

### 2. Generate a token for each café
1. Sign in to the Spill The Beans web app as an **Admin**.
2. Go to **Settings → Till Sync** (`/settings?tab=tills`).
3. Under **Register a POS Till**:
   - **Branch Location:** select **Battlefield**
   - **Till Name:** enter `Battlefield Main Till (Sapphire S660)`
   - Click **Generate Till Token**.
4. **Copy the token immediately** (starts with `stb_till_...`) and save it somewhere safe (e.g. your password manager) — it is only shown once.
5. Repeat steps 3–4 for **Shawlands**:
   - **Branch Location:** select **Shawlands**
   - **Till Name:** enter `Shawlands Main Till (Sapphire S660)`
   - Click **Generate Till Token** and copy it.

---

## Phase 3: Test the Secure Endpoint from Your Laptop

Before installing anything on a till, you can verify your token works in 5 seconds from PowerShell.

### 1. Verify the token & confirm its bound branch (`GET`)
Replace `<APP_URL>` (e.g. `https://your-site.netlify.app` or `http://localhost:5173`) and `<YOUR_TOKEN>`:

```powershell
$headers = @{ Authorization = "Bearer <YOUR_TOKEN>" }
Invoke-RestMethod -Uri "<APP_URL>/api/integrations/till/z-report" -Method GET -Headers $headers
```

Expected response:
```json
{
  "ok": true,
  "tillName": "Battlefield Main Till (Sapphire S660)",
  "branchId": "battlefield",
  "branchName": "Spill The Beans — Battlefield"
}
```

### 2. Send a test Z-report (`POST`)
```powershell
$headers = @{ Authorization = "Bearer <YOUR_TOKEN>" }
$body = @{
  date             = "2026-12-17"
  salesVat         = 520.45
  salesNonVat      = 84.10
  voucherSales     = 20.00
  cardTakings      = 430.25
  discountsTill    = 12.50
  vouchersRedeemed = 10.00
  hostname         = "SAPH-560"
  macAddress       = "50-AF-73-47-C7-FA"
} | ConvertTo-Json

Invoke-RestMethod -Uri "<APP_URL>/api/integrations/till/z-report" -Method POST -Headers $headers -ContentType "application/json" -Body $body
```

- The server automatically maps `2026-12-17` to the right **WDB week-ending Sunday** and **day column (`Thu`)**.
- It **only** updates till figures for that day — it **never** overwrites other days of the week or your manually entered **Actual Cash Banked** / **Forecast Sales**.
- Refresh **Settings → Till Sync** and you'll see the till's **Last Sync** timestamp and summary update automatically.

---

## Phase 4: Installing the Nightly Auto-Sync (After Phase 1 Recon)

Once you've run the Phase 1 Recon USB and brought back `till_report`, we will generate a **Step 2 USB kit**:
- `2_install_sync.bat` — prompts once for the till's token (or reads it from a USB config file), tests the `GET` ping to confirm **Battlefield** or **Shawlands**, and installs a tiny read-only Windows Scheduled Task that runs every night after close.
- `uninstall_sync.bat` — removes the scheduled task and script cleanly in 5 seconds if you ever want to revert.

---

## Troubleshooting

| Symptom | Cause & Fix |
| :--- | :--- |
| `401 Unauthorized` | Token is missing, mistyped, or revoked. Check **Settings → Till Sync** and generate a new token if needed. |
| `409 Conflict` | The `branchHint` in the payload didn't match the token's assigned branch — double-check you didn't put the Battlefield token on the Shawlands till (or vice versa). |
| `429 Too Many Requests` | More than 30 sync requests in 60 seconds from the same till. Wait 1 minute and retry. |
| `1_inspect_till.bat` flashes and closes | Right-click `1_inspect_till.bat` → **Run as administrator**, or make sure `inspect_till.ps1` is in the **exact same folder** on the USB stick. |
