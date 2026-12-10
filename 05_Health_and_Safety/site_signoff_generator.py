"""
Spill The Beans — Standalone Site Reference & Staff Sign-Off Generator
Creates a publication-grade, 1-page landscape A4, Spill The Beans branded
Site Emergency Reference & Staff Handbook Sign-Off sheet (HTML + PDF via Edge)
for both Battlefield and Shawlands branches.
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
            "kicker": "SPILL THE BEANS SHAWLANDS · DUE DILIGENCE RECORD",
            "is_shawlands": True,
            "accent_dark": "#4A9477",
            "accent_light": "#2E6F56",
            "sub_dark": "#C9E0D3",
            "sub_light": "#3E6B58",
        }
    return {
        "name": "Battlefield",
        "slug": "Battlefield",
        "loc_upper": "BATTLEFIELD · GLASGOW",
        "premises_full": "Spill The Beans Battlefield Ltd, Battlefield, Glasgow",
        "kicker": "SPILL THE BEANS BATTLEFIELD · DUE DILIGENCE RECORD",
        "is_shawlands": False,
        "accent_dark": "#4A9477",
        "accent_light": "#2E6F56",
        "sub_dark": "#C9E0D3",
        "sub_light": "#3E6B58",
    }


def _load_quick_ref(branch: str = "Battlefield") -> dict[str, str]:
    cfg = _branch_config(branch)
    defaults = {
        "premises": cfg["premises_full"],
        "firstAider": "Café Manager (confirm on daily rota)",
        "fireAssembly": "Across the street / designated pavement assembly point clear of entrance",
        "shutoffs": "Confirm Gas, Water & Main Electric Fuseboard locations during Day-1 induction",
        "localEho": "Glasgow City Council Environmental Health (0141 287 1059) / Food Standards Scotland",
        "nearestAe": "Queen Elizabeth University Hospital A&E (1345 Govan Rd, G51 4TF) · NHS 24: 111 · Emergency: 999",
        "gasEmergency": "National Gas Emergency Service: 0800 111 999",
    }
    if HS_STATE_FILE.exists():
        try:
            data = json.loads(HS_STATE_FILE.read_text(encoding="utf-8"))
            qr = data.get("quickRef") or {}
            for k in defaults:
                if qr.get(k):
                    defaults[k] = str(qr[k])
        except Exception:
            pass
    if cfg["is_shawlands"]:
        defaults["premises"] = cfg["premises_full"]
        if "battlefield" in defaults.get("fireAssembly", "").lower():
            defaults["fireAssembly"] = "Confirm designated Shawlands assembly point on Day-1 induction"
    return defaults


def svg_brand_logo(compact: bool = True, dark_bg: bool = False, branch: str = "Battlefield") -> str:
    cfg = _branch_config(branch)
    fg = "#FDFBF7" if dark_bg else "#2A1C16"
    sub = cfg["sub_dark"] if dark_bg else cfg["sub_light"]
    accent = cfg["accent_dark"] if dark_bg else cfg["accent_light"]
    box_fill = accent if dark_bg else "#1E2E27"
    apron_fill = "#1E2E27" if dark_bg else accent
    wave_fill = "#C9E0D3"
    h = 28 if compact else 38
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


SHAWLANDS_THEME_CSS = """
  .stb-screen-toolbar { border-bottom-color: #4A9477; }
  .stb-screen-toolbar strong { color: #B4DEC9; }
  .stb-screen-toolbar button { background: #2E6F56; }
  .stb-screen-toolbar button:hover { background: #235844; }
  .stb-mod-banner {
    background: linear-gradient(135deg, #17231E 0%, #23372F 60%, #2E4A3E 100%);
    border-bottom-color: #4A9477;
  }
  .stb-mod-kicker { color: #B4DEC9; }
  .stb-ref-card { border-left-color: #2E6F56; }
  .stb-ref-lbl { color: #2E6F56; }
  .stb-note-strip { border-left-color: #2E6F56; background: #EAF2EE; }
  .stb-sign-table thead th { background: #1C2B25; }
  .stb-focus-box { border-color: #2E6F56; background: #F4F8F6; }
"""


def _build_mobile_signoff_css(branch: str = "Battlefield") -> str:
    cfg = _branch_config(branch)
    footer_brand = f"SPILL THE BEANS · {cfg['loc_upper']}"
    return f"""
  /* ==================== MOBILE PORTRAIT EDITION (115mm x 204mm) ==================== */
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

  html, body {{
    background: #17231E;
    color: #17221D;
  }}

  .stb-screen-toolbar {{
    background: #17231E;
    padding: 10px 14px;
    flex-wrap: wrap;
    font-size: 12.5px;
  }}

  .sheet-wrap {{
    display: block;
    width: 115mm;
    max-width: 100%;
    margin: 14px auto 32px;
    padding: 0;
  }}

  .stb-page {{
    width: 100% !important;
    height: auto !important;
    display: block !important;
    overflow: visible !important;
    background: #FFFFFF !important;
    border-radius: 10px;
  }}

  .stb-col-left,
  .stb-col-right {{
    width: 100% !important;
    height: auto !important;
    background: transparent !important;
    border: none !important;
    display: block !important;
  }}

  .stb-col-right {{
    page-break-before: always;
    break-before: page;
  }}

  .stb-mod-banner {{
    border-radius: 8px;
    padding: 4.5mm 5mm 4.2mm 5mm !important;
    margin-bottom: 4mm;
  }}
  .stb-mod-kicker {{
    font-size: 6.8pt !important;
    letter-spacing: 1px;
  }}
  .stb-mod-course {{
    font-size: 15pt !important;
  }}
  .stb-mod-title {{
    font-size: 9.4pt !important;
    color: #D7EFE3 !important;
    margin-top: 1.2mm;
  }}

  .stb-left-body,
  .stb-right-body {{
    padding: 0 !important;
    display: block !important;
  }}

  .stb-h3 {{
    font-size: 12.4pt !important;
    color: #17231E !important;
    margin: 0 0 1.8mm 0 !important;
  }}
  .stb-h4 {{
    font-size: 10.6pt !important;
    color: #17231E !important;
    margin: 0 0 1.6mm 0 !important;
  }}
  .stb-p {{
    font-size: 9.2pt !important;
    line-height: 1.42 !important;
    color: #17221D !important;
    margin: 0 0 2.8mm 0 !important;
  }}

  .stb-ref-grid {{
    display: grid !important;
    grid-template-columns: 1fr !important;
    gap: 2.2mm !important;
  }}
  .stb-ref-card {{
    background: #F4F8F6 !important;
    border: 1px solid #D5E2DC !important;
    border-left: 3.5px solid #2E6F56 !important;
    border-radius: 6px;
    padding: 2.4mm 3.4mm !important;
    min-height: 0 !important;
    break-inside: avoid;
  }}
  .stb-ref-lbl {{
    font-size: 6.8pt !important;
    color: #2E6F56 !important;
    margin-bottom: 0.7mm !important;
  }}
  .stb-ref-card strong {{
    font-size: 9pt !important;
    line-height: 1.32 !important;
    color: #17221D !important;
  }}
  .stb-ref-sub {{
    font-size: 8.1pt !important;
    color: #4C6158 !important;
    margin-top: 0.9mm !important;
    line-height: 1.3 !important;
  }}

  .stb-note-strip {{
    margin-top: 3.2mm !important;
    background: #EAF2EE !important;
    border: 1px solid #C4D9CE !important;
    border-left: 3.5px solid #2E6F56 !important;
    border-radius: 6px;
    padding: 2.8mm 3.6mm !important;
    font-size: 8.6pt !important;
    line-height: 1.38 !important;
    color: #17221D !important;
    break-inside: avoid;
  }}

  .stb-sign-table {{
    border: 1.2px solid #BACDC4 !important;
    font-size: 8.3pt !important;
    background: #FFFFFF !important;
  }}
  .stb-sign-table thead th {{
    background: #1C2B25 !important;
    color: #FDFBF7 !important;
    font-size: 7.5pt !important;
    padding: 1.7mm 2.3mm !important;
  }}
  .stb-sign-table tbody td {{
    padding: 1.5mm 2.3mm !important;
    border-top: 1px solid #D5E2DC !important;
    border-right: 1px solid #D5E2DC !important;
    color: #17221D !important;
    line-height: 1.26;
  }}
  .stb-sign-table tbody tr:nth-child(even) td {{
    background: #F4F8F6 !important;
  }}

  .stb-focus-box {{
    margin-top: 3mm !important;
    background: #F4F8F6 !important;
    border: 1.4px solid #2E6F56 !important;
    border-radius: 7px;
    padding: 2.8mm 3.6mm !important;
    break-inside: avoid;
  }}
  .stb-focus-box .stb-p {{
    font-size: 8.2pt !important;
    line-height: 1.36 !important;
    margin-bottom: 1.4mm !important;
  }}

  .stb-sig-grid {{
    display: grid !important;
    grid-template-columns: 1fr 1fr !important;
    gap: 2.4mm 4mm !important;
    margin-top: 1.5mm !important;
  }}
  .stb-sig-line {{
    border-bottom: 1.2px solid #23372F !important;
    height: 6mm !important;
  }}
  .stb-sig-field span {{
    font-size: 7pt !important;
    color: #4C6158 !important;
    margin-top: 0.7mm !important;
  }}

  .stb-footer {{
    display: none !important;
  }}

  @media screen {{
    .stb-col-left,
    .stb-col-right {{
      padding: 5mm 5.5mm !important;
    }}
    .stb-col-right {{
      border-top: 2px dashed #D5E2DC !important;
    }}
  }}

  @media print {{
    html, body {{
      background: #FFFFFF !important;
    }}
    .sheet-wrap {{
      width: auto !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
    }}
    .stb-page {{
      box-shadow: none !important;
      border-radius: 0 !important;
    }}
  }}
"""


def build_signoff_html(
    branch: str = "Battlefield",
    quick_ref: dict[str, str] | None = None,
    mobile: bool = False,
) -> str:
    cfg = _branch_config(branch)
    qr = quick_ref or _load_quick_ref(branch=branch)
    branch_css = SHAWLANDS_THEME_CSS
    mobile_css = _build_mobile_signoff_css(branch=branch) if mobile else ""
    edition_tag = "Mobile Portrait Edition" if mobile else "Landscape A4"
    btn_label = "📱 Print / Save Mobile PDF" if mobile else "🖨️ Print / Save as PDF (Landscape A4)"

    return f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Spill The Beans ({_esc(cfg["name"])}) — Site Reference &amp; Staff Sign-Off</title>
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
    background: #2C221D;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
    color: #241914;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }}

  .stb-screen-toolbar {{
    position: sticky;
    top: 0;
    z-index: 50;
    background: #1C130F;
    color: #FDFBF7;
    padding: 10px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 2px solid #B8602E;
    font-size: 13px;
  }}
  .stb-screen-toolbar strong {{ color: #F4C796; }}
  .stb-screen-toolbar button {{
    background: #B8602E;
    color: #FFF;
    border: none;
    border-radius: 7px;
    padding: 7px 14px;
    font-weight: 700;
    font-size: 12.5px;
    cursor: pointer;
  }}
  .stb-screen-toolbar button:hover {{ background: #9C4E22; }}

  .sheet-wrap {{
    display: flex;
    justify-content: center;
    padding: 20px 0 36px;
  }}

  .stb-page {{
    width: 297mm;
    height: 210mm;
    position: relative;
    overflow: hidden;
    background: #FDFBF7;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.42);
    display: grid;
    grid-template-columns: 50% 50%;
  }}

  .stb-col-left {{
    background: linear-gradient(145deg, #FDFBF7 0%, #FDFBF7 65%, #F6F1EA 100%);
    display: flex;
    flex-direction: column;
    height: 210mm;
  }}

  .stb-col-right {{
    background: #EFE8DC;
    height: 210mm;
    border-left: 1px solid #DFD4C4;
    display: flex;
    flex-direction: column;
  }}

  .stb-mod-banner {{
    background: linear-gradient(135deg, #2A1C16 0%, #4A2E20 100%);
    color: #FDFBF7;
    padding: 5.5mm 10.5mm 5mm 10.5mm;
    border-bottom: 3px solid #B8602E;
  }}
  .stb-mod-kicker {{
    font-size: 7.2pt;
    font-weight: 800;
    letter-spacing: 1.3px;
    color: #E6B583;
    margin-bottom: 1.2mm;
  }}
  .stb-mod-course {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 16.5pt;
    font-weight: 700;
    color: #FDFBF7;
    line-height: 1.15;
  }}
  .stb-mod-title {{
    font-size: 10pt;
    font-weight: 700;
    color: #F4D2A8;
    margin-top: 1.2mm;
  }}

  .stb-left-body {{
    padding: 6.5mm 10.5mm 16mm 10.5mm;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }}

  .stb-right-body {{
    padding: 8.5mm 10.5mm 16mm 10.5mm;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }}

  .stb-h3 {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 13pt;
    font-weight: 700;
    color: #2A1C16;
    margin: 0 0 2mm 0;
  }}
  .stb-h4 {{
    font-size: 10pt;
    font-weight: 800;
    color: #2A1C16;
    margin: 0 0 1.8mm 0;
  }}
  .stb-p {{
    font-size: 8.9pt;
    line-height: 1.45;
    color: #3D312B;
    margin: 0 0 3.8mm 0;
  }}

  .stb-ref-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3mm;
  }}
  .stb-ref-card {{
    background: #FDFBF7;
    border: 1px solid #DDD2C3;
    border-left: 3.2px solid #B8602E;
    border-radius: 5.5px;
    padding: 2.8mm 3.4mm;
    min-height: 22mm;
  }}
  .stb-ref-lbl {{
    display: block;
    font-size: 6.7pt;
    font-weight: 800;
    letter-spacing: 0.9px;
    color: #B8602E;
    margin-bottom: 1mm;
  }}
  .stb-ref-card strong {{
    display: block;
    font-size: 8.6pt;
    line-height: 1.35;
    color: #241914;
  }}
  .stb-ref-sub {{
    font-size: 7.8pt;
    color: #5C4C42;
    margin-top: 1.2mm;
    line-height: 1.3;
  }}

  .stb-note-strip {{
    margin-top: auto;
    background: #F4EBE2;
    border: 1px solid #DFD0C0;
    border-left: 3.5px solid #B8602E;
    border-radius: 5px;
    padding: 3.2mm 4mm;
    font-size: 8.2pt;
    line-height: 1.42;
    color: #362A23;
  }}

  .stb-sign-table {{
    width: 100%;
    border-collapse: collapse;
    background: #FDFBF7;
    border: 1.2px solid #C8BBAE;
    border-radius: 5px;
    overflow: hidden;
    font-size: 8.4pt;
  }}
  .stb-sign-table thead th {{
    background: #2A1C16;
    color: #FDFBF7;
    font-size: 7.7pt;
    font-weight: 800;
    padding: 2.4mm 3mm;
    text-align: left;
  }}
  .stb-sign-table tbody td {{
    padding: 2.4mm 3mm;
    border-top: 1px solid #E2D7C8;
    border-right: 1px solid #E8DFD3;
    color: #2B201A;
  }}
  .stb-sign-table tbody tr:nth-child(even) td {{
    background: #FAF6F0;
  }}

  .stb-focus-box {{
    margin-top: 4.8mm;
    background: #FDFBF7;
    border: 1.4px solid #B8602E;
    border-radius: 6px;
    padding: 4.2mm 5mm;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }}

  .stb-sig-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4mm 6mm;
    margin-top: 2mm;
  }}
  .stb-sig-field {{
    display: flex;
    flex-direction: column;
  }}
  .stb-sig-line {{
    border-bottom: 1.2px solid #4A392F;
    height: 7.5mm;
    font-size: 9pt;
    font-weight: 700;
    color: #241914;
    display: flex;
    align-items: flex-end;
    padding-bottom: 0.8mm;
  }}
  .stb-sig-field span {{
    font-size: 7.1pt;
    font-weight: 700;
    color: #67574C;
    margin-top: 1mm;
  }}

  .stb-footer {{
    position: absolute;
    left: 10.5mm;
    right: 10.5mm;
    bottom: 4.5mm;
    display: flex;
    align-items: center;
    gap: 4mm;
  }}
  .stb-brand-lockup {{
    display: inline-flex;
    align-items: center;
    gap: 2.2mm;
  }}
  .stb-brand-name {{
    font-family: Georgia, "Palatino Linotype", serif;
    font-size: 9.5pt;
    font-weight: 700;
    letter-spacing: 0.6px;
    line-height: 1.05;
  }}
  .stb-brand-loc {{
    font-size: 5.9pt;
    font-weight: 800;
    letter-spacing: 1.2px;
    margin-top: 0.4mm;
  }}
  .stb-footer-rule {{
    flex: 1;
    height: 1px;
    background: #C9BCB0;
  }}
  .stb-footer-page {{
    font-size: 8.2pt;
    font-weight: 700;
    color: #2A1C16;
    white-space: nowrap;
  }}
  .stb-footer-of {{
    font-weight: 400;
    color: #6E5F54;
  }}

  {branch_css}

  @media print {{
    html, body {{
      background: #FFF !important;
      margin: 0 !important;
      padding: 0 !important;
    }}
    .stb-screen-toolbar {{ display: none !important; }}
    .sheet-wrap {{
      display: block !important;
      padding: 0 !important;
    }}
    .stb-page {{
      box-shadow: none !important;
      margin: 0 !important;
    }}
  }}
  {mobile_css}
</style>
</head>
<body>
  <div class="stb-screen-toolbar">
    <div><strong>Spill The Beans ({_esc(cfg["name"])})</strong> · Site Emergency Reference &amp; Staff Handbook Sign-Off Sheet ({edition_tag})</div>
    <button type="button" onclick="window.print()">{btn_label}</button>
  </div>

  <main class="sheet-wrap">
    <section class="stb-page" aria-label="Site Reference and Staff Sign-Off">
      <div class="stb-col-left">
        <div class="stb-mod-banner">
          <div class="stb-mod-kicker">{_esc(cfg["kicker"])}</div>
          <div class="stb-mod-course">Site Reference &amp; Staff Sign-Off</div>
          <div class="stb-mod-title">Induction Acknowledgement &amp; Emergency Contacts</div>
        </div>
        <div class="stb-left-body">
          <h3 class="stb-h3">Spill The Beans ({_esc(cfg["name"])}) Site Reference</h3>
          <p class="stb-p">Keep these key premises contacts and regulatory details accessible to all staff on every shift:</p>

          <div class="stb-ref-grid">
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">PREMISES</span>
              <strong>{_esc(qr.get("premises", ""))}</strong>
            </div>
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">APPOINTED FIRST AIDER</span>
              <strong>{_esc(qr.get("firstAider", ""))}</strong>
            </div>
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">FIRE ASSEMBLY POINT</span>
              <strong>{_esc(qr.get("fireAssembly", ""))}</strong>
            </div>
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">LOCAL EHO &amp; REGULATOR</span>
              <strong>{_esc(qr.get("localEho", ""))}</strong>
            </div>
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">NEAREST A&amp;E / MEDICAL</span>
              <strong>{_esc(qr.get("nearestAe", ""))}</strong>
            </div>
            <div class="stb-ref-card">
              <span class="stb-ref-lbl">GAS EMERGENCY &amp; SHUT-OFFS</span>
              <strong>{_esc(qr.get("gasEmergency", ""))}</strong>
              <div class="stb-ref-sub">{_esc(qr.get("shutoffs", ""))}</div>
            </div>
          </div>

          <div class="stb-note-strip">
            <strong>EHO Audit Filing:</strong> Once completed and signed, file this standalone acknowledgement sheet in the Spill The Beans ({_esc(cfg["name"])}) Food Safety Management (CookSafe) Staff Training Folder as legal evidence of due diligence.
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Staff Handbook Issue &amp; Acknowledgement</h3>
          <p class="stb-p">Please tick and initial each module once you have read and understood the 15-page Staff Food Hygiene &amp; Safety Handbook in full, then sign below:</p>

          <table class="stb-sign-table">
            <thead>
              <tr>
                <th style="width: 66%;">Handbook Module</th>
                <th style="width: 17%; text-align:center;">Read (✓)</th>
                <th style="width: 17%; text-align:center;">Initials</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><strong>Module 1:</strong> Food Hygiene, Law &amp; HACCP</td><td></td><td></td></tr>
              <tr><td><strong>Module 2:</strong> Microbial Hazards &amp; Cross-Contamination</td><td></td><td></td></tr>
              <tr><td><strong>Module 3:</strong> Physical, Chemical &amp; Allergenic Hazards (14 Allergens)</td><td></td><td></td></tr>
              <tr><td><strong>Module 4:</strong> Food Storage, Deliveries, Dates &amp; FIFO</td><td></td><td></td></tr>
              <tr><td><strong>Module 5:</strong> Food Preparation, Cooking (75°C / 82°C) &amp; Service</td><td></td><td></td></tr>
              <tr><td><strong>Module 6:</strong> Personal Hygiene, Handwashing &amp; First Aid</td><td></td><td></td></tr>
            </tbody>
          </table>

          <div class="stb-focus-box">
            <div>
              <h4 class="stb-h4">Employee Declaration</h4>
              <p class="stb-p" style="font-size: 8.4pt; margin-bottom: 2mm;">
                I confirm that I have received, read, and understood the <strong>Spill The Beans ({_esc(cfg["name"])}) Staff Food Hygiene &amp; Safety Handbook (Level 2)</strong>.
                I agree to follow all food safety, allergen, temperature, and personal hygiene rules on every shift, and to report any illness, injury, or food safety concern to my manager immediately.
              </p>
            </div>
            <div class="stb-sig-grid">
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Staff Full Name</span>
              </div>
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Role / Position</span>
              </div>
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Staff Signature</span>
              </div>
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Date Signed</span>
              </div>
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Café Manager / Issuer Signature</span>
              </div>
              <div class="stb-sig-field">
                <div class="stb-sig-line">&nbsp;</div>
                <span>Refresher Due (+12 Months)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer class="stb-footer">
        {svg_brand_logo(compact=True, dark_bg=False, branch=branch)}
        <div class="stb-footer-rule"></div>
        <div class="stb-footer-page">Standalone Induction Record · <span class="stb-footer-of">Page 1 of 1</span></div>
      </footer>
    </section>
  </main>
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


def generate_signoff_sheet(
    branch: str = "Battlefield",
    generate_pdf: bool = True,
    open_after: bool = False,
    mobile: bool = False,
) -> dict[str, Any]:
    cfg = _branch_config(branch)
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    mobile_suffix = "_Mobile" if mobile else ""
    base_name = f"Spill_The_Beans_{cfg['slug']}_Site_Reference_Staff_SignOff{mobile_suffix}"
    html_path = EXPORTS_DIR / f"{base_name}.html"
    pdf_path = EXPORTS_DIR / f"{base_name}.pdf"

    html_content = build_signoff_html(branch=branch, mobile=mobile)
    tmp_html = html_path.with_suffix(".html.tmp")
    tmp_html.write_text(html_content, encoding="utf-8")
    tmp_html.replace(html_path)

    result: dict[str, Any] = {
        "ok": True,
        "branch": cfg["name"],
        "mobile": mobile,
        "html_path": str(html_path),
        "pdf_path": None,
        "pdf_ok": False,
        "pdf_error": None,
    }

    if generate_pdf:
        browser = _find_edge_or_chrome()
        if not browser:
            result["pdf_error"] = "Microsoft Edge or Google Chrome not found for PDF export."
        else:
            file_url = html_path.resolve().as_uri()
            tmp_profile = tempfile.mkdtemp(prefix="stb_signoff_pdf_")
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
                    tmp_pdf.replace(pdf_path)
                    result["pdf_path"] = str(pdf_path)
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

    if open_after and result.get("pdf_path"):
        try:
            os.startfile(str(result["pdf_path"]))
        except Exception:
            pass

    return result


if __name__ == "__main__":
    import sys
    args = set(sys.argv[1:])
    open_after = "--no-open" not in args
    mobile_only = "--mobile" in args
    all_formats = "--all-formats" in args
    formats = [False, True] if all_formats else [mobile_only]
    if "--all-branches" in args or not (args & {"--shawlands", "--battlefield"}):
        outs = [
            generate_signoff_sheet(branch=b, generate_pdf=True, open_after=False, mobile=m)
            for b in ("Battlefield", "Shawlands")
            for m in formats
        ]
        print(json.dumps(outs, indent=2))
    else:
        b = "Shawlands" if "--shawlands" in args else "Battlefield"
        outs = [generate_signoff_sheet(branch=b, generate_pdf=True, open_after=open_after, mobile=m) for m in formats]
        print(json.dumps(outs[0] if len(outs) == 1 else outs, indent=2))
