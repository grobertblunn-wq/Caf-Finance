/**
 * ============================================================================
 * SPILL THE BEANS — GOOGLE SHEETS WDB → BUSINESS DASHBOARD FEED (Apps Script)
 * ============================================================================
 * Reads every Weekly Day Book (WDB) Google Sheet inside a Google Drive folder
 * (and any subfolders, e.g. Battlefield / Shawlands / monthly folders) and
 * serves a compact JSON feed to your local Business Dashboard (app.py).
 *
 * SECURITY:
 *   - Your Google Sheets stay 100% PRIVATE to your Google account.
 *   - Deploy as Web App: "Execute as: Me" | "Who has access: Anyone".
 *   - Every request MUST pass your private API_KEY (?key=YOUR_SECRET_KEY).
 *
 * SETUP (3 minutes):
 *   1. Put all weekly WDB Google Sheet copies into one Google Drive folder
 *      (subfolders like "Battlefield" / "Shawlands" are scanned automatically).
 *   2. Copy the Folder ID from that Drive folder's URL:
 *      https://drive.google.com/drive/folders/<COPY_THIS_FOLDER_ID>
 *   3. Paste it into WDB_FOLDER_ID below and set your own random API_KEY.
 *   4. Run `testFeed` once in the editor to grant Drive + Sheets permissions.
 *   5. Click Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *      Copy the Web App URL (ends in /exec) and paste it + your API_KEY into
 *      the Spill The Beans Dashboard -> Tab 2 (Daily Ops & Rota) -> Google WDB Setup.
 * ============================================================================
 */

// ==================== CONFIGURATION (EDIT THESE TWO LINES) ====================
const WDB_FOLDER_ID = 'PASTE_YOUR_GOOGLE_DRIVE_WDB_FOLDER_ID_HERE';
const API_KEY       = 'CHANGE_ME_TO_A_PRIVATE_SECRET_KEY';

// Optional: add individual Spreadsheet IDs outside the folder above (leave [] if not needed)
const EXTRA_SHEET_IDS = [];

// Set true to also scan subfolders inside WDB_FOLDER_ID (e.g. Battlefield/, Shawlands/, 2026/)
const SCAN_SUBFOLDERS = true;
// ==============================================================================

const FEED_VERSION = '2.0';

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!API_KEY || API_KEY === 'CHANGE_ME_TO_A_PRIVATE_SECRET_KEY') {
      return jsonResponse_({ ok: false, error: 'Set your private API_KEY in Google_WDB_Dashboard_Feed.gs and redeploy.' });
    }
    if (params.key !== API_KEY) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: invalid or missing API key.' });
    }
    const payload = buildWdbFeedPayload_();
    return jsonResponse_(payload);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
}

/**
 * Run this once inside the Apps Script Editor to authorise Drive & Sheets access
 * and verify how many WDB sheets are discovered before deploying.
 */
