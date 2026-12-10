"""
Syncs live Spill The Beans workspace data (finance CSV exports, H&S manual &
quiz bank from hs_state.json, and staff profiles from access_profiles.json)
into web-app/src/data/workspaceData.json so the React PWA displays real data.
"""

from __future__ import annotations

import csv
from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any


WEB_APP_DIR = Path(__file__).resolve().parent.parent
WORKSPACE_ROOT = WEB_APP_DIR.parent
EXPORTS_DIR = WORKSPACE_ROOT / "04_Exports_and_Data"
HS_DIR = WORKSPACE_ROOT / "05_Health_and_Safety"
DASHBOARD_SOURCE_HTML = WORKSPACE_ROOT / "Spill_The_Beans_Finance_Management.html"
DASHBOARD_PUBLIC_HTML = WEB_APP_DIR / "public" / "business-dashboard.html"
OUTPUT_FILE = WEB_APP_DIR / "src" / "data" / "workspaceData.json"


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    for enc in ("utf-8-sig", "utf-8", "cp1252"):
        try:
            with path.open("r", encoding=enc, newline="") as fh:
                return list(csv.DictReader(fh))
        except UnicodeDecodeError:
            continue
    return []


def to_float(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    s = str(val).strip().replace(",", "").replace("£", "")
    if not s:
        return default
    try:
        return float(s)
    except ValueError:
        return default


def to_int(val: Any, default: int = 0) -> int:
    return int(round(to_float(val, float(default))))


def clean_str(val: Any) -> str:
    return ("" if val is None else str(val)).strip()


def load_wdb_weekly() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_WDB_Weekly.csv")
    out = []
    for r in rows:
        out.append({
            "store": clean_str(r.get("Store")) or "Battlefield",
            "weekStart": clean_str(r.get("WeekStart")),
            "weekEnding": clean_str(r.get("WeekEnding")),
            "month": clean_str(r.get("Month")),
            "grossSales": round(to_float(r.get("GrossSales")), 2),
            "netSales": round(to_float(r.get("NetSales")), 2),
            "vat": round(to_float(r.get("VAT")), 2),
            "cardTakings": round(to_float(r.get("CardTakings")), 2),
            "pettyCash": round(to_float(r.get("PettyCash")), 2),
            "cashToBank": round(to_float(r.get("CashToBank")), 2),
            "cashVariance": round(to_float(r.get("CashVariance")), 2),
            "foodPurchases": round(to_float(r.get("FoodPurchases")), 2),
            "foodUsage": round(to_float(r.get("FoodUsage")), 2),
            "nonFoodPurchases": round(to_float(r.get("NonFoodPurchases")), 2),
            "foodGpPct": round(to_float(r.get("FoodGP_Pct")), 1),
            "wastageSalesVal": round(to_float(r.get("WastageSalesVal")), 2),
            "refundCount": to_int(r.get("RefundCount")),
            "refundValue": round(to_float(r.get("RefundValue")), 2),
            "rotaForecastHrs": round(to_float(r.get("RotaForecastHrs")), 1),
            "rotaActualHrs": round(to_float(r.get("RotaActualHrs")), 1),
        })
    out.sort(key=lambda x: x["weekEnding"])
    return out


def load_forecast() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_12M_Forecast_New_Menu.csv")
    out = []
    for r in rows:
        out.append({
            "month": clean_str(r.get("Month")),
            "openingBalance": round(to_float(r.get("OpeningBalance")), 2),
            "projectedRevenue": round(to_float(r.get("ProjectedRevenue")), 2),
            "cogsAndPackaging": round(to_float(r.get("COGS_And_Packaging")), 2),
            "payroll": round(to_float(r.get("Payroll")), 2),
            "rent": round(to_float(r.get("Rent")), 2),
            "utilitiesAndWaste": round(to_float(r.get("Utilities_And_Waste")), 2),
            "hmrcAndVat": round(to_float(r.get("HMRC_And_IncrementalVAT")), 2),
            "feesAndOpEx": round(to_float(r.get("Fees_And_OtherOpEx")), 2),
            "totalOutflows": round(to_float(r.get("TotalOperatingOutflows")), 2),
            "operatingCashProfit": round(to_float(r.get("OperatingCashProfit")), 2),
            "directorTakeHome": round(to_float(r.get("DirectorTakeHome")), 2),
            "netCashMovement": round(to_float(r.get("NetCashMovement")), 2),
            "closingBalance": round(to_float(r.get("ClosingBalance")), 2),
        })
    return out


def load_menu_costing() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_Menu_Costing.csv")
    out = []
    for r in rows:
        price_inc_vat = round(to_float(r.get("MenuPriceIncVat")), 2)
        est_cost = round(to_float(r.get("EstIngredientCost")), 2)
        net_price = price_inc_vat / 1.2 if price_inc_vat > 0 else 0.0
        gp_pct = ((net_price - est_cost) / net_price * 100.0) if net_price > 0 else 0.0
        out.append({
            "category": clean_str(r.get("Category")),
            "item": clean_str(r.get("Item")),
            "variant": clean_str(r.get("SizeOrVariant")),
            "priceIncVat": price_inc_vat,
            "netPrice": round(net_price, 2),
            "estCost": est_cost,
            "gpPct": round(gp_pct, 1),
            "supplier": clean_str(r.get("PrimarySupplier")),
            "dietary": clean_str(r.get("DietaryNotes")),
        })
    return out


def load_company_debt() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_Company_Debt.csv")
    out = []
    for r in rows:
        out.append({
            "creditor": clean_str(r.get("Creditor")),
            "category": clean_str(r.get("Category")),
            "balance": round(to_float(r.get("Balance")), 2),
            "monthlyPayment": round(to_float(r.get("MonthlyPayment")), 2),
            "apr": round(to_float(r.get("APR")), 2),
            "priority": clean_str(r.get("Priority")),
            "status": clean_str(r.get("Status")),
            "notes": clean_str(r.get("Notes")),
        })
    return out


def load_payroll_runs() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_Payroll_Runs.csv")
    out = []
    for r in rows:
        out.append({
            "taxYear": clean_str(r.get("TaxYear")),
            "period": clean_str(r.get("Period")),
            "status": clean_str(r.get("Status")),
            "payDate": clean_str(r.get("PayDate")),
            "staffCount": to_int(r.get("StaffCount")),
            "workedHours": round(to_float(r.get("WorkedHours")), 1),
            "grossPay": round(to_float(r.get("GrossPay")), 2),
            "netPay": round(to_float(r.get("NetPay")), 2),
            "hmrcLiability": round(to_float(r.get("HMRCLiability")), 2),
            "totalEmployerCost": round(to_float(r.get("TotalEmployerCost")), 2),
            "matchedBankAmount": round(to_float(r.get("MatchedBankAmount")), 2),
        })
    out.sort(key=lambda x: x["payDate"])
    return out


def load_statements_audit() -> list[dict[str, Any]]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_Statements_Audit.csv")
    out = []
    for r in rows:
        out.append({
            "statementDate": clean_str(r.get("statementDate")),
            "periodStart": clean_str(r.get("periodStart")),
            "periodEnd": clean_str(r.get("periodEnd")),
            "prevBalance": round(to_float(r.get("prevBalance")), 2),
            "paidIn": round(to_float(r.get("paidIn")), 2),
            "withdrawn": round(to_float(r.get("withdrawn")), 2),
            "newBalance": round(to_float(r.get("newBalance")), 2),
            "txnCount": to_int(r.get("txnCount")),
        })
    out.sort(key=lambda x: x["periodEnd"])
    return out


def load_transactions_summary() -> dict[str, Any]:
    rows = read_csv_rows(EXPORTS_DIR / "Spill_The_Beans_Transactions_Reconciled.csv")
    monthly: dict[str, dict[str, float]] = defaultdict(
        lambda: {"income": 0.0, "outflows": 0.0, "net": 0.0}
    )
    cat_spend: dict[str, float] = defaultdict(float)
    supplier_spend: dict[str, float] = defaultdict(float)

    for r in rows:
        m = clean_str(r.get("month"))
        paid_in = to_float(r.get("paidIn"))
        withdrawn = to_float(r.get("withdrawn"))
        cat = clean_str(r.get("category")) or "Uncategorised"
        sup = clean_str(r.get("supplier")) or "Other"
        flow = clean_str(r.get("flowType"))

        if m:
            monthly[m]["income"] += paid_in
            monthly[m]["outflows"] += withdrawn
            monthly[m]["net"] += paid_in - withdrawn
        if withdrawn > 0 and flow != "Internal Transfer":
            cat_spend[cat] += withdrawn
            if sup and sup.lower() not in ("other", "unknown", ""):
                supplier_spend[sup] += withdrawn

    monthly_list = [
        {
            "month": m,
            "income": round(v["income"], 2),
            "outflows": round(v["outflows"], 2),
            "net": round(v["net"], 2),
        }
        for m, v in sorted(monthly.items())
    ]

    top_categories = [
        {"category": k, "amount": round(v, 2)}
        for k, v in sorted(cat_spend.items(), key=lambda kv: kv[1], reverse=True)[:10]
    ]

    top_suppliers = [
        {"supplier": k, "amount": round(v, 2)}
        for k, v in sorted(supplier_spend.items(), key=lambda kv: kv[1], reverse=True)[:12]
    ]

    return {
        "totalTransactions": len(rows),
        "monthlyCashflow": monthly_list,
        "topExpenseCategories": top_categories,
        "topSuppliers": top_suppliers,
    }


def load_hs_state() -> dict[str, Any]:
    hs_path = HS_DIR / "hs_state.json"
    if not hs_path.exists():
        return {"quickRef": {}, "manuals": [], "signoffs": []}
    raw = json.loads(hs_path.read_text(encoding="utf-8"))
    qr_bf = dict(raw.get("quickRef") or {})
    qr_sh = {
        k: str(v).replace("Battlefield", "Shawlands").replace("BATTLEFIELD", "SHAWLANDS")
        for k, v in qr_bf.items()
    }
    qr_sh["premises"] = "Spill The Beans Shawlands Ltd, Shawlands, Glasgow"

    # Trim empty imageData fields to keep bundle lean
    manuals = []
    for m in raw.get("manuals") or []:
        chapters = []
        for ch in m.get("chapters") or []:
            chapters.append({
                "id": ch.get("id", ""),
                "title": ch.get("title", ""),
                "summary": ch.get("summary", ""),
                "specs": ch.get("specs") or [],
                "steps": ch.get("steps") or [],
                "callout": ch.get("callout") or None,
            })
        manuals.append({
            "id": m.get("id", ""),
            "code": m.get("code", ""),
            "title": m.get("title", ""),
            "subtitle": m.get("subtitle", ""),
            "category": m.get("category", ""),
            "standard": m.get("standard", ""),
            "version": m.get("version", "v3.0"),
            "effectiveDate": m.get("effectiveDate", ""),
            "nextReviewDate": m.get("nextReviewDate", ""),
            "readMinutes": m.get("readMinutes", 8),
            "passMark": m.get("passMark", 80),
            "mandatoryRoles": m.get("mandatoryRoles") or ["All Staff"],
            "chapters": chapters,
            "quiz": m.get("quiz") or [],
        })

    return {
        "quickRefByBranch": {
            "Battlefield": qr_bf,
            "Shawlands": qr_sh,
        },
        "manuals": manuals,
        "signoffs": raw.get("signoffs") or [],
    }


def load_profiles() -> list[dict[str, Any]]:
    prof_path = HS_DIR / "access_profiles.json"
    profiles = []
    if prof_path.exists():
        raw = json.loads(prof_path.read_text(encoding="utf-8"))
        for p in raw.get("profiles") or []:
            role_raw = clean_str(p.get("role"))
            tier_raw = clean_str(p.get("tier")).lower()
            is_owner = bool(p.get("isOwner")) or role_raw.lower() == "owner" or tier_raw == "owner"
            if is_owner:
                tier = "owner"
            elif tier_raw in ("manager", "supervisor", "keyholder", "server"):
                tier = tier_raw
            elif "manager" in role_raw.lower():
                tier = "manager"
            elif "supervisor" in role_raw.lower():
                tier = "supervisor"
            elif "keyholder" in role_raw.lower() or "key holder" in role_raw.lower():
                tier = "keyholder"
            else:
                tier = "server"
            pin_raw = clean_str(p.get("pin"))
            pin_digits = "".join(ch for ch in pin_raw if ch.isdigit())[:4]
            if len(pin_digits) != 4:
                pin_digits = "0000"
            branch_raw = clean_str(p.get("branch"))
            if branch_raw not in ("Battlefield", "Shawlands", "All"):
                branch_raw = "All" if tier == "owner" else "Battlefield"
            profiles.append({
                "id": clean_str(p.get("id")),
                "name": clean_str(p.get("name")),
                "role": role_raw or "Server",
                "tier": tier,
                "jobTitle": clean_str(p.get("jobTitle")) or role_raw or "Server",
                "branch": branch_raw,
                "pin": pin_digits,
                "email": clean_str(p.get("email")),
                "phone": clean_str(p.get("phone")),
                "active": bool(p.get("active", True)),
                "isOwner": is_owner,
                "createdAt": clean_str(p.get("createdAt")),
                "perms": p.get("perms") if isinstance(p.get("perms"), dict) else {},
            })

    # Ensure at least one Server demo profile exists alongside Owner & Manager
    if not any(p["tier"] in ("supervisor", "keyholder", "server") for p in profiles):
        profiles.append({
            "id": "staff_barista_demo",
            "name": "Front of House / Server",
            "role": "Server / Barista",
            "tier": "server",
            "jobTitle": "Server",
            "branch": "Battlefield",
            "pin": "1234",
            "email": "",
            "phone": "",
            "active": True,
            "isOwner": False,
            "createdAt": "",
        })
    return profiles


EMBED_BRIDGE_SNIPPET = """
<!-- STB Unified PWA Embed Bridge -->
<script>
(function () {
  const params = new URLSearchParams(window.location.search);
  if (params.get('embed') !== '1') return;

  const HIDDEN_IN_BUSINESS_VIEW = new Set(['hs', 'hs-questions', 'access']);

  // Inject clean embed styling so Business Dashboard integrates seamlessly inside the PWA shell
  const style = document.createElement('style');
  style.textContent = `
    body.stb-pwa-embed header {
      position: sticky;
      top: 0;
      z-index: 60;
    }
    body.stb-pwa-embed .header-top {
      padding: 8px 18px 6px !important;
      justify-content: flex-end !important;
      gap: 10px !important;
    }
    body.stb-pwa-embed .header-top .brand {
      display: none !important;
    }
    body.stb-pwa-embed #profilePillBtn,
    body.stb-pwa-embed #previewModeBanner {
      display: none !important;
    }
    body.stb-pwa-embed .tab-btn[data-tab="hs"],
    body.stb-pwa-embed .tab-btn[data-tab="hs-questions"],
    body.stb-pwa-embed .tab-btn[data-tab="access"] {
      display: none !important;
    }
    body.stb-pwa-embed main {
      max-width: 100% !important;
      padding: 16px 20px 44px !important;
    }
  `;
  document.head.appendChild(style);
  document.body.classList.add('stb-pwa-embed');

  function hideNonBusinessDropdownItems() {
    document.querySelectorAll('.tab-menu-item').forEach(function (item) {
      const txt = (item.textContent || '').toLowerCase();
      if (
        txt.includes('12. health') ||
        txt.includes('13. health') ||
        txt.includes('14. staff profiles')
      ) {
        item.style.display = 'none';
      }
    });
  }

  function applyPwaContext(ctx) {
    if (!ctx) return;
    const tier = ctx.tier || 'owner';
    const profileId = ctx.profileId || '';
    const requestedTab = ctx.tab || '';
    const customPerms = ctx.perms && typeof ctx.perms === 'object' ? ctx.perms : null;

    try {
      if (typeof ACCESS_STATE !== 'undefined' && Array.isArray(ACCESS_STATE.profiles)) {
        let matched = null;
        if (tier === 'owner') {
          matched = ACCESS_STATE.profiles.find(function (p) { return p.isOwner; }) || ACCESS_STATE.profiles[0];
        } else {
          matched =
            ACCESS_STATE.profiles.find(function (p) { return p.id === profileId; }) ||
            ACCESS_STATE.profiles.find(function (p) { return !p.isOwner && p.perms && p.perms.wdb; }) ||
            ACCESS_STATE.profiles.find(function (p) { return !p.isOwner; });
        }
        if (matched) {
          if (customPerms && tier !== 'owner') {
            matched.perms = Object.assign({}, matched.perms || {}, customPerms);
          }
          ACCESS_STATE.activeProfileId = matched.id;
          ACCESS_STATE.isPreviewMode = false;
        }
        if (typeof applyAccessControl === 'function') {
          applyAccessControl();
        }
      }
    } catch (e) {}

    // Enforce granular per-tab permissions from PWA + keep non-business tabs hidden
    const TAB_PERM_MAP = {
      pnl: 'pnl',
      wdb: 'wdb',
      menu: 'menu',
      forecast: 'forecast',
      hypothetical: 'forecast',
      debt: 'debt',
      drivers: 'drivers',
      payroll: 'payroll',
      suppliers: 'suppliers',
      ledger: 'ledger',
      bookkeeping: 'bookkeeping',
      audit: 'audit',
    };

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      const tab = btn.dataset.tab;
      if (HIDDEN_IN_BUSINESS_VIEW.has(tab)) {
        btn.classList.add('perm-hidden');
        return;
      }
      if (tier === 'owner') {
        btn.classList.remove('perm-hidden');
        return;
      }
      if (customPerms && TAB_PERM_MAP[tab]) {
        if (customPerms[TAB_PERM_MAP[tab]]) {
          btn.classList.remove('perm-hidden');
        } else {
          btn.classList.add('perm-hidden');
        }
      }
    });
    if (typeof buildTabMenu === 'function') {
      try { buildTabMenu(); } catch (e) {}
    }
    hideNonBusinessDropdownItems();

    // Activate requested tab (or first allowed business tab)
    try {
      let target = requestedTab;
      if (target && HIDDEN_IN_BUSINESS_VIEW.has(target)) target = '';
      if (target) {
        const targetBtn = document.querySelector('.tab-btn[data-tab="' + target + '"]');
        if (targetBtn && !targetBtn.classList.contains('perm-hidden') && typeof switchTab === 'function') {
          switchTab(target);
          return;
        }
      }
      const activeBtn = document.querySelector('.tab-btn.active');
      if (!activeBtn || activeBtn.classList.contains('perm-hidden') || HIDDEN_IN_BUSINESS_VIEW.has(activeBtn.dataset.tab)) {
        const firstAllowed = Array.from(document.querySelectorAll('.tab-btn')).find(function (b) {
          return !b.classList.contains('perm-hidden') && !HIDDEN_IN_BUSINESS_VIEW.has(b.dataset.tab);
        });
        if (firstAllowed && typeof switchTab === 'function') {
          switchTab(firstAllowed.dataset.tab);
        }
      }
    } catch (e) {}
  }

  window.addEventListener('message', function (ev) {
    if (ev.origin !== window.location.origin) return;
    if (ev.data && ev.data.type === 'stb-pwa-sync') {
      applyPwaContext(ev.data);
    }
  });

  // Apply initial query-string context once dashboard scripts finish initialising
  setTimeout(function () {
    applyPwaContext({
      tier: params.get('tier') || 'owner',
      profileId: params.get('profileId') || '',
      tab: params.get('tab') || '',
    });
  }, 60);
})();
</script>
"""


def sync_business_dashboard_html() -> bool:
    if not DASHBOARD_SOURCE_HTML.exists():
        return False
    raw = DASHBOARD_SOURCE_HTML.read_text(encoding="utf-8")
    if "<!-- STB Unified PWA Embed Bridge -->" not in raw:
        idx = raw.lower().rfind("</body>")
        if idx != -1:
            raw = raw[:idx] + EMBED_BRIDGE_SNIPPET + "\n" + raw[idx:]
        else:
            raw = raw + EMBED_BRIDGE_SNIPPET
    DASHBOARD_PUBLIC_HTML.parent.mkdir(parents=True, exist_ok=True)
    DASHBOARD_PUBLIC_HTML.write_text(raw, encoding="utf-8")
    return True


def main() -> None:
    wdb_weekly = load_wdb_weekly()
    forecast = load_forecast()
    menu_costing = load_menu_costing()
    debt = load_company_debt()
    payroll_runs = load_payroll_runs()
    statements = load_statements_audit()
    txn_summary = load_transactions_summary()
    hs = load_hs_state()
    profiles = load_profiles()

    payload = {
        "syncedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "branches": [
            {
                "id": "Battlefield",
                "name": "Battlefield",
                "company": "Spill The Beans Battlefield Ltd",
                "location": "Battlefield · Glasgow",
            },
            {
                "id": "Shawlands",
                "name": "Shawlands",
                "company": "Spill The Beans Shawlands Ltd",
                "location": "Shawlands · Glasgow",
            },
        ],
        "profiles": profiles,
        "finance": {
            "wdbWeekly": wdb_weekly,
            "forecast12m": forecast,
            "menuCosting": menu_costing,
            "companyDebt": debt,
            "payrollRuns": payroll_runs,
            "statementsAudit": statements,
            "transactionsSummary": txn_summary,
        },
        "hs": hs,
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    dash_copied = sync_business_dashboard_html()
    print(
        f"Synced workspaceData.json: {len(wdb_weekly)} WDB weeks, "
        f"{len(payroll_runs)} payroll runs, {len(menu_costing)} menu items, "
        f"{len(hs['manuals'])} H&S sections ({sum(len(m['chapters']) for m in hs['manuals'])} chapters, "
        f"{sum(len(m['quiz']) for m in hs['manuals'])} quiz Qs). "
        f"Business Dashboard HTML packaged: {dash_copied}."
    )


if __name__ == "__main__":
    main()
