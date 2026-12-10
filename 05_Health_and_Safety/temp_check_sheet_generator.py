"""
Spill The Beans — Weekly Fridge & Freezer Temperature Check Sheet Generator
Creates a CookSafe / HACCP-compliant, Spill The Beans branded, landscape A4
printable weekly temperature log (standalone HTML + headless Edge PDF) matching
the Staff Food Hygiene & Safety Handbook visual identity.
"""

from __future__ import annotations

import html as _html
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent.parent
HS_DIR = Path(__file__).resolve().parent
HS_STATE_FILE = HS_DIR / "hs_state.json"
EXPORTS_DIR = HS_DIR / "exports"

DEFAULT_HTML_NAME = "Spill_The_Beans_Fridge_Freezer_Temp_Check_Sheet.html"
DEFAULT_PDF_NAME = "Spill_The_Beans_Fridge_Freezer_Temp_Check_Sheet.pdf"

DAYS = [
    ("Monday", "Mon"),
    ("Tuesday", "Tue"),
    ("Wednesday", "Wed"),
    ("Thursday", "Thu"),
    ("Friday", "Fri"),
    ("Saturday", "Sat"),
    ("Sunday", "Sun"),
]


def _esc(val: Any) -> str:
    return _html.escape("" if val is None else str(val), quote=True)


def _branch_config(branch: str = "Battlefield") -> dict[str, Any]:
    b = (branch or "Battlefield").strip()
    is_shawlands = b.lower() == "shawlands"
    if is_shawlands:
        return {
            "name": "Shawlands",
            "slug": "Shawlands",
            "loc_upper": "SHAWLANDS · GLASGOW",
            "premises_full": "Spill The Beans Shawlands Ltd, Shawlands, Glasgow",
            "kicker_p1": "FSS CookSafe · Shawlands · HACCP Critical Control Point Log (CCP-04)",
            "kicker_p2": "FSS CookSafe · Shawlands · HACCP Principles 5, 6 & 7 Record",
            "is_shawlands": True,
            "accent_dark": "#4A9477",
            "sub_dark": "#C9E0D3",
        }
    return {
        "name": "Battlefield",
        "slug": "",
        "loc_upper": "BATTLEFIELD · GLASGOW",
        "premises_full": "Spill The Beans Battlefield Ltd, Battlefield, Glasgow",
        "kicker_p1": "FSS CookSafe · HACCP Critical Control Point Log (CCP-04)",
        "kicker_p2": "FSS CookSafe · HACCP Principles 5, 6 & 7 — Companion Record",
        "is_shawlands": False,
        "accent_dark": "#4A9477",
        "sub_dark": "#C9E0D3",
    }


def _load_quick_ref(branch: str = "Battlefield") -> dict[str, str]:
    cfg = _branch_config(branch)
    defaults = {
        "premises": cfg["premises_full"],
        "localEho": "Glasgow City Council Environmental Health (0141 287 1059) / Food Standards Scotland",
    }
    if HS_STATE_FILE.exists():
        try:
            data = json.loads(HS_STATE_FILE.read_text(encoding="utf-8"))
            qr = data.get("quickRef") or {}
            for k in defaults:
                if qr.get(k):
                    val = str(qr[k])
                    if cfg["is_shawlands"]:
                        val = val.replace("Battlefield", "Shawlands").replace("BATTLEFIELD", "SHAWLANDS")
                    defaults[k] = val
        except Exception:
            pass
    if cfg["is_shawlands"]:
        defaults["premises"] = cfg["premises_full"]
    return defaults


def svg_brand_logo(compact: bool = True, dark_bg: bool = True, branch: str = "Battlefield") -> str:
    """Matches the Spill The Beans mascot emblem from handbook_generator.py."""
    cfg = _branch_config(branch)
    fg = "#FDFBF7" if dark_bg else "#2A1C16"
    sub = cfg["sub_dark"] if dark_bg else "#3E6B58"
    accent = cfg["accent_dark"] if dark_bg else "#2E6F56"
    box_fill = accent if dark_bg else "#1E2E27"
    apron_fill = "#1E2E27" if dark_bg else accent
    wave_fill = "#C9E0D3"
    h = 34 if compact else 42
    return f"""
    <div class="stb-brand-lockup">
      <svg width="{h}" height="{h}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="60" height="60" rx="14" fill="{box_fill}"/>
        <rect x="5" y="5" width="54" height="54" rx="11" stroke="{'#FDFBF7' if dark_bg else '#D9A46A'}" stroke-opacity="0.35" stroke-width="1.5"/>
        <rect x="14" y="18" width="16" height="22" rx="4" fill="#FDFBF7"/>
        <path d="M16 18 C16 12, 28 12, 28 18" stroke="#FDFBF7" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="19.5" cy="24.5" r="1.7" fill="#2A1C16"/>
        <circle cx="25" cy="24.5" r="1.7" fill="#2A1C16"/>
        <path d="M19 30 Q22 33 25.5 30" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
        <rect x="16" y="34" width="12" height="12" rx="2" fill="{apron_fill}"/>
        <line x1="18" y1="38" x2="26" y2="38" stroke="#FDFBF7" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M31 27 L48 19 L48 37 L31 31 Z" fill="#FDFBF7"/>
        <rect x="29" y="27" width="3.5" height="5" rx="1" fill="{wave_fill}"/>
        <ellipse cx="53.5" cy="22" rx="2.6" ry="1.8" transform="rotate(-25 53.5 22)" fill="{wave_fill}"/>
        <ellipse cx="54.5" cy="28" rx="2.8" ry="1.9" fill="{wave_fill}"/>
        <ellipse cx="53.5" cy="34" rx="2.6" ry="1.8" transform="rotate(25 53.5 34)" fill="{wave_fill}"/>
      </svg>
      <div class="stb-brand-text">
        <div class="stb-brand-name" style="color:{fg};">SPILL THE BEANS</div>
        <div class="stb-brand-loc" style="color:{sub};">{cfg["loc_upper"]}</div>
      </div>
    </div>
    """


def _build_weekly_rows(
    fridge_count: int = 5,
    drinks_count: int = 2,
    freezer_count: int = 3,
) -> str:
    rows_html: list[str] = []
    for idx, (day_name, _) in enumerate(DAYS):
        stripe = " day-alt" if idx % 2 == 1 else ""
        fridge_cells = "".join(
            f'<td class="temp-cell temp-fridge{" col-fridge-first" if i == 0 else ""}"><span class="deg-mark">°C</span></td>'
            for i in range(fridge_count)
        )
        drinks_cells = "".join(
            f'<td class="temp-cell temp-drinks{" col-drinks-first" if i == 0 else ""}"><span class="deg-mark">°C</span></td>'
            for i in range(drinks_count)
        )
        freezer_cells = "".join(
            f'<td class="temp-cell temp-freezer{" col-freezer-first" if i == 0 else ""}"><span class="deg-mark">°C</span></td>'
            for i in range(freezer_count)
        )

        # AM Row
        rows_html.append(
            f"""
            <tr class="row-am{stripe}">
              <td class="day-cell" rowspan="2">
                <div class="day-name">{day_name}</div>
                <div class="day-date">Date: ___ / ___</div>
              </td>
              <td class="shift-cell shift-am">AM</td>
              <td class="time-cell"><span class="time-sep">:</span></td>
              {fridge_cells}
              {drinks_cells}
              {freezer_cells}
              <td class="init-cell col-sign-first"></td>
              <td class="ca-cell"><span class="ca-box">Y</span><span class="ca-box">N</span></td>
            </tr>
            """
        )

        # PM Row
        rows_html.append(
            f"""
            <tr class="row-pm{stripe}">
              <td class="shift-cell shift-pm">PM</td>
              <td class="time-cell"><span class="time-sep">:</span></td>
              {fridge_cells}
              {drinks_cells}
              {freezer_cells}
              <td class="init-cell col-sign-first"></td>
              <td class="ca-cell"><span class="ca-box">Y</span><span class="ca-box">N</span></td>
            </tr>
            """
        )
    return "\n".join(rows_html)


def _build_corrective_rows(count: int = 7) -> str:
    rows = []
    for _ in range(count):
        rows.append(
            """
            <tr>
              <td class="ca-date-col"></td>
              <td class="ca-unit-col"></td>
              <td class="ca-temp-col"><span class="deg-mark">°C</span></td>
              <td class="ca-action-col"></td>
              <td class="ca-recheck-col"></td>
              <td class="ca-discard-col"><span class="ca-box">Y</span><span class="ca-box">N</span></td>
              <td class="ca-sign-col"></td>
            </tr>
            """
        )
    return "\n".join(rows)


SHAWLANDS_SHEET_THEME_CSS = """
  /* Subtle Shawlands Branch Accent (Deep Espresso-Pine & Botanical Sage) */
  .screen-toolbar { border-bottom-color: #4A9477; }
  .tb-btn { background: #2E6F56; }
  .tb-btn:hover { background: #235844; }
  .sheet-header {
    background: linear-gradient(135deg, #17231E 0%, #23372F 62%, #2E4A3E 100%);
    border-bottom-color: #4A9477;
  }
  .header-kicker { color: #B4DEC9; }
  .meta-box { border-color: #7BB59D; }
  .meta-lbl { color: #2E6F56; }
  .grp-day, .ca-table th, .panel-head { background: #1C2B25; }
  .panel-head { color: #C9E5D7; }
  .grp-sign { background: #2E4A3E; }
  .grp-drinks { background: #B8602E; }
  .unit-th-drinks { background: #FAF0E8; }
  .unit-th-drinks .unit-slot-num { color: #8C4520; }
  .lb-honest { background: #2E4A3E; }
  .probe-tip { border-left-color: #2E6F56; }
"""