function testFeed() {
  const payload = buildWdbFeedPayload_();
  Logger.log('OK: ' + payload.ok);
  Logger.log('Folder: ' + payload.folderName);
  Logger.log('Weeks parsed: ' + payload.weeks.length);
  Logger.log('Skipped / Templates: ' + payload.skipped.length);
  payload.weeks.forEach(function(w) {
    Logger.log('  - [' + w.store + '] W/E ' + w.we + ' | Gross £' + w.gross + ' | Food GP ' + (w.gpPct !== null ? w.gpPct + '%' : 'n/a') + ' | Rota ' + w.rotAct + 'h | ' + w.file);
  });
  if (payload.skipped.length) {
    Logger.log('Skipped files:');
    payload.skipped.forEach(function(s) { Logger.log('  - ' + s.file + ': ' + s.reason); });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildWdbFeedPayload_() {
  const seenIds = {};
  const fileEntries = [];
  let folderName = 'Extra Sheets Only';

  if (WDB_FOLDER_ID && WDB_FOLDER_ID !== 'PASTE_YOUR_GOOGLE_DRIVE_WDB_FOLDER_ID_HERE') {
    const rootFolder = DriveApp.getFolderById(WDB_FOLDER_ID.trim());
    folderName = rootFolder.getName();
    collectSpreadsheets_(rootFolder, '', fileEntries, seenIds, 0);
  }

  (EXTRA_SHEET_IDS || []).forEach(function(sid) {
    const id = String(sid || '').trim();
    if (!id || seenIds[id]) return;
    try {
      const f = DriveApp.getFileById(id);
      seenIds[id] = true;
      fileEntries.push({
        id: id,
        name: f.getName(),
        folder: 'Direct Link',
        url: f.getUrl(),
        lastUpdated: f.getLastUpdated().toISOString()
      });
    } catch (err) {
      // Skip inaccessible IDs gracefully
    }
  });

  const weeks = [];
  const skipped = [];

  fileEntries.forEach(function(entry) {
    try {
      const parsed = parseWdbSpreadsheet_(entry);
      if (parsed.skip) {
        skipped.push({ file: entry.name, folder: entry.folder, reason: parsed.reason });
      } else {
        weeks.push(parsed.week);
      }
    } catch (err) {
      skipped.push({
        file: entry.name,
        folder: entry.folder,
        reason: 'Parse error: ' + String(err && err.message ? err.message : err)
      });
    }
  });

  // Sort chronologically by week ending, then store
  weeks.sort(function(a, b) {
    if (a.we !== b.we) return a.we < b.we ? -1 : 1;
    return a.store < b.store ? -1 : (a.store > b.store ? 1 : 0);
  });

  return {
    ok: true,
    version: FEED_VERSION,
    syncedAt: new Date().toISOString(),
    folderName: folderName,
    folderId: WDB_FOLDER_ID,
    weeksCount: weeks.length,
    skippedCount: skipped.length,
    weeks: weeks,
    skipped: skipped
  };
}

function collectSpreadsheets_(folder, relPath, outList, seenIds, depth) {
  if (depth > 4) return;
  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    const id = f.getId();
    if (seenIds[id]) continue;
    seenIds[id] = true;
    outList.push({
      id: id,
      name: f.getName(),
      folder: relPath || folder.getName(),
      url: f.getUrl(),
      lastUpdated: f.getLastUpdated().toISOString()
    });
  }
  if (!SCAN_SUBFOLDERS) return;
  const subs = folder.getFolders();
  while (subs.hasNext()) {
    const sf = subs.next();
    if (sf.isTrashed()) continue;
    const nextPath = relPath ? (relPath + '/' + sf.getName()) : sf.getName();
    collectSpreadsheets_(sf, nextPath, outList, seenIds, depth + 1);
  }
}

// ==================== SPREADSHEET PARSER ====================

function parseWdbSpreadsheet_(entry) {
  const ss = SpreadsheetApp.openById(entry.id);
  const wbdSh = findSheet_(ss, ['WBD', 'WDB']);
  if (!wbdSh) {
    return { skip: true, reason: 'Not a WDB workbook (no WBD tab found)' };
  }

  const sumSh = findSheet_(ss, ['Weekly Summary', 'Summary']);
  const hrSh  = findSheet_(ss, ['Hourly Figures', 'Hourly']);
  const rotSh = findSheet_(ss, ['Rota']);
  const expSh = findSheet_(ss, ['Expenses', 'Petty Cash']);
  const grSh  = findSheet_(ss, ['Goods Received', 'Goods In']);
  const wstSh = findSheet_(ss, ['Wastage']);
  const refSh = findSheet_(ss, ['Refund Breakdown', 'Refunds']);

  const sumVals = sumSh ? sumSh.getDataRange().getValues() : [];
  const wbdVals = wbdSh.getDataRange().getValues();
  const hrVals  = hrSh  ? hrSh.getDataRange().getValues()  : [];
  const rotVals = rotSh ? rotSh.getDataRange().getValues() : [];
  const expVals = expSh ? expSh.getDataRange().getValues() : [];
  const grVals  = grSh  ? grSh.getDataRange().getValues()  : [];
  const wstVals = wstSh ? wstSh.getDataRange().getValues() : [];
  const refVals = refSh ? refSh.getDataRange().getValues() : [];

  // 1. Store, Week Ending & Completed By
  const rawStore = cellStr_(sumVals, 5, 2) || cellStr_(wbdVals, 2, 2) || inferStoreFromText_(entry.name + ' ' + entry.folder);
  const store = normalizeStore_(rawStore);
  const completedBy = cellStr_(sumVals, 5, 11) || cellStr_(sumVals, 5, 10) || cellStr_(wbdVals, 2, 9) || '';

  const rawWe = cellRaw_(sumVals, 5, 5) || cellRaw_(wbdVals, 2, 6);
  const we = parseDateIso_(rawWe) || inferWeekEndingFromName_(entry.name);
  if (!we) {
    return { skip: true, reason: 'Could not determine Week Ending date' };
  }
  const ws = shiftIsoDate_(we, -6);

  // 2. WBD Daily Takings & Cash Reconciliation (Cols C..I = 3..9, Total = J = 10)
  const rGross = findRowByLabel_(wbdVals, 1, /^TOTAL GROSS SALES$/i, 9);
  const rNet   = findRowByLabel_(wbdVals, 1, /^TOTAL NET SALES/i, 11);
  const rVat   = findRowByLabel_(wbdVals, 1, /^VAT\s*\(/i, 12);
  const rCard  = findRowByLabel_(wbdVals, 1, /^Credit\s*\/\s*Debit Cards/i, 44);
  const rDisc  = findRowByLabel_(wbdVals, 1, /^Discounts\s*\(Till Info\)/i, 45);
  const rExp   = findRowByLabel_(wbdVals, 1, /^Petty Cash Expenses/i, 46);
  const rVch   = findRowByLabel_(wbdVals, 1, /^Vouchers Redeemed/i, 47);
  const rCash  = findRowByLabel_(wbdVals, 1, /^CASH TO BANK/i, 49);
  const rAct   = findRowByLabel_(wbdVals, 1, /^ACTUAL CASH BANKED/i, 50);
  const rVar   = findRowByLabel_(wbdVals, 1, /^CASH VARIANCE/i, 51);
  const rFoodS = findRowByLabel_(wbdVals, 1, /^FOOD SALES$/i, 67);
  const rDrnkS = findRowByLabel_(wbdVals, 1, /^DRINK SALES$/i, 68);

  const dSales = readWeek7_(wbdVals, rGross, 3);
  const dNet   = readWeek7_(wbdVals, rNet,   3);
  const dCard  = readWeek7_(wbdVals, rCard,  3);
  const dExp   = readWeek7_(wbdVals, rExp,   3);
  const dCash  = readWeek7_(wbdVals, rCash,  3);

  const grossSales = round2_(cellNum_(wbdVals, rGross, 10) || sumArr_(dSales));
  const netSales   = round2_(cellNum_(wbdVals, rNet,   10) || sumArr_(dNet));
  const vatSales   = round2_(cellNum_(wbdVals, rVat,   10));
  const cardSales  = round2_(cellNum_(wbdVals, rCard,  10) || sumArr_(dCard));
  const discounts  = round2_(cellNum_(wbdVals, rDisc,  10));
  const vouchers   = round2_(cellNum_(wbdVals, rVch,   10));
  const wbdExpTot  = round2_(cellNum_(wbdVals, rExp,   10) || sumArr_(dExp));
  const cashToBank = round2_(cellNum_(wbdVals, rCash,  10) || sumArr_(dCash));
  const actCashBnk = round2_(cellNum_(wbdVals, rAct,   10));
  const cashVar    = round2_(cellNum_(wbdVals, rVar,   10));
  const underBank  = cashVar < -0.005 ? round2_(Math.abs(cashVar)) : 0;
  const overBank   = cashVar > 0.005  ? round2_(cashVar) : 0;
  const foodSales  = round2_(cellNum_(wbdVals, rFoodS, 10));
  const drinkSales = round2_(cellNum_(wbdVals, rDrnkS, 10));
  const hasSales   = grossSales > 10;

  // 3. Hourly Figures (13 core slots: Before 08:00 .. 19:00-20:00, Cols B..H = 2..8)
  const rHrTot = findRowByLabel_(hrVals, 1, /^TOTAL HOURLY SALES$/i, 23);
  const rFcRow = findRowByLabel_(hrVals, 1, /^FORECAST SALES/i, 25);
  const hrTotal = round2_(cellNum_(hrVals, rHrTot, 9));
  let hrStatus = 'EMPTY';
  let hrGrid = null;
  if (hrVals.length && hrTotal > 0) {
    hrStatus = 'VALID';
    const rStart = findRowByLabel_(hrVals, 1, /^Before 08:00$/i, 6);
    hrGrid = [];
    for (let h = 0; h < 13; h++) {
      const rowArr = [];
      for (let d = 0; d < 7; d++) {
        rowArr.push(round2_(Math.max(0, cellNum_(hrVals, rStart + h, 2 + d))));
      }
      hrGrid.push(rowArr);
    }
  }
  const dFcSales = hrVals.length ? readWeek7_(hrVals, rFcRow, 2) : [0,0,0,0,0,0,0];
  const fcSales  = round2_(cellNum_(hrVals, rFcRow, 9) || sumArr_(dFcSales));

  // 4. Expenses (Itemised Petty Cash)
  const pcItems = [];
  let pcTotal = 0;
  if (expVals.length) {
    const dayMap = { monday:0, tuesday:1, wednesday:2, thursday:3, friday:4, saturday:5, sunday:6 };
    let curDay = 'Monday';
    let curDayIdx = 0;
    for (let r = 5; r <= expVals.length; r++) {
      const colA = cellStr_(expVals, r, 1);
      const colD = cellStr_(expVals, r, 4);
      const colE = cellStr_(expVals, r, 5);
      if (/PETTY CASH TOTAL|WEEKLY PETTY CASH|Subtotal|Completeness Check/i.test(colA + ' ' + colD)) continue;
      if (colA && dayMap.hasOwnProperty(colA.toLowerCase())) {
        curDay = colA.charAt(0).toUpperCase() + colA.slice(1).toLowerCase();
        curDayIdx = dayMap[colA.toLowerCase()];
      }
      const cost = round2_(cellNum_(expVals, r, 6));
      if (cost > 0) {
        const descClean = colD || 'Petty Cash Item';
        const itemDt = shiftIsoDate_(ws, curDayIdx);
        pcTotal += cost;
        pcItems.push({
          we: we,
          store: store,
          dt: itemDt,
          day: curDay.substring(0, 3),
          receipt: cellStr_(expVals, r, 3),
          desc: descClean,
          foodStock: /^y/i.test(colE) ? 'Yes' : (/^n/i.test(colE) ? 'No' : ''),
          cat: classifyPettyCash_(descClean, colE),
          cost: cost
        });
      }
    }
  }
  pcTotal = round2_(pcTotal || wbdExpTot);

  // 5. Goods Received (Supplier Deliveries, Stock Usage & True Food GP%)
  const grSuppliers = [];
  let foodPurch = 0;
  let foodUsage = 0;
  let nonFoodPurch = 0;
  if (grVals.length) {
    let section = '';
    for (let r = 6; r <= grVals.length; r++) {
      const lbl = cellStr_(grVals, r, 1);
      if (!lbl) continue;
      if (/^FOOD\s*&\s*DRINK SUPPLIERS/i.test(lbl)) { section = 'food'; continue; }
      if (/^FOOD\s*&\s*DRINK TOTAL/i.test(lbl)) {
        const totPur = round2_(cellNum_(grVals, r, 11));
        const totUse = round2_(cellNum_(grVals, r, 14));
        if (totPur > 0) foodPurch = totPur;
        if (totUse > 0) foodUsage = totUse;
        section = '';
        continue;
      }
      if (/^NON-FOOD SUPPLIERS/i.test(lbl)) { section = 'nonfood'; continue; }
      if (/^NON-FOOD TOTAL/i.test(lbl)) {
        const nfTot = round2_(cellNum_(grVals, r, 11));
        if (nfTot > 0) nonFoodPurch = nfTot;
        section = '';
        continue;
      }
      if (/^ALL GOODS RECEIVED|^WEEKLY SALES/i.test(lbl)) break;
      if (!section) continue;

      const wkPur = round2_(cellNum_(grVals, r, 11));
      const wkUse = round2_(cellNum_(grVals, r, 14));
      if (wkPur > 0) {
        const isFood = (section === 'food');
        if (isFood) foodPurch += 0; // total row sets authoritative total; fallback accumulated below
        grSuppliers.push({
          sup: lbl.replace(/\s*\u2014\s*Auto\)/i, ')'),
          amt: wkPur,
          usage: wkUse > 0 ? wkUse : wkPur,
          food: isFood
        });
      }
    }
    if (foodPurch === 0) {
      foodPurch = round2_(grSuppliers.filter(function(s) { return s.food; }).reduce(function(a, b) { return a + b.amt; }, 0));
    }
    if (nonFoodPurch === 0) {
      nonFoodPurch = round2_(grSuppliers.filter(function(s) { return !s.food; }).reduce(function(a, b) { return a + b.amt; }, 0));
    }
    if (foodUsage === 0) foodUsage = foodPurch;
  }
  const goodsTotal = round2_(foodPurch + nonFoodPurch);
  const gpBaseCost = foodUsage > 0 ? foodUsage : foodPurch;
  const foodGpPct  = (hasSales && netSales > 100 && gpBaseCost > 0)
    ? round1_(((netSales - gpBaseCost) / netSales) * 100)
    : null;

  // 6. Rota (Dynamic 3-row staff blocks: Name+Shifts / Forecast Hrs / Actual Hrs)
  const rotaStaff = [];
  let rotFcDay  = [0,0,0,0,0,0,0];
  let rotActDay = [0,0,0,0,0,0,0];
  let rotOpDay  = [0,0,0,0,0,0,0];
  let rotFcTot  = 0;
  let rotActTot = 0;
  let rotOpTot  = 0;
  let rotCleanTot = 0;
  let rotTrainTot = 0;

  if (rotVals.length) {
    const rTotFc = findRowByLabel_(rotVals, 1, /^TOTAL FORECASTED HOURS/i, 39);
    const rTotAc = findRowByLabel_(rotVals, 1, /^TOTAL ACTUAL HOURS/i, 40);
    const rClean = findRowByLabel_(rotVals, 1, /^CLEANING HOURS/i, 41);
    const rTrain = findRowByLabel_(rotVals, 1, /^TRAINING HOURS/i, 42);
    const rTotOp = findRowByLabel_(rotVals, 1, /^OPERATIONAL HOURS/i, 43);

    rotFcDay    = readWeek7_(rotVals, rTotFc, 4);
    rotActDay   = readWeek7_(rotVals, rTotAc, 4);
    rotOpDay    = readWeek7_(rotVals, rTotOp, 4);
    rotFcTot    = round2_(cellNum_(rotVals, rTotFc, 11) || sumArr_(rotFcDay));
    rotActTot   = round2_(cellNum_(rotVals, rTotAc, 11) || sumArr_(rotActDay));
    rotCleanTot = round2_(cellNum_(rotVals, rClean, 11));
    rotTrainTot = round2_(cellNum_(rotVals, rTrain, 11));
    rotOpTot    = round2_(cellNum_(rotVals, rTotOp, 11) || sumArr_(rotOpDay));

    const scanEnd = Math.min(rTotFc - 1, rotVals.length);
    for (let r = 6; r <= scanEnd; r++) {
      const name  = cellStr_(rotVals, r, 2);
      const nextB = cellStr_(rotVals, r + 1, 2);
      if (name && !/^(Forecast Hrs|Actual Hrs|Date|Staff Member)$/i.test(name) && /^Forecast Hrs$/i.test(nextB)) {
        const role = cellStr_(rotVals, r, 3);
        const shifts = [];
        let hasShift = false;
        for (let d = 0; d < 7; d++) {
          const sv = cellStr_(rotVals, r, 4 + d);
          if (sv && !/^[xX\-]+$/.test(sv)) hasShift = true;
          shifts.push(sv);
        }
        const fcH  = round2_(cellNum_(rotVals, r + 1, 11));
        const actH = round2_(cellNum_(rotVals, r + 2, 11));
        if (hasShift || fcH > 0 || actH > 0) {
          rotaStaff.push({ n: name, r: role, sh: shifts, fc: fcH, ac: actH });
        }
        r += 2;
      }
    }
    if (rotFcTot === 0 && rotaStaff.length) {
      rotFcTot = round2_(rotaStaff.reduce(function(a, b) { return a + b.fc; }, 0));
    }
    if (rotActTot === 0 && rotaStaff.length) {
      rotActTot = round2_(rotaStaff.reduce(function(a, b) { return a + b.ac; }, 0));
    }
  }

  // 7. Wastage Log
  const wasteItems = [];
  let wasteQty = 0;
  let wasteSalesVal = 0;
  let wasteOpsCost = 0;
  if (wstVals.length) {
    const dayMap = { monday:0, tuesday:1, wednesday:2, thursday:3, friday:4, saturday:5, sunday:6 };
    let curDay = 'Monday';
    let curDayIdx = 0;
    for (let r = 5; r <= wstVals.length; r++) {
      const colA = cellStr_(wstVals, r, 1);
      const colC = cellStr_(wstVals, r, 3);
      const colE = cellStr_(wstVals, r, 5);
      if (/Wastage Total|WEEKLY WASTAGE/i.test(colA + ' ' + colE)) continue;
      if (colA && dayMap.hasOwnProperty(colA.toLowerCase())) {
        curDay = colA.charAt(0).toUpperCase() + colA.slice(1).toLowerCase();
        curDayIdx = dayMap[colA.toLowerCase()];
      }
      const qty  = round2_(cellNum_(wstVals, r, 6));
      const sVal = round2_(cellNum_(wstVals, r, 7));
      const oCst = round2_(cellNum_(wstVals, r, 8));
      if (colC || qty > 0 || sVal > 0 || oCst > 0) {
        wasteQty      += qty;
        wasteSalesVal += sVal;
        wasteOpsCost  += oCst;
        wasteItems.push({
          we: we,
          store: store,
          dt: shiftIsoDate_(ws, curDayIdx),
          day: curDay.substring(0, 3),
          prod: colC || 'Wastage Item',
          cat: cellStr_(wstVals, r, 4) || 'Other',
          reason: colE || '',
          qty: qty,
          sVal: sVal,
          oCst: oCst
        });
      }
    }
  }
  wasteQty      = round2_(wasteQty);
  wasteSalesVal = round2_(wasteSalesVal);
  wasteOpsCost  = round2_(wasteOpsCost);

  // 8. Refund Breakdown
  const refundItems = [];
  let refundCount = 0;
  let refundVal = 0;
  if (refVals.length) {
    const dayMap = { monday:0, tuesday:1, wednesday:2, thursday:3, friday:4, saturday:5, sunday:6 };
    let curDay = 'Monday';
    let curDayIdx = 0;
    for (let r = 5; r <= refVals.length; r++) {
      const colA = cellStr_(refVals, r, 1);
      const colD = cellStr_(refVals, r, 4);
      const colE = cellStr_(refVals, r, 5);
      if (/Refund Total|WEEKLY REFUND/i.test(colA + ' ' + colE)) continue;
      if (colA && dayMap.hasOwnProperty(colA.toLowerCase())) {
        curDay = colA.charAt(0).toUpperCase() + colA.slice(1).toLowerCase();
        curDayIdx = dayMap[colA.toLowerCase()];
      }
      const val = round2_(cellNum_(refVals, r, 7));
      if (val > 0 || colD) {
        refundCount += 1;
        refundVal   += val;
        refundItems.push({
          we: we,
          store: store,
          dt: shiftIsoDate_(ws, curDayIdx),
          day: curDay.substring(0, 3),
          ref: cellStr_(refVals, r, 3),
          prod: colD || 'Refund',
          reason: colE || '',
          auth: cellStr_(refVals, r, 6),
          val: val
        });
      }
    }
  }
  refundVal = round2_(refundVal);

  // Skip completely blank / unfilled templates (no sales, no purchases, no petty cash, no rota, no wastage, no refunds, no forecast)
  const hasAnyData = hasSales || goodsTotal > 0 || pcTotal > 0 || rotFcTot > 0 || rotActTot > 0 ||
                     rotaStaff.length > 0 || wasteOpsCost > 0 || wasteSalesVal > 0 || refundVal > 0 || fcSales > 0;
  if (!hasAnyData) {
    return { skip: true, reason: 'Blank / unfilled template (no figures entered yet)' };
  }

  return {
    skip: false,
    week: {
      id: store + '|' + we,
      store: store,
      src: 'gsheet',
      sheetId: entry.id,
      sheetUrl: entry.url,
      lastUpdated: entry.lastUpdated,
      completedBy: completedBy,
      we: we,
      ws: ws,
      m: we.substring(0, 7),
      file: entry.name,
      folder: entry.folder,
      hasSales: hasSales,
      gross: grossSales,
      net: netSales,
      vat: vatSales,
      card: cardSales,
      discounts: discounts,
      vouchers: vouchers,
      pc: pcTotal,
      cash: cashToBank,
      actCash: actCashBnk,
      cashVar: cashVar,
      underBank: underBank,
      overBank: overBank,
      foodSales: foodSales,
      drinkSales: drinkSales,
      fcSales: fcSales,
      dFc: dFcSales,
      dSales: dSales,
      dNet: dNet,
      dCard: dCard,
      dExp: dExp,
      dCash: dCash,
      hrStatus: hrStatus,
      hrTotal: hrTotal,
      hrGrid: hrGrid,
      foodPurch: foodPurch,
      foodUsage: foodUsage,
      nonFoodPurch: nonFoodPurch,
      goodsTotal: goodsTotal,
      gpPct: foodGpPct,
      grSups: grSuppliers,
      pcItems: pcItems,
      rotFc: rotFcTot,
      rotAct: rotActTot,
      rotOp: rotOpTot,
      rotClean: rotCleanTot,
      rotTrain: rotTrainTot,
      rotFcDay: rotFcDay,
      rotActDay: rotActDay,
      rotOpDay: rotOpDay,
      rotStaff: rotaStaff,
      wasteQty: wasteQty,
      wasteSales: wasteSalesVal,
      wasteCost: wasteOpsCost,
      wasteItems: wasteItems,
      refundCnt: refundCount,
      refundVal: refundVal,
      refundItems: refundItems
    }
  };
}

// ==================== HELPERS ====================

function findSheet_(ss, candidates) {
  const sheets = ss.getSheets();
  for (let i = 0; i < candidates.length; i++) {
    const target = candidates[i].toLowerCase();
    for (let j = 0; j < sheets.length; j++) {
      if (sheets[j].getName().trim().toLowerCase() === target) return sheets[j];
    }
  }
  return null;
}

function cellRaw_(grid, r1, c1) {
  if (!grid || r1 < 1 || r1 > grid.length) return '';
  const row = grid[r1 - 1];
  if (!row || c1 < 1 || c1 > row.length) return '';
  return row[c1 - 1];
}

function cellStr_(grid, r1, c1) {
  const v = cellRaw_(grid, r1, c1);
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v).trim();
}

function cellNum_(grid, r1, c1) {
  const v = cellRaw_(grid, r1, c1);
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (!v) return 0;
  const cleaned = String(v).replace(/[£,\s%]/g, '');
  const n = parseFloat(cleaned);
  return isFinite(n) ? n : 0;
}

function findRowByLabel_(grid, col1, regex, fallbackRow) {
  for (let r = 1; r <= grid.length; r++) {
    const s = cellStr_(grid, r, col1);
    if (s && regex.test(s)) return r;
  }
  return fallbackRow;
}

function readWeek7_(grid, row1, startCol1) {
  const arr = [];
  for (let i = 0; i < 7; i++) {
    arr.push(round2_(cellNum_(grid, row1, startCol1 + i)));
  }
  return arr;
}

function sumArr_(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += (arr[i] || 0);
  return s;
}

function round2_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function round1_(n) { return Math.round((Number(n) || 0) * 10) / 10; }

function normalizeStore_(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.indexOf('shawland') >= 0) return 'Shawlands';
  if (s.indexOf('battlefield') >= 0 || s.indexOf('bfield') >= 0) return 'Battlefield';
  return raw ? String(raw).trim() : 'Battlefield';
}

function inferStoreFromText_(txt) {
  const s = String(txt || '').toLowerCase();
  if (s.indexOf('shawland') >= 0) return 'Shawlands';
  return 'Battlefield';
}