def build_check_sheet_html(
    fridge_count: int = 5,
    drinks_count: int = 2,
    freezer_count: int = 3,
    quick_ref: dict[str, str] | None = None,
    branch: str = "Battlefield",
) -> str:
    cfg = _branch_config(branch)
    qr = quick_ref or _load_quick_ref(branch=branch)
    premises = _esc(qr.get("premises", cfg["premises_full"]))
    branch_label = f" ({cfg['name']})" if cfg["is_shawlands"] else ""
    branch_css = SHAWLANDS_SHEET_THEME_CSS

    fridge_headers = "".join(
        f"""
        <th class="unit-th unit-th-fridge">
          <div class="unit-slot-num">FRIDGE {i}</div>
          <div class="unit-write-box" data-unit-slot="fridge-{i}"></div>
        </th>
        """
        for i in range(1, fridge_count + 1)
    )
    drinks_headers = "".join(
        f"""
        <th class="unit-th unit-th-drinks{' col-drinks-start' if i == 1 else ''}">
          <div class="unit-slot-num">DRINKS {i}</div>
          <div class="unit-write-box" data-unit-slot="drinks-{i}"></div>
        </th>
        """
        for i in range(1, drinks_count + 1)
    )
    freezer_headers = "".join(
        f"""
        <th class="unit-th unit-th-freezer{' col-freezer-start' if i == 1 else ''}">
          <div class="unit-slot-num">FREEZER {i}</div>
          <div class="unit-write-box" data-unit-slot="freezer-{i}"></div>
        </th>
        """
        for i in range(1, freezer_count + 1)
    )

    weekly_rows = _build_weekly_rows(
        fridge_count=fridge_count,
        drinks_count=drinks_count,
        freezer_count=freezer_count,
    )
    corrective_rows = _build_corrective_rows(count=7)

    # Interactive optional unit-name inputs for screen-only print toolbar
    toolbar_inputs = (
        "".join(
            f'<input type="text" class="tb-unit-in" data-target="fridge-{i}" placeholder="Fridge {i} name">'
            for i in range(1, fridge_count + 1)
        )
        + "".join(
            f'<input type="text" class="tb-unit-in" data-target="drinks-{i}" placeholder="Drinks {i} name">'
            for i in range(1, drinks_count + 1)
        )
        + "".join(
            f'<input type="text" class="tb-unit-in" data-target="freezer-{i}" placeholder="Freezer {i} name">'
            for i in range(1, freezer_count + 1)
        )
    )

    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Spill The Beans{_esc(branch_label)} — Weekly Fridge &amp; Freezer Temperature Check Sheet</title>