function parseDateIso_(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  return '';
}

function inferWeekEndingFromName_(name) {
  const months = {
    jan:1, january:1, feb:2, february:2, mar:3, march:3, apr:4, april:4,
    may:5, jun:6, june:6, jul:7, july:7, aug:8, august:8,
    sep:9, sept:9, september:9, oct:10, october:10, nov:11, november:11, dec:12, december:12
  };
  let m = String(name || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = String(name || '').match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/);
  if (m && months[m[2].toLowerCase()]) {
    return m[3] + '-' + ('0' + months[m[2].toLowerCase()]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }
  return '';
}

function shiftIsoDate_(iso, deltaDays) {
  const parts = iso.split('-');
  const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + deltaDays));
  const y = dt.getUTCFullYear();
  const m = ('0' + (dt.getUTCMonth() + 1)).slice(-2);
  const d = ('0' + dt.getUTCDate()).slice(-2);
  return y + '-' + m + '-' + d;
}

function classifyPettyCash_(desc, foodStockFlag) {
  const d = String(desc || '').toLowerCase();
  if (/co-?op/.test(d)) return 'Co-op Top-Ups';
  if (/sains/.test(d)) return "Sainsbury's";
  if (/aldi|lidl|tesco|asda|morrisons|spar|londis|m&s|waitrose|erbil|iceland|b&m/.test(d)) return 'Other Supermarkets';
  if (/gas|repair|bulb|fuse|plumb|lock|key|paint|tool|screw|battery|batteries|window|clean|sponge|fairy|bleach|cloth|bin|bag|cup|lid|napkin|paper|roll|tissue|foil/.test(d)) return 'Supplies, Cleaning & Maint';
  if (/^y/i.test(String(foodStockFlag || '')) || /bread|loaf|milk|egg|apple|banana|fruit|veg|berry|berries|cheese|butter|cream|bacon|ham|cake|scone|coffee|tea|sugar|ice|juice|water|gluten|oat|soya|almond|salad|tomato|avocado|onion|potato|lemon|lime|herb/.test(d)) return 'Fresh Food & Groceries';
  return 'General Petty Cash';
}