<style>
  @page {{
    size: 297mm 210mm;
    margin: 0;
  }}

  *, *::before, *::after {{
    box-sizing: border-box;
  }}

  html, body {{
    margin: 0;
    padding: 0;
    background: #2B211C;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
    color: #241914;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}

  /* ==================== SCREEN-ONLY TOOLBAR ==================== */
  .screen-toolbar {{
    position: sticky;
    top: 0;
    z-index: 50;
    background: #1C130F;
    color: #FDFBF7;
    padding: 10px 20px;
    border-bottom: 2px solid #B8602E;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }}
  .tb-top {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }}
  .tb-title {{
    font-size: 13px;
    color: #E7D8CA;
  }}
  .tb-title strong {{
    color: #FDFBF7;
  }}
  .tb-actions {{
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }}
  .tb-btn {{
    background: #B8602E;
    color: #FFF;
    border: none;
    border-radius: 6px;
    padding: 7px 14px;
    font-weight: 700;
    font-size: 12.5px;
    cursor: pointer;
  }}
  .tb-btn:hover {{
    background: #9E4F22;
  }}
  .tb-btn-sec {{
    background: #3B2A22;
    color: #F4DFC8;
    border: 1px solid #6E5140;
  }}
  .tb-btn-sec:hover {{
    background: #4E382D;
  }}
  .tb-prefill {{
    display: none;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    align-items: center;
  }}
  .tb-prefill.open {{
    display: flex;
  }}
  .tb-prefill label {{
    font-size: 11px;
    color: #D9B896;
    font-weight: 700;
    margin-right: 4px;
  }}
  .tb-unit-in {{
    background: #2C1F1A;
    color: #FDFBF7;
    border: 1px solid #6E5140;
    border-radius: 4px;
    padding: 4px 7px;
    font-size: 11.5px;
    width: 118px;
  }}
  .tb-unit-in::placeholder {{
    color: #9A8577;
  }}

  /* ==================== SHEET CANVAS ==================== */
  .sheet-stack {{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    padding: 20px 0 34px 0;
  }}

  .stb-sheet {{
    width: 297mm;
    height: 210mm;
    background: #FDFBF7;
    position: relative;
    overflow: hidden;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    padding: 6.5mm 9mm 5.5mm 9mm;
    page-break-after: always;
    break-after: page;
  }}
  .stb-sheet:last-child {{
    page-break-after: auto;
    break-after: auto;
  }}

  /* ==================== BRAND LOCKUP ==================== */
  .stb-brand-lockup {{
    display: inline-flex;
    align-items: center;
    gap: 2.5mm;
    flex-shrink: 0;
  }}
  .stb-brand-name {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 11pt;
    font-weight: 700;
    letter-spacing: 0.6px;
    line-height: 1.05;
    white-space: nowrap;
  }}
  .stb-brand-loc {{
    font-size: 6.2pt;
    font-weight: 800;
    letter-spacing: 1.3px;
    margin-top: 0.6mm;
    white-space: nowrap;
  }}

  /* ==================== HEADER BANNER ==================== */
  .sheet-header {{
    background: linear-gradient(135deg, #241712 0%, #3D261C 62%, #4D3022 100%);
    color: #FDFBF7;
    border-radius: 6px;
    border-bottom: 3px solid #B8602E;
    padding: 2.8mm 4.4mm;
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 4.5mm;
    margin-bottom: 2.4mm;
    flex: 0 0 auto;
  }}
  .header-title-wrap {{
    border-left: 1px solid rgba(230, 181, 131, 0.32);
    padding-left: 4mm;
  }}
  .header-kicker {{
    font-size: 6.4pt;
    font-weight: 800;
    letter-spacing: 1.2px;
    color: #E6B583;
    text-transform: uppercase;
    margin-bottom: 0.4mm;
  }}
  .header-title {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 12.2pt;
    font-weight: 700;
    color: #FDFBF7;
    margin: 0;
    line-height: 1.12;
    white-space: nowrap;
  }}
  .header-meta-fields {{
    display: flex;
    gap: 2.5mm;
    align-items: stretch;
  }}
  .meta-box {{
    background: rgba(253, 251, 247, 0.96);
    color: #241914;
    border: 1px solid #D9A46A;
    border-radius: 4.5px;
    padding: 1.3mm 2.5mm;
    min-width: 36mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}
  .meta-box.meta-wide {{
    min-width: 40mm;
  }}
  .meta-lbl {{
    font-size: 6.1pt;
    font-weight: 800;
    letter-spacing: 0.7px;
    color: #7A543E;
    text-transform: uppercase;
  }}
  .meta-val {{
    font-size: 8.8pt;
    font-weight: 700;
    color: #241914;
    min-height: 4.6mm;
    border-bottom: 1px dashed #B9A898;
    margin-top: 0.5mm;
    display: flex;
    align-items: flex-end;
    padding-bottom: 0.3mm;
  }}

  /* ==================== CRITICAL LIMITS STRIP ==================== */
  .limits-strip {{
    display: grid;
    grid-template-columns: 1.05fr 1.05fr 1.35fr 1.15fr;
    gap: 2.2mm;
    margin-bottom: 2.2mm;
    flex: 0 0 auto;
  }}
  .limit-pill {{
    display: flex;
    align-items: center;
    gap: 2.2mm;
    background: #F6F1EA;
    border: 1px solid #DDD2C3;
    border-radius: 5px;
    padding: 1.3mm 2.3mm;
    font-size: 7.2pt;
    line-height: 1.24;
  }}
  .limit-badge {{
    flex: 0 0 auto;
    font-size: 6.8pt;
    font-weight: 800;
    color: #FFF;
    padding: 0.8mm 2mm;
    border-radius: 3.5px;
    letter-spacing: 0.4px;
    white-space: nowrap;
  }}
  .lb-fridge {{ background: #3B7A8C; }}
  .lb-freezer {{ background: #2A4B6E; }}
  .lb-action {{ background: #C83E35; }}
  .lb-honest {{ background: #4A2E20; }}
  .limit-pill strong {{
    color: #241914;
  }}

  /* ==================== MAIN TEMPERATURE TABLE ==================== */
  .temp-table {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    border: 1.5px solid #2A1C16;
    background: #FFFFFF;
  }}
  .temp-table th,
  .temp-table td {{
    border: 0.8px solid #BEB2A4;
    padding: 0;
    vertical-align: middle;
  }}

  /* Group header row */
  .grp-th {{
    font-size: 6.7pt;
    font-weight: 800;
    letter-spacing: 0.55px;
    color: #FDFBF7;
    text-align: center;
    padding: 1.3mm 1mm !important;
    text-transform: uppercase;
    border-bottom: 1px solid #2A1C16 !important;
  }}
  .grp-day {{ background: #2A1C16; }}
  .grp-fridge {{ background: #3B7A8C; border-left: 1.6px solid #2A1C16 !important; }}
  .grp-drinks {{ background: #2E7D4F; border-left: 1.8px solid #2A1C16 !important; }}
  .grp-freezer {{ background: #2A4B6E; border-left: 1.8px solid #2A1C16 !important; }}
  .grp-sign {{ background: #4A2E20; border-left: 1.6px solid #2A1C16 !important; }}

  /* Subheader row with blank writable unit boxes */
  .sub-th {{
    background: #EFE8DC;
    color: #2A1C16;
    font-size: 6.7pt;
    font-weight: 800;
    text-align: center;
    padding: 1.2mm 0.8mm !important;
    border-bottom: 1.5px solid #2A1C16 !important;
    line-height: 1.2;
  }}
  .unit-th {{
    padding: 1mm 1mm 1.2mm 1mm !important;
    vertical-align: top !important;
    border-bottom: 1.5px solid #2A1C16 !important;
  }}
  .unit-th-fridge {{
    background: #EAF3F6;
  }}
  .unit-th-fridge:first-of-type {{
    border-left: 1.6px solid #2A1C16 !important;
  }}
  .unit-th-drinks {{
    background: #E8F4EC;
  }}
  .col-drinks-start {{
    border-left: 1.8px solid #2A1C16 !important;
  }}
  .unit-th-freezer {{
    background: #E8EEF5;
  }}
  .col-freezer-start {{
    border-left: 1.8px solid #2A1C16 !important;
  }}
  .unit-slot-num {{
    font-size: 6pt;
    font-weight: 800;
    letter-spacing: 0.5px;
    text-align: center;
    margin-bottom: 0.8mm;
  }}
  .unit-th-fridge .unit-slot-num {{ color: #285C6B; }}
  .unit-th-drinks .unit-slot-num {{ color: #215E3B; }}
  .unit-th-freezer .unit-slot-num {{ color: #1F3B57; }}

  .unit-write-box {{
    background: #FFFFFF;
    border: 1px dashed #8B9AA5;
    border-radius: 3px;
    height: 7.6mm;
    padding: 0.5mm 1mm;
    font-size: 7.2pt;
    font-weight: 700;
    color: #241914;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    line-height: 1.15;
    overflow: hidden;
  }}

  /* Data rows */
  .temp-table tbody tr {{
    height: 7.25mm;
  }}
  .row-pm td {{
    border-bottom: 1.35px solid #6E5D51 !important;
  }}
  .temp-table tbody tr:last-child td {{
    border-bottom: 1.5px solid #2A1C16 !important;
  }}
  .day-alt td {{
    background: #FAF7F2;
  }}

  .day-cell {{
    background: #F4EDE3 !important;
    padding: 1mm 2mm !important;
    border-right: 1px solid #8E7F72 !important;
    border-bottom: 1.35px solid #6E5D51 !important;
  }}
  .day-alt .day-cell {{
    background: #ECE3D6 !important;
  }}
  .day-name {{
    font-size: 8.2pt;
    font-weight: 800;
    color: #2A1C16;
    line-height: 1.15;
  }}
  .day-date {{
    font-size: 6.6pt;
    color: #6B584B;
    margin-top: 1.1mm;
    font-weight: 600;
  }}

  .shift-cell {{
    text-align: center;
    font-size: 7.2pt;
    font-weight: 800;
    letter-spacing: 0.4px;
  }}
  .shift-am {{
    color: #9A4E22;
    background: #FCF4EC !important;
  }}
  .shift-pm {{
    color: #2A4B6E;
    background: #EEF3F8 !important;
  }}

  .time-cell {{
    text-align: center;
    position: relative;
  }}
  .time-sep {{
    color: #C7BBB0;
    font-size: 8pt;
    font-weight: 700;
  }}

  .temp-cell {{
    position: relative;
    text-align: right;
    padding-right: 1.6mm !important;
  }}
  .temp-cell:nth-child(4) {{
    /* first fridge on AM row */
  }}
  .deg-mark {{
    font-size: 6.5pt;
    color: #B6ABA0;
    font-weight: 700;
    user-select: none;
  }}

  /* Thick divider lines between Fridge block, Drinks block, Freezer block, and Sign-off block */
  .col-fridge-first {{ border-left: 1.6px solid #2A1C16 !important; }}
  .col-drinks-first {{ border-left: 1.8px solid #2A1C16 !important; }}
  .col-freezer-first {{ border-left: 1.8px solid #2A1C16 !important; }}
  .col-sign-first {{ border-left: 1.6px solid #2A1C16 !important; }}

  .init-cell {{
    text-align: center;
  }}
  .ca-cell {{
    text-align: center;
  }}
  .ca-box {{
    display: inline-block;
    font-size: 6.5pt;
    font-weight: 700;
    color: #7D6E62;
    border: 0.8px solid #B6A99C;
    border-radius: 2.5px;
    padding: 0.3mm 1.3mm;
    margin: 0 0.6mm;
    background: #FFF;
  }}

  /* ==================== BOTTOM BAR (PAGE 1) ==================== */
  .p1-bottom {{
    margin-top: 2.4mm;
    display: grid;
    grid-template-columns: 1.25fr 1.15fr;
    gap: 3mm;
    flex: 1 1 auto;
    min-height: 0;
    align-items: stretch;
  }}
  .bottom-card {{
    background: #F6F1EA;
    border: 1.2px solid #D5C6B5;
    border-radius: 5.5px;
    padding: 2.1mm 3.2mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}
  .bottom-card.alert-card {{
    background: #FDF5F4;
    border-color: #D9A19C;
    border-left: 3.5px solid #C83E35;
  }}
  .bc-title {{
    font-size: 7.3pt;
    font-weight: 800;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    color: #2A1C16;
    margin-bottom: 1.1mm;
  }}
  .alert-card .bc-title {{
    color: #9E261E;
  }}
  .bc-list {{
    margin: 0;
    padding-left: 3.8mm;
    font-size: 7.1pt;
    line-height: 1.35;
    color: #382B24;
  }}
  .bc-list li {{
    margin-bottom: 0.7mm;
  }}
  .bc-list li:last-child {{
    margin-bottom: 0;
  }}

  .mgr-grid {{
    display: grid;
    grid-template-columns: 1.2fr 1.2fr 0.8fr;
    gap: 2.5mm;
    margin-top: 1.2mm;
  }}
  .sig-field {{
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }}
  .sig-line {{
    border-bottom: 1px solid #6E5D51;
    height: 6.2mm;
    background: #FFF;
    border-radius: 2px 2px 0 0;
  }}
  .sig-lbl {{
    font-size: 6.4pt;
    font-weight: 700;
    color: #67574C;
    margin-top: 0.7mm;
  }}
  .mgr-note {{
    font-size: 6.9pt;
    color: #4F4037;
    line-height: 1.28;
    margin: 0;
  }}

  /* ==================== PAGE FOOTER ==================== */
  .sheet-footer {{
    margin-top: 2mm;
    padding-top: 1.3mm;
    border-top: 0.8px solid #D5C8B8;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 6.6pt;
    color: #6B5B50;
    flex: 0 0 auto;
  }}
  .sheet-footer strong {{
    color: #2A1C16;
  }}

  /* ==================== PAGE 2: CORRECTIVE ACTION & VERIFICATION ==================== */
  .p2-section-title {{
    font-size: 8.2pt;
    font-weight: 800;
    letter-spacing: 0.7px;
    text-transform: uppercase;
    color: #2A1C16;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 0 1.8mm 0;
  }}
  .p2-section-title span {{
    font-size: 7pt;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    color: #6B5B50;
  }}

  .ca-table {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    border: 1.5px solid #2A1C16;
    background: #FFFFFF;
    margin-bottom: 3.2mm;
    flex: 0 0 auto;
  }}
  .ca-table th {{
    background: #2A1C16;
    color: #FDFBF7;
    font-size: 6.9pt;
    font-weight: 800;
    letter-spacing: 0.4px;
    text-align: center;
    padding: 1.8mm 1.5mm;
    border: 0.8px solid #4F3A2F;
  }}
  .ca-table td {{
    border: 0.8px solid #BEB2A4;
    height: 11.4mm;
    padding: 1mm 1.8mm;
    vertical-align: middle;
  }}
  .ca-table tbody tr:nth-child(even) td {{
    background: #FAF7F2;
  }}
  .ca-temp-col {{
    text-align: right;
  }}
  .ca-discard-col {{
    text-align: center;
  }}

  .p2-lower-grid {{
    display: grid;
    grid-template-columns: 1.08fr 0.92fr;
    gap: 3.6mm;
    flex: 1 1 auto;
    min-height: 0;
  }}

  .panel-box {{
    background: #FDFBF7;
    border: 1.3px solid #4A2E20;
    border-radius: 6px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }}
  .panel-head {{
    background: #2A1C16;
    color: #F4C796;
    font-size: 7.4pt;
    font-weight: 800;
    letter-spacing: 0.8px;
    padding: 2mm 3.5mm;
    text-transform: uppercase;
  }}
  .panel-body {{
    padding: 2.6mm 3.4mm;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 2mm;
  }}

  /* Probe calibration mini table */
  .probe-table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 7.1pt;
  }}
  .probe-table th {{
    background: #EFE8DC;
    color: #2A1C16;
    font-weight: 800;
    font-size: 6.7pt;
    padding: 1.4mm 1.5mm;
    border: 0.8px solid #BEB2A4;
    text-align: center;
  }}
  .probe-table td {{
    border: 0.8px solid #BEB2A4;
    padding: 1.4mm 1.8mm;
    height: 8.6mm;
    background: #FFF;
    text-align: center;
  }}
  .probe-table td:first-child {{
    text-align: left;
    font-weight: 700;
    color: #2A1C16;
    background: #FAF6F0;
  }}

  .probe-tip {{
    font-size: 6.9pt;
    color: #4F4037;
    line-height: 1.32;
    background: #F6F1EA;
    border-left: 3px solid #B8602E;
    padding: 1.6mm 2.4mm;
    border-radius: 0 4px 4px 0;
  }}

  /* Fridge Shelf Organisation Quick Reference (mirrors Handbook) */
  .shelf-list {{
    display: flex;
    flex-direction: column;
    gap: 1.4mm;
  }}
  .shelf-item {{
    display: grid;
    grid-template-columns: 20mm 34mm 1fr;
    align-items: center;
    gap: 2mm;
    padding: 1.4mm 2.2mm;
    background: #F6F1EA;
    border: 0.8px solid #E2D6C5;
    border-radius: 4px;
    font-size: 7.1pt;
  }}
  .shelf-tag {{
    font-size: 6.2pt;
    font-weight: 800;
    color: #FFF;
    text-align: center;
    padding: 0.6mm 1mm;
    border-radius: 3px;
    letter-spacing: 0.4px;
  }}
  .st-rte {{ background: #2E7D4F; }}
  .st-dairy {{ background: #3B7A8C; }}
  .st-cooked {{ background: #B8602E; }}
  .st-raw {{ background: #C83E35; }}
  .st-veg {{ background: #7D5238; }}
  .shelf-item strong {{ color: #241914; }}
  .shelf-item span.shelf-ex {{ color: #5C4C42; font-size: 6.8pt; }}

  .notes-box {{
    border: 0.9px solid #C8BBA9;
    border-radius: 4px;
    background: #FFF;
    padding: 1.6mm 2.4mm;
    min-height: 12mm;
    font-size: 6.8pt;
    color: #7D6D62;
  }}

  /* ==================== PRINT MEDIA ==================== */
  {branch_css}
  @media print {{
    html, body {{
      background: #FFFFFF !important;
      margin: 0 !important;
      padding: 0 !important;
    }}
    .screen-toolbar {{
      display: none !important;
    }}
    .sheet-stack {{
      display: block !important;
      padding: 0 !important;
      gap: 0 !important;
    }}
    .stb-sheet {{
      box-shadow: none !important;
      margin: 0 !important;
    }}
  }}
</style>
</head>
<body>
  <!-- Screen-only Print & Optional Pre-Fill Bar -->
  <div class="screen-toolbar">
    <div class="tb-top">
      <div class="tb-title">
        <strong>Spill The Beans{_esc(branch_label)}</strong> · Weekly Fridge &amp; Freezer Temperature Check Sheet (2 Landscape A4 Pages — Print Double-Sided or Page 1 Only)
      </div>
      <div class="tb-actions">
        <button type="button" class="tb-btn tb-btn-sec" onclick="togglePrefill()">✏️ Optional: Pre-Fill Unit Names</button>
        <button type="button" class="tb-btn tb-btn-sec" onclick="clearPrefill()">↺ Reset Blank</button>
        <button type="button" class="tb-btn" onclick="window.print()">🖨️ Print / Save PDF (Landscape A4)</button>
      </div>
    </div>
    <div class="tb-prefill" id="tbPrefill">
      <label>Optional print labels (leave blank to write by hand):</label>
      {toolbar_inputs}
    </div>
  </div>

  <main class="sheet-stack">
    <!-- ==================== PAGE 1: WEEKLY FRIDGE & FREEZER LOG ==================== -->
    <section class="stb-sheet" aria-label="Page 1: Weekly Fridge and Freezer Temperature Log">
      <header class="sheet-header">
        {svg_brand_logo(compact=True, dark_bg=True, branch=branch)}
        <div class="header-title-wrap">
          <div class="header-kicker">{_esc(cfg["kicker_p1"])}</div>
          <h1 class="header-title">Weekly Fridge &amp; Freezer Temperature Check Sheet</h1>
        </div>
        <div class="header-meta-fields">
          <div class="meta-box">
            <span class="meta-lbl">Week Commencing</span>
            <span class="meta-val" style="color:#9B8C80; font-size:8pt; border-bottom:none;">____ / ____ / 20____</span>
          </div>
          <div class="meta-box meta-wide">
            <span class="meta-lbl">Thermometer / Probe ID</span>
            <span class="meta-val"></span>
          </div>
        </div>
      </header>

      <div class="limits-strip">
        <div class="limit-pill">
          <span class="limit-badge lb-fridge">FOOD &amp; DRINKS</span>
          <div><strong>Target: 1 °C – 5 °C</strong><br>Legal Max: <strong>8 °C</strong></div>
        </div>
        <div class="limit-pill">
          <span class="limit-badge lb-freezer">FREEZERS</span>
          <div><strong>Target: -18 °C to -22 °C</strong><br>Action if warmer than <strong>-15 °C</strong></div>
        </div>
        <div class="limit-pill">
          <span class="limit-badge lb-action">IF OUT OF RANGE</span>
          <div>Circle reading, circle <strong>Action = Y</strong>, alert Manager &amp; log on Page 2.</div>
        </div>
        <div class="limit-pill">
          <span class="limit-badge lb-honest">DUE DILIGENCE</span>
          <div>Check <strong>AM &amp; PM</strong> daily. Record actual reading — <strong>NEVER falsify</strong>.</div>
        </div>
      </div>

      <table class="temp-table" id="weeklyTempTable">
        <colgroup>
          <col style="width: 22mm;">
          <col style="width: 9.5mm;">
          <col style="width: 13.5mm;">
          {''.join('<col style="width: 20.5mm;">' for _ in range(fridge_count))}
          {''.join('<col style="width: 20.5mm;">' for _ in range(drinks_count))}
          {''.join('<col style="width: 20.5mm;">' for _ in range(freezer_count))}
          <col style="width: 14mm;">
          <col style="width: 15mm;">
        </colgroup>
        <thead>
          <tr>
            <th class="grp-th grp-day" colspan="3">Day &amp; Time</th>
            <th class="grp-th grp-fridge" colspan="{fridge_count}">Food Fridges — 1 °C to 5 °C (Max 8 °C)</th>
            <th class="grp-th grp-drinks" colspan="{drinks_count}">Drinks Fridge (1–5 °C)</th>
            <th class="grp-th grp-freezer" colspan="{freezer_count}">Freezers (-18 to -22 °C)</th>
            <th class="grp-th grp-sign" colspan="2">Check</th>
          </tr>
          <tr>
            <th class="sub-th">Day / Date</th>
            <th class="sub-th">AM /<br>PM</th>
            <th class="sub-th">Time<br>(24hr)</th>
            {fridge_headers}
            {drinks_headers}
            {freezer_headers}
            <th class="sub-th col-sign-first">Staff<br>Initials</th>
            <th class="sub-th">Action?<br>(Circle)</th>
          </tr>
        </thead>
        <tbody>
          {weekly_rows}
        </tbody>
      </table>

      <div class="p1-bottom">
        <div class="bottom-card alert-card">
          <div class="bc-title">Corrective Action Protocol (HACCP Principle 5)</div>
          <ul class="bc-list">
            <li><strong>Fridge 5.1 °C – 8 °C:</strong> Check door seal, defrost cycle, &amp; fan airflow (do not overload). Re-check in <strong>20–30 mins</strong>.</li>
            <li><strong>Fridge above 8 °C:</strong> Alert Café Manager immediately, probe food core temp, move safe stock (&le;8 °C) to a working chiller, and <strong>discard high-risk food held &gt;8 °C for over 4 hours</strong>.</li>
            <li><strong>Freezer above -15 °C:</strong> Check power &amp; seals; move hard-frozen stock if failing. Thawed food must be treated as fresh (use within 24 hrs) — <strong>never refreeze</strong>.</li>
          </ul>
        </div>
        <div class="bottom-card">
          <div>
            <div class="bc-title">Weekly Manager / Supervisor Verification (HACCP Principle 6)</div>
            <p class="mgr-note">I have reviewed all AM/PM readings for this week, confirmed any out-of-range temperatures have documented corrective actions on Page 2, and verified records are complete.</p>
          </div>
          <div class="mgr-grid">
            <div class="sig-field">
              <div class="sig-line"></div>
              <div class="sig-lbl">Manager Name</div>
            </div>
            <div class="sig-field">
              <div class="sig-line"></div>
              <div class="sig-lbl">Signature</div>
            </div>
            <div class="sig-field">
              <div class="sig-line"></div>
              <div class="sig-lbl">Date</div>
            </div>
          </div>
        </div>
      </div>

      <footer class="sheet-footer">
        <div><strong>{premises}</strong> · Documented Food Safety Management System (FSS CookSafe)</div>
        <div>Retain completed sheets in CookSafe Binder for minimum <strong>12 months</strong> · <strong>Page 1 of 2</strong></div>
      </footer>
    </section>

    <!-- ==================== PAGE 2: CORRECTIVE ACTION & PROBE CALIBRATION ==================== -->
    <section class="stb-sheet" aria-label="Page 2: Corrective Action Log and Probe Calibration">
      <header class="sheet-header">
        {svg_brand_logo(compact=True, dark_bg=True, branch=branch)}
        <div class="header-title-wrap">
          <div class="header-kicker">{_esc(cfg["kicker_p2"])}</div>
          <h1 class="header-title">Corrective Action Log, Probe Check &amp; Storage Guide</h1>
        </div>
        <div class="header-meta-fields">
          <div class="meta-box">
            <span class="meta-lbl">Week Commencing</span>
            <span class="meta-val" style="color:#9B8C80; font-size:8pt; border-bottom:none;">____ / ____ / 20____</span>
          </div>
          <div class="meta-box meta-wide">
            <span class="meta-lbl">Engineer / Maintenance Call Ref</span>
            <span class="meta-val"></span>
          </div>
        </div>
      </header>

      <h2 class="p2-section-title">
        1. Out-of-Range Temperature &amp; Equipment Fault Corrective Action Log
        <span>Complete a row whenever any fridge reads &gt;5 °C (persistent) / &gt;8 °C, any freezer reads &gt;-15 °C, or a unit/seal fault occurs.</span>
      </h2>

      <table class="ca-table">
        <colgroup>
          <col style="width: 24mm;">
          <col style="width: 34mm;">
          <col style="width: 19mm;">
          <col style="width: 102mm;">
          <col style="width: 38mm;">
          <col style="width: 22mm;">
          <col style="width: 40mm;">
        </colgroup>
        <thead>
          <tr>
            <th>Date &amp; Time</th>
            <th>Unit Name / ID</th>
            <th>Reading</th>
            <th>Cause &amp; Immediate Corrective Action Taken</th>
            <th>Re-Check Temp<br>&amp; Time</th>
            <th>Food<br>Discarded?</th>
            <th>Staff &amp; Manager<br>Sign-Off</th>
          </tr>
        </thead>
        <tbody>
          {corrective_rows}
        </tbody>
      </table>

      <div class="p2-lower-grid">
        <!-- Left Panel: Probe Calibration & Maintenance Notes -->
        <div class="panel-box">
          <div class="panel-head">2. Weekly Probe / Thermometer Accuracy Check</div>
          <div class="panel-body">
            <table class="probe-table">
              <colgroup>
                <col style="width: 34%;">
                <col style="width: 16%;">
                <col style="width: 18%;">
                <col style="width: 16%;">
                <col style="width: 16%;">
              </colgroup>
              <thead>
                <tr>
                  <th>Calibration Test</th>
                  <th>Safe Tolerance</th>
                  <th>Date Checked</th>
                  <th>Reading (°C)</th>
                  <th>Pass / Fail</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Ice-Water Slurry (0 °C)</td>
                  <td>-1 °C to +1 °C</td>
                  <td></td>
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;°C</td>
                  <td>P / F</td>
                </tr>
                <tr>
                  <td>Boiling Water (100 °C)</td>
                  <td>99 °C to 101 °C</td>
                  <td></td>
                  <td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;°C</td>
                  <td>P / F</td>
                </tr>
              </tbody>
            </table>
            <div class="probe-tip">
              <strong>Sanitise before &amp; after every food probe</strong> using food-safe probe wipes. If a thermometer is outside &plusmn;1 °C tolerance, tag it <em>"DO NOT USE"</em>, replace battery or recalibrate, and use backup probe.
            </div>
            <div class="notes-box">
              <strong>Maintenance / Seal / Defrost Notes:</strong>
            </div>
          </div>
        </div>

        <!-- Right Panel: Fridge Shelf Order Quick Reference -->
        <div class="panel-box">
          <div class="panel-head">3. Fridge Loading &amp; Shelf Order Reminder</div>
          <div class="panel-body">
            <div class="shelf-list">
              <div class="shelf-item">
                <span class="shelf-tag st-rte">TOP SHELF</span>
                <strong>Ready-to-Eat</strong>
                <span class="shelf-ex">Pastries, sandwiches, salads, covered desserts</span>
              </div>
              <div class="shelf-item">
                <span class="shelf-tag st-dairy">UPPER MID</span>
                <strong>Dairy &amp; Eggs</strong>
                <span class="shelf-ex">Milk, cream, cheeses, butter, plant milks</span>
              </div>
              <div class="shelf-item">
                <span class="shelf-tag st-cooked">LOWER MID</span>
                <strong>Cooked / Prep</strong>
                <span class="shelf-ex">Cooked meats, cooled sauces, date-labelled prep</span>
              </div>
              <div class="shelf-item">
                <span class="shelf-tag st-raw">BOTTOM</span>
                <strong>Raw Meat / Poultry</strong>
                <span class="shelf-ex">Sealed leakproof containers only (never above RTE)</span>
              </div>
              <div class="shelf-item">
                <span class="shelf-tag st-veg">CRISPER / SEP</span>
                <strong>Dirty Veg &amp; Salad</strong>
                <span class="shelf-ex">Unwashed veg below clean produce; never block fan</span>
              </div>
            </div>
            <div class="probe-tip">
              <strong>Golden Rules:</strong> Never place hot food into a fridge. Keep doors shut between orders. Check <strong>Use-By dates</strong> daily (Listeria can still grow slowly at fridge temperatures).
            </div>
          </div>
        </div>
      </div>

      <footer class="sheet-footer">
        <div><strong>{premises}</strong> · Local Authority: {_esc(qr.get("localEho", "Glasgow City Council Environmental Health"))}</div>
        <div>Print double-sided (flip on short edge) for CookSafe clipboard · <strong>Page 2 of 2</strong></div>
      </footer>
    </section>
  </main>

  <script>
    // Apply bold visual borders to the first fridge, first drinks, first freezer, and verification columns in tbody
    (function applyBlockDividers() {{
      var fridgeCount = {fridge_count};
      var drinksCount = {drinks_count};
      var freezerCount = {freezer_count};
      var rows = document.querySelectorAll('#weeklyTempTable tbody tr');
      rows.forEach(function (tr) {{
        var isAm = tr.classList.contains('row-am');
        var offset = isAm ? 3 : 2; // AM has Day(0), Shift(1), Time(2); PM has Shift(0), Time(1)
        var cells = tr.children;
        if (cells[offset]) cells[offset].classList.add('col-fridge-first');
        if (cells[offset + fridgeCount]) cells[offset + fridgeCount].classList.add('col-drinks-first');
        if (cells[offset + fridgeCount + drinksCount]) cells[offset + fridgeCount + drinksCount].classList.add('col-freezer-first');
        if (cells[offset + fridgeCount + drinksCount + freezerCount]) cells[offset + fridgeCount + drinksCount + freezerCount].classList.add('col-sign-first');
      }});
      var drinksThs = document.querySelectorAll('.unit-th-drinks');
      if (drinksThs.length) drinksThs[0].classList.add('col-drinks-start');
      var freezerThs = document.querySelectorAll('.unit-th-freezer');
      if (freezerThs.length) freezerThs[0].classList.add('col-freezer-start');
    }})();

    function togglePrefill() {{
      document.getElementById('tbPrefill').classList.toggle('open');
    }}

    function clearPrefill() {{
      document.querySelectorAll('.tb-unit-in').forEach(function (inp) {{
        inp.value = '';
        var slot = document.querySelector('[data-unit-slot="' + inp.dataset.target + '"]');
        if (slot) slot.textContent = '';
      }});
    }}

    document.querySelectorAll('.tb-unit-in').forEach(function (inp) {{
      inp.addEventListener('input', function () {{
        var slot = document.querySelector('[data-unit-slot="' + inp.dataset.target + '"]');
        if (slot) slot.textContent = inp.value.trim();
      }});
    }});
  </script>
</body>
</html>
"""


def build_check_sheet_mobile_html(
    fridge_count: int = 5,
    drinks_count: int = 2,
    freezer_count: int = 3,
    quick_ref: dict[str, str] | None = None,
    branch: str = "Battlefield",
) -> str:
    """Return a mobile-friendly portrait (115mm x 204mm) HTML/PDF edition with 100% identical content."""
    cfg = _branch_config(branch)
    qr = quick_ref or _load_quick_ref(branch=branch)
    premises = _esc(qr.get("premises", cfg["premises_full"]))
    local_eho = _esc(qr.get("localEho", "Glasgow City Council Environmental Health (0141 287 1059) / Food Standards Scotland"))
    branch_label = f" ({cfg['name']})" if cfg["is_shawlands"] else ""
    footer_brand = f"SPILL THE BEANS · {cfg['loc_upper']}"

    # Unit directory cards (Fridge 1..N, Drinks 1..M, Freezer 1..K)
    unit_key_items = (
        "".join(
            f'<div class="m-unit-slot m-unit-fridge"><span class="m-u-tag">F{i}</span><span class="m-u-lbl">Fridge {i}</span><span class="m-u-val" data-unit-slot="fridge-{i}"></span></div>'
            for i in range(1, fridge_count + 1)
        )
        + "".join(
            f'<div class="m-unit-slot m-unit-drinks"><span class="m-u-tag">D{i}</span><span class="m-u-lbl">Drinks {i}</span><span class="m-u-val" data-unit-slot="drinks-{i}"></span></div>'
            for i in range(1, drinks_count + 1)
        )
        + "".join(
            f'<div class="m-unit-slot m-unit-freezer"><span class="m-u-tag">FZ{i}</span><span class="m-u-lbl">Freezer {i}</span><span class="m-u-val" data-unit-slot="freezer-{i}"></span></div>'
            for i in range(1, freezer_count + 1)
        )
    )

    # Interactive optional unit-name inputs for screen-only print toolbar
    toolbar_inputs = (
        "".join(
            f'<input type="text" class="tb-unit-in" data-target="fridge-{i}" placeholder="Fridge {i} name">'
            for i in range(1, fridge_count + 1)
        )
        + "".join(
            f'<input type="text" class="tb-unit-in" data-target="drinks-{i}" placeholder="Drinks {i} name">'
            for i in range(1, drinks_count + 1)
        )
        + "".join(
            f'<input type="text" class="tb-unit-in" data-target="freezer-{i}" placeholder="Freezer {i} name">'
            for i in range(1, freezer_count + 1)
        )
    )

    # Day-by-day mobile temperature cards (Monday through Sunday)
    fridge_ths = "".join(f'<th class="m-th-fridge">F{i}</th>' for i in range(1, fridge_count + 1))
    fridge_tds = "".join('<td class="m-tcell m-tcell-fridge"><span>°C</span></td>' for _ in range(fridge_count))
    df_ths = (
        "".join(f'<th class="m-th-drinks">D{i}</th>' for i in range(1, drinks_count + 1))
        + "".join(f'<th class="m-th-freezer">FZ{i}</th>' for i in range(1, freezer_count + 1))
    )
    df_tds = (
        "".join('<td class="m-tcell m-tcell-drinks"><span>°C</span></td>' for _ in range(drinks_count))
        + "".join('<td class="m-tcell m-tcell-freezer"><span>°C</span></td>' for _ in range(freezer_count))
    )

    day_cards_html: list[str] = []
    for idx, (day_name, _) in enumerate(DAYS):
        # Clean page break before Monday, Wednesday, Friday, Sunday so 2 days sit cleanly per page
        brk = " m-page-break" if idx in (0, 2, 4, 6) else ""
        day_cards_html.append(
            f"""
            <article class="m-day-card{brk}">
              <div class="m-day-head">
                <span class="m-day-name">{day_name}</span>
                <span class="m-day-date">Date: ____ / ____</span>
              </div>
              <div class="m-sub-lbl m-sub-fridge">Food Fridges — 1 °C to 5 °C (Max 8 °C)</div>
              <table class="m-grid-table">
                <thead>
                  <tr>
                    <th class="m-th-shift">AM/PM</th>
                    {fridge_ths}
                  </tr>
                </thead>
                <tbody>
                  <tr><td class="m-shift m-shift-am">AM</td>{fridge_tds}</tr>
                  <tr><td class="m-shift m-shift-pm">PM</td>{fridge_tds}</tr>
                </tbody>
              </table>
              <div class="m-sub-lbl m-sub-df">Drinks Fridge (1–5 °C) &amp; Freezers (-18 to -22 °C)</div>
              <table class="m-grid-table">
                <thead>
                  <tr>
                    <th class="m-th-shift">AM/PM</th>
                    {df_ths}
                  </tr>
                </thead>
                <tbody>
                  <tr><td class="m-shift m-shift-am">AM</td>{df_tds}</tr>
                  <tr><td class="m-shift m-shift-pm">PM</td>{df_tds}</tr>
                </tbody>
              </table>
              <div class="m-check-rows">
                <div class="m-check-row">
                  <span class="m-cr-badge m-shift-am">AM</span>
                  <span class="m-cr-item">Time (24hr): <strong>___:___</strong></span>
                  <span class="m-cr-item">Initials: <strong>______</strong></span>
                  <span class="m-cr-act">Action? <span class="m-ca-box">Y</span><span class="m-ca-box">N</span></span>
                </div>
                <div class="m-check-row">
                  <span class="m-cr-badge m-shift-pm">PM</span>
                  <span class="m-cr-item">Time (24hr): <strong>___:___</strong></span>
                  <span class="m-cr-item">Initials: <strong>______</strong></span>
                  <span class="m-cr-act">Action? <span class="m-ca-box">Y</span><span class="m-ca-box">N</span></span>
                </div>
              </div>
            </article>
            """
        )

    # 7 Corrective Action Entry Cards (preserving all 7 rows & all 7 columns from Page 2)
    ca_cards_html: list[str] = []
    for n in range(1, 8):
        ca_cards_html.append(
            f"""
            <div class="m-ca-card">
              <div class="m-ca-head">Entry #{n}</div>
              <div class="m-ca-grid-top">
                <div class="m-ca-field"><span>Date &amp; Time</span><div class="m-ca-val"></div></div>
                <div class="m-ca-field"><span>Unit Name / ID</span><div class="m-ca-val"></div></div>
                <div class="m-ca-field m-ca-temp"><span>Reading</span><div class="m-ca-val">°C</div></div>
              </div>
              <div class="m-ca-field m-ca-cause">
                <span>Cause &amp; Immediate Corrective Action Taken</span>
                <div class="m-ca-val m-ca-tall"></div>
              </div>
              <div class="m-ca-grid-bot">
                <div class="m-ca-field"><span>Re-Check Temp &amp; Time</span><div class="m-ca-val"></div></div>
                <div class="m-ca-field m-ca-disc"><span>Food Discarded?</span><div class="m-ca-val"><span class="m-ca-box">Y</span><span class="m-ca-box">N</span></div></div>
                <div class="m-ca-field"><span>Staff &amp; Manager Sign-Off</span><div class="m-ca-val"></div></div>
              </div>
            </div>
            """
        )

    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Spill The Beans{_esc(branch_label)} — Weekly Fridge &amp; Freezer Temperature Check Sheet (Mobile Edition)</title>
<style>
  @page {{
    size: 115mm 204mm;
    margin: 7mm 6mm 11mm 6mm;
    @bottom-left {{
      content: "{footer_brand}";
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 6.6pt;
      font-weight: 800;
      letter-spacing: 0.8px;
      color: #4C6158;
      border-top: 0.8pt solid #D5E2DC;
      padding-top: 2mm;
      margin-bottom: 3mm;
      vertical-align: top;
      white-space: nowrap;
    }}
    @bottom-center {{
      content: "";
      border-top: 0.8pt solid #D5E2DC;
      padding-top: 2mm;
      margin-bottom: 3mm;
      vertical-align: top;
    }}
    @bottom-right {{
      content: "Page " counter(page) " of " counter(pages);
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      font-size: 7.2pt;
      font-weight: 700;
      color: #17231E;
      border-top: 0.8pt solid #D5E2DC;
      padding-top: 2mm;
      margin-bottom: 3mm;
      vertical-align: top;
      white-space: nowrap;
    }}
  }}

  *, *::before, *::after {{ box-sizing: border-box; }}

  html, body {{
    margin: 0;
    padding: 0;
    background: #17231E;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
    color: #17221D;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}

  .screen-toolbar {{
    position: sticky;
    top: 0;
    z-index: 60;
    background: #17231E;
    color: #FDFBF7;
    padding: 10px 14px;
    border-bottom: 2px solid #4A9477;
    font-size: 12.5px;
  }}
  .tb-top {{
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }}
  .tb-title strong {{ color: #C9E0D3; }}
  .tb-actions {{ display: flex; flex-wrap: wrap; gap: 6px; }}
  .tb-btn {{
    background: #2E6F56;
    color: #FFF;
    border: none;
    border-radius: 7px;
    padding: 7px 11px;
    font-weight: 700;
    font-size: 11.5px;
    cursor: pointer;
  }}
  .tb-btn:hover {{ background: #235844; }}
  .tb-btn-sec {{
    background: #23372F;
    border: 1px solid #4A9477;
  }}
  .tb-prefill {{
    display: none;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255,255,255,0.16);
    flex-wrap: wrap;
    gap: 6px;
  }}
  .tb-prefill.open {{ display: flex; }}
  .tb-prefill label {{ width: 100%; font-size: 11px; color: #C9E0D3; font-weight: 700; }}
  .tb-unit-in {{
    background: #23372F;
    border: 1px solid #4A9477;
    color: #FFF;
    border-radius: 5px;
    padding: 4px 7px;
    font-size: 11px;
    width: 115px;
  }}

  .m-root {{
    width: 115mm;
    max-width: 100%;
    margin: 14px auto 32px;
    background: #FFFFFF;
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.42);
    padding: 5mm 5.5mm;
  }}

  .m-page-break {{
    page-break-before: always;
    break-before: page;
  }}

  /* Header Banner */
  .m-header {{
    background: linear-gradient(135deg, #17231E 0%, #23372F 62%, #2E4A3E 100%);
    color: #FDFBF7;
    border-bottom: 3px solid #4A9477;
    border-radius: 8px;
    padding: 4mm 4.5mm 3.8mm 4.5mm;
    margin-bottom: 3.5mm;
    break-inside: avoid;
  }}
  .m-header-top {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3mm;
    margin-bottom: 2.5mm;
  }}
  .stb-brand-lockup {{
    display: inline-flex;
    align-items: center;
    gap: 2.2mm;
  }}
  .stb-brand-name {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 9.6pt;
    font-weight: 700;
    letter-spacing: 0.7px;
    line-height: 1.05;
  }}
  .stb-brand-loc {{
    font-size: 5.8pt;
    font-weight: 800;
    letter-spacing: 1.1px;
    margin-top: 0.4mm;
  }}
  .m-kicker {{
    font-size: 6.4pt;
    font-weight: 800;
    letter-spacing: 0.8px;
    color: #B4DEC9;
    text-transform: uppercase;
    margin-bottom: 1mm;
  }}
  .m-title {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 13.5pt;
    font-weight: 700;
    color: #FDFBF7;
    margin: 0 0 3mm 0;
    line-height: 1.18;
  }}
  .m-meta-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2.4mm;
  }}
  .m-meta-box {{
    background: rgba(255, 255, 255, 0.09);
    border: 1px solid #7BB59D;
    border-radius: 5px;
    padding: 1.6mm 2.4mm;
  }}
  .m-meta-lbl {{
    display: block;
    font-size: 6.2pt;
    font-weight: 800;
    letter-spacing: 0.7px;
    color: #C9E0D3;
    text-transform: uppercase;
    margin-bottom: 0.8mm;
  }}
  .m-meta-val {{
    display: block;
    font-size: 8.2pt;
    color: #D7EFE3;
    min-height: 4.5mm;
    border-bottom: 0.9px solid rgba(215, 239, 227, 0.45);
  }}

  /* Limits Strip */
  .m-limits {{
    display: flex;
    flex-direction: column;
    gap: 2mm;
    margin-bottom: 3.5mm;
  }}
  .m-limit-pill {{
    display: flex;
    align-items: center;
    gap: 2.8mm;
    background: #F4F8F6;
    border: 1px solid #D5E2DC;
    border-radius: 6px;
    padding: 2mm 2.8mm;
    font-size: 8.3pt;
    line-height: 1.32;
    break-inside: avoid;
  }}
  .m-lbadge {{
    flex: 0 0 23mm;
    text-align: center;
    font-size: 6.3pt;
    font-weight: 800;
    letter-spacing: 0.5px;
    color: #FFF;
    padding: 1.1mm 1.5mm;
    border-radius: 4px;
  }}
  .lb-fridge {{ background: #147852; }}
  .lb-freezer {{ background: #225E8A; }}
  .lb-action {{ background: #C0322B; }}
  .lb-honest {{ background: #2E4A3E; }}

  /* Unit Key Grid */
  .m-unit-box {{
    background: #FFFFFF;
    border: 1.3px solid #2E6F56;
    border-radius: 7px;
    overflow: hidden;
    margin-bottom: 3.5mm;
    break-inside: avoid;
  }}
  .m-unit-head {{
    background: #1C2B25;
    color: #D7EFE3;
    font-size: 7.4pt;
    font-weight: 800;
    letter-spacing: 0.7px;
    text-transform: uppercase;
    padding: 1.8mm 3mm;
  }}
  .m-unit-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.6mm;
    padding: 2.4mm;
  }}
  .m-unit-slot {{
    display: flex;
    align-items: center;
    gap: 1.8mm;
    background: #F4F8F6;
    border: 1px solid #D5E2DC;
    border-radius: 4px;
    padding: 1.4mm 2mm;
    font-size: 7.6pt;
  }}
  .m-u-tag {{
    font-size: 6.6pt;
    font-weight: 800;
    color: #FFF;
    padding: 0.5mm 1.4mm;
    border-radius: 3px;
    min-width: 7mm;
    text-align: center;
  }}
  .m-unit-fridge .m-u-tag {{ background: #147852; }}
  .m-unit-drinks .m-u-tag {{ background: #B86E08; }}
  .m-unit-freezer .m-u-tag {{ background: #225E8A; }}
  .m-u-lbl {{ font-weight: 700; color: #17221D; white-space: nowrap; }}
  .m-u-val {{
    flex: 1;
    border-bottom: 0.8px dashed #748A80;
    min-height: 3.6mm;
    font-size: 7.4pt;
    color: #2E6F56;
    font-weight: 700;
  }}

  /* Daily Temperature Cards */
  .m-day-card {{
    background: #FFFFFF;
    border: 1.3px solid #23372F;
    border-radius: 7px;
    overflow: hidden;
    margin-bottom: 4.5mm;
    break-inside: avoid;
  }}
  .m-day-head {{
    background: #17231E;
    color: #FDFBF7;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2mm 3.2mm;
  }}
  .m-day-name {{
    font-size: 9.8pt;
    font-weight: 800;
    letter-spacing: 0.3px;
  }}
  .m-day-date {{
    font-size: 8pt;
    color: #C9E0D3;
    font-weight: 600;
  }}
  .m-sub-lbl {{
    font-size: 6.9pt;
    font-weight: 800;
    letter-spacing: 0.4px;
    padding: 1.2mm 3mm;
    color: #FFF;
  }}
  .m-sub-fridge {{ background: #2E6F56; }}
  .m-sub-df {{ background: #225E8A; }}

  .m-grid-table {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }}
  .m-grid-table th {{
    font-size: 7.2pt;
    font-weight: 800;
    padding: 1.2mm 1mm;
    border: 0.7px solid #C4D9CE;
    text-align: center;
  }}
  .m-th-shift {{ width: 12mm; background: #EAF2EE; color: #17231E; }}
  .m-th-fridge {{ background: #E6F5EE; color: #147852; }}
  .m-th-drinks {{ background: #FEF4E2; color: #B86E08; }}
  .m-th-freezer {{ background: #E8F2FA; color: #225E8A; }}

  .m-grid-table td {{
    border: 0.7px solid #C4D9CE;
    height: 8.5mm;
    padding: 0.8mm 1.2mm;
    vertical-align: bottom;
  }}
  .m-shift {{
    text-align: center;
    vertical-align: middle !important;
    font-size: 7.5pt;
    font-weight: 800;
  }}
  .m-shift-am {{ background: #EAF2EE; color: #2E6F56; }}
  .m-shift-pm {{ background: #F4F8F6; color: #23372F; }}
  .m-tcell {{
    text-align: right;
    background: #FFFFFF;
  }}
  .m-tcell span {{
    font-size: 6.8pt;
    color: #748A80;
    font-weight: 600;
  }}

  .m-check-rows {{
    background: #F4F8F6;
    border-top: 1px solid #C4D9CE;
    padding: 1.6mm 2.5mm;
    display: flex;
    flex-direction: column;
    gap: 1.4mm;
  }}
  .m-check-row {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 2mm;
    font-size: 7.4pt;
    color: #17221D;
  }}
  .m-cr-badge {{
    font-size: 6.8pt;
    font-weight: 800;
    padding: 0.5mm 1.8mm;
    border-radius: 3px;
    border: 0.7px solid #BACDC4;
  }}
  .m-cr-item strong {{ color: #748A80; font-weight: 600; }}
  .m-cr-act {{ white-space: nowrap; font-weight: 700; }}
  .m-ca-box {{
    display: inline-block;
    border: 0.9px solid #4C6158;
    border-radius: 3px;
    padding: 0.2mm 1.3mm;
    font-size: 6.8pt;
    font-weight: 800;
    margin-left: 0.8mm;
    background: #FFF;
  }}

  /* Protocol & Manager Verification Cards */
  .m-card {{
    background: #F4F8F6;
    border: 1.3px solid #BACDC4;
    border-radius: 7px;
    padding: 3.4mm 4mm;
    margin-bottom: 3.5mm;
    break-inside: avoid;
  }}
  .m-card-alert {{
    background: #FCEBEC;
    border-color: #C0322B;
    border-left: 4px solid #C0322B;
  }}
  .m-card-title {{
    font-size: 9pt;
    font-weight: 800;
    color: #17231E;
    margin-bottom: 2mm;
  }}
  .m-card-alert .m-card-title {{ color: #C0322B; }}
  .m-list {{
    margin: 0;
    padding-left: 4.5mm;
    font-size: 8.4pt;
    line-height: 1.4;
    color: #17221D;
  }}
  .m-list li {{ margin-bottom: 1.5mm; }}
  .m-list li:last-child {{ margin-bottom: 0; }}
  .m-note {{
    font-size: 8.3pt;
    line-height: 1.38;
    color: #17221D;
    margin: 0 0 3mm 0;
  }}
  .m-mgr-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3mm 4mm;
  }}
  .m-mgr-grid .m-sig-field:last-child {{ grid-column: 1 / -1; }}
  .m-sig-line {{
    border-bottom: 1.1px solid #23372F;
    height: 6.2mm;
  }}
  .m-sig-lbl {{
    font-size: 7pt;
    font-weight: 700;
    color: #4C6158;
    margin-top: 0.7mm;
  }}

  /* Section 1: Corrective Action Entry Cards */
  .m-sec-title {{
    font-size: 9.8pt;
    font-weight: 800;
    color: #17231E;
    margin: 0 0 1mm 0;
  }}
  .m-sec-sub {{
    font-size: 7.9pt;
    color: #4C6158;
    line-height: 1.35;
    margin: 0 0 3mm 0;
  }}
  .m-ca-card {{
    border: 1.1px solid #BACDC4;
    border-radius: 6px;
    overflow: hidden;
    margin-bottom: 2.8mm;
    background: #FFFFFF;
    break-inside: avoid;
  }}
  .m-ca-head {{
    background: #1C2B25;
    color: #D7EFE3;
    font-size: 7.1pt;
    font-weight: 800;
    padding: 1.1mm 2.8mm;
    letter-spacing: 0.5px;
    text-transform: uppercase;
  }}
  .m-ca-grid-top {{
    display: grid;
    grid-template-columns: 1fr 1.1fr 0.6fr;
    border-bottom: 0.7px solid #D5E2DC;
  }}
  .m-ca-grid-bot {{
    display: grid;
    grid-template-columns: 1fr 0.72fr 1fr;
    border-top: 0.7px solid #D5E2DC;
  }}
  .m-ca-field {{
    padding: 1.3mm 2.2mm;
    border-right: 0.7px solid #D5E2DC;
  }}
  .m-ca-field:last-child {{ border-right: none; }}
  .m-ca-field > span {{
    display: block;
    font-size: 6.2pt;
    font-weight: 800;
    color: #4C6158;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    margin-bottom: 0.8mm;
  }}
  .m-ca-val {{
    min-height: 5.2mm;
    font-size: 7.6pt;
    color: #748A80;
  }}
  .m-ca-tall {{ min-height: 9mm; }}
  .m-ca-temp .m-ca-val {{ text-align: right; }}
  .m-ca-disc .m-ca-val {{ text-align: center; }}

  /* Panels for Sections 2 & 3 */
  .m-panel {{
    background: #FFFFFF;
    border: 1.3px solid #1C2B25;
    border-radius: 7px;
    overflow: hidden;
    margin-bottom: 2.4mm;
    break-inside: avoid;
  }}
  .m-panel-head {{
    background: #1C2B25;
    color: #D7EFE3;
    font-size: 7.6pt;
    font-weight: 800;
    letter-spacing: 0.6px;
    text-transform: uppercase;
    padding: 1.6mm 3mm;
  }}
  .m-panel-body {{
    padding: 2.2mm 2.8mm;
    display: flex;
    flex-direction: column;
    gap: 1.8mm;
  }}
  .m-probe-table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 7.4pt;
  }}
  .m-probe-table th {{
    background: #EAF2EE;
    color: #17231E;
    font-weight: 800;
    font-size: 6.6pt;
    padding: 1.2mm 1.1mm;
    border: 0.8px solid #BACDC4;
    text-align: center;
  }}
  .m-probe-table td {{
    border: 0.8px solid #BACDC4;
    padding: 1.3mm 1.3mm;
    text-align: center;
    background: #FFF;
  }}
  .m-probe-table td:first-child {{
    text-align: left;
    font-weight: 700;
    background: #F4F8F6;
  }}
  .m-tip {{
    font-size: 7.6pt;
    line-height: 1.34;
    color: #17221D;
    background: #EAF2EE;
    border-left: 3.5px solid #2E6F56;
    padding: 1.7mm 2.5mm;
    border-radius: 0 5px 5px 0;
  }}
  .m-notes-box {{
    border: 0.9px solid #BACDC4;
    border-radius: 5px;
    padding: 1.6mm 2.5mm;
    min-height: 10mm;
    font-size: 7.4pt;
    color: #4C6158;
    background: #FFFFFF;
  }}

  /* Fridge Shelf Order List */
  .m-shelf-list {{
    display: flex;
    flex-direction: column;
    gap: 1.3mm;
  }}
  .m-shelf-item {{
    display: grid;
    grid-template-columns: 22mm 1fr;
    grid-template-rows: auto auto;
    gap: 0.4mm 2.2mm;
    align-items: center;
    padding: 1.3mm 2.2mm;
    background: #F4F8F6;
    border: 0.8px solid #D5E2DC;
    border-radius: 5px;
  }}
  .m-shelf-tag {{
    grid-row: 1 / span 2;
    font-size: 6.4pt;
    font-weight: 800;
    color: #FFF;
    text-align: center;
    padding: 1mm 1.2mm;
    border-radius: 3.5px;
    letter-spacing: 0.3px;
  }}
  .st-rte {{ background: #147852; }}
  .st-dairy {{ background: #225E8A; }}
  .st-cooked {{ background: #2E6F56; }}
  .st-raw {{ background: #C0322B; }}
  .st-veg {{ background: #4C6158; }}
  .m-shelf-item strong {{
    grid-column: 2;
    font-size: 8.3pt;
    color: #17221D;
  }}
  .m-shelf-ex {{
    grid-column: 2;
    font-size: 7.5pt;
    color: #4C6158;
    line-height: 1.28;
  }}

  .m-retain-strip {{
    background: #EAF2EE;
    border: 1px solid #C4D9CE;
    border-radius: 6px;
    padding: 2.2mm 3mm;
    font-size: 7.5pt;
    line-height: 1.38;
    color: #17221D;
    break-inside: avoid;
  }}

  @media print {{
    html, body {{ background: #FFFFFF !important; }}
    .screen-toolbar {{ display: none !important; }}
    .m-root {{
      width: auto !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      overflow: visible !important;
    }}
  }}
</style>
</head>
<body>
  <div class="screen-toolbar">
    <div class="tb-top">
      <div class="tb-title">
        <strong>Spill The Beans{_esc(branch_label)}</strong> · Weekly Fridge &amp; Freezer Temp Check Sheet (Mobile Portrait Edition)
      </div>
      <div class="tb-actions">
        <button type="button" class="tb-btn tb-btn-sec" onclick="togglePrefill()">✏️ Pre-Fill Units</button>
        <button type="button" class="tb-btn tb-btn-sec" onclick="clearPrefill()">↺ Reset</button>
        <button type="button" class="tb-btn" onclick="window.print()">📱 Print / Save Mobile PDF</button>
      </div>
    </div>
    <div class="tb-prefill" id="tbPrefill">
      <label>Optional unit labels (leave blank to write by hand):</label>
      {toolbar_inputs}
    </div>
  </div>

  <main class="m-root">
    <!-- PAGE 1: HEADER, LIMITS & UNIT DIRECTORY -->
    <header class="m-header">
      <div class="m-header-top">
        {svg_brand_logo(compact=True, dark_bg=True, branch=branch)}
      </div>
      <div class="m-kicker">{_esc(cfg["kicker_p1"])}</div>
      <h1 class="m-title">Weekly Fridge &amp; Freezer Temperature Check Sheet</h1>
      <div class="m-meta-grid">
        <div class="m-meta-box">
          <span class="m-meta-lbl">Week Commencing</span>
          <span class="m-meta-val" style="border-bottom:none;">____ / ____ / 20____</span>
        </div>
        <div class="m-meta-box">
          <span class="m-meta-lbl">Thermometer / Probe ID</span>
          <span class="m-meta-val"></span>
        </div>
      </div>
    </header>

    <div class="m-limits">
      <div class="m-limit-pill">
        <span class="m-lbadge lb-fridge">FOOD &amp; DRINKS</span>
        <div><strong>Target: 1 °C – 5 °C</strong><br>Legal Max: <strong>8 °C</strong></div>
      </div>
      <div class="m-limit-pill">
        <span class="m-lbadge lb-freezer">FREEZERS</span>
        <div><strong>Target: -18 °C to -22 °C</strong><br>Action if warmer than <strong>-15 °C</strong></div>
      </div>
      <div class="m-limit-pill">
        <span class="m-lbadge lb-action">IF OUT OF RANGE</span>
        <div>Circle reading, circle <strong>Action = Y</strong>, alert Manager &amp; log in Corrective Action Log.</div>
      </div>
      <div class="m-limit-pill">
        <span class="m-lbadge lb-honest">DUE DILIGENCE</span>
        <div>Check <strong>AM &amp; PM</strong> daily. Record actual reading — <strong>NEVER falsify</strong>.</div>
      </div>
    </div>

    <div class="m-unit-box">
      <div class="m-unit-head">Unit Name / ID Key (Food Fridges, Drinks &amp; Freezers)</div>
      <div class="m-unit-grid">
        {unit_key_items}
      </div>
    </div>

    <!-- DAILY TEMPERATURE LOG CARDS (MONDAY TO SUNDAY) -->
    {"".join(day_cards_html)}

    <!-- PROTOCOL & WEEKLY MANAGER VERIFICATION -->
    <div class="m-card m-card-alert">
      <div class="m-card-title">Corrective Action Protocol (HACCP Principle 5)</div>
      <ul class="m-list">
        <li><strong>Fridge 5.1 °C – 8 °C:</strong> Check door seal, defrost cycle, &amp; fan airflow (do not overload). Re-check in <strong>20–30 mins</strong>.</li>
        <li><strong>Fridge above 8 °C:</strong> Alert Café Manager immediately, probe food core temp, move safe stock (&le;8 °C) to a working chiller, and <strong>discard high-risk food held &gt;8 °C for over 4 hours</strong>.</li>
        <li><strong>Freezer above -15 °C:</strong> Check power &amp; seals; move hard-frozen stock if failing. Thawed food must be treated as fresh (use within 24 hrs) — <strong>never refreeze</strong>.</li>
      </ul>
    </div>

    <div class="m-card">
      <div class="m-card-title">Weekly Manager / Supervisor Verification (HACCP Principle 6)</div>
      <p class="m-note">I have reviewed all AM/PM readings for this week, confirmed any out-of-range temperatures have documented corrective actions in the Corrective Action Log, and verified records are complete.</p>
      <div class="m-mgr-grid">
        <div class="m-sig-field">
          <div class="m-sig-line"></div>
          <div class="m-sig-lbl">Manager Name</div>
        </div>
        <div class="m-sig-field">
          <div class="m-sig-line"></div>
          <div class="m-sig-lbl">Signature</div>
        </div>
        <div class="m-sig-field">
          <div class="m-sig-line"></div>
          <div class="m-sig-lbl">Date</div>
        </div>
      </div>
    </div>

    <div class="m-retain-strip">
      <strong>{premises}</strong> · Documented Food Safety Management System (FSS CookSafe)<br>
      Retain completed sheets in CookSafe Binder for minimum <strong>12 months</strong>.
    </div>

    <!-- PART 2: CORRECTIVE ACTION LOG -->
    <header class="m-header m-page-break">
      <div class="m-header-top">
        {svg_brand_logo(compact=True, dark_bg=True, branch=branch)}
      </div>
      <div class="m-kicker">{_esc(cfg["kicker_p2"])}</div>
      <h1 class="m-title">Corrective Action Log, Probe Check &amp; Storage Guide</h1>
      <div class="m-meta-grid">
        <div class="m-meta-box">
          <span class="m-meta-lbl">Week Commencing</span>
          <span class="m-meta-val" style="border-bottom:none;">____ / ____ / 20____</span>
        </div>
        <div class="m-meta-box">
          <span class="m-meta-lbl">Engineer / Maintenance Call Ref</span>
          <span class="m-meta-val"></span>
        </div>
      </div>
    </header>

    <h2 class="m-sec-title">1. Out-of-Range Temperature &amp; Equipment Fault Corrective Action Log</h2>
    <p class="m-sec-sub">Complete a row whenever any fridge reads &gt;5 °C (persistent) / &gt;8 °C, any freezer reads &gt;-15 °C, or a unit/seal fault occurs.</p>

    {"".join(ca_cards_html)}

    <!-- SECTION 2 & 3: PROBE CALIBRATION & FRIDGE SHELF ORDER -->
    <div class="m-panel m-page-break">
      <div class="m-panel-head">2. Weekly Probe / Thermometer Accuracy Check</div>
      <div class="m-panel-body">
        <table class="m-probe-table">
          <thead>
            <tr>
              <th>Calibration Test</th>
              <th>Safe Tolerance</th>
              <th>Date</th>
              <th>Reading</th>
              <th>P / F</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Ice-Water Slurry (0 °C)</td>
              <td>-1 °C to +1 °C</td>
              <td></td>
              <td>&nbsp;&nbsp;&nbsp;°C</td>
              <td>P / F</td>
            </tr>
            <tr>
              <td>Boiling Water (100 °C)</td>
              <td>99 °C to 101 °C</td>
              <td></td>
              <td>&nbsp;&nbsp;&nbsp;°C</td>
              <td>P / F</td>
            </tr>
          </tbody>
        </table>
        <div class="m-tip">
          <strong>Sanitise before &amp; after every food probe</strong> using food-safe probe wipes. If a thermometer is outside &plusmn;1 °C tolerance, tag it <em>"DO NOT USE"</em>, replace battery or recalibrate, and use backup probe.
        </div>
        <div class="m-notes-box">
          <strong>Maintenance / Seal / Defrost Notes:</strong>
        </div>
      </div>
    </div>

    <div class="m-panel">
      <div class="m-panel-head">3. Fridge Loading &amp; Shelf Order Reminder</div>
      <div class="m-panel-body">
        <div class="m-shelf-list">
          <div class="m-shelf-item">
            <span class="m-shelf-tag st-rte">TOP SHELF</span>
            <strong>Ready-to-Eat</strong>
            <span class="m-shelf-ex">Pastries, sandwiches, salads, covered desserts</span>
          </div>
          <div class="m-shelf-item">
            <span class="m-shelf-tag st-dairy">UPPER MID</span>
            <strong>Dairy &amp; Eggs</strong>
            <span class="m-shelf-ex">Milk, cream, cheeses, butter, plant milks</span>
          </div>
          <div class="m-shelf-item">
            <span class="m-shelf-tag st-cooked">LOWER MID</span>
            <strong>Cooked / Prep</strong>
            <span class="m-shelf-ex">Cooked meats, cooled sauces, date-labelled prep</span>
          </div>
          <div class="m-shelf-item">
            <span class="m-shelf-tag st-raw">BOTTOM</span>
            <strong>Raw Meat / Poultry</strong>
            <span class="m-shelf-ex">Sealed leakproof containers only (never above RTE)</span>
          </div>
          <div class="m-shelf-item">
            <span class="m-shelf-tag st-veg">CRISPER / SEP</span>
            <strong>Dirty Veg &amp; Salad</strong>
            <span class="m-shelf-ex">Unwashed veg below clean produce; never block fan</span>
          </div>
        </div>
        <div class="m-tip">
          <strong>Golden Rules:</strong> Never place hot food into a fridge. Keep doors shut between orders. Check <strong>Use-By dates</strong> daily (Listeria can still grow slowly at fridge temperatures).
        </div>
      </div>
    </div>

    <div class="m-retain-strip">
      <strong>{premises}</strong> · Local Authority: {local_eho}
    </div>
  </main>

  <script>
    function togglePrefill() {{
      document.getElementById('tbPrefill').classList.toggle('open');
    }}
    function clearPrefill() {{
      document.querySelectorAll('.tb-unit-in').forEach(function (inp) {{
        inp.value = '';
        var slot = document.querySelector('[data-unit-slot="' + inp.dataset.target + '"]');
        if (slot) slot.textContent = '';
      }});
    }}
    document.querySelectorAll('.tb-unit-in').forEach(function (inp) {{
      inp.addEventListener('input', function () {{
        var slot = document.querySelector('[data-unit-slot="' + inp.dataset.target + '"]');
        if (slot) slot.textContent = inp.value.trim();
      }});
    }});
  </script>
</body>
</html>
"""


def _find_edge_or_chrome() -> str | None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    for cmd in ("msedge", "chrome"):
        found = shutil.which(cmd)
        if found:
            return found
    return None


def generate_temp_check_sheet(
    fridge_count: int = 5,
    drinks_count: int = 2,
    freezer_count: int = 3,
    generate_pdf: bool = True,
    open_after: bool = False,
    open_html: bool = False,
    branch: str = "Battlefield",
    mobile: bool = False,
) -> dict[str, Any]:
    cfg = _branch_config(branch)
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    prefix = f"Spill_The_Beans_{cfg['slug']}_" if cfg["slug"] else "Spill_The_Beans_"
    mobile_suffix = "_Mobile" if mobile else ""
    html_path = EXPORTS_DIR / f"{prefix}Fridge_Freezer_Temp_Check_Sheet{mobile_suffix}.html"
    pdf_path = EXPORTS_DIR / f"{prefix}Fridge_Freezer_Temp_Check_Sheet{mobile_suffix}.pdf"

    if mobile:
        html_content = build_check_sheet_mobile_html(
            fridge_count=fridge_count,
            drinks_count=drinks_count,
            freezer_count=freezer_count,
            branch=branch,
        )
    else:
        html_content = build_check_sheet_html(
            fridge_count=fridge_count,
            drinks_count=drinks_count,
            freezer_count=freezer_count,
            branch=branch,
        )
    tmp_html = html_path.with_suffix(".html.tmp")
    tmp_html.write_text(html_content, encoding="utf-8")
    tmp_html.replace(html_path)

    result: dict[str, Any] = {
        "ok": True,
        "mobile": mobile,
        "html_path": str(html_path),
        "pdf_path": None,
        "pdf_ok": False,
        "pdf_error": None,
        "opened": None,
    }

    if generate_pdf:
        browser = _find_edge_or_chrome()
        if not browser:
            result["pdf_error"] = "Microsoft Edge or Google Chrome not found for PDF export."
        else:
            file_url = html_path.resolve().as_uri()
            tmp_profile = tempfile.mkdtemp(prefix="stb_temp_pdf_")
            tmp_pdf = pdf_path.with_suffix(".pdf.tmp")
            cmd = [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--no-first-run",
                "--disable-extensions",
                "--disable-background-networking",
                f"--user-data-dir={tmp_profile}",
                "--print-to-pdf-no-header",
                f"--print-to-pdf={tmp_pdf.resolve()}",
                file_url,
            ]
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
                if not (tmp_pdf.exists() and tmp_pdf.stat().st_size > 5_000):
                    cmd[1] = "--headless"
                    subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)

                if tmp_pdf.exists() and tmp_pdf.stat().st_size > 5_000:
                    try:
                        tmp_pdf.replace(pdf_path)
                        result["pdf_path"] = str(pdf_path)
                        result["pdf_ok"] = True
                    except PermissionError:
                        # Existing PDF is open in a viewer; keep a timestamped copy so nothing fails.
                        import datetime as _dt
                        stamp = _dt.datetime.now().strftime("%Y%m%d_%H%M%S")
                        alt_pdf = EXPORTS_DIR / f"{prefix}Fridge_Freezer_Temp_Check_Sheet_{stamp}.pdf"
                        tmp_pdf.replace(alt_pdf)
                        result["pdf_path"] = str(alt_pdf)
                        result["pdf_ok"] = True
                else:
                    result["pdf_error"] = (proc.stderr or proc.stdout or "Failed to write PDF").strip()[:300]
            except Exception as exc:
                result["pdf_error"] = str(exc)
            finally:
                if tmp_pdf.exists():
                    try:
                        tmp_pdf.unlink()
                    except Exception:
                        pass
                shutil.rmtree(tmp_profile, ignore_errors=True)

    if open_after:
        target = html_path if (open_html or not result["pdf_ok"]) else Path(result["pdf_path"])
        try:
            os.startfile(str(target))
            result["opened"] = str(target)
        except Exception as exc:
            result["open_error"] = str(exc)

    return result


if __name__ == "__main__":
    import sys
    raw_args = sys.argv[1:]
    args = set(raw_args)
    open_after = "--no-open" not in args
    open_html = "--html" in args
    mobile_only = "--mobile" in args
    all_formats = "--all-formats" in args
    formats = [False, True] if all_formats else [mobile_only]
    if "--all-branches" in args:
        results = [
            generate_temp_check_sheet(
                generate_pdf=True,
                open_after=(open_after and b == "Shawlands" and m == formats[-1]),
                open_html=open_html,
                branch=b,
                mobile=m,
            )
            for b in ("Battlefield", "Shawlands")
            for m in formats
        ]
        print(json.dumps(results, indent=2))
    else:
        branch_arg = "Battlefield"
        if "--branch" in raw_args:
            idx = raw_args.index("--branch")
            if idx + 1 < len(raw_args):
                branch_arg = raw_args[idx + 1]
        elif "--shawlands" in args:
            branch_arg = "Shawlands"
        results = [
            generate_temp_check_sheet(
                generate_pdf=True,
                open_after=open_after,
                open_html=open_html,
                branch=branch_arg,
                mobile=m,
            )
            for m in formats
        ]
        print(json.dumps(results[0] if len(results) == 1 else results, indent=2))
        if len(results) == 1:
            res = results[0]
            if res.get("opened"):
                print(f"\nOpened: {res['opened']}")
            elif not open_after:
                print(f"\nSaved PDF:  {res.get('pdf_path')}")
                print(f"Saved HTML: {res.get('html_path')}")
