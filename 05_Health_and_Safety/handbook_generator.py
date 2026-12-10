"""
Spill The Beans — Staff Food Hygiene & Safety Handbook Generator
Recreates the 6 Level 2 Food Hygiene & Safety for Catering modules as a
publication-grade, landscape A4, Spill The Beans branded staff handbook
(standalone HTML + headless Microsoft Edge print-ready PDF).
"""

from __future__ import annotations

import datetime as _dt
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

DEFAULT_HTML_NAME = "Spill_The_Beans_Food_Hygiene_Safety_Handbook.html"
DEFAULT_PDF_NAME = "Spill_The_Beans_Food_Hygiene_Safety_Handbook.pdf"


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
            "premises_short": "Spill The Beans, Shawlands, Glasgow",
            "premises_full": "Spill The Beans Shawlands Ltd, Shawlands, Glasgow",
            "company_ltd": "Spill The Beans Shawlands Ltd",
            "edition_pill": "SHAWLANDS EDITION · SCOTLAND",
            "mod_kicker": "SPILL THE BEANS SHAWLANDS · STAFF TRAINING HANDBOOK",
            "is_shawlands": True,
            "accent_dark": "#4A9477",
            "accent_light": "#2E6F56",
            "sub_dark": "#C9E0D3",
            "sub_light": "#3E6B58",
        }
    return {
        "name": "Battlefield",
        "slug": "",
        "loc_upper": "BATTLEFIELD · GLASGOW",
        "premises_short": "Spill The Beans, Battlefield, Glasgow",
        "premises_full": "Spill The Beans Battlefield Ltd, Battlefield, Glasgow",
        "company_ltd": "Spill The Beans Battlefield Ltd",
        "edition_pill": "OFFICIAL STAFF EDITION · SCOTLAND",
        "mod_kicker": "SPILL THE BEANS · STAFF TRAINING HANDBOOK",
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
            for k, v in qr.items():
                if v:
                    val = str(v)
                    if cfg["is_shawlands"]:
                        val = val.replace("Battlefield", "Shawlands").replace("BATTLEFIELD", "SHAWLANDS")
                    defaults[k] = val
        except Exception:
            pass
    if cfg["is_shawlands"]:
        defaults["premises"] = cfg["premises_full"]
    return defaults


# =============================================================================
# BESPOKE SPILL THE BEANS BRAND & EDITORIAL SVG ILLUSTRATIONS
# =============================================================================

def svg_brand_logo(compact: bool = False, dark_bg: bool = False, branch: str = "Battlefield") -> str:
    """Spill The Beans emblem inspired by the café's printed menu mascot & coffee branding."""
    cfg = _branch_config(branch)
    fg = "#FDFBF7" if dark_bg else "#2A1C16"
    sub = cfg["sub_dark"] if dark_bg else cfg["sub_light"]
    accent = cfg["accent_dark"] if dark_bg else cfg["accent_light"]
    box_fill = accent if dark_bg else "#1E2E27"
    apron_fill = "#1E2E27" if dark_bg else accent
    wave_fill = "#C9E0D3"
    h = 26 if compact else 44
    return f"""
    <div class="stb-brand-lockup {'compact' if compact else ''}">
      <svg width="{h}" height="{h}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="2" y="2" width="60" height="60" rx="14" fill="{box_fill}"/>
        <rect x="5" y="5" width="54" height="54" rx="11" stroke="{'#FDFBF7' if dark_bg else '#D9A46A'}" stroke-opacity="0.35" stroke-width="1.5"/>
        <!-- Stylised mascot character + megaphone inspired by Spill The Beans menu cover -->
        <rect x="14" y="18" width="16" height="22" rx="4" fill="#FDFBF7"/>
        <path d="M16 18 C16 12, 28 12, 28 18" stroke="#FDFBF7" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="19.5" cy="24.5" r="1.7" fill="#2A1C16"/>
        <circle cx="25" cy="24.5" r="1.7" fill="#2A1C16"/>
        <path d="M19 30 Q22 33 25.5 30" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
        <!-- Apron detail -->
        <rect x="16" y="34" width="12" height="12" rx="2" fill="{apron_fill}"/>
        <line x1="18" y1="38" x2="26" y2="38" stroke="#FDFBF7" stroke-width="1.4" stroke-linecap="round"/>
        <!-- Megaphone shouting beans -->
        <path d="M31 27 L48 19 L48 37 L31 31 Z" fill="#FDFBF7"/>
        <rect x="29" y="27" width="3.5" height="5" rx="1" fill="{wave_fill}"/>
        <!-- Coffee bean sound waves -->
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


def svg_coffee_botanical() -> str:
    """Delicate coffee-leaf & bean botanical line art echoing the printed café menu cover."""
    return """
    <svg class="stb-botanical-bg" viewBox="0 0 420 420" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g stroke="#D9A46A" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.22">
        <path d="M390 20 C310 75, 250 155, 195 260 C165 315, 125 365, 60 400"/>
        <path d="M325 78 C295 45, 255 38, 225 52 C248 82, 285 95, 325 78 Z"/>
        <path d="M275 130 C235 110, 192 118, 165 148 C198 165, 242 162, 275 130 Z"/>
        <path d="M235 190 C192 180, 152 198, 130 232 C166 244, 208 232, 235 190 Z"/>
        <path d="M342 95 C375 108, 396 142, 392 176 C358 166, 338 134, 342 95 Z"/>
        <path d="M286 158 C324 170, 352 204, 348 242 C312 232, 286 198, 286 158 Z"/>
        <path d="M238 228 C278 242, 304 278, 298 318 C262 308, 236 270, 238 228 Z"/>
        <path d="M180 288 C142 284, 108 304, 92 338 C126 346, 162 328, 180 288 Z"/>
        <!-- Coffee cherries & beans -->
        <ellipse cx="305" cy="112" rx="10" ry="14" transform="rotate(32 305 112)"/>
        <path d="M300 101 Q307 112 302 123"/>
        <ellipse cx="260" cy="176" rx="11" ry="15" transform="rotate(-18 260 176)"/>
        <path d="M258 163 Q263 176 259 189"/>
        <ellipse cx="206" cy="252" rx="10" ry="14" transform="rotate(24 206 252)"/>
        <path d="M203 241 Q208 252 204 264"/>
        <circle cx="322" cy="142" r="7"/>
        <circle cx="334" cy="154" r="6"/>
        <circle cx="272" cy="212" r="7"/>
      </g>
    </svg>
    """


def svg_open_book() -> str:
    """Isometric open handbook illustration next to Learning Outcomes."""
    return """
    <svg width="106" height="72" viewBox="0 0 120 82" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 34 L50 12 L108 44 L70 68 Z" fill="#4A2E20" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <path d="M12 34 L12 39 L70 73 L108 49 L108 44" fill="#B8602E" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <path d="M18 32 L52 13 L82 29 L48 49 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M48 49 L82 29 L102 41 L68 62 Z" fill="#F6EFE5" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M48 49 L48 53 L68 65 L102 44 L102 41" fill="#E3D7C6" stroke="#2A1C16" stroke-width="1.5" stroke-linejoin="round"/>
      <g stroke="#8C6E58" stroke-width="1.5" stroke-linecap="round">
        <line x1="28" y1="31" x2="50" y2="19"/>
        <line x1="33" y1="34" x2="55" y2="22"/>
        <line x1="38" y1="37" x2="60" y2="25"/>
        <line x1="43" y1="40" x2="65" y2="28"/>
        <line x1="48" y1="43" x2="70" y2="31"/>
      </g>
      <path d="M58 49 L76 38 L85 43 L67 54 Z" fill="#F3E4DB" stroke="#B8602E" stroke-width="1.3"/>
      <path d="M72 56 L84 49 L92 53 L80 60 Z" fill="#EFE8DC" stroke="#8C6E58" stroke-width="1.2"/>
    </svg>
    """


def svg_clipboard_board() -> str:
    """Module 1 Page 1 — Isometric chopping board, HACCP clipboard & chef's knife."""
    return """
    <svg width="248" height="196" viewBox="0 0 280 220" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Subtle sparkles -->
      <path d="M76 54 L79 62 L87 65 L79 68 L76 76 L73 68 L65 65 L73 62 Z" fill="#D9A46A" opacity="0.65"/>
      <path d="M108 32 L110 37 L115 39 L110 41 L108 46 L106 41 L101 39 L106 37 Z" fill="#B8602E" opacity="0.5"/>
      <!-- Back chopping board (espresso/copper slate) -->
      <path d="M74 96 L158 46 C165 42 174 42 181 46 L236 78 C242 82 242 90 236 94 L152 146 C145 150 136 150 129 146 L74 114 C68 110 68 100 74 96 Z" fill="#6E4935" stroke="#2A1C16" stroke-width="2.6"/>
      <path d="M70 106 L70 114 C70 118 72 121 75 123 L129 154 C136 158 145 158 152 154 L236 102 C239 100 240 97 240 94 L240 86" fill="#4A2E20" stroke="#2A1C16" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Handle slot -->
      <rect x="167" y="64" width="38" height="10" rx="5" transform="rotate(30 167 64)" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2.2"/>
      <!-- Front wooden clipboard -->
      <path d="M40 136 L124 86 L216 138 L132 192 Z" fill="#C97A42" stroke="#2A1C16" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M40 136 L40 144 L132 200 L216 146 L216 138" fill="#9A4E22" stroke="#2A1C16" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Paper sheet on clipboard -->
      <path d="M54 136 L124 94 L199 137 L130 181 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
      <!-- Clipboard metal clip -->
      <path d="M76 106 L98 93 L109 100 L87 113 Z" fill="#D9A46A" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="92" cy="103" r="4" fill="#2A1C16"/>
      <!-- Checklist lines & ticks -->
      <g stroke="#2A1C16" stroke-width="2" stroke-linecap="round">
        <line x1="78" y1="138" x2="118" y2="114"/>
        <line x1="91" y1="146" x2="131" y2="122"/>
        <line x1="104" y1="154" x2="144" y2="130"/>
        <line x1="117" y1="162" x2="157" y2="138"/>
      </g>
      <g stroke="#1D7A52" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="127" cy="109" r="5" fill="#E6F5EE" stroke="#1D7A52" stroke-width="1.6"/>
        <path d="M125 109 L126.7 111 L130 107.2"/>
        <circle cx="140" cy="117" r="5" fill="#E6F5EE" stroke="#1D7A52" stroke-width="1.6"/>
        <path d="M138 117 L139.7 119 L143 115.2"/>
        <circle cx="153" cy="125" r="5" fill="#E6F5EE" stroke="#1D7A52" stroke-width="1.6"/>
        <path d="M151 125 L152.7 127 L156 123.2"/>
      </g>
      <!-- Chef knife resting diagonally -->
      <path d="M148 164 C166 142, 194 126, 218 116 L226 126 L186 154 C174 162, 160 166, 148 164 Z" fill="#ECEAE6" stroke="#2A1C16" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M214 114 L250 92 C255 89 261 91 263 96 C265 101 262 106 257 109 L223 128 Z" fill="#2A1C16" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="234" cy="112" r="2.2" fill="#D9A46A"/>
      <circle cx="246" cy="105" r="2.2" fill="#D9A46A"/>
    </svg>
    """


def svg_haccp_house() -> str:
    """Module 1 Page 2 — Isometric 7-Principle HACCP House on Prerequisite Foundation."""
    bands = [
        ("#C04D36", "Principle 7", 0),
        ("#D8893A", "Principle 6", 1),
        ("#6B8E5C", "Principle 5", 2),
        ("#3B7A8C", "Principle 4", 3),
        ("#8B5A8C", "Principle 3", 4),
        ("#B8602E", "Principle 2", 5),
        ("#4A6D53", "Principle 1", 6),
    ]
    # Build 7 isometric strips along the right-front wall
    wall_layers = []
    base_y = 148
    step = 9.5
    for idx, (col, lbl, _) in enumerate(bands):
        y_top = base_y + idx * step
        y_bot = y_top + step
        # Left face strip (x=56 to 134)
        wall_layers.append(
            f'<polygon points="56,{y_top:.1f} 134,{y_top+38:.1f} 134,{y_bot+38:.1f} 56,{y_bot:.1f}" '
            f'fill="{col}" stroke="#2A1C16" stroke-width="1.1"/>'
        )
        # Right face strip (x=134 to 198)
        wall_layers.append(
            f'<polygon points="134,{y_top+38:.1f} 198,{y_top+6:.1f} 198,{y_bot+6:.1f} 134,{y_bot+38:.1f}" '
            f'fill="{col}" fill-opacity="0.88" stroke="#2A1C16" stroke-width="1.1"/>'
        )
        # Midpoint label angled along right wall slope (-26.56 deg)
        tx = 141
        ty = y_top + 41.2
        wall_layers.append(
            f'<text x="{tx}" y="{ty:.1f}" font-size="6.9" font-weight="800" fill="#FDFBF7" '
            f'transform="rotate(-26.5 {tx} {ty:.1f})">{lbl}</text>'
        )

    return f"""
    <svg width="218" height="248" viewBox="0 0 245 276" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Soil & Grass Foundation (Prerequisite Procedures) -->
      <polygon points="14,196 134,136 234,186 114,246" fill="#7CA368" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="14,196 114,246 114,268 14,218" fill="#7D5238" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="114,246 234,186 234,208 114,268" fill="#5B3824" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <!-- Foundation label -->
      <text x="24" y="220" font-size="8.2" font-weight="800" fill="#FDFBF7" transform="rotate(26.5 24 220)">PREREQUISITE BASE</text>
      <!-- Upper neutral house body -->
      <polygon points="56,96 134,134 134,186 56,148" fill="#EAE2D6" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="134,134 198,102 198,154 134,186" fill="#D5C8B8" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
      <!-- 7 HACCP Principle foundation bands -->
      {''.join(wall_layers)}
      <!-- Windows on upper house -->
      <polygon points="74,116 94,126 94,146 74,136" fill="#7DA8C4" stroke="#2A1C16" stroke-width="1.6"/>
      <polygon points="104,131 124,141 124,161 104,151" fill="#7DA8C4" stroke="#2A1C16" stroke-width="1.6"/>
      <polygon points="154,132 174,122 174,142 154,152" fill="#6390AE" stroke="#2A1C16" stroke-width="1.6"/>
      <!-- Pitched Espresso Roof -->
      <polygon points="44,94 126,26 144,34 140,140 44,94" fill="#4A2E20" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <polygon points="126,26 208,98 134,138" fill="#2A1C16" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Chimney -->
      <polygon points="104,34 116,28 126,33 114,39" fill="#B8602E" stroke="#2A1C16" stroke-width="1.6"/>
      <polygon points="104,34 114,39 114,56 104,51" fill="#8C4520" stroke="#2A1C16" stroke-width="1.6"/>
      <polygon points="114,39 126,33 126,50 114,56" fill="#6B3316" stroke="#2A1C16" stroke-width="1.6"/>
    </svg>
    """


def svg_bacteria_card() -> str:
    """Module 2 Page 1 — Framed illustration card: 4 Growth Conditions + Bacteria cluster."""
    return """
    <svg width="212" height="248" viewBox="0 0 220 260" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="2" y="2" width="216" height="256" rx="10" fill="#F3E4DB" stroke="#B8602E" stroke-width="2"/>
      <!-- Top white strip with 4 growth factor icons -->
      <rect x="12" y="14" width="196" height="58" rx="8" fill="#FDFBF7" stroke="#D5C2B2" stroke-width="1.3"/>
      <!-- 1: Time (Clock) -->
      <circle cx="38" cy="37" r="14" fill="#EFE8DC" stroke="#4A2E20" stroke-width="1.6"/>
      <circle cx="38" cy="37" r="10.5" fill="#FDFBF7" stroke="#B8602E" stroke-width="1.4"/>
      <path d="M38 30 V37 L43 40" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
      <text x="38" y="64" text-anchor="middle" font-size="8.2" font-weight="700" fill="#4A2E20">Time</text>
      <!-- 2: Warmth (Thermometer) -->
      <circle cx="86" cy="37" r="14" fill="#EFE8DC" stroke="#4A2E20" stroke-width="1.6"/>
      <rect x="83.5" y="27" width="5" height="14" rx="2.5" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.3"/>
      <circle cx="86" cy="43" r="4.2" fill="#C0392B" stroke="#2A1C16" stroke-width="1.3"/>
      <rect x="85" y="33" width="2" height="9" fill="#C0392B"/>
      <text x="86" y="64" text-anchor="middle" font-size="8.2" font-weight="700" fill="#4A2E20">Warmth</text>
      <!-- 3: Food (Carrot) -->
      <circle cx="134" cy="37" r="14" fill="#EFE8DC" stroke="#4A2E20" stroke-width="1.6"/>
      <path d="M126 42 L139 31 C141 33 141 36 139 38 L128 45 Z" fill="#D9722E" stroke="#2A1C16" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M139 32 L143 28 M140 34 L145 33" stroke="#2E7D4F" stroke-width="1.6" stroke-linecap="round"/>
      <text x="134" y="64" text-anchor="middle" font-size="8.2" font-weight="700" fill="#4A2E20">Food</text>
      <!-- 4: Moisture (Droplet) -->
      <circle cx="182" cy="37" r="14" fill="#EFE8DC" stroke="#4A2E20" stroke-width="1.6"/>
      <path d="M182 26 C182 26 174 35 174 40 A8 8 0 0 0 190 40 C190 35 182 26 182 26 Z" fill="#4E8FB5" stroke="#2A1C16" stroke-width="1.3"/>
      <text x="182" y="64" text-anchor="middle" font-size="8.2" font-weight="700" fill="#4A2E20">Moisture</text>

      <!-- Bacteria illustration cluster -->
      <circle cx="136" cy="144" r="56" fill="#C7D7C9" opacity="0.55"/>
      <!-- Bacillus (teal/sage rod with flagella) -->
      <g transform="rotate(-18 144 134)">
        <rect x="108" y="114" width="76" height="36" rx="18" fill="#5D9E8E" stroke="#2A1C16" stroke-width="2.2"/>
        <circle cx="128" cy="132" r="5" fill="#A8D5C8" stroke="#2A1C16" stroke-width="1.4"/>
        <circle cx="148" cy="127" r="3.5" fill="#A8D5C8" stroke="#2A1C16" stroke-width="1.3"/>
        <circle cx="164" cy="136" r="4.5" fill="#A8D5C8" stroke="#2A1C16" stroke-width="1.3"/>
        <!-- Flagella -->
        <path d="M108 124 Q94 118 88 128" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M108 134 Q92 138 86 146" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M108 142 Q96 150 92 158" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
      </g>
      <!-- Spiky crimson pathogen -->
      <g transform="translate(62 184)">
        <circle cx="0" cy="0" r="28" fill="#B8433E" stroke="#2A1C16" stroke-width="2.2"/>
        <g stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round">
          <line x1="0" y1="-28" x2="0" y2="-36"/><line x1="0" y1="28" x2="0" y2="36"/>
          <line x1="-28" y1="0" x2="-36" y2="0"/><line x1="28" y1="0" x2="36" y2="0"/>
          <line x1="-20" y1="-20" x2="-26" y2="-26"/><line x1="20" y1="-20" x2="26" y2="-26"/>
          <line x1="-20" y1="20" x2="-26" y2="26"/><line x1="20" y1="20" x2="26" y2="26"/>
        </g>
        <circle cx="-9" cy="-5" r="3.2" fill="#2A1C16"/>
        <circle cx="9" cy="-5" r="3.2" fill="#2A1C16"/>
        <path d="M-9 10 Q0 4 9 10" stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round"/>
      </g>
      <!-- Green wavy coccus -->
      <g transform="translate(148 202)">
        <circle cx="0" cy="0" r="25" fill="#4E8A57" stroke="#2A1C16" stroke-width="2.2"/>
        <circle cx="-18" cy="-16" r="5" fill="#4E8A57" stroke="#2A1C16" stroke-width="1.8"/>
        <circle cx="19" cy="-14" r="5" fill="#4E8A57" stroke="#2A1C16" stroke-width="1.8"/>
        <circle cx="18" cy="17" r="5" fill="#4E8A57" stroke="#2A1C16" stroke-width="1.8"/>
        <circle cx="-17" cy="18" r="5" fill="#4E8A57" stroke="#2A1C16" stroke-width="1.8"/>
        <path d="M-12 0 Q-6 -9 0 0 T12 0" stroke="#FDFBF7" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="-7" cy="-8" r="2.6" fill="#2A1C16"/>
        <circle cx="7" cy="-8" r="2.6" fill="#2A1C16"/>
      </g>
    </svg>
    """


def svg_spoilage_chicken() -> str:
    """Module 2 Page 2 — Spoiled chicken on red chopping board under magnifying glass."""
    return """
    <svg width="232" height="162" viewBox="0 0 260 182" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Spoilage slime puddle -->
      <path d="M168 134 C188 128, 212 138, 206 150 C200 162, 168 164, 152 152 Z" fill="#C9DF9D" stroke="#6E8C42" stroke-width="1.6"/>
      <!-- Red raw meat chopping board -->
      <polygon points="34,114 148,54 236,102 122,166" fill="#C83E35" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="34,114 122,166 122,174 34,122" fill="#942821" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <polygon points="122,166 236,102 236,110 122,174" fill="#7A1F1A" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <rect x="148" y="68" width="32" height="8" rx="4" transform="rotate(28 148 68)" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.8"/>
      <!-- Chicken fillets showing discolouration -->
      <path d="M98 112 C112 96, 146 92, 174 106 C192 114, 190 132, 166 138 C138 144, 92 130, 98 112 Z" fill="#D5C8A3" stroke="#2A1C16" stroke-width="2.2"/>
      <path d="M116 116 C128 106, 154 108, 172 118" stroke="#9EA67A" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="148" cy="122" rx="12" ry="6" fill="#B5C48B" opacity="0.7"/>
      <!-- Magnifying glass zooming in on bacteria -->
      <line x1="76" y1="126" x2="36" y2="160" stroke="#2A1C16" stroke-width="9" stroke-linecap="round"/>
      <line x1="76" y1="126" x2="36" y2="160" stroke="#4A2E20" stroke-width="5" stroke-linecap="round"/>
      <circle cx="96" cy="108" r="28" fill="#E9F2EE" fill-opacity="0.88" stroke="#2A1C16" stroke-width="4.5"/>
      <circle cx="96" cy="108" r="23" stroke="#8C9E95" stroke-width="1.4"/>
      <!-- Visible microbes inside lens -->
      <ellipse cx="90" cy="103" rx="8" ry="5" transform="rotate(-20 90 103)" fill="#4E8A57" stroke="#2A1C16" stroke-width="1.4"/>
      <circle cx="106" cy="112" r="6" fill="#B8433E" stroke="#2A1C16" stroke-width="1.4"/>
      <circle cx="93" cy="118" r="4" fill="#5D9E8E" stroke="#2A1C16" stroke-width="1.3"/>
      <circle cx="104" cy="98" r="3" fill="#6E8C42"/>
    </svg>
    """


def svg_cc_badge(kind: str) -> str:
    """7 circular cross-contamination vehicle badges (Module 2 Page 2)."""
    styles = {
        "people": ("#F5EFE6", "#B8602E", """
            <path d="M22 44 C18 32, 22 22, 32 22 C36 16, 48 16, 52 22 C62 22, 66 32, 62 44 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
            <rect x="24" y="44" width="36" height="14" rx="2" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
            <circle cx="34" cy="36" r="2.2" fill="#D8923A"/><circle cx="48" cy="32" r="2.5" fill="#D8923A"/>
        """),
        "surfaces": ("#E3EDF3", "#3B7A8C", """
            <rect x="18" y="34" width="48" height="26" rx="5" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
            <rect x="24" y="39" width="36" height="15" rx="3" fill="#C9DDE8" stroke="#2A1C16" stroke-width="1.6"/>
            <path d="M42 36 V24 C42 20 48 20 48 24" stroke="#2A1C16" stroke-width="2.6" stroke-linecap="round"/>
            <circle cx="42" cy="46" r="2.5" fill="#2A1C16"/>
        """),
        "raw": ("#F3DFDC", "#B8433E", """
            <ellipse cx="42" cy="46" rx="22" ry="12" fill="#B8433E" stroke="#2A1C16" stroke-width="2"/>
            <ellipse cx="42" cy="41" rx="22" ry="11" fill="#D6685E" stroke="#2A1C16" stroke-width="2"/>
            <path d="M32 38 C36 35 44 35 49 38 M30 43 C38 41 46 42 53 44" stroke="#F8D8D2" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M36 25 Q39 20 36 16 M46 25 Q49 20 46 16" stroke="#8C5A4C" stroke-width="1.6" stroke-linecap="round"/>
        """),
        "pests": ("#DDE8DF", "#3E7A55", """
            <ellipse cx="44" cy="44" rx="13" ry="9" transform="rotate(-25 44 44)" fill="#2A1C16"/>
            <ellipse cx="32" cy="50" rx="5" ry="5" fill="#C0392B" stroke="#2A1C16" stroke-width="1.5"/>
            <ellipse cx="44" cy="34" rx="11" ry="5" transform="rotate(-35 44 34)" fill="#D5ECE8" fill-opacity="0.85" stroke="#2A1C16" stroke-width="1.5"/>
            <ellipse cx="52" cy="41" rx="11" ry="5" transform="rotate(15 52 41)" fill="#D5ECE8" fill-opacity="0.85" stroke="#2A1C16" stroke-width="1.5"/>
            <path d="M38 52 L34 60 M46 50 L46 60 M52 46 L58 55" stroke="#2A1C16" stroke-width="1.8" stroke-linecap="round"/>
        """),
        "cloths": ("#ECE5DA", "#8C6342", """
            <path d="M18 44 L44 26 L66 40 L40 58 Z" fill="#4E8FB5" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
            <path d="M34 38 C38 30, 50 28, 56 36 C59 40, 55 47, 48 47 L38 46 Z" fill="#E8B894" stroke="#2A1C16" stroke-width="1.8"/>
            <path d="M40 37 L47 34 M42 41 L50 38" stroke="#2A1C16" stroke-width="1.4" stroke-linecap="round"/>
        """),
        "soil": ("#F2E2DC", "#9A5B42", """
            <path d="M22 44 C22 24, 62 24, 62 44 C56 48, 28 48, 22 44 Z" fill="#D5BFA8" stroke="#2A1C16" stroke-width="2"/>
            <rect x="35" y="45" width="14" height="15" rx="3" fill="#EFE4D6" stroke="#2A1C16" stroke-width="2"/>
            <circle cx="32" cy="36" r="2.2" fill="#5A3924"/><circle cx="48" cy="32" r="2.5" fill="#5A3924"/>
            <circle cx="42" cy="40" r="1.8" fill="#5A3924"/><circle cx="53" cy="39" r="2" fill="#5A3924"/>
        """),
        "ppe": ("#E5ECEF", "#4A5E73", """
            <path d="M28 20 L56 20 L62 34 L55 37 L53 60 L31 60 L29 37 L22 34 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
            <line x1="42" y1="20" x2="42" y2="60" stroke="#2A1C16" stroke-width="1.5"/>
            <circle cx="38" cy="30" r="1.6" fill="#2A1C16"/><circle cx="46" cy="30" r="1.6" fill="#2A1C16"/>
            <circle cx="38" cy="39" r="1.6" fill="#2A1C16"/><circle cx="46" cy="39" r="1.6" fill="#2A1C16"/>
            <circle cx="34" cy="48" r="2.4" fill="#B8602E" opacity="0.8"/><circle cx="50" cy="44" r="2.1" fill="#8C5A3C" opacity="0.8"/>
        """),
    }
    bg, ring, inner = styles[kind]
    return f"""
    <svg width="72" height="72" viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="42" cy="42" r="38" fill="{bg}" stroke="{ring}" stroke-width="2.2"/>
      {inner}
    </svg>
    """


def svg_six_p_icon(kind: str) -> str:
    """6 circular medallions for The '6 Ps' of physical contamination (Module 3 Page 1)."""
    items = {
        "people": ("#F5E7DB", """
            <rect x="14" y="34" width="44" height="16" rx="8" transform="rotate(-20 36 42)" fill="#D99B66" stroke="#2A1C16" stroke-width="2"/>
            <rect x="30" y="37" width="12" height="10" rx="2" transform="rotate(-20 36 42)" fill="#F7E4CE" stroke="#2A1C16" stroke-width="1.3"/>
            <circle cx="54" cy="52" r="8" fill="#EFE8DC" stroke="#2A1C16" stroke-width="1.8"/>
            <circle cx="52" cy="50" r="1.3" fill="#2A1C16"/><circle cx="56" cy="50" r="1.3" fill="#2A1C16"/>
            <circle cx="52" cy="54" r="1.3" fill="#2A1C16"/><circle cx="56" cy="54" r="1.3" fill="#2A1C16"/>
        """),
        "packaging": ("#EFE6D8", """
            <polygon points="18,32 42,20 62,30 38,42" fill="#D5A672" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
            <polygon points="18,32 38,42 38,58 18,48" fill="#B8834B" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
            <polygon points="38,42 62,30 62,46 38,58" fill="#9E6A36" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
            <path d="M52 54 L64 54 L64 60" stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round"/>
            <path d="M18 56 L30 56" stroke="#4E8FB5" stroke-width="2.6" stroke-linecap="round"/>
        """),
        "product": ("#E8EDF2", """
            <path d="M16 42 L56 42" stroke="#2A1C16" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M24 34 L28 50 M34 32 L38 52 M44 34 L48 50" stroke="#2A1C16" stroke-width="2" stroke-linecap="round"/>
            <polygon points="56,42 66,34 66,50" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
            <ellipse cx="44" cy="58" rx="9" ry="5" fill="#9A5B36" stroke="#2A1C16" stroke-width="1.6"/>
        """),
        "pests": ("#E5EAE6", """
            <ellipse cx="44" cy="42" rx="12" ry="8" transform="rotate(-22 44 42)" fill="#2A1C16"/>
            <circle cx="33" cy="48" r="4.5" fill="#C0392B" stroke="#2A1C16" stroke-width="1.5"/>
            <ellipse cx="44" cy="32" rx="10" ry="4.5" transform="rotate(-30 44 32)" fill="#D5ECE8" stroke="#2A1C16" stroke-width="1.4"/>
            <ellipse cx="52" cy="40" rx="10" ry="4.5" transform="rotate(15 52 40)" fill="#D5ECE8" stroke="#2A1C16" stroke-width="1.4"/>
            <circle cx="24" cy="56" r="3" fill="#4A2E20"/><circle cx="31" cy="60" r="2.4" fill="#4A2E20"/>
        """),
        "premises": ("#EFE8E2", """
            <path d="M24 26 L24 52 C24 57 32 57 32 52 L32 30 C32 26 27 26 27 30 L27 48" stroke="#5A6670" stroke-width="2.4" stroke-linecap="round" fill="none"/>
            <polygon points="40,34 62,48 58,54 36,40" fill="#8C5A3C" stroke="#2A1C16" stroke-width="1.6"/>
            <polygon points="36,52 54,58 51,63 33,57" fill="#B8602E" stroke="#2A1C16" stroke-width="1.5"/>
        """),
        "plant": ("#E5EAEF", """
            <polygon points="32,24 46,24 52,36 46,48 32,48 26,36" fill="#9AA5B0" stroke="#2A1C16" stroke-width="2" stroke-linejoin="round"/>
            <circle cx="39" cy="36" r="6" fill="#E5EAEF" stroke="#2A1C16" stroke-width="1.8"/>
            <rect x="44" y="42" width="16" height="10" rx="2" fill="#7D8994" stroke="#2A1C16" stroke-width="1.8"/>
            <line x1="48" y1="42" x2="48" y2="52" stroke="#2A1C16" stroke-width="1.4"/>
            <line x1="53" y1="42" x2="53" y2="52" stroke="#2A1C16" stroke-width="1.4"/>
        """),
    }
    bg, inner = items[kind]
    return f"""
    <svg width="56" height="56" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="{bg}" stroke="#B8602E" stroke-width="1.8"/>
      {inner}
    </svg>
    """


def svg_14_allergens_poster() -> str:
    """Module 3 Page 2 — Bespoke Spill The Beans 'The 14 Named Allergens' poster card."""
    tiles = [
        ("Celery", "#5B9E57", '<path d="M16 28 L16 12 M21 28 L21 10 M26 28 L26 13" stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round"/><circle cx="15" cy="11" r="3" fill="#5B9E57"/><circle cx="21" cy="9" r="3.2" fill="#5B9E57"/><circle cx="27" cy="12" r="3" fill="#5B9E57"/>'),
        ("Gluten", "#C99342", '<path d="M21 29 V9 M21 24 L15 20 M21 24 L27 20 M21 18 L15 14 M21 18 L27 14 M21 12 L17 9 M21 12 L25 9" stroke="#9A6B25" stroke-width="2" stroke-linecap="round"/>'),
        ("Crustaceans", "#C94B38", '<path d="M12 22 C14 14, 24 12, 30 16 C28 24, 20 27, 14 25 Z" fill="#D95B43" stroke="#2A1C16" stroke-width="1.5"/><path d="M28 14 L33 10 M29 17 L34 15" stroke="#2A1C16" stroke-width="1.4" stroke-linecap="round"/>'),
        ("Eggs", "#D8A468", '<ellipse cx="21" cy="19" rx="8.5" ry="10.5" fill="#F2D7B4" stroke="#2A1C16" stroke-width="1.6"/>'),
        ("Fish", "#4E8FB5", '<path d="M10 19 C15 12, 24 12, 28 19 C24 26, 15 26, 10 19 Z" fill="#7AB0CE" stroke="#2A1C16" stroke-width="1.5"/><polygon points="28,19 33,14 33,24" fill="#7AB0CE" stroke="#2A1C16" stroke-width="1.4"/><circle cx="15" cy="18" r="1.4" fill="#2A1C16"/>'),
        ("Lupin", "#8B5A8C", '<path d="M21 29 V11" stroke="#3E7A55" stroke-width="2"/><circle cx="21" cy="11" r="2.8" fill="#8B5A8C"/><circle cx="18" cy="15" r="2.6" fill="#9E6EA0"/><circle cx="24" cy="15" r="2.6" fill="#9E6EA0"/><circle cx="18" cy="20" r="2.6" fill="#8B5A8C"/><circle cx="24" cy="20" r="2.6" fill="#8B5A8C"/>'),
        ("Milk", "#4E8FB5", '<path d="M15 13 L21 9 L27 13 V28 H15 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.6" stroke-linejoin="round"/><rect x="15" y="18" width="12" height="5" fill="#7AB0CE"/>'),
        ("Molluscs", "#4A5E73", '<ellipse cx="21" cy="20" rx="10" ry="7" fill="#3B4D61" stroke="#2A1C16" stroke-width="1.6"/><path d="M13 20 Q21 15 29 20" stroke="#9AB2C9" stroke-width="1.3"/>'),
        ("Mustard", "#D4A024", '<rect x="15" y="14" width="12" height="14" rx="2" fill="#E3B336" stroke="#2A1C16" stroke-width="1.5"/><rect x="17" y="10" width="8" height="4" rx="1" fill="#2A1C16"/>'),
        ("Tree Nuts", "#8C5A3C", '<ellipse cx="17" cy="20" rx="5.5" ry="7" fill="#A66B46" stroke="#2A1C16" stroke-width="1.5"/><ellipse cx="26" cy="19" rx="5" ry="6.5" fill="#8C5230" stroke="#2A1C16" stroke-width="1.5"/>'),
        ("Peanuts", "#C98B4B", '<path d="M15 23 C12 20, 14 15, 18 15 C20 15, 21 13, 24 12 C28 11, 30 16, 27 20 C24 23, 21 22, 19 25 C17 27, 15 25, 15 23 Z" fill="#DFB07A" stroke="#2A1C16" stroke-width="1.5"/>'),
        ("Sesame", "#B88A56", '<ellipse cx="16" cy="16" rx="2.5" ry="4" transform="rotate(-25 16 16)" fill="#F3E4CE" stroke="#2A1C16" stroke-width="1.2"/><ellipse cx="25" cy="15" rx="2.5" ry="4" transform="rotate(20 25 15)" fill="#F3E4CE" stroke="#2A1C16" stroke-width="1.2"/><ellipse cx="21" cy="24" rx="2.5" ry="4" fill="#F3E4CE" stroke="#2A1C16" stroke-width="1.2"/>'),
        ("Soya", "#4E8A57", '<path d="M11 22 C16 13, 27 12, 31 18 C27 25, 16 27, 11 22 Z" fill="#6AA865" stroke="#2A1C16" stroke-width="1.5"/><circle cx="17" cy="20" r="2.2" fill="#D5E8C8"/><circle cx="22" cy="18" r="2.2" fill="#D5E8C8"/><circle cx="26" cy="18" r="2" fill="#D5E8C8"/>'),
        ("Sulphites", "#7E2E3B", '<path d="M15 11 H27 L25 19 C25 22 23 23 21 23 C19 23 17 22 17 19 Z" fill="#9E3B4B" stroke="#2A1C16" stroke-width="1.5"/><path d="M21 23 V28 M17 28 H25" stroke="#2A1C16" stroke-width="1.6" stroke-linecap="round"/>'),
    ]
    cells = []
    for label, _col, icon in tiles:
        cells.append(f"""
        <div class="allergen-tile">
          <svg width="34" height="32" viewBox="0 0 42 36" fill="none">{icon}</svg>
          <span>{label}</span>
        </div>
        """)
    cells.append("""
        <div class="allergen-tile" style="background:#2A1C16;border-color:#2A1C16;justify-content:center;">
          <span style="color:#F4C796;font-size:7.2pt;font-weight:800;margin-top:0;">14 LEGAL</span>
          <span style="color:#FDFBF7;font-size:5.6pt;font-weight:600;margin-top:0.5mm;">ALWAYS CHECK</span>
        </div>
    """)
    return f"""
    <div class="allergen-poster">
      <div class="allergen-poster-head">THE 14 NAMED ALLERGENS</div>
      <div class="allergen-poster-grid">
        {''.join(cells)}
      </div>
      <div class="allergen-poster-foot">Spill The Beans · UK &amp; Scotland Food Law</div>
    </div>
    """


def svg_ppds_pot() -> str:
    """Module 3 Page 3 — Prepacked for Direct Sale (PPDS) labelled takeaway pot."""
    return """
    <svg width="166" height="172" viewBox="0 0 180 186" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <ellipse cx="90" cy="172" rx="56" ry="8" fill="#E3D7C6"/>
      <!-- Lid -->
      <rect x="22" y="18" width="136" height="16" rx="5" fill="#4A2E20" stroke="#2A1C16" stroke-width="2.4"/>
      <rect x="30" y="12" width="120" height="8" rx="3" fill="#B8602E" stroke="#2A1C16" stroke-width="2"/>
      <!-- Pot body -->
      <path d="M30 34 L150 34 L140 162 C139 168 134 172 128 172 L52 172 C46 172 41 168 40 162 Z" fill="#EFE8DC" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <!-- PPDS Full Ingredients Label -->
      <rect x="42" y="48" width="96" height="106" rx="5" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.8"/>
      <rect x="42" y="48" width="96" height="19" rx="4" fill="#2A1C16"/>
      <text x="90" y="61" text-anchor="middle" font-size="7.5" font-weight="800" fill="#E6C198">SPILL THE BEANS · PPDS</text>
      <text x="48" y="79" font-size="6.8" font-weight="700" fill="#2A1C16">CAJUN CHICKEN SALAD</text>
      <text x="48" y="90" font-size="5.7" fill="#5A4A40">Ingredients: Chicken, Peppers,</text>
      <text x="48" y="99" font-size="5.6" fill="#2A1C16" font-weight="800">MUSTARD, MILK, WHEAT,</text>
      <text x="48" y="108" font-size="5.6" fill="#5A4A40">Herb Dressing, Rocket, Herbs.</text>
      <rect x="47" y="114" width="86" height="14" rx="3" fill="#F3E4DB" stroke="#B8602E" stroke-width="1"/>
      <text x="90" y="123.5" text-anchor="middle" font-size="5.8" font-weight="700" fill="#8C3818">May contain: NUTS, SESAME</text>
      <!-- Barcode & Weight -->
      <text x="48" y="140" font-size="6" font-weight="700" fill="#2A1C16">USE BY: 12 DEC</text>
      <text x="48" y="148" font-size="6" fill="#5A4A40">240g e</text>
      <g fill="#2A1C16">
        <rect x="98" y="133" width="2" height="15"/><rect x="102" y="133" width="1" height="15"/>
        <rect x="105" y="133" width="3" height="15"/><rect x="110" y="133" width="1.5" height="15"/>
        <rect x="114" y="133" width="2.5" height="15"/><rect x="119" y="133" width="1" height="15"/>
        <rect x="122" y="133" width="2" height="15"/><rect x="126" y="133" width="3" height="15"/>
      </g>
    </svg>
    """


def svg_danger_zone_triangle() -> str:
    """Module 4 Page 1 — 5°C to 63°C Danger Zone warning triangle medallion."""
    return """
    <svg width="146" height="146" viewBox="0 0 156 156" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="78" cy="78" r="74" fill="#4A2E20" stroke="#2A1C16" stroke-width="2.2"/>
      <circle cx="78" cy="78" r="68" fill="#5E3A28"/>
      <!-- Red Warning Triangle -->
      <path d="M78 22 L128 110 C130 114 127 118 122 118 L34 118 C29 118 26 114 28 110 Z" fill="#C83E35" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M78 36 L116 108 L40 108 Z" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Thermometer inside triangle -->
      <rect x="73" y="54" width="10" height="34" rx="5" fill="#E8E4DE" stroke="#2A1C16" stroke-width="1.8"/>
      <circle cx="78" cy="92" r="9" fill="#C83E35" stroke="#2A1C16" stroke-width="1.8"/>
      <rect x="76" y="64" width="4" height="26" fill="#C83E35"/>
      <line x1="85" y1="62" x2="90" y2="62" stroke="#2A1C16" stroke-width="1.5"/>
      <line x1="85" y1="70" x2="90" y2="70" stroke="#2A1C16" stroke-width="1.5"/>
      <line x1="85" y1="78" x2="90" y2="78" stroke="#2A1C16" stroke-width="1.5"/>
      <text x="78" y="138" text-anchor="middle" font-size="14" font-weight="800" fill="#FDFBF7">5°C – 63°C</text>
    </svg>
    """


def svg_chilled_thermometer() -> str:
    """Module 4 Page 1 — 1–5°C Chilled Storage thermometer medallion."""
    return """
    <svg width="116" height="116" viewBox="0 0 124 124" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="62" cy="62" r="58" fill="#3B7A8C" stroke="#2A1C16" stroke-width="2"/>
      <circle cx="62" cy="62" r="52" fill="#4C8FA2"/>
      <!-- Snowflake -->
      <g stroke="#FDFBF7" stroke-width="1.8" stroke-linecap="round">
        <line x1="86" y1="26" x2="86" y2="40"/>
        <line x1="79" y1="33" x2="93" y2="33"/>
        <line x1="81" y1="28" x2="91" y2="38"/>
        <line x1="91" y1="28" x2="81" y2="38"/>
      </g>
      <!-- Thermometer -->
      <rect x="55" y="22" width="14" height="48" rx="7" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
      <circle cx="62" cy="76" r="13" fill="#B5DCEF" stroke="#2A1C16" stroke-width="2"/>
      <rect x="59" y="48" width="6" height="24" fill="#6BB5D6"/>
      <text x="62" y="106" text-anchor="middle" font-size="13.5" font-weight="800" fill="#FDFBF7">1–5°C</text>
    </svg>
    """


def svg_commercial_fridge() -> str:
    """Module 4 Page 2 — Isometric stainless steel commercial catering fridge."""
    return """
    <svg width="128" height="178" viewBox="0 0 140 194" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <ellipse cx="70" cy="182" rx="48" ry="8" fill="#D5C8B8"/>
      <!-- Top -->
      <polygon points="24,38 72,14 120,38 72,62" fill="#D6DCE0" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Left face (Door) -->
      <polygon points="24,38 72,62 72,174 24,150" fill="#B8C2C9" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Right side -->
      <polygon points="72,62 120,38 120,150 72,174" fill="#9AA6AF" stroke="#2A1C16" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Top header panel with digital display -->
      <polygon points="24,38 72,62 72,82 24,58" fill="#8C99A3" stroke="#2A1C16" stroke-width="1.8"/>
      <polygon points="34,47 50,55 50,65 34,57" fill="#2A1C16" stroke="#2A1C16" stroke-width="1.2"/>
      <text x="36" y="59" font-size="7.2" font-weight="800" fill="#7DE0A8" transform="rotate(26 36 59)">3°C</text>
      <!-- Door inset & vertical handle -->
      <polygon points="28,64 68,84 68,166 28,146" fill="#C9D1D6" stroke="#2A1C16" stroke-width="1.6"/>
      <line x1="62" y1="90" x2="62" y2="152" stroke="#2A1C16" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Side sheen -->
      <line x1="84" y1="68" x2="84" y2="158" stroke="#FDFBF7" stroke-width="2" opacity="0.35"/>
      <!-- Castor wheels -->
      <circle cx="34" cy="162" r="5" fill="#2A1C16"/>
      <circle cx="72" cy="180" r="5.5" fill="#2A1C16"/>
      <circle cx="110" cy="160" r="5" fill="#2A1C16"/>
    </svg>
    """


def svg_digital_probe() -> str:
    """Module 5 Page 2 — Digital food core temperature probe medallion."""
    return """
    <svg width="142" height="142" viewBox="0 0 156 156" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="78" cy="78" r="74" fill="#4A2E20" stroke="#2A1C16" stroke-width="2.2"/>
      <circle cx="78" cy="78" r="68" fill="#5E3A28"/>
      <!-- Stainless steel needle -->
      <line x1="86" y1="86" x2="136" y2="122" stroke="#D5DCE0" stroke-width="5.5" stroke-linecap="round"/>
      <line x1="86" y1="86" x2="136" y2="122" stroke="#2A1C16" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Handheld probe casing -->
      <g transform="rotate(-34 68 68)">
        <rect x="26" y="48" width="84" height="38" rx="14" fill="#EFE8DC" stroke="#2A1C16" stroke-width="2.5"/>
        <!-- Digital LCD screen -->
        <rect x="44" y="55" width="40" height="24" rx="4" fill="#C4E5CE" stroke="#2A1C16" stroke-width="1.8"/>
        <text x="64" y="71" text-anchor="middle" font-size="11.5" font-weight="800" fill="#184C32">75.8°C</text>
        <!-- Control buttons -->
        <circle cx="94" cy="61" r="4" fill="#B8602E" stroke="#2A1C16" stroke-width="1.4"/>
        <circle cx="94" cy="73" r="4" fill="#4A2E20" stroke="#2A1C16" stroke-width="1.4"/>
      </g>
    </svg>
    """


def svg_hygiene_badge(kind: str) -> str:
    """Module 6 Page 1 — 4 personal hygiene consideration medallions."""
    items = {
        "lashes": ("#EFE8DC", """
            <rect x="16" y="24" width="52" height="36" rx="7" fill="#FDFBF7" stroke="#2A1C16" stroke-width="2"/>
            <line x1="16" y1="42" x2="68" y2="42" stroke="#D5C8B8" stroke-width="1.4"/>
            <path d="M24 35 Q42 29 60 35" stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round"/>
            <path d="M28 34 L26 28 M34 32 L33 26 M42 31 L42 25 M50 32 L51 26 M56 34 L58 28" stroke="#2A1C16" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M24 53 Q42 47 60 53" stroke="#2A1C16" stroke-width="2.2" stroke-linecap="round"/>
            <path d="M28 52 L26 46 M34 50 L33 44 M42 49 L42 43 M50 50 L51 44 M56 52 L58 46" stroke="#2A1C16" stroke-width="1.5" stroke-linecap="round"/>
        """),
        "nails": ("#F3DFDC", """
            <path d="M24 64 L22 36 C22 32 28 32 28 36 L29 45 L30 27 C30 23 36 23 36 27 L37 44 L39 24 C39 20 45 20 45 24 L46 44 L49 28 C49 24 55 24 55 28 L55 48 L60 40 C63 37 67 40 65 44 L56 64 Z" fill="#C98A63" stroke="#2A1C16" stroke-width="1.8" stroke-linejoin="round"/>
            <rect x="23" y="32" width="5" height="7" rx="2.5" fill="#C83E35" stroke="#2A1C16" stroke-width="1.2"/>
            <rect x="31" y="23" width="5" height="7.5" rx="2.5" fill="#C83E35" stroke="#2A1C16" stroke-width="1.2"/>
            <rect x="40" y="20" width="5" height="7.5" rx="2.5" fill="#C83E35" stroke="#2A1C16" stroke-width="1.2"/>
            <rect x="50" y="24" width="5" height="7.5" rx="2.5" fill="#C83E35" stroke="#2A1C16" stroke-width="1.2"/>
        """),
        "makeup": ("#F5E5DF", """
            <path d="M24 22 C24 22, 62 24, 62 46 C62 62, 46 66, 26 64 Z" fill="#F2C9AF" stroke="#2A1C16" stroke-width="2"/>
            <path d="M32 34 Q42 30 50 35" stroke="#2A1C16" stroke-width="2" stroke-linecap="round"/>
            <path d="M35 33 L33 28 M40 32 L39 26 M45 32 L46 26 M49 34 L52 29" stroke="#2A1C16" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="48" cy="46" r="8" fill="#E38982" opacity="0.55"/>
            <path d="M28 54 C33 51, 39 51, 44 54 C39 58, 33 58, 28 54 Z" fill="#C83E35" stroke="#2A1C16" stroke-width="1.4"/>
        """),
        "perfume": ("#ECE3E8", """
            <rect x="24" y="34" width="36" height="30" rx="6" fill="#E3B6C1" stroke="#2A1C16" stroke-width="2"/>
            <rect x="31" y="42" width="22" height="14" rx="2" fill="#FDFBF7" stroke="#2A1C16" stroke-width="1.3"/>
            <rect x="35" y="25" width="14" height="9" rx="2" fill="#D5DCE0" stroke="#2A1C16" stroke-width="1.8"/>
            <rect x="37" y="18" width="10" height="7" rx="2" fill="#B8C2C9" stroke="#2A1C16" stroke-width="1.8"/>
            <circle cx="42" cy="21.5" r="1.5" fill="#2A1C16"/>
        """),
    }
    bg, inner = items[kind]
    return f"""
    <svg width="78" height="78" viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="42" cy="42" r="38" fill="{bg}" stroke="#B8602E" stroke-width="2"/>
      {inner}
      <!-- Subtle prohibition diagonal -->
      <line x1="16" y1="68" x2="68" y2="16" stroke="#C83E35" stroke-width="2.4" stroke-opacity="0.45"/>
    </svg>
    """


def svg_blue_plaster_hand() -> str:
    """Module 6 Page 2 — Hand with highly visible blue waterproof plaster medallion."""
    return """
    <svg width="166" height="166" viewBox="0 0 176 176" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="88" cy="88" r="82" fill="#C9D6DE" stroke="#2B679E" stroke-width="2.5"/>
      <circle cx="88" cy="88" r="76" fill="#D9E3EA"/>
      <!-- Open hand -->
      <path d="M74 166 L54 114 C48 102, 34 86, 30 78 C26 70, 34 64, 41 72 L57 90 L47 56 C44 46, 54 42, 58 52 L71 84 L67 42 C66 32, 77 30, 79 40 L86 80 L88 42 C89 32, 99 32, 100 42 L101 82 L109 54 C112 45, 122 48, 119 58 L112 96 C112 108, 114 126, 128 152 Z" fill="#E8B894" stroke="#2A1C16" stroke-width="2.4" stroke-linejoin="round"/>
      <!-- Subtle knuckle lines -->
      <g stroke="#B8825E" stroke-width="1.4" stroke-linecap="round">
        <line x1="53" y1="68" x2="60" y2="66"/>
        <line x1="70" y1="58" x2="78" y2="57"/>
        <line x1="89" y1="58" x2="97" y2="58"/>
        <line x1="107" y1="68" x2="114" y2="70"/>
      </g>
      <!-- Bright blue detectable waterproof plaster -->
      <g transform="rotate(-24 90 112)">
        <rect x="62" y="98" width="56" height="26" rx="11" fill="#2B6CB0" stroke="#183A63" stroke-width="2.2"/>
        <rect x="78" y="102" width="24" height="18" rx="3" fill="#4285CC" stroke="#183A63" stroke-width="1.3"/>
        <circle cx="70" cy="107" r="1.4" fill="#B5D6F8"/><circle cx="70" cy="115" r="1.4" fill="#B5D6F8"/>
        <circle cx="110" cy="107" r="1.4" fill="#B5D6F8"/><circle cx="110" cy="115" r="1.4" fill="#B5D6F8"/>
      </g>
    </svg>
    """


# =============================================================================
# PAGE TEMPLATE HELPERS
# =============================================================================

def _render_page_footer(page_num: int, total_pages: int, branch: str = "Battlefield") -> str:
    return f"""
    <footer class="stb-footer">
      {svg_brand_logo(compact=True, dark_bg=False, branch=branch)}
      <div class="stb-footer-rule"></div>
      <div class="stb-footer-page">Page {page_num} <span class="stb-footer-of">of {total_pages}</span></div>
    </footer>
    """


def _render_module_header(module_label: str, branch: str = "Battlefield") -> str:
    cfg = _branch_config(branch)
    return f"""
    <div class="stb-mod-banner">
      <div class="stb-mod-kicker">{cfg["mod_kicker"]}</div>
      <div class="stb-mod-course">Level 2 Food Hygiene and Safety for Catering</div>
      <div class="stb-mod-title">{_esc(module_label)}</div>
    </div>
    """


def _learning_outcomes(outcomes: list[str]) -> str:
    li = "".join(f"<li>{_esc(o)}</li>" for o in outcomes)
    return f"""
    <div class="stb-lo-row">
      <div class="stb-lo-text">
        <h3 class="stb-h3">Learning outcomes</h3>
        <ul class="stb-ul">{li}</ul>
      </div>
      <div class="stb-lo-icon">{svg_open_book()}</div>
    </div>
    <div class="stb-divider"></div>
    """


# =============================================================================
# FULL 15-PAGE DOCUMENT BUILDER
# =============================================================================

def build_handbook_pages_html(
    quick_ref: dict[str, str] | None = None,
    staff_name: str = "",
    issue_date: str = "",
    branch: str = "Battlefield",
) -> list[dict[str, Any]]:
    """
    Returns ordered list of page dicts:
      { "page": 1, "module": "cover" | "mod-1" .. "mod-6",
        "label": "Cover", "title": "...", "html": "<section class='stb-page ...'>..." }
    """
    cfg = _branch_config(branch)
    qr = quick_ref or _load_quick_ref(branch=branch)
    if cfg["is_shawlands"] and quick_ref:
        qr = {
            k: (str(v).replace("Battlefield", "Shawlands").replace("BATTLEFIELD", "SHAWLANDS") if v else v)
            for k, v in qr.items()
        }
    today_str = issue_date.strip() if issue_date and issue_date.strip() else _dt.date.today().strftime("%d %B %Y")
    issued_to_display = _esc(staff_name.strip()) if staff_name and staff_name.strip() else "_______________________________"
    total_pages = 15
    pages: list[dict[str, Any]] = []

    def _page_footer(page_num: int, tp: int) -> str:
        return _render_page_footer(page_num, tp, branch=branch)

    def _module_header(module_label: str) -> str:
        return _render_module_header(module_label, branch=branch)

    # -------------------------------------------------------------------------
    # PAGE 1: COVER PAGE
    # -------------------------------------------------------------------------
    cover_html = f"""
    <section class="stb-page stb-cover-page" data-page="1" data-module="cover">
      <div class="stb-cover-left">
        {svg_coffee_botanical()}
        <div class="stb-cover-top">
          {svg_brand_logo(compact=False, dark_bg=True, branch=branch)}
          <div class="stb-edition-pill">{cfg["edition_pill"]}</div>
        </div>
        <div class="stb-cover-center">
          <div class="stb-cover-eyebrow">LEVEL 2 FOOD HYGIENE &amp; SAFETY FOR CATERING</div>
          <h1 class="stb-cover-h1">Staff Food Hygiene<br>&amp; Safety Handbook</h1>
          <p class="stb-cover-sub">
            Your complete, practical catering handbook for keeping food safe, preventing contamination,
            protecting customers with allergies, and upholding Food Standards Scotland excellence on every shift at
            <strong>Spill The Beans</strong>.
          </p>
          <div class="stb-cover-badges">
            <span>6 Core Level 2 Modules</span>
            <span>Scotland CookSafe Aligned</span>
            <span>Natasha's Law (PPDS)</span>
            <span>All Staff Mandatory</span>
          </div>
        </div>
        <div class="stb-cover-issue-box">
          <div class="stb-issue-field">
            <span class="stb-issue-lbl">ISSUED TO STAFF MEMBER</span>
            <span class="stb-issue-val">{issued_to_display}</span>
          </div>
          <div class="stb-issue-field">
            <span class="stb-issue-lbl">DATE ISSUED</span>
            <span class="stb-issue-val">{_esc(today_str)}</span>
          </div>
          <div class="stb-issue-field">
            <span class="stb-issue-lbl">PREMISES</span>
            <span class="stb-issue-val">{_esc(cfg["premises_short"])}</span>
          </div>
        </div>
      </div>

      <div class="stb-cover-right">
        <div class="stb-toc-header">
          <div class="stb-toc-kicker">HANDBOOK CONTENTS</div>
          <h2>What You Will Learn</h2>
          <p>Read all six modules carefully during induction and keep this handbook as your shift-ready reference guide.</p>
        </div>
        <div class="stb-toc-list">
          <div class="stb-toc-item">
            <div class="stb-toc-num">01</div>
            <div class="stb-toc-info">
              <strong>Module 1: Food Hygiene and Safety</strong>
              <span>Staff &amp; employer duties, HACCP 7 principles, enforcement officers &amp; food law</span>
            </div>
            <div class="stb-toc-pg">pp. 2–3</div>
          </div>
          <div class="stb-toc-item">
            <div class="stb-toc-num">02</div>
            <div class="stb-toc-info">
              <strong>Module 2: Microbial Hazards</strong>
              <span>Food poisoning, bacterial growth, key pathogens, spoilage &amp; cross-contamination</span>
            </div>
            <div class="stb-toc-pg">pp. 4–5</div>
          </div>
          <div class="stb-toc-item">
            <div class="stb-toc-num">03</div>
            <div class="stb-toc-info">
              <strong>Module 3: Physical, Chemical &amp; Allergenic Hazards</strong>
              <span>The 6 Ps, chemical controls, 14 allergens, anaphylaxis &amp; Natasha's Law (PPDS)</span>
            </div>
            <div class="stb-toc-pg">pp. 6–8</div>
          </div>
          <div class="stb-toc-item">
            <div class="stb-toc-num">04</div>
            <div class="stb-toc-info">
              <strong>Module 4: Food Storage</strong>
              <span>Deliveries, Danger Zone, traceability, chilled/frozen rules, dates &amp; FIFO rotation</span>
            </div>
            <div class="stb-toc-pg">pp. 9–11</div>
          </div>
          <div class="stb-toc-item">
            <div class="stb-toc-num">05</div>
            <div class="stb-toc-info">
              <strong>Module 5: Food Preparation</strong>
              <span>Safe thawing, poultry, Scotland cooking &amp; reheating (75°C / 82°C), cooling &amp; service</span>
            </div>
            <div class="stb-toc-pg">pp. 12–13</div>
          </div>
          <div class="stb-toc-item">
            <div class="stb-toc-num">06</div>
            <div class="stb-toc-info">
              <strong>Module 6: Personal Hygiene</strong>
              <span>7-step handwashing, grooming, protective clothing, gloves, wounds &amp; first aid</span>
            </div>
            <div class="stb-toc-pg">pp. 14–15</div>
          </div>
        </div>
        <div class="stb-cover-right-foot">
          {_esc(cfg["company_ltd"])} · Food Safety Management (CookSafe) · EHO Audit Copy
        </div>
      </div>
    </section>
    """
    pages.append({"page": 1, "module": "cover", "label": "Cover", "title": "Staff Handbook Cover & Contents", "html": cover_html})

    # -------------------------------------------------------------------------
    # PAGE 2: MODULE 1 — PAGE 1
    # -------------------------------------------------------------------------
    m1_p1 = f"""
    <section class="stb-page stb-spread" data-page="2" data-module="mod-1">
      <div class="stb-col-left">
        {_module_header("Module 1: Food Hygiene and Safety")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Recognise the consequences of poor food hygiene and safety and the principles of food safety management systems.",
              "Explain your own and others’ responsibilities for food hygiene and safety in line with food safety law."
          ])}
          <div class="stb-term-card">
            <div class="stb-term-title">Key terminology</div>
            <p><strong>HACCP</strong> stands for <em>‘Hazard Analysis and Critical Control Points’</em> and is an internationally recognised food safety management system.</p>
          </div>
          <div class="stb-illus-center" style="margin-top: 8mm;">
            {svg_clipboard_board()}
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Your responsibilities</h3>
          <p class="stb-p">To keep food safe from contamination and comply with the law, it’s your responsibility at Spill The Beans to:</p>
          <ul class="stb-ul stb-ul-tight">
            <li><strong>Follow your workplace’s food safety procedures,</strong> such as stock rotation systems.</li>
            <li><strong>Keep your workplace clean and tidy.</strong></li>
            <li><strong>Keep yourself clean and hygienic</strong> by washing your hands often and wearing protective clothing when required.</li>
            <li><strong>Check deliveries carefully</strong> and report any problems to your manager.</li>
            <li><strong>Get rid of waste safely and hygienically.</strong></li>
            <li><strong>Communicate accurate allergen information</strong> to customers.</li>
            <li><strong>Report any illness or injury to your manager,</strong> particularly if something infectious could transfer to food or directly to other people.</li>
            <li><strong>Tell your manager</strong> if you see anything that could affect food safety.</li>
          </ul>

          <div class="stb-focus-box" style="margin-top: 6mm;">
            <h4 class="stb-h4">What to expect from your employer</h4>
            <p class="stb-p">Your employer is responsible for putting certain measures in place to help you support good food hygiene and safety practices in your workplace. These include:</p>
            <ul class="stb-ul stb-ul-tight">
              <li>Ensuring the premises are designed, equipped and operated to prevent illness or injury.</li>
              <li>Providing adequate facilities for washing and personal hygiene.</li>
              <li>Putting in place measures to control the risk of cross-contamination.</li>
              <li>Providing accurate allergen information to customers.</li>
            </ul>
            <p class="stb-p" style="margin-top: 3mm;">Your employer is also responsible for <strong>staff training</strong>. This should be specific to your role and involve regular refresher training to make sure your knowledge is up-to-date.</p>
            <p class="stb-p" style="margin-bottom: 0;">If you are not sure about anything or think you need more training, speak to your manager.</p>
          </div>
        </div>
      </div>
      {_page_footer(2, total_pages)}
    </section>
    """
    pages.append({"page": 2, "module": "mod-1", "label": "Mod 1 · p.1", "title": "Module 1: Responsibilities & Employer Duties", "html": m1_p1})

    # -------------------------------------------------------------------------
    # PAGE 3: MODULE 1 — PAGE 2
    # -------------------------------------------------------------------------
    m1_p2 = f"""
    <section class="stb-page stb-spread" data-page="3" data-module="mod-1">
      <div class="stb-col-left">
        {_module_header("Module 1: Food Hygiene and Safety")}
        <div class="stb-left-body">
          <h3 class="stb-h3">HACCP</h3>
          <p class="stb-p">The primary aim of a HACCP system is to successfully manage food safety hazards, which can be anything that makes food unsafe for someone to eat.</p>
          <p class="stb-p">Before a HACCP management system can be implemented, essential food safety controls must be in place. These are <strong>‘prerequisite procedures’</strong> and they control the day-to-day food safety hazards.</p>
          <p class="stb-p">There are seven principles of HACCP, and to ensure food safety, each of these principles must be followed, monitored and reviewed regularly.</p>

          <div class="stb-two-mini">
            <div class="stb-two-mini-text">
              <p class="stb-p" style="margin-bottom: 2mm;">These are:</p>
              <ul class="stb-ul stb-ul-compact">
                <li><strong>Principle 1:</strong> Conduct a hazard analysis.</li>
                <li><strong>Principle 2:</strong> Determine the Critical Control Points (CCP).</li>
                <li><strong>Principle 3:</strong> Establish critical limits.</li>
                <li><strong>Principle 4:</strong> Establish a system to monitor control of the CCP.</li>
                <li><strong>Principle 5:</strong> Establish corrective action.</li>
                <li><strong>Principle 6:</strong> Establish procedures for verification to confirm the system is working.</li>
                <li><strong>Principle 7:</strong> Establish documentation.</li>
              </ul>
            </div>
            <div class="stb-two-mini-art">
              {svg_haccp_house()}
            </div>
          </div>

          <p class="stb-p" style="margin-top: 2mm;">While it’s usually your employer’s duty to implement the HACCP system, <strong>everyone within a food business is responsible for maintaining it.</strong></p>
          <p class="stb-p" style="margin-bottom: 0;">By law, your workplace must have a documented food safety management system (DFSMS) in place that is based on the principles of HACCP (at Spill The Beans, our Food Standards Scotland <strong>CookSafe</strong> manual).</p>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Enforcement officers</h3>
          <p class="stb-p">The Food Standards Agency (FSA), which covers England, Wales and Northern Ireland, and <strong>Food Standards Scotland (FSS)</strong>, alongside local councils (Glasgow City Council), are responsible for protecting the public from unsafe food.</p>
          <p class="stb-p">To do this, local councils employ enforcement officers, such as <strong>Environmental Health Officers (EHOs), Trading Standards Officers (TSOs)</strong> or <strong>Food Safety Officers (FSOs).</strong></p>
          <p class="stb-p">They have the power to:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>Investigate food poisoning outbreaks and food safety complaints.</li>
            <li>Take legal action against the food business operator, manager, or, in certain circumstances, staff.</li>
          </ul>
          <p class="stb-p">Enforcement officers carry out unannounced inspections of food businesses and issue a grade under the FSA’s Food Hygiene Rating Scheme (FHRS) — or in Scotland, the FSS <strong>Food Hygiene Information Scheme (FHIS: Pass / Improvement Required)</strong>.</p>
          <p class="stb-p"><strong>Under FHRS, food hygiene ratings are between 0–5, with compliant ratings being between 3–5 and non-compliant being between 0–2.</strong></p>
          <p class="stb-p">During an inspection, they will assess:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>How hygienically the food is handled and stored.</li>
            <li>The physical condition of the premises and its facilities.</li>
            <li>How effective the workplace’s processes, training and systems are.</li>
          </ul>

          <div class="stb-divider" style="margin: 5mm 0;"></div>

          <h3 class="stb-h3">What happens if you break food safety law?</h3>
          <p class="stb-p">If food safety laws are broken within your business, your workplace could be given a legal notice or your employer could be prosecuted.</p>
          <p class="stb-p"><strong>It is not just your employer who’s at risk, either.</strong> If you are found to be at fault, then you may also face prosecution.</p>
          <p class="stb-p" style="margin-bottom: 0;">As a food handler, you need to follow food hygiene and safety practices and ensure that the food you prepare is safe to eat. If you are unsure about anything or see poor practice, <strong>tell your manager.</strong></p>
        </div>
      </div>
      {_page_footer(3, total_pages)}
    </section>
    """
    pages.append({"page": 3, "module": "mod-1", "label": "Mod 1 · p.2", "title": "Module 1: HACCP & Enforcement Officers", "html": m1_p2})

    # -------------------------------------------------------------------------
    # PAGE 4: MODULE 2 — PAGE 1
    # -------------------------------------------------------------------------
    m2_p1 = f"""
    <section class="stb-page stb-spread" data-page="4" data-module="mod-2">
      <div class="stb-col-left">
        {_module_header("Module 2: Microbial Hazards")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Explain your own and others’ responsibilities for food hygiene and safety in line with food safety law.",
              "Identify food safety hazards and recognise how to prevent contamination of food."
          ])}

          <h3 class="stb-h3">Food poisoning</h3>
          <p class="stb-p">Food poisoning symptoms can occur immediately, or, in some cases, they may present hours or even weeks after eating contaminated food.</p>
          <p class="stb-p">The symptoms can include one or more of the following:</p>
          <ul class="stb-ul">
            <li>Diarrhoea.</li>
            <li>Abdominal pain.</li>
            <li>Vomiting.</li>
            <li>Nausea.</li>
            <li>Fever.</li>
            <li>Dehydration and collapse.</li>
          </ul>
          <p class="stb-p" style="margin-top: 3mm;">Most people make a full recovery from food poisoning. However, it can be <strong>life-threatening</strong> for vulnerable people, such as young children, the elderly, people who are ill, pregnant women, their unborn babies and nursing mothers.</p>

          <div class="stb-note-strip" style="margin-top: 4mm;">
            <strong>Remember at Spill The Beans:</strong> Families with young children, older guests, and expectant mothers visit us every day — never take shortcuts with food hygiene.
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <div class="stb-two-mini" style="align-items: start; gap: 4mm;">
            <div style="flex: 1;">
              <h3 class="stb-h3">Bacteria</h3>
              <p class="stb-p">Bacteria, viruses and moulds can cause food spoilage and illness. Bacteria need the following conditions to multiply:</p>
              <ul class="stb-ul stb-ul-tight">
                <li><strong>Time.</strong></li>
                <li><strong>Warmth.</strong></li>
                <li><strong>Food.</strong></li>
                <li><strong>Moisture.</strong></li>
              </ul>
              <p class="stb-p" style="margin-top: 3mm;">There are two types of bacteria that must be controlled:</p>
              <ul class="stb-ul stb-ul-tight">
                <li><strong>Pathogenic bacteria.</strong> These cause illness and <em>cannot</em> be detected by sight, smell or taste.</li>
                <li><strong>Spoilage organisms.</strong> These cause food to discolour, become slimy or smell bad.</li>
              </ul>
            </div>
            <div style="flex: 0 0 auto;">
              {svg_bacteria_card()}
            </div>
          </div>

          <div class="stb-focus-box" style="margin-top: 6mm;">
            <h4 class="stb-h4">Pathogenic bacteria</h4>
            <p class="stb-p">Pathogenic bacteria cause many health problems, ranging from flu-like symptoms to serious illnesses, including:</p>
            <ul class="stb-ul stb-ul-tight" style="margin-bottom: 0;">
              <li><strong>Campylobacter</strong> — commonly linked to raw poultry and cross-contamination.</li>
              <li><strong>Salmonella</strong> — found in raw poultry, raw eggs and unwashed produce.</li>
              <li><strong>Escherichia coli (E. coli)</strong> — found in raw beef, soil/unwashed salad and faeces.</li>
              <li><strong>Listeria monocytogenes (Listeria)</strong> — especially dangerous in pregnancy; can continue multiplying slowly even inside refrigerators.</li>
            </ul>
          </div>
        </div>
      </div>
      {_page_footer(4, total_pages)}
    </section>
    """
    pages.append({"page": 4, "module": "mod-2", "label": "Mod 2 · p.1", "title": "Module 2: Food Poisoning & Bacteria", "html": m2_p1})

    # -------------------------------------------------------------------------
    # PAGE 5: MODULE 2 — PAGE 2
    # -------------------------------------------------------------------------
    m2_p2 = f"""
    <section class="stb-page stb-spread" data-page="5" data-module="mod-2">
      <div class="stb-col-left">
        {_module_header("Module 2: Microbial Hazards")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Food spoilage</h3>
          <p class="stb-p">Common indicators of food spoilage include:</p>
          <div class="stb-two-mini" style="align-items: center;">
            <ul class="stb-ul" style="flex: 0 0 47%;">
              <li>Sour smells.</li>
              <li>Stickiness or slime.</li>
              <li>Strange textures.</li>
              <li>Tainting or unusual tastes.</li>
              <li>Mould.</li>
              <li>The production of gas.</li>
              <li>Bulging or blown cans.</li>
              <li>Leaking packages.</li>
              <li>Discolouration.</li>
            </ul>
            <div style="flex: 1; text-align: center;">
              {svg_spoilage_chicken()}
            </div>
          </div>
          <p class="stb-p" style="margin-top: 4mm;">The food spoilage process can be accelerated by storing foods at the incorrect temperature or failing to control pests. Damaged packaging can also lead to food spoilage.</p>
          <div class="stb-note-strip" style="margin-top: 4mm;">
            <strong>Zero-Tolerance Rule:</strong> Never cut mould off food and serve the rest, and never open or taste a bulging or blown can — discard immediately and inform your manager.
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Cross-contamination</h3>
          <p class="stb-p">Cross-contamination is when bacteria or other contaminants are transferred onto food. For example, through:</p>

          <div class="stb-cc-grid">
            <div class="stb-cc-item">{svg_cc_badge("people")}<span>People</span></div>
            <div class="stb-cc-item">{svg_cc_badge("surfaces")}<span>Surfaces</span></div>
            <div class="stb-cc-item">{svg_cc_badge("raw")}<span>Raw food</span></div>
            <div class="stb-cc-item">{svg_cc_badge("pests")}<span>Insects and animals</span></div>
            <div class="stb-cc-item">{svg_cc_badge("cloths")}<span>Cleaning cloths or gloves</span></div>
            <div class="stb-cc-item">{svg_cc_badge("soil")}<span>Dust, soil and dirt</span></div>
            <div class="stb-cc-item stb-cc-wide">{svg_cc_badge("ppe")}<span>Dirty or contaminated clothing or personal protective equipment (PPE)</span></div>
          </div>

          <div class="stb-shaded-box" style="margin-top: 5mm;">
            <p class="stb-p" style="font-weight: 700; margin-bottom: 2.5mm;">Preventing cross-contamination relies on:</p>
            <ul class="stb-ul stb-ul-tight">
              <li>High standards of personal hygiene practices.</li>
              <li>Cleaning and disinfecting surfaces and equipment regularly.</li>
              <li>Keeping equipment separate, such as ensuring vacuum packing machines are not used for both raw and ready-to-eat foods.</li>
              <li>Proper food storage methods.</li>
            </ul>
            <p class="stb-p" style="margin-top: 2.5mm; margin-bottom: 0;"><strong>Having a colour-coded kitchen and using colour-coded food equipment</strong> also helps to prevent cross-contamination.</p>
          </div>
        </div>
      </div>
      {_page_footer(5, total_pages)}
    </section>
    """
    pages.append({"page": 5, "module": "mod-2", "label": "Mod 2 · p.2", "title": "Module 2: Food Spoilage & Cross-Contamination", "html": m2_p2})

    # -------------------------------------------------------------------------
    # PAGE 6: MODULE 3 — PAGE 1
    # -------------------------------------------------------------------------
    m3_p1 = f"""
    <section class="stb-page stb-spread" data-page="6" data-module="mod-3">
      <div class="stb-col-left">
        {_module_header("Module 3: Physical, Chemical and Allergenic Hazards")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Identify food safety hazards and recognise how to prevent contamination of food.",
              "Recognise the consequences of poor food hygiene and safety."
          ])}

          <h3 class="stb-h3">Physical hazards</h3>
          <p class="stb-p">Physical hazards are items in food that should not be there. They can cause serious harm, such as choking, cuts to the mouth or broken teeth.</p>
          <p class="stb-p" style="margin-bottom: 2.5mm;">The most common sources of physical contamination are the <strong>‘6 Ps’</strong>:</p>

          <div class="stb-six-p-grid">
            <div class="stb-six-p-item">{svg_six_p_icon("people")}<span>People</span></div>
            <div class="stb-six-p-item">{svg_six_p_icon("packaging")}<span>Packaging</span></div>
            <div class="stb-six-p-item">{svg_six_p_icon("product")}<span>Product</span></div>
            <div class="stb-six-p-item">{svg_six_p_icon("pests")}<span>Pests</span></div>
            <div class="stb-six-p-item">{svg_six_p_icon("premises")}<span>Premises</span></div>
            <div class="stb-six-p-item">{svg_six_p_icon("plant")}<span>Plant</span></div>
          </div>

          <p class="stb-p" style="margin-top: 3mm; margin-bottom: 1.5mm;">To help control physical contamination, you must:</p>
          <ul class="stb-ul stb-ul-compact">
            <li>Report worn and damaged equipment to your manager as soon as you notice it.</li>
            <li>Use equipment correctly.</li>
            <li>Follow any glass breakage policies that your workplace has.</li>
            <li>Wear any personal protective equipment (PPE) or clothing that’s required correctly.</li>
            <li>Follow your workplace’s pest control policies.</li>
          </ul>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Chemical hazards</h3>
          <p class="stb-p">Chemical hazards can contaminate food at any stage in the production or preparation process. For example, this may happen through:</p>
          <ul class="stb-ul stb-ul-compact">
            <li>Chemical residue being left on worktops and equipment after cleaning.</li>
            <li>Chemicals being sprayed next to open food.</li>
            <li>Delivery vehicles previously used to transport chemicals now being used to transport food.</li>
            <li>Cleaning chemicals being stored in unlabelled containers that may be used incorrectly.</li>
            <li>Chemicals being kept in food areas that shouldn’t be there.</li>
            <li>Food being stored in old chemical containers.</li>
            <li>The misuse of fertilisers or pesticides on vegetables.</li>
            <li>To avoid chemical contamination, you must always keep food and chemicals separate. For example, covering food or safely putting it away during cleaning.</li>
          </ul>
          <p class="stb-p" style="margin-top: 2.5mm;"><strong>Chemicals should always be stored in labelled containers and housed far away from any food products.</strong></p>

          <div class="stb-focus-box" style="margin-top: 4mm;">
            <h4 class="stb-h4">Allergenic hazards</h4>
            <p class="stb-p">A food allergen is an ingredient that causes an adverse reaction in the body. Typical signs and symptoms of an allergic reaction include:</p>
            <ul class="stb-ul stb-ul-compact">
              <li>Itchy, red, watery eyes.</li>
              <li>Sneezing and a blocked or runny nose.</li>
              <li>Coughing and wheezing.</li>
              <li>A red, itchy rash or flushed skin.</li>
            </ul>
            <p class="stb-p" style="margin-top: 2.5mm;">People can also be <strong>intolerant</strong> to certain food ingredients — intolerances are different to food allergies, but can still cause similar symptoms.</p>
            <p class="stb-p" style="margin-bottom: 0;"><strong>Coeliac disease</strong> is neither a food allergy nor an intolerance. It is an autoimmune disease caused by an adverse reaction to gluten.</p>
          </div>
        </div>
      </div>
      {_page_footer(6, total_pages)}
    </section>
    """
    pages.append({"page": 6, "module": "mod-3", "label": "Mod 3 · p.1", "title": "Module 3: Physical, Chemical & Allergenic Hazards", "html": m3_p1})

    # -------------------------------------------------------------------------
    # PAGE 7: MODULE 3 — PAGE 2
    # -------------------------------------------------------------------------
    m3_p2 = f"""
    <section class="stb-page stb-spread" data-page="7" data-module="mod-3">
      <div class="stb-col-left">
        {_module_header("Module 3: Physical, Chemical and Allergenic Hazards")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Anaphylactic shock</h3>
          <p class="stb-p">In serious cases, contact with a food allergen can cause a severe, life-threatening allergic reaction known as <strong>anaphylaxis</strong>.</p>
          <p class="stb-p">Signs and symptoms of anaphylaxis include:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>Breathing difficulties, such as fast, shallow breathing.</li>
            <li>A dangerous drop in blood pressure.</li>
            <li>Trouble swallowing or speaking.</li>
            <li>Feeling dizzy, lightheaded or faint.</li>
            <li>Confusion, anxiety and severe distress.</li>
            <li>An increased heart rate.</li>
          </ul>

          <p class="stb-p" style="margin-top: 4mm; font-weight: 700;">If a customer is having a severe allergic reaction, you should:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>Ensure the person is comfortable, ideally lying down with their legs raised. If breathing is difficult, assist them to sit up.</li>
            <li>Find out if the person has an adrenaline auto-injector, such as an <strong>EpiPen</strong>, and ask them to locate and use it if they are able. You must not administer this yourself without adequate training.</li>
            <li><strong>Call 999 for an ambulance as soon as possible</strong> and explain that the person is having a severe allergic reaction. Be sure to mention <strong>anaphylaxis</strong> specifically if symptoms are present.</li>
            <li>Notify the qualified, on-site first-aider of what’s happened.</li>
            <li>Reassure the person and do your best to keep them calm.</li>
          </ul>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <div class="stb-shaded-box" style="margin-bottom: 4.5mm;">
            <p class="stb-p" style="margin-bottom: 1.5mm;">The main points to remember are: <strong>keep calm, call an ambulance and reassure the person.</strong></p>
            <p class="stb-p" style="margin-bottom: 0;">Always comply with Spill The Beans’ policies and procedures when dealing with emergency situations.</p>
          </div>

          <h3 class="stb-h3">The 14 food allergens</h3>
          <p class="stb-p" style="margin-bottom: 3mm;">Any food can be an allergen. However, there are <strong>14 allergens</strong> which, by law, must be declared if used in any food product.</p>

          <div class="stb-two-mini" style="align-items: start; gap: 3.5mm;">
            <ul class="stb-ul stb-ul-compact" style="flex: 0 0 47%;">
              <li>Celery.</li>
              <li>Cereals containing gluten.</li>
              <li>Crustaceans (e.g. lobsters &amp; prawns).</li>
              <li>Eggs.</li>
              <li>Fish.</li>
              <li>Lupin.</li>
              <li>Molluscs (e.g. mussels &amp; squid).</li>
              <li>Milk.</li>
              <li>Mustard.</li>
              <li>Nuts (e.g. walnuts, hazelnuts, cashews).</li>
              <li>Peanuts.</li>
              <li>Sesame seeds.</li>
              <li>Soy beans.</li>
              <li>Sulphur dioxide and sulphites above 10 mg/kg or 10 mg/L.</li>
            </ul>
            <div style="flex: 1;">
              {svg_14_allergens_poster()}
            </div>
          </div>
        </div>
      </div>
      {_page_footer(7, total_pages)}
    </section>
    """
    pages.append({"page": 7, "module": "mod-3", "label": "Mod 3 · p.2", "title": "Module 3: Anaphylaxis & The 14 Allergens", "html": m3_p2})

    # -------------------------------------------------------------------------
    # PAGE 8: MODULE 3 — PAGE 3
    # -------------------------------------------------------------------------
    m3_p3 = f"""
    <section class="stb-page stb-spread" data-page="8" data-module="mod-3">
      <div class="stb-col-left">
        {_module_header("Module 3: Physical, Chemical and Allergenic Hazards")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Allergen labelling laws</h3>
          <p class="stb-p">By law, all food businesses are required to provide allergen information for the foods they make, sell and serve, both with and without packaging.</p>
          <p class="stb-p">A food product must be accompanied by ingredient information, whether it is sold in the same packaging or the packaging is removed before sale.</p>
          <p class="stb-p"><strong>The label must declare whether it contains any of the 14 food allergens, either as a main ingredient or as a processing aid.</strong></p>
          <p class="stb-p"><strong>Foods prepacked for direct sale (PPDS)</strong> refers to foods packaged in the same premises where they are made and then sold. These products need a complete list of allergens on their labels.</p>
          <p class="stb-p">In October 2021, the UK Government introduced new legislation requiring food businesses to include full ingredients labelling on all PPDS food products. <strong>This is known as Natasha’s Law.</strong></p>
          <div class="stb-two-mini" style="align-items: center; margin-top: 2mm;">
            <div style="flex: 1;">
              <p class="stb-p">Any <strong>‘may contain’</strong> allergens in ingredients should also be declared as ‘may contain’ on your label. ‘May contain’ allergens are precautionary and should only be added if there is no guarantee that the process is free from allergenic cross-contamination.</p>
              <p class="stb-p" style="margin-bottom: 0;"><strong>If an allergen is added to the product, the label must be updated immediately to reflect this.</strong></p>
            </div>
            <div style="flex: 0 0 auto;">
              {svg_ppds_pot()}
            </div>
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <div class="stb-cafe-panel">
            <div class="stb-cafe-panel-kicker">SPILL THE BEANS · FLOOR &amp; KITCHEN STANDARD</div>
            <h3 class="stb-h3" style="margin-bottom: 3mm;">Everyday Café Allergen Protocol</h3>
            <p class="stb-p">Because we prepare handmade dishes, stone-baked pizzas, cakes, waffles, smoothies, and speciality coffees with dairy and plant milks (soya, oat, almond), every team member must follow these non-negotiable rules:</p>
            <ul class="stb-ul stb-ul-tight">
              <li><strong>Never guess or rely on memory.</strong> Always consult the Spill The Beans Allergen Matrix &amp; ingredient packets, or confirm directly with the Kitchen Supervisor / Café Manager.</li>
              <li><strong>Ask before preparing.</strong> When a customer mentions an allergy, intolerance, or Coeliac requirement, log it clearly on the order ticket and verbally alert the kitchen or barista.</li>
              <li><strong>Prevent coffee bar cross-contact.</strong> Purge and wipe steam wands thoroughly with a dedicated sanitised cloth and use separate jugs for dairy, oat, soya, and almond milks.</li>
              <li><strong>Use clean utensils &amp; dedicated prep areas.</strong> Wash hands, clean down surfaces, and use separate tongs, boards, and pans for gluten-free or allergen-free orders.</li>
              <li><strong>Check supplier swaps immediately.</strong> If a supplier substitutes an ingredient (e.g. a different sauce, syrup, bread, or pastry), check the new label before serving and notify management.</li>
            </ul>
            <div class="stb-note-strip" style="margin-top: 4mm;">
              <strong>Honest Communication Saves Lives:</strong> If we cannot guarantee an item is free from cross-contact in our busy kitchen, tell the customer clearly and honestly so they can make an informed choice.
            </div>
          </div>
        </div>
      </div>
      {_page_footer(8, total_pages)}
    </section>
    """
    pages.append({"page": 8, "module": "mod-3", "label": "Mod 3 · p.3", "title": "Module 3: Allergen Labelling & Natasha's Law", "html": m3_p3})

    # -------------------------------------------------------------------------
    # PAGE 9: MODULE 4 — PAGE 1
    # -------------------------------------------------------------------------
    m4_p1 = f"""
    <section class="stb-page stb-spread" data-page="9" data-module="mod-4">
      <div class="stb-col-left">
        {_module_header("Module 4: Food Storage")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Identify food safety hazards and recognise how to prevent contamination of food.",
              "Explain safe food preparation and storage practices."
          ])}

          <div class="stb-term-card">
            <div class="stb-term-title">Key terminology</div>
            <ul class="stb-ul stb-ul-tight" style="margin-bottom: 0;">
              <li><strong>The ‘danger zone’</strong> — The temperature range between <strong>5 °C and 63 °C</strong> is known as the danger zone, as bacteria multiply rapidly between these temperatures.</li>
              <li><strong>Traceability</strong> — This allows you to keep track of a food product or ingredient through all the stages of production, distribution and sale. All food businesses must have records in place to be able to trace foods in the event of an incident. This could be in the form of an invoice or a delivery note from the suppliers.</li>
            </ul>
          </div>

          <div class="stb-illus-center" style="margin-top: 7mm;">
            {svg_danger_zone_triangle()}
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Suppliers and deliveries</h3>
          <p class="stb-p">Food must be delivered in a manner that complies with food safety law. In practice, this means:</p>
          <ul class="stb-ul stb-ul-compact">
            <li>High-risk food must always be distributed in insulated or refrigerated vehicles.</li>
            <li>Thermometers should be fitted in all vehicles.</li>
            <li>Refrigerated vehicles must never be loaded with warm food.</li>
            <li>Refrigerated vehicles must be pre-cooled before loading.</li>
            <li>Doors should be open for a minimal amount of time and the refrigerators switched off to prevent cooling units from icing up.</li>
            <li>Vehicles should be cleaned regularly.</li>
            <li>Different foods should not be transported together unless completely segregated.</li>
          </ul>

          <p class="stb-p" style="margin-top: 3mm;">During the delivery and storage of food, <strong>chilled foods must be kept at 1 °C to 5 °C</strong>. <strong>Frozen foods should be maintained at -18 °C or below.</strong></p>

          <div class="stb-two-mini" style="align-items: center;">
            <div style="flex: 1;">
              <p class="stb-p" style="margin-bottom: 1.5mm;">Check the condition of all frozen and chilled food before accepting it:</p>
              <ul class="stb-ul stb-ul-compact">
                <li>The temperature.</li>
                <li>The freshness.</li>
                <li>The colour &amp; smell.</li>
                <li>The labelling &amp; packaging.</li>
                <li>The use-by and best before dates.</li>
                <li>Any signs of pests.</li>
              </ul>
            </div>
            <div style="flex: 0 0 auto;">
              {svg_chilled_thermometer()}
            </div>
          </div>

          <div class="stb-shaded-box" style="margin-top: 3.5mm;">
            <p class="stb-p" style="margin-bottom: 0;"><strong>You should always keep records of food deliveries.</strong> If you are concerned about anything to do with a delivery, such as the temperature of the food, it must be rejected and you should report it to your manager immediately.</p>
          </div>
        </div>
      </div>
      {_page_footer(9, total_pages)}
    </section>
    """
    pages.append({"page": 9, "module": "mod-4", "label": "Mod 4 · p.1", "title": "Module 4: Deliveries, Danger Zone & Traceability", "html": m4_p1})

    # -------------------------------------------------------------------------
    # PAGE 10: MODULE 4 — PAGE 2
    # -------------------------------------------------------------------------
    m4_p2 = f"""
    <section class="stb-page stb-spread" data-page="10" data-module="mod-4">
      <div class="stb-col-left">
        {_module_header("Module 4: Food Storage")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Food storage</h3>
          <p class="stb-p">Storing food correctly is an essential part of food safety. Food that is stored incorrectly can quickly spoil and result in contamination hazards, including:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>Mould.</li>
            <li>Discolouration.</li>
            <li>Pest activity.</li>
            <li>Staleness.</li>
            <li>The multiplication of pathogenic bacteria.</li>
          </ul>

          <p class="stb-p" style="margin-top: 3mm;"><strong>Preserving food restricts the growth of pathogenic and spoilage bacteria.</strong> Some of the most common methods of food preservation are pasteurisation, dehydration, vacuum packing, pickling and smoking. Whichever method is used, the packaging must be in good condition.</p>

          <p class="stb-p"><strong>Dry food stores</strong> are areas used for low-risk foods that can be stored at ambient or room temperature. To be fit for purpose, they must be well-ventilated, cleaned and tidied regularly, have food stored in pest-proof containers and suitable racking to ensure no food is stored on the floor.</p>

          <p class="stb-p" style="margin-bottom: 0;"><strong>Fruit and vegetables</strong> should be stored away from other foods and checked for mould regularly. Any dirty vegetables that are contaminated with soil, such as lettuce or potatoes, should be stored below fruits and clean vegetables. Potatoes need to be stored in the dark to prevent them from turning green, sprouting or producing the toxic chemical <strong>solanine</strong>.</p>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Chilled and frozen food storage</h3>
          <p class="stb-p">Fridges must consistently operate at the right temperature for the food stored within to be safe to eat.</p>
          <p class="stb-p">The legal maximum temperature for fresh food being stored under refrigeration is <strong>8 °C</strong>. As best practice, we set Spill The Beans fridge temperatures between <strong>1 °C and 5 °C</strong>.</p>
          <p class="stb-p">Every temperature check needs to be recorded so that you can detect any issues. This also acts as evidence towards a due diligence defence. <strong>These records must be accurate and not falsified in any way.</strong></p>
          <p class="stb-p">To reduce the growth of bacteria, many types of foods must be kept in fridges, such as dairy products and meat (both raw and cooked). Make sure that <strong>food is never put in front of the cooling unit</strong> as this prevents cool air from circulating, and <strong>never put hot food in the fridge</strong> as this raises the internal temperature.</p>

          <div class="stb-two-mini" style="align-items: center; margin-top: 2mm;">
            <div style="flex: 1;">
              <p class="stb-p"><strong>Commercial freezers must operate between -18 °C and -22 °C</strong> to stop the growth of bacteria. Spores and pathogenic bacteria, however, are not destroyed at this temperature and are instead dormant. Once thawed, bacteria can grow again — treat thawed food as fresh and cook immediately.</p>
              <p class="stb-p" style="margin-bottom: 0;">You can pack frozen food tightly together but <strong>never go above the freezer load line.</strong> Always separate raw and ready-to-eat foods, just as in a fridge.</p>
            </div>
            <div style="flex: 0 0 auto;">
              {svg_commercial_fridge()}
            </div>
          </div>
        </div>
      </div>
      {_page_footer(10, total_pages)}
    </section>
    """
    pages.append({"page": 10, "module": "mod-4", "label": "Mod 4 · p.2", "title": "Module 4: Dry, Chilled & Frozen Storage", "html": m4_p2})

    # -------------------------------------------------------------------------
    # PAGE 11: MODULE 4 — PAGE 3
    # -------------------------------------------------------------------------
    m4_p3 = f"""
    <section class="stb-page stb-spread" data-page="11" data-module="mod-4">
      <div class="stb-col-left">
        {_module_header("Module 4: Food Storage")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Use-by and best before dates</h3>
          <p class="stb-p"><strong>Use-by dates are generally found on high-risk foods that need to be in the fridge and state the date up to which the food is safe to be eaten.</strong> It is possible to freeze foods before their use-by dates, but they must be cooked and eaten within 24 hours after defrosting.</p>
          <p class="stb-p">Foods labelled with a use-by date must be checked daily — once the date has passed, the food is no longer safe to eat and is <strong>illegal to use, distribute, sell or display.</strong></p>
          <p class="stb-p"><strong>Best before dates are only used for low-risk foods and are an indicator of quality rather than food safety.</strong> Food may begin to lose its taste and texture once past the date. Foods can be legally sold after the best before date, <strong>with the exception of eggs.</strong></p>
          <p class="stb-p">The date marks <strong>‘display until’</strong> and <strong>‘sell by’</strong> are instructions for staff members, not customers.</p>

          <div class="stb-date-compare" style="margin-top: 6mm;">
            <div class="stb-date-pill stb-date-danger">
              <div class="stb-date-tag">USE BY</div>
              <div><strong>SAFETY LIMIT</strong><br>High-risk chilled food · Check daily · Illegal past date</div>
            </div>
            <div class="stb-date-pill stb-date-quality">
              <div class="stb-date-tag">BEST BEFORE</div>
              <div><strong>QUALITY GUIDE</strong><br>Low-risk ambient food · Check weekly · Never past date for eggs</div>
            </div>
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <div class="stb-focus-box">
            <h4 class="stb-h4">Stock rotation (FIFO)</h4>
            <p class="stb-p">All food premises should follow the <strong>FIFO (First In, First Out)</strong> stock rotation system to make sure older food is used before newer food.</p>
            <p class="stb-p">Poor stock rotation can lead to a number of issues, such as:</p>
            <ul class="stb-ul stb-ul-tight">
              <li>Food spoilage.</li>
              <li>Unacceptable levels of bacterial contamination.</li>
              <li>Food wastage.</li>
              <li>Pest activity.</li>
            </ul>
            <p class="stb-p" style="margin-bottom: 0;">To ensure good stock rotation, check <strong>use-by dates daily</strong> and check <strong>best before dates on at least a weekly basis.</strong></p>
          </div>

          <div class="stb-shelf-diagram" style="margin-top: 6mm;">
            <div class="stb-shelf-title">SAFE FRIDGE SHELF ORDER (TOP TO BOTTOM)</div>
            <div class="stb-shelf-row s-rte"><span>TOP SHELF</span><strong>Ready-to-Eat Foods</strong><em>Cakes, pastries, butter, cooked desserts</em></div>
            <div class="stb-shelf-row s-dairy"><span>UPPER MID</span><strong>Dairy &amp; Washed Salads</strong><em>Milk, cheeses, cream, pre-washed leaves</em></div>
            <div class="stb-shelf-row s-cooked"><span>LOWER MID</span><strong>Cooked Meats &amp; Prepared Sauces</strong><em>Covered &amp; date-labelled containers</em></div>
            <div class="stb-shelf-row s-raw"><span>BOTTOM</span><strong>Raw Meat, Poultry &amp; Fish</strong><em>Sealed drip-proof trays — NEVER above RTE</em></div>
            <div class="stb-shelf-row s-veg"><span>DRAWER</span><strong>Unwashed Soil Vegetables</strong><em>Separate sealed drawer away from RTE food</em></div>
          </div>
        </div>
      </div>
      {_page_footer(11, total_pages)}
    </section>
    """
    pages.append({"page": 11, "module": "mod-4", "label": "Mod 4 · p.3", "title": "Module 4: Date Labels, FIFO & Shelf Order", "html": m4_p3})

    # -------------------------------------------------------------------------
    # PAGE 12: MODULE 5 — PAGE 1
    # -------------------------------------------------------------------------
    m5_p1 = f"""
    <section class="stb-page stb-spread" data-page="12" data-module="mod-5">
      <div class="stb-col-left">
        {_module_header("Module 5: Food Preparation")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Identify food safety hazards and recognise how to prevent contamination of food.",
              "Explain safe food preparation and storage practices."
          ])}

          <h3 class="stb-h3">Thawing frozen food</h3>
          <p class="stb-p">Where possible, <strong>you should thaw frozen food in a fridge before using it.</strong> This helps to keep it at a safe temperature while it defrosts.</p>
          <p class="stb-p">There are rules you must follow to thaw frozen food safely:</p>
          <ul class="stb-ul">
            <li>Thaw raw meat and poultry in a separate area from other food to prevent contamination.</li>
            <li>Place food that is vacuum-packed or in a container under cold, running water if you cannot defrost it in the fridge to allow for even thawing.</li>
            <li>Check for uneven heating when thawing food using a microwave, as this can lead to some parts of the food being defrosted while other parts remain frozen.</li>
            <li>Refrigerate or cook food immediately after it has been thawed to prevent the growth of bacteria.</li>
            <li>Thoroughly clean and disinfect the area you used for thawing food.</li>
          </ul>

          <div class="stb-note-strip" style="margin-top: 6mm;">
            <strong>Digital Probe Hygiene Tip:</strong> Always clean and sanitise the probe stem with an antibacterial probe wipe <em>before and after</em> every single temperature check to prevent cross-contamination.
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <p class="stb-p" style="font-weight: 700; margin-bottom: 2mm;">Special care must be taken to defrost or cook frozen poultry safely.</p>
          <p class="stb-p" style="margin-bottom: 2mm;">You must:</p>
          <ul class="stb-ul stb-ul-tight">
            <li><strong>Never wash poultry</strong> or run it under water to defrost it.</li>
            <li>Ensure that it is thoroughly defrosted before cooking.</li>
            <li>Cook it within <strong>24 hours</strong> of it being thawed. It is only safe to cook when the body and legs are pliable and completely free from ice crystals.</li>
            <li>Check its core temperature. Poultry is cooked thoroughly when the thickest part of the meat is at least <strong>75 °C</strong>.</li>
            <li>Always follow the manufacturer’s instructions.</li>
          </ul>

          <div class="stb-focus-box" style="margin-top: 5mm;">
            <h4 class="stb-h4">Cooking and reheating</h4>
            <p class="stb-p">Although the surface colour and texture of food may suggest that it’s cooked, this is not a reliable indicator. To ensure food is thoroughly cooked, you must check its core temperature:</p>
            <ul class="stb-ul stb-ul-compact">
              <li>UK general standard: cook and reheat to a core temperature of <strong>70 °C for two minutes</strong> or <strong>75 °C for 30 seconds</strong>.</li>
              <li><strong>In Scotland (Spill The Beans standard):</strong> food must be cooked to at least <strong>75 °C</strong>, and when reheating food the core temperature must reach at least <strong>82 °C</strong>.</li>
            </ul>
            <p class="stb-p" style="margin-top: 2.5mm; margin-bottom: 1.5mm;">To ensure safe cooking and reheating:</p>
            <ul class="stb-ul stb-ul-compact" style="margin-bottom: 0;">
              <li>Keep pans covered wherever possible to avoid physical contamination.</li>
              <li>Food must be eaten or chilled as soon as possible after cooking.</li>
              <li>Acidic food must not be cooked or reheated in copper or aluminium pans (chemical contamination risk).</li>
              <li>Never use the same spoon to repeatedly taste food.</li>
              <li><strong>Never reheat food more than once.</strong> Each cool/reheat cycle multiplies bacterial growth risk.</li>
            </ul>
          </div>
        </div>
      </div>
      {_page_footer(12, total_pages)}
    </section>
    """
    pages.append({"page": 12, "module": "mod-5", "label": "Mod 5 · p.1", "title": "Module 5: Thawing, Cooking & Reheating", "html": m5_p1})

    # -------------------------------------------------------------------------
    # PAGE 13: MODULE 5 — PAGE 2
    # -------------------------------------------------------------------------
    m5_p2 = f"""
    <section class="stb-page stb-spread" data-page="13" data-module="mod-5">
      <div class="stb-col-left">
        {_module_header("Module 5: Food Preparation")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Cooling food</h3>
          <p class="stb-p">Cooling food correctly helps to control microbial contamination by preventing harmful bacteria from growing. Depending on the type of food, different cooling methods should be used.</p>
          <p class="stb-p"><strong>You must never place hot food straight in a refrigerator to cool.</strong> Instead, use ice baths, fans, shallow trays or a blast chiller to speed up the cooling process.</p>
          <p class="stb-p">Ideally, food should be cooled within <strong>90 minutes</strong>, though larger items can take longer. As soon as food is cooled, store it below <strong>5 °C</strong> (the legal limit is 8 °C).</p>
          <p class="stb-p">Food undergoing a cooling process must be covered and kept away from raw food to prevent cross-contamination.</p>

          <div class="stb-divider" style="margin: 4.5mm 0;"></div>

          <h3 class="stb-h3">Hot and cold holding</h3>
          <p class="stb-p">Legally, food kept hot before serving (such as soup kettles or hot counters) must be held at <strong>63 °C or above</strong>. Record the temperature when first placed into hot holding and check again after two hours. <strong>If the temperature is below 63 °C, it must be disposed of.</strong></p>
          <p class="stb-p">When replenishing hot food counters, do not mix fresh food with food already on display, as older food can be left out too long.</p>
          <p class="stb-p">Food kept cold during service (such as display cabinets or salad bars) must be held at <strong>8 °C or below</strong> (best practice: <strong>1 °C to 5 °C</strong>). Routinely check the unit temperature — <strong>if food rises above 8 °C, it must be disposed of within four hours.</strong></p>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Food service</h3>
          <p class="stb-p">When food is placed on display, such as cake domes, pastry counters or chilled sandwich cabinets, hazards can occur if correct procedures are not followed.</p>
          <p class="stb-p">When replenishing food on display, you must:</p>
          <ul class="stb-ul stb-ul-tight">
            <li>Use fresh, clean containers to avoid cross-contamination.</li>
            <li>Check the dates of any pre-packaged food on display.</li>
            <li>Adhere to proper FIFO stock rotation methods.</li>
            <li>If you don’t have refrigerated display units, display the minimum amount of food necessary.</li>
          </ul>
          <p class="stb-p">Ensure you cover, wrap or protect displayed food with equipment like cloches, domes or sneeze screens to minimise contamination.</p>

          <div class="stb-temp-card" style="margin-top: 5mm;">
            <div class="stb-temp-card-title">SCOTLAND CRITICAL TEMPERATURES AT A GLANCE</div>
            <div class="stb-temp-rows">
              <div class="stb-temp-row"><span class="t-badge t-reheat">≥ 82 °C</span><span>Reheating food (Scotland legal best practice)</span></div>
              <div class="stb-temp-row"><span class="t-badge t-cook">≥ 75 °C</span><span>Core cooking temp (poultry, meats &amp; dishes)</span></div>
              <div class="stb-temp-row"><span class="t-badge t-hot">≥ 63 °C</span><span>Minimum hot holding temperature</span></div>
              <div class="stb-temp-row"><span class="t-badge t-danger">5–63 °C</span><span><strong>DANGER ZONE</strong> — rapid bacterial growth</span></div>
              <div class="stb-temp-row"><span class="t-badge t-chill">1–5 °C</span><span>Chilled fridges &amp; display (8 °C legal max)</span></div>
              <div class="stb-temp-row"><span class="t-badge t-freeze">≤ -18 °C</span><span>Commercial freezer storage (-18 °C to -22 °C)</span></div>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; margin-top: 3mm;">
            {svg_digital_probe()}
          </div>
        </div>
      </div>
      {_page_footer(13, total_pages)}
    </section>
    """
    pages.append({"page": 13, "module": "mod-5", "label": "Mod 5 · p.2", "title": "Module 5: Cooling, Holding & Food Service", "html": m5_p2})

    # -------------------------------------------------------------------------
    # PAGE 14: MODULE 6 — PAGE 1
    # -------------------------------------------------------------------------
    m6_p1 = f"""
    <section class="stb-page stb-spread" data-page="14" data-module="mod-6">
      <div class="stb-col-left">
        {_module_header("Module 6: Personal Hygiene")}
        <div class="stb-left-body">
          {_learning_outcomes([
              "Outline the importance of personal hygiene."
          ])}

          <h3 class="stb-h3">Hand washing</h3>
          <p class="stb-p">You must wash your hands regularly throughout the day to prevent transferring food poisoning bacteria. <strong>By law, all food premises should have hand washing basins with hot and cold water, soap and drying facilities.</strong></p>
          <p class="stb-p" style="margin-bottom: 2.5mm;">The 7 steps for effectively washing your hands are:</p>
          <ol class="stb-ol">
            <li>Wet your hands with warm water and apply enough soap to cover them.</li>
            <li>Rub your hands palm to palm in circular motions. Rotate clockwise and anticlockwise.</li>
            <li>Link the fingers of one hand on top of the other and rub, then swap and repeat for the other hand.</li>
            <li>Link your fingers together, facing each other, then rub your palms and fingers together.</li>
            <li>Interlock your fingers and rub the backs of them against your palms.</li>
            <li>Enclose your right hand around your left thumb and rub as you rotate it, then swap and repeat. Rub your fingers over your left palm in a circular motion, then swap and repeat.</li>
            <li>For hand-operated taps, use your elbow or a clean paper towel to turn them off (preventing reinfection). Dry your hands with a single-use paper towel and dispose of it in a foot-operated bin.</li>
          </ol>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Hygiene considerations</h3>
          <p class="stb-p">People often do things without thinking, which can lead to bad habits and contaminate food — such as wiping your nose on your sleeve, biting your nails or using a tea towel to wipe your hands instead of washing them.</p>
          <p class="stb-p">You should also consider the following things that may contaminate food:</p>
          <ul class="stb-ul stb-ul-compact">
            <li><strong>Hair should always be tied back and covered</strong> (e.g. hairnet or hat). Facial hair should be covered with a beard covering. Put these on <em>before</em> other protective clothing.</li>
            <li><strong>Jewellery or wristwatches shouldn’t be worn</strong> when working with food as they harbour dirt/bacteria and stones or metal pieces can fall into food.</li>
            <li><strong>Smoking should only take place in designated areas</strong> — protective clothing must be removed first, and you must always wash your hands after smoking.</li>
            <li><strong>Strong-smelling perfumes shouldn’t be worn</strong> as the smell can taint food, especially foods with high fat content.</li>
            <li><strong>Heavy make-up or mascara shouldn’t be worn</strong> as it can flake off into food or onto surfaces.</li>
            <li><strong>False eyelashes</strong> can trap dirt or bacteria and detach into food or onto surfaces.</li>
            <li><strong>Nails should be short and clean.</strong> Do not wear nail polish or artificial nails as these can chip or detach and contaminate food.</li>
          </ul>

          <div class="stb-hygiene-row" style="margin-top: 5mm;">
            <div class="stb-hygiene-item">{svg_hygiene_badge("lashes")}<span>No False Lashes</span></div>
            <div class="stb-hygiene-item">{svg_hygiene_badge("nails")}<span>Short, Clean Nails</span></div>
            <div class="stb-hygiene-item">{svg_hygiene_badge("makeup")}<span>No Heavy Make-Up</span></div>
            <div class="stb-hygiene-item">{svg_hygiene_badge("perfume")}<span>No Strong Perfume</span></div>
          </div>
        </div>
      </div>
      {_page_footer(14, total_pages)}
    </section>
    """
    pages.append({"page": 14, "module": "mod-6", "label": "Mod 6 · p.1", "title": "Module 6: Hand Washing & Grooming Standards", "html": m6_p1})

    # -------------------------------------------------------------------------
    # PAGE 15: MODULE 6 — PAGE 2
    # -------------------------------------------------------------------------
    m6_p2 = f"""
    <section class="stb-page stb-spread" data-page="15" data-module="mod-6">
      <div class="stb-col-left">
        {_module_header("Module 6: Personal Hygiene")}
        <div class="stb-left-body">
          <h3 class="stb-h3">Protective clothing</h3>
          <p class="stb-p">Protective clothing reduces the risk of food being contaminated by anything on your body.</p>
          <p class="stb-p">If you are instructed to wear protective clothing, you must do so properly. It should completely cover normal clothing and be <strong>clean, washable, ideally light-coloured and without external pockets.</strong></p>
          <p class="stb-p">Wear protective clothing at all times <strong>except when visiting the toilet, travelling to work or during breaks.</strong></p>
          <p class="stb-p">If you wear protective gloves to handle food, they must be <strong>food grade</strong>. Gloves can become just as contaminated as hands. Therefore, it’s important that you:</p>
          <ul class="stb-ul stb-ul-tight">
            <li><strong>Change your gloves just as often as you wash your hands.</strong> For example, never wear the same gloves to prepare food, empty the bin and then return to food.</li>
            <li><strong>Replace damaged gloves immediately.</strong></li>
            <li><strong>Change your gloves after handling high-risk foods and foods containing allergens.</strong></li>
            <li><strong>Never wipe your hands or gloves on your protective clothing,</strong> as this transfers bacteria.</li>
          </ul>
          <p class="stb-p" style="font-weight: 700; margin-top: 3mm;">You should always wash your hands before putting on protective gloves.</p>

          <div class="stb-note-strip" style="margin-top: 5mm;">
            <strong>48-Hour Illness Rule:</strong> If you suffer from vomiting or diarrhoea, report it to your manager immediately and do not return to food handling until you have been completely symptom-free for at least <strong>48 hours</strong>.
          </div>
        </div>
      </div>

      <div class="stb-col-right">
        <div class="stb-right-body">
          <h3 class="stb-h3">Wounds and sores</h3>
          <p class="stb-p">In your workplace, first-aid kits should be available and include:</p>
          <ul class="stb-ul stb-ul-tight">
            <li><strong>Burn treatment sachets, burn gel dressings, clothing scissors</strong> and information on how to immediately treat burns.</li>
            <li><strong>Eyewash and treatment for eye injuries,</strong> such as those caused by cleaning chemicals, hot liquids or water splashed into the eyes.</li>
            <li><strong>Antiseptic wipes, hydrogel dressings and brightly-coloured, waterproof plasters</strong> to treat cuts, wounds and sores. These must be highly visible so they can be seen easily if they fall off.</li>
            <li><strong>Conforming bandages</strong> in the event of any broken bones.</li>
          </ul>

          <p class="stb-p" style="margin-top: 3mm;">Skin conditions, such as eczema, can also cause contamination and those who suffer with it should be excluded from food handling duties. However, if symptoms are very mild, protective gloves may be used as long as the handler follows the correct procedures.</p>

          <div style="display:flex; justify-content:flex-end; align-items:center; gap: 6mm; margin-top: 8mm;">
            <div class="stb-plaster-callout">
              <strong>Why Blue Plasters?</strong><br>
              No natural food is bright blue — making a lost plaster instantly visible before it reaches a customer. Always cover cuts on hands with a blue waterproof plaster (and a food-grade glove if needed).
            </div>
            {svg_blue_plaster_hand()}
          </div>
        </div>
      </div>
      {_page_footer(15, total_pages)}
    </section>
    """
    pages.append({"page": 15, "module": "mod-6", "label": "Mod 6 · p.2", "title": "Module 6: Protective Clothing, Gloves & Wounds", "html": m6_p2})

    return pages


# =============================================================================
# SHARED PUBLICATION STYLESHEET (USED IN BOTH STANDALONE HTML/PDF & APP VIEWER)
# =============================================================================

HANDBOOK_CSS = r"""
/* Spill The Beans — Editorial Landscape A4 Publication Stylesheet */
@page {
  size: 297mm 210mm;
  margin: 0;
}

.stb-handbook-root,
.stb-handbook-root * {
  box-sizing: border-box;
}

.stb-handbook-root {
  font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #241914;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.stb-page {
  width: 297mm;
  height: 210mm;
  position: relative;
  overflow: hidden;
  background: #FDFBF7;
  page-break-after: always;
  break-after: page;
}
.stb-page:last-child {
  page-break-after: auto;
  break-after: auto;
}

/* ==================== COVER PAGE ==================== */
.stb-cover-page {
  display: grid;
  grid-template-columns: 54% 46%;
}

.stb-cover-left {
  background: linear-gradient(155deg, #241712 0%, #3A241B 58%, #4F3122 100%);
  color: #FDFBF7;
  padding: 13mm 13mm 11mm 14mm;
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  border-right: 4px solid #B8602E;
}

.stb-botanical-bg {
  position: absolute;
  right: -18mm;
  top: -10mm;
  width: 112mm;
  height: 112mm;
  pointer-events: none;
}

.stb-cover-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4mm;
  position: relative;
  z-index: 2;
}

.stb-edition-pill {
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 1.1px;
  color: #F4D2A8;
  border: 1px solid rgba(244, 210, 168, 0.4);
  background: rgba(184, 96, 46, 0.28);
  padding: 1.8mm 3.5mm;
  border-radius: 99px;
  white-space: nowrap;
}

.stb-cover-center {
  position: relative;
  z-index: 2;
  margin-top: 4mm;
}

.stb-cover-eyebrow {
  font-size: 8.5pt;
  font-weight: 800;
  letter-spacing: 1.5px;
  color: #E6B583;
  margin-bottom: 3.5mm;
}

.stb-cover-h1 {
  font-family: Georgia, "Palatino Linotype", "Book Antiqua", Palatino, serif;
  font-size: 32pt;
  line-height: 1.12;
  font-weight: 700;
  color: #FDFBF7;
  margin: 0 0 5mm 0;
  letter-spacing: -0.3px;
}

.stb-cover-sub {
  font-size: 10.5pt;
  line-height: 1.55;
  color: #E7DBD1;
  margin: 0 0 6mm 0;
  max-width: 124mm;
}

.stb-cover-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 2.5mm;
}

.stb-cover-badges span {
  font-size: 8pt;
  font-weight: 700;
  color: #FDFBF7;
  background: rgba(255, 255, 255, 0.11);
  border: 1px solid rgba(230, 181, 131, 0.32);
  padding: 1.6mm 3.4mm;
  border-radius: 5px;
}

.stb-cover-issue-box {
  position: relative;
  z-index: 2;
  background: rgba(20, 12, 9, 0.45);
  border: 1px solid rgba(230, 181, 131, 0.35);
  border-radius: 8px;
  padding: 4.5mm 5.5mm;
  display: grid;
  grid-template-columns: 1.25fr 0.75fr;
  gap: 3mm 5mm;
}
.stb-issue-field:last-child {
  grid-column: 1 / -1;
}
.stb-issue-lbl {
  display: block;
  font-size: 6.8pt;
  font-weight: 800;
  letter-spacing: 1px;
  color: #E6B583;
  margin-bottom: 0.7mm;
}
.stb-issue-val {
  display: block;
  font-size: 10pt;
  font-weight: 700;
  color: #FDFBF7;
}

.stb-cover-right {
  background: #EFE8DC;
  padding: 12mm 12mm 10mm 12mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.stb-toc-kicker {
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 1.4px;
  color: #B8602E;
  margin-bottom: 1.5mm;
}
.stb-toc-header h2 {
  font-family: Georgia, "Palatino Linotype", serif;
  font-size: 19pt;
  color: #2A1C16;
  margin: 0 0 2mm 0;
}
.stb-toc-header p {
  font-size: 9pt;
  color: #5C4B41;
  margin: 0;
  line-height: 1.4;
}

.stb-toc-list {
  display: flex;
  flex-direction: column;
  gap: 2.8mm;
  margin: 4mm 0;
}
.stb-toc-item {
  display: grid;
  grid-template-columns: 9.5mm 1fr auto;
  align-items: center;
  gap: 3.5mm;
  background: #FDFBF7;
  border: 1px solid #DDD2C3;
  border-left: 3.5px solid #B8602E;
  border-radius: 6px;
  padding: 2.8mm 3.8mm;
}
.stb-toc-item.stb-toc-signoff {
  border-left-color: #2A1C16;
  background: #F6EFE5;
}
.stb-toc-num {
  width: 8.5mm;
  height: 8.5mm;
  border-radius: 6px;
  background: #2A1C16;
  color: #F4D2A8;
  font-size: 9.5pt;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}
.stb-toc-info strong {
  display: block;
  font-size: 9.3pt;
  color: #241914;
  line-height: 1.25;
}
.stb-toc-info span {
  display: block;
  font-size: 7.7pt;
  color: #67574D;
  line-height: 1.25;
  margin-top: 0.5mm;
}
.stb-toc-pg {
  font-size: 8.2pt;
  font-weight: 700;
  color: #8C4A22;
  white-space: nowrap;
}
.stb-cover-right-foot {
  font-size: 7.6pt;
  color: #6B5A50;
  text-align: center;
  border-top: 1px solid #D3C6B4;
  padding-top: 2.5mm;
}

/* ==================== TWO-COLUMN SPREADS (PAGES 2-16) ==================== */
.stb-spread {
  display: grid;
  grid-template-columns: 50% 50%;
}

.stb-col-left {
  background: linear-gradient(140deg, #FDFBF7 0%, #FDFBF7 64%, #F6F1EA 100%);
  display: flex;
  flex-direction: column;
  height: 210mm;
  position: relative;
}

.stb-col-right {
  background: #EFE8DC;
  height: 210mm;
  position: relative;
  border-left: 1px solid #DFD4C4;
}

/* Module Banner on top of Left Column (mirrors source PDF header block) */
.stb-mod-banner {
  background: linear-gradient(135deg, #2A1C16 0%, #4A2E20 100%);
  color: #FDFBF7;
  padding: 5.5mm 10.5mm 5mm 10.5mm;
  border-bottom: 3px solid #B8602E;
  min-height: 31mm;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.stb-mod-kicker {
  font-size: 6.7pt;
  font-weight: 800;
  letter-spacing: 1.3px;
  color: #E6B583;
  margin-bottom: 1mm;
}
.stb-mod-course {
  font-family: Georgia, "Palatino Linotype", "Book Antiqua", serif;
  font-size: 16.5pt;
  font-weight: 400;
  color: #FDFBF7;
  line-height: 1.15;
}
.stb-mod-title {
  font-size: 11.2pt;
  font-weight: 800;
  color: #F4C796;
  margin-top: 1.5mm;
  line-height: 1.2;
}

.stb-left-body {
  padding: 6.5mm 10.5mm 17mm 10.5mm;
  flex: 1;
}

.stb-right-body {
  padding: 8mm 10.5mm 17mm 10.5mm;
  height: 100%;
}

/* ==================== TYPOGRAPHY & BLOCKS ==================== */
.stb-h3 {
  font-size: 11.2pt;
  font-weight: 800;
  color: #2A1C16;
  margin: 0 0 2.5mm 0;
  letter-spacing: -0.1px;
}

.stb-h4 {
  font-size: 10.4pt;
  font-weight: 800;
  color: #2A1C16;
  margin: 0 0 2.2mm 0;
}

.stb-p {
  font-size: 9.1pt;
  line-height: 1.44;
  color: #2B201A;
  margin: 0 0 2.6mm 0;
}

.stb-ul {
  margin: 0 0 2.5mm 0;
  padding-left: 4.8mm;
  font-size: 9.05pt;
  line-height: 1.42;
  color: #2B201A;
}
.stb-ul li {
  margin-bottom: 1.9mm;
}
.stb-ul-tight li {
  margin-bottom: 1.35mm;
}
.stb-ul-compact {
  font-size: 8.65pt;
  line-height: 1.37;
}
.stb-ul-compact li {
  margin-bottom: 1.1mm;
}

.stb-ol {
  margin: 0 0 2.5mm 0;
  padding-left: 5mm;
  font-size: 8.9pt;
  line-height: 1.41;
  color: #2B201A;
}
.stb-ol li {
  margin-bottom: 1.8mm;
  padding-left: 0.8mm;
}

.stb-divider {
  height: 1.5px;
  background: linear-gradient(90deg, #B8602E 0%, #D9B796 100%);
  margin: 3.5mm 0 4.5mm 0;
  border-radius: 2px;
}

.stb-lo-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 3mm;
}
.stb-lo-text {
  flex: 1;
}
.stb-lo-icon {
  flex: 0 0 auto;
  margin-top: -1mm;
}

/* Key Terminology Card (mirrors dusty rose card in source PDFs) */
.stb-term-card {
  background: #F3E4DB;
  border-left: 4px solid #B8602E;
  border-radius: 6px;
  padding: 4.5mm 5.5mm;
  margin-top: 2mm;
}
.stb-term-title {
  text-align: center;
  font-size: 10pt;
  font-weight: 800;
  color: #2A1C16;
  margin-bottom: 2.2mm;
}
.stb-term-card p {
  font-size: 8.95pt;
  line-height: 1.44;
  margin: 0;
  color: #2B201A;
}

/* Bordered Focus Box (mirrors right-column bordered box in source PDFs) */
.stb-focus-box {
  border: 1.5px solid #B8602E;
  background: rgba(253, 251, 247, 0.58);
  border-radius: 6px;
  padding: 4.5mm 5.5mm;
}

/* Warm Shaded Callout Box (mirrors warm taupe callout in source PDFs) */
.stb-shaded-box {
  background: #DFD3C1;
  border-left: 4px solid #4A2E20;
  border-radius: 5px;
  padding: 3.8mm 5mm;
}

/* Subtle Espresso/Copper Note Strip */
.stb-note-strip {
  background: #F7EEE4;
  border: 1px solid #DFCBB6;
  border-left: 3.5px solid #B8602E;
  border-radius: 5px;
  padding: 3mm 4mm;
  font-size: 8.45pt;
  line-height: 1.4;
  color: #3B281E;
}

.stb-illus-center {
  display: flex;
  justify-content: center;
  align-items: center;
}

.stb-two-mini {
  display: flex;
  align-items: center;
  gap: 3mm;
}
.stb-two-mini-text {
  flex: 1;
}
.stb-two-mini-art {
  flex: 0 0 auto;
}

/* ==================== MODULE-SPECIFIC VISUAL GRIDS ==================== */
.stb-cc-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 3mm 2mm;
  margin: 2.5mm 0 2mm 0;
}
.stb-cc-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 1.4mm;
}
.stb-cc-item span {
  font-size: 7.7pt;
  font-weight: 700;
  line-height: 1.2;
  color: #2A1C16;
}
.stb-cc-wide {
  grid-column: span 2;
}

.stb-six-p-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 2.5mm 3mm;
  margin: 1.5mm 0 2.5mm 0;
}
.stb-six-p-item {
  display: flex;
  align-items: center;
  gap: 2.2mm;
}
.stb-six-p-item span {
  font-size: 8.5pt;
  font-weight: 700;
  color: #2A1C16;
}

/* 14 Allergens Mini Poster */
.allergen-poster {
  background: #FDFBF7;
  border: 1.6px solid #4A2E20;
  border-radius: 7px;
  overflow: hidden;
  box-shadow: 0 2px 6px rgba(42, 28, 22, 0.08);
}
.allergen-poster-head {
  background: #2A1C16;
  color: #F4C796;
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 0.7px;
  text-align: center;
  padding: 1.8mm 2mm;
}
.allergen-poster-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.2mm;
  padding: 2mm;
}
.allergen-tile {
  background: #F6F1EA;
  border: 1px solid #E3D7C6;
  border-radius: 4px;
  padding: 1mm 0.8mm;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.allergen-tile span {
  font-size: 6.3pt;
  font-weight: 700;
  color: #2A1C16;
  line-height: 1.1;
  margin-top: 0.4mm;
}
.allergen-poster-foot {
  background: #EFE8DC;
  font-size: 6.3pt;
  font-weight: 700;
  color: #6B5648;
  text-align: center;
  padding: 1.2mm;
  border-top: 1px solid #DFD3C1;
}

/* Café Allergen Protocol Panel (Mod 3 Page 3 Right) */
.stb-cafe-panel {
  background: #FDFBF7;
  border: 1.5px solid #D5C5B2;
  border-top: 4px solid #2A1C16;
  border-radius: 7px;
  padding: 6mm 6.5mm;
}
.stb-cafe-panel-kicker {
  font-size: 7.2pt;
  font-weight: 800;
  letter-spacing: 1.2px;
  color: #B8602E;
  margin-bottom: 1.5mm;
}

/* Date Comparison Cards (Mod 4 Page 3) */
.stb-date-compare {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3mm;
}
.stb-date-pill {
  border-radius: 6px;
  padding: 3.5mm 4mm;
  font-size: 8pt;
  line-height: 1.35;
}
.stb-date-danger {
  background: #FCECEB;
  border: 1.4px solid #C83E35;
}
.stb-date-quality {
  background: #FAF0E2;
  border: 1.4px solid #C9822B;
}
.stb-date-tag {
  display: inline-block;
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 0.8px;
  padding: 0.7mm 2.2mm;
  border-radius: 4px;
  margin-bottom: 1.6mm;
  color: #FFF;
}
.stb-date-danger .stb-date-tag { background: #C83E35; }
.stb-date-quality .stb-date-tag { background: #B8602E; }

/* Fridge Shelf Diagram (Mod 4 Page 3) */
.stb-shelf-diagram {
  background: #FDFBF7;
  border: 1.5px solid #4A2E20;
  border-radius: 7px;
  overflow: hidden;
}
.stb-shelf-title {
  background: #2A1C16;
  color: #F4C796;
  font-size: 7.6pt;
  font-weight: 800;
  letter-spacing: 0.9px;
  padding: 2.2mm 4mm;
}
.stb-shelf-row {
  display: grid;
  grid-template-columns: 20mm 40mm 1fr;
  align-items: center;
  gap: 2.5mm;
  padding: 2.3mm 3.5mm;
  border-top: 1px solid #E5DACB;
  font-size: 7.9pt;
}
.stb-shelf-row span {
  font-size: 6.7pt;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: #FDFBF7;
  background: #4A2E20;
  text-align: center;
  padding: 0.8mm 1.5mm;
  border-radius: 3px;
}
.stb-shelf-row.s-rte span { background: #2E7D4F; }
.stb-shelf-row.s-dairy span { background: #3B7A8C; }
.stb-shelf-row.s-cooked span { background: #B8602E; }
.stb-shelf-row.s-raw span { background: #C83E35; }
.stb-shelf-row.s-veg span { background: #7D5238; }
.stb-shelf-row strong { color: #241914; font-size: 8.1pt; }
.stb-shelf-row em { font-style: normal; color: #615249; font-size: 7.6pt; }

/* Scotland Critical Temps Card (Mod 5 Page 2) */
.stb-temp-card {
  background: #FDFBF7;
  border: 1.5px solid #4A2E20;
  border-radius: 7px;
  overflow: hidden;
}
.stb-temp-card-title {
  background: #2A1C16;
  color: #F4C796;
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 0.8px;
  padding: 2mm 4mm;
}
.stb-temp-rows {
  padding: 2mm 3.5mm;
  display: flex;
  flex-direction: column;
  gap: 1.5mm;
}
.stb-temp-row {
  display: flex;
  align-items: center;
  gap: 3mm;
  font-size: 8.2pt;
}
.t-badge {
  display: inline-block;
  min-width: 17mm;
  text-align: center;
  font-size: 7.6pt;
  font-weight: 800;
  color: #FFF;
  padding: 0.7mm 1.8mm;
  border-radius: 4px;
}
.t-reheat { background: #8C2318; }
.t-cook   { background: #B8602E; }
.t-hot    { background: #C9822B; }
.t-danger { background: #C83E35; }
.t-chill  { background: #3B7A8C; }
.t-freeze { background: #2A4B6E; }

/* Hygiene 4 Badges Row (Mod 6 Page 1) */
.stb-hygiene-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 2.5mm;
}
.stb-hygiene-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 1.4mm;
}
.stb-hygiene-item span {
  font-size: 7.6pt;
  font-weight: 700;
  color: #2A1C16;
}

.stb-plaster-callout {
  flex: 1;
  background: #E8F1F8;
  border: 1.4px solid #2B679E;
  border-radius: 6px;
  padding: 3.8mm 4.5mm;
  font-size: 8.4pt;
  line-height: 1.42;
  color: #1D344A;
}

/* Sign-off Page 16 */
.stb-ref-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2.8mm;
  margin-top: 2mm;
}
.stb-ref-card {
  background: #FAF5EE;
  border: 1px solid #DDD0BF;
  border-left: 3.5px solid #B8602E;
  border-radius: 5px;
  padding: 2.8mm 3.5mm;
  font-size: 8.3pt;
  line-height: 1.35;
}
.stb-ref-lbl {
  display: block;
  font-size: 6.7pt;
  font-weight: 800;
  letter-spacing: 0.8px;
  color: #8C4A22;
  margin-bottom: 0.8mm;
}
.stb-sign-table {
  width: 100%;
  border-collapse: collapse;
  background: #FDFBF7;
  font-size: 8.3pt;
  border: 1.3px solid #4A2E20;
}
.stb-sign-table th {
  background: #2A1C16;
  color: #F4C796;
  text-align: left;
  padding: 2.2mm 3mm;
  font-size: 7.8pt;
  letter-spacing: 0.3px;
}
.stb-sign-table td {
  border: 1px solid #D5C8B8;
  padding: 2.2mm 3mm;
  color: #241914;
}
.stb-sig-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4.5mm 5mm;
}
.stb-sig-field span {
  display: block;
  font-size: 7.2pt;
  font-weight: 700;
  color: #6B5648;
  margin-top: 1mm;
}
.stb-sig-line {
  border-bottom: 1.2px solid #4A2E20;
  min-height: 6.2mm;
  font-size: 9pt;
  font-weight: 700;
  color: #241914;
  padding-bottom: 0.5mm;
}

/* ==================== RUNNING FOOTER ==================== */
.stb-footer {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 14mm;
  padding: 0 10.5mm;
  display: flex;
  align-items: center;
  gap: 4.5mm;
  z-index: 6;
}
.stb-footer-rule {
  flex: 1;
  height: 1px;
  background: #4A2E20;
  opacity: 0.55;
}
.stb-footer-page {
  font-size: 8.6pt;
  font-weight: 700;
  color: #2A1C16;
  white-space: nowrap;
}
.stb-footer-of {
  font-weight: 400;
  color: #6E5C52;
}

/* Brand lockup */
.stb-brand-lockup {
  display: inline-flex;
  align-items: center;
  gap: 2.6mm;
}
.stb-brand-name {
  font-family: Georgia, "Palatino Linotype", serif;
  font-size: 11pt;
  font-weight: 700;
  letter-spacing: 0.8px;
  line-height: 1.05;
}
.stb-brand-loc {
  font-size: 6.4pt;
  font-weight: 800;
  letter-spacing: 1.3px;
  margin-top: 0.5mm;
}
.stb-brand-lockup.compact .stb-brand-name {
  font-size: 8.4pt;
  letter-spacing: 0.6px;
}
.stb-brand-lockup.compact .stb-brand-loc {
  font-size: 5.5pt;
  letter-spacing: 1.1px;
}
"""


SHAWLANDS_THEME_CSS = r"""
/* Subtle Shawlands Branch Brand Accent (Deep Espresso-Pine & Botanical Sage) */
.stb-cover-left {
  background: linear-gradient(155deg, #17231E 0%, #23372F 58%, #2E4A3E 100%) !important;
  border-right-color: #4A9477 !important;
}
.stb-edition-pill {
  color: #D7EFE3 !important;
  border-color: rgba(169, 217, 194, 0.45) !important;
  background: rgba(74, 148, 119, 0.30) !important;
}
.stb-cover-eyebrow,
.stb-issue-lbl {
  color: #B4DEC9 !important;
}
.stb-toc-kicker,
.stb-cafe-panel-kicker {
  color: #2E6F56 !important;
}
.stb-toc-item {
  border-left-color: #2E6F56 !important;
}
.stb-toc-num {
  background: #1D3028 !important;
  color: #D7EFE3 !important;
}
.stb-toc-pg {
  color: #2E6F56 !important;
}
.stb-mod-banner {
  background: linear-gradient(135deg, #1A2923 0%, #2B453A 100%) !important;
  border-bottom-color: #4A9477 !important;
}
.stb-mod-kicker {
  color: #B4DEC9 !important;
}
.stb-screen-toolbar {
  border-bottom-color: #4A9477 !important;
}
.stb-screen-toolbar strong {
  color: #B4DEC9 !important;
}
.stb-screen-toolbar button {
  background: #2E6F56 !important;
}
.stb-screen-toolbar button:hover {
  background: #235844 !important;
}
"""


def _build_mobile_handbook_css(branch: str = "Battlefield") -> str:
    cfg = _branch_config(branch)
    footer_brand = f"SPILL THE BEANS · {cfg['loc_upper']}"
    return f"""
/* ==================== MOBILE-FRIENDLY PORTRAIT EDITION (115mm x 204mm) ==================== */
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

@page :first {{
  margin: 0;
  @bottom-left {{ content: none; }}
  @bottom-center {{ content: none; }}
  @bottom-right {{ content: none; }}
}}

html, body {{
  margin: 0;
  padding: 0;
  background: #17231E;
  font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #17221D;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}}

.stb-screen-toolbar {{
  position: sticky;
  top: 0;
  z-index: 60;
  background: #17231E;
  color: #FDFBF7;
  padding: 10px 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 2px solid #4A9477;
  font-size: 12.5px;
}}
.stb-screen-toolbar strong {{ color: #C9E0D3; }}
.stb-screen-toolbar button {{
  background: #2E6F56;
  color: #FFF;
  border: none;
  border-radius: 8px;
  padding: 8px 13px;
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
}}
.stb-screen-toolbar button:hover {{ background: #235844; }}

.stb-handbook-root {{
  display: block;
  width: 115mm;
  max-width: 100%;
  margin: 14px auto 32px;
  padding: 0;
  background: #F2F6F4;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.42);
  border-radius: 10px;
  overflow: hidden;
}}

.stb-handbook-root,
.stb-handbook-root * {{
  box-sizing: border-box;
}}

/* Override fixed desktop page boxes to natural vertical mobile flow */
.stb-page {{
  width: 100% !important;
  height: auto !important;
  overflow: visible !important;
  background: transparent !important;
  box-shadow: none !important;
  page-break-after: auto !important;
  break-after: auto !important;
  position: relative;
}}

/* Hide desktop spread footers (replaced by accurate @page running footers) */
.stb-footer {{
  display: none !important;
}}

/* ==================== MOBILE COVER (PAGE 1) & TOC (PAGE 2) ==================== */
.stb-cover-page {{
  display: block !important;
}}

.stb-cover-left {{
  background: linear-gradient(160deg, #17231E 0%, #23372F 58%, #2E4A3E 100%) !important;
  color: #FDFBF7;
  width: 100%;
  min-height: 204mm;
  padding: 9mm 7.5mm 8.5mm 7.5mm !important;
  border-right: none !important;
  border-bottom: 3.5px solid #4A9477;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}}

.stb-botanical-bg {{
  position: absolute;
  right: -22mm;
  top: -10mm;
  width: 96mm;
  height: 96mm;
  opacity: 0.7;
  pointer-events: none;
}}

.stb-cover-top {{
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3.5mm;
  position: relative;
  z-index: 2;
}}

.stb-edition-pill {{
  font-size: 7.4pt !important;
  font-weight: 800;
  letter-spacing: 1px;
  color: #D7EFE3 !important;
  border: 1px solid rgba(180, 222, 201, 0.45) !important;
  background: rgba(74, 148, 119, 0.30) !important;
  padding: 1.5mm 3.2mm !important;
  border-radius: 99px;
  display: inline-block;
}}

.stb-cover-center {{
  position: relative;
  z-index: 2;
  margin: 5mm 0;
}}

.stb-cover-eyebrow {{
  font-size: 8.2pt !important;
  font-weight: 800;
  letter-spacing: 1.2px;
  color: #B4DEC9 !important;
  margin-bottom: 3mm;
}}

.stb-cover-h1 {{
  font-family: Georgia, "Palatino Linotype", "Book Antiqua", Palatino, serif;
  font-size: 25.5pt !important;
  line-height: 1.12 !important;
  font-weight: 700;
  color: #FDFBF7;
  margin: 0 0 4.5mm 0 !important;
}}

.stb-cover-sub {{
  font-size: 10.4pt !important;
  line-height: 1.52 !important;
  color: #E3EFE9 !important;
  margin: 0 0 5.5mm 0 !important;
  max-width: 100% !important;
}}

.stb-cover-badges {{
  display: flex;
  flex-wrap: wrap;
  gap: 2.2mm;
}}
.stb-cover-badges span {{
  font-size: 8pt !important;
  font-weight: 700;
  color: #FDFBF7;
  background: rgba(255, 255, 255, 0.11);
  border: 1px solid rgba(180, 222, 201, 0.35);
  padding: 1.5mm 2.8mm !important;
  border-radius: 5px;
}}

.stb-cover-issue-box {{
  position: relative;
  z-index: 2;
  background: rgba(16, 26, 22, 0.55) !important;
  border: 1px solid rgba(180, 222, 201, 0.38) !important;
  border-radius: 8px;
  padding: 4.5mm 5mm !important;
  display: grid;
  grid-template-columns: 1fr !important;
  gap: 3mm !important;
}}
.stb-issue-lbl {{
  display: block;
  font-size: 7pt !important;
  font-weight: 800;
  letter-spacing: 1px;
  color: #B4DEC9 !important;
  margin-bottom: 0.6mm;
}}
.stb-issue-val {{
  display: block;
  font-size: 10.2pt !important;
  font-weight: 700;
  color: #FDFBF7;
}}

/* Mobile TOC (Page 2) */
.stb-cover-right {{
  background: #F2F6F4 !important;
  padding: 5mm 5.5mm 5mm 5.5mm !important;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 184mm;
}}
.stb-toc-kicker {{
  font-size: 7.8pt !important;
  font-weight: 800;
  letter-spacing: 1.3px;
  color: #2E6F56 !important;
  margin-bottom: 1.2mm;
}}
.stb-toc-header h2 {{
  font-family: Georgia, "Palatino Linotype", serif;
  font-size: 18pt !important;
  color: #17231E !important;
  margin: 0 0 2mm 0 !important;
}}
.stb-toc-header p {{
  font-size: 9.6pt !important;
  color: #4C6158 !important;
  margin: 0;
  line-height: 1.45;
}}
.stb-toc-list {{
  display: flex;
  flex-direction: column;
  gap: 2.8mm !important;
  margin: 4mm 0 !important;
}}
.stb-toc-item {{
  display: grid;
  grid-template-columns: 9.5mm 1fr auto;
  align-items: center;
  gap: 3mm;
  background: #FFFFFF !important;
  border: 1px solid #D5E2DC !important;
  border-left: 3.5px solid #2E6F56 !important;
  border-radius: 7px;
  padding: 3mm 3.4mm !important;
  text-decoration: none;
  color: inherit;
  break-inside: avoid;
}}
.stb-toc-num {{
  width: 8.8mm !important;
  height: 8.8mm !important;
  border-radius: 6px;
  background: #1D3028 !important;
  color: #D7EFE3 !important;
  font-size: 9.5pt !important;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}}
.stb-toc-info strong {{
  display: block;
  font-size: 9.7pt !important;
  color: #17221D !important;
  line-height: 1.25;
}}
.stb-toc-info span {{
  display: block;
  font-size: 8.3pt !important;
  color: #4C6158 !important;
  line-height: 1.32;
  margin-top: 0.7mm;
}}
.stb-toc-pg {{
  font-size: 8.2pt !important;
  font-weight: 800;
  color: #2E6F56 !important;
  white-space: nowrap;
}}
.stb-cover-right-foot {{
  font-size: 7.8pt !important;
  color: #4C6158 !important;
  text-align: center;
  border-top: 1px solid #D5E2DC !important;
  padding-top: 2.8mm;
  margin-top: 3mm;
}}

/* ==================== SINGLE-COLUMN MODULE SPREADS ==================== */
.stb-spread {{
  display: block !important;
}}

/* Start every Module cleanly on a new mobile page */
.stb-spread[data-page="2"],
.stb-spread[data-page="4"],
.stb-spread[data-page="6"],
.stb-spread[data-page="9"],
.stb-spread[data-page="12"],
.stb-spread[data-page="14"] {{
  page-break-before: always;
  break-before: page;
}}

.stb-col-left,
.stb-col-right {{
  width: 100% !important;
  height: auto !important;
  background: transparent !important;
  border: none !important;
  display: block !important;
  position: static !important;
}}

/* Full Module Header Banner */
.stb-mod-banner {{
  background: linear-gradient(135deg, #17231E 0%, #23372F 62%, #2E4A3E 100%) !important;
  color: #FDFBF7;
  padding: 4.8mm 5.2mm 4.5mm 5.2mm !important;
  border-bottom: 3px solid #4A9477 !important;
  border-radius: 8px;
  min-height: 0 !important;
  margin-bottom: 4.5mm;
  break-inside: avoid;
  break-after: avoid;
}}
.stb-mod-kicker {{
  font-size: 6.8pt !important;
  font-weight: 800;
  letter-spacing: 1.1px;
  color: #B4DEC9 !important;
  margin-bottom: 1mm;
}}
.stb-mod-course {{
  font-family: Georgia, "Palatino Linotype", "Book Antiqua", serif;
  font-size: 13.5pt !important;
  font-weight: 400;
  color: #FDFBF7;
  line-height: 1.18;
}}
.stb-mod-title {{
  font-size: 11.2pt !important;
  font-weight: 800;
  color: #D7EFE3 !important;
  margin-top: 1.4mm;
  line-height: 1.22;
}}

/* Compact continuation banner for pages 2/3 within the same module */
.stb-spread[data-page="3"] .stb-mod-banner,
.stb-spread[data-page="5"] .stb-mod-banner,
.stb-spread[data-page="7"] .stb-mod-banner,
.stb-spread[data-page="8"] .stb-mod-banner,
.stb-spread[data-page="10"] .stb-mod-banner,
.stb-spread[data-page="11"] .stb-mod-banner,
.stb-spread[data-page="13"] .stb-mod-banner,
.stb-spread[data-page="15"] .stb-mod-banner {{
  padding: 2.8mm 4.5mm !important;
  margin-top: 5mm;
  margin-bottom: 4mm;
  border-radius: 6px;
  border-bottom-width: 2px !important;
}}
.stb-spread[data-page="3"] .stb-mod-course,
.stb-spread[data-page="5"] .stb-mod-course,
.stb-spread[data-page="7"] .stb-mod-course,
.stb-spread[data-page="8"] .stb-mod-course,
.stb-spread[data-page="10"] .stb-mod-course,
.stb-spread[data-page="11"] .stb-mod-course,
.stb-spread[data-page="13"] .stb-mod-course,
.stb-spread[data-page="15"] .stb-mod-course {{
  font-size: 8.6pt !important;
  opacity: 0.85;
}}
.stb-spread[data-page="3"] .stb-mod-title,
.stb-spread[data-page="5"] .stb-mod-title,
.stb-spread[data-page="7"] .stb-mod-title,
.stb-spread[data-page="8"] .stb-mod-title,
.stb-spread[data-page="10"] .stb-mod-title,
.stb-spread[data-page="11"] .stb-mod-title,
.stb-spread[data-page="13"] .stb-mod-title,
.stb-spread[data-page="15"] .stb-mod-title {{
  font-size: 10.2pt !important;
  margin-top: 0.6mm;
}}

.stb-left-body,
.stb-right-body {{
  padding: 0 !important;
  height: auto !important;
}}

.stb-col-right {{
  margin-top: 4.5mm;
  padding-top: 4.5mm;
  border-top: 1px solid #D5E2DC !important;
}}

/* ==================== COMFORTABLE MOBILE TYPOGRAPHY ==================== */
.stb-h3 {{
  font-size: 12.6pt !important;
  font-weight: 800;
  color: #17231E !important;
  margin: 0 0 2.2mm 0 !important;
  letter-spacing: -0.1px;
  break-after: avoid;
}}
.stb-h4 {{
  font-size: 11pt !important;
  font-weight: 800;
  color: #17231E !important;
  margin: 0 0 2mm 0 !important;
  break-after: avoid;
}}
.stb-p {{
  font-size: 9.8pt !important;
  line-height: 1.44 !important;
  color: #17221D !important;
  margin: 0 0 2.4mm 0 !important;
  orphans: 3;
  widows: 3;
}}
.stb-ul,
.stb-ol {{
  font-size: 9.6pt !important;
  line-height: 1.42 !important;
  color: #17221D !important;
  margin: 0 0 2.4mm 0 !important;
  padding-left: 5.2mm !important;
}}
.stb-ul-compact {{
  font-size: 9.4pt !important;
  line-height: 1.4 !important;
}}
.stb-ul li,
.stb-ul-tight li,
.stb-ul-compact li,
.stb-ol li {{
  margin-bottom: 1.5mm !important;
}}

.stb-divider {{
  height: 1.5px;
  background: linear-gradient(90deg, #2E6F56 0%, #BACDC4 100%) !important;
  margin: 3.2mm 0 3.6mm 0 !important;
  border-radius: 2px;
}}

/* ==================== CARDS, CALLOUTS & VISUAL BLOCKS ==================== */
.stb-lo-row {{
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 2.5mm;
  background: #F4F8F6;
  border: 1px solid #D5E2DC;
  border-radius: 7px;
  padding: 2.8mm 3.5mm;
  break-inside: avoid;
}}
.stb-lo-row .stb-ul {{
  margin-bottom: 0 !important;
}}
.stb-lo-icon svg {{
  width: 62px;
  height: auto;
}}

.stb-term-card {{
  background: #EAF2EE !important;
  border: 1px solid #C4D9CE;
  border-left: 4px solid #2E6F56 !important;
  border-radius: 7px;
  padding: 4mm 4.5mm !important;
  margin-top: 3mm !important;
  break-inside: avoid;
}}
.stb-term-title {{
  text-align: left !important;
  font-size: 10.6pt !important;
  font-weight: 800;
  color: #17231E !important;
  margin-bottom: 2mm !important;
}}
.stb-term-card p {{
  font-size: 10pt !important;
  line-height: 1.46 !important;
  color: #17221D !important;
}}

.stb-focus-box {{
  border: 1.5px solid #2E6F56 !important;
  background: #F4F8F6 !important;
  border-radius: 7px;
  padding: 4mm 4.5mm !important;
  margin-top: 4mm !important;
  break-inside: avoid;
}}

.stb-shaded-box {{
  background: #EAF2EE !important;
  border: 1px solid #C4D9CE;
  border-left: 4px solid #17231E !important;
  border-radius: 6px;
  padding: 3.8mm 4.5mm !important;
  margin-top: 4mm !important;
  break-inside: avoid;
}}

.stb-note-strip {{
  background: #EAF2EE !important;
  border: 1px solid #C4D9CE !important;
  border-left: 4px solid #2E6F56 !important;
  border-radius: 6px;
  padding: 3.4mm 4.2mm !important;
  font-size: 9.5pt !important;
  line-height: 1.44 !important;
  color: #17221D !important;
  margin-top: 4mm !important;
  break-inside: avoid;
}}

.stb-cafe-panel {{
  background: #FFFFFF !important;
  border: 1.5px solid #BACDC4 !important;
  border-top: 4px solid #17231E !important;
  border-radius: 8px;
  padding: 3.5mm 4mm !important;
  break-inside: avoid;
}}
.stb-cafe-panel .stb-p {{
  font-size: 9.2pt !important;
  line-height: 1.38 !important;
  margin-bottom: 2mm !important;
}}
.stb-cafe-panel .stb-ul {{
  font-size: 9.1pt !important;
  line-height: 1.36 !important;
  margin-bottom: 2mm !important;
}}
.stb-cafe-panel .stb-ul li {{
  margin-bottom: 1.2mm !important;
}}
.stb-cafe-panel .stb-note-strip {{
  margin-top: 2.5mm !important;
  padding: 2.6mm 3.4mm !important;
  font-size: 8.9pt !important;
  line-height: 1.36 !important;
}}
.stb-cafe-panel-kicker {{
  font-size: 7.4pt !important;
  color: #2E6F56 !important;
}}

/* Stack mini two-column rows vertically on mobile so text is full-width and SVGs stay crisp */
.stb-two-mini {{
  display: flex !important;
  flex-direction: column !important;
  align-items: stretch !important;
  gap: 3.5mm !important;
}}
.stb-two-mini > * {{
  flex: 1 1 auto !important;
  width: 100% !important;
}}
.stb-two-mini-art,
.stb-illus-center {{
  display: flex !important;
  justify-content: center !important;
  align-items: center !important;
  margin-top: 3mm !important;
  break-inside: avoid;
}}
.stb-two-mini > div[style*="flex: 0 0 auto"],
.stb-two-mini > div[style*="text-align: center"] {{
  display: flex !important;
  justify-content: center !important;
  align-items: center !important;
  break-inside: avoid;
}}
.stb-handbook-root svg {{
  max-width: 100%;
  height: auto;
}}

/* Mod 3 p.3 PPDS pot, Mod 5 Probe & Mod 6 Plaster Callout flex wrappers */
.stb-spread[data-page="8"] .stb-two-mini > div[style*="flex: 0 0 auto"] svg {{
  width: 116px !important;
  height: auto !important;
}}
.stb-spread[data-page="13"] .stb-right-body > div[style*="display:flex"] {{
  justify-content: center !important;
  margin-top: 2.5mm !important;
  break-inside: avoid;
}}
.stb-spread[data-page="13"] .stb-right-body > div[style*="display:flex"] svg {{
  width: 92px !important;
  height: auto !important;
}}
.stb-spread[data-page="15"] .stb-right-body > div[style*="display:flex"] {{
  flex-direction: column !important;
  align-items: center !important;
  gap: 3.5mm !important;
  margin-top: 4mm !important;
  break-inside: avoid;
}}
.stb-spread[data-page="15"] .stb-right-body > div[style*="display:flex"] svg {{
  width: 132px !important;
  height: auto !important;
}}
.stb-plaster-callout {{
  width: 100%;
  background: #E8F2FA !important;
  border: 1.5px solid #225E8A !important;
  border-radius: 7px;
  padding: 3.8mm 4.2mm !important;
  font-size: 9.6pt !important;
  line-height: 1.44 !important;
  color: #17221D !important;
}}

/* Cross-contamination 7 items: 2-column readable grid */
.stb-cc-grid {{
  display: grid !important;
  grid-template-columns: repeat(2, 1fr) !important;
  gap: 3.5mm 3mm !important;
  margin: 3.5mm 0 !important;
  background: #F4F8F6;
  border: 1px solid #D5E2DC;
  border-radius: 8px;
  padding: 3.5mm;
  break-inside: avoid;
}}
.stb-cc-item span {{
  font-size: 8.8pt !important;
  color: #17221D !important;
}}
.stb-cc-wide {{
  grid-column: span 2 !important;
}}

/* The 6 Ps: 2-column readable grid */
.stb-six-p-grid {{
  display: grid !important;
  grid-template-columns: repeat(2, 1fr) !important;
  gap: 3mm !important;
  margin: 2.5mm 0 3.5mm 0 !important;
  background: #F4F8F6;
  border: 1px solid #D5E2DC;
  border-radius: 8px;
  padding: 3.2mm;
  break-inside: avoid;
}}
.stb-six-p-item span {{
  font-size: 9.6pt !important;
  color: #17221D !important;
}}

/* 14 Allergens Mini Poster */
.allergen-poster {{
  background: #FFFFFF !important;
  border: 1.5px solid #1C2B25 !important;
  border-radius: 8px;
  overflow: hidden;
  width: 100%;
  break-inside: avoid;
}}
.allergen-poster-head {{
  background: #17231E !important;
  color: #D7EFE3 !important;
  font-size: 8.4pt !important;
  padding: 2.2mm 2.5mm !important;
}}
.allergen-poster-grid {{
  grid-template-columns: repeat(3, 1fr) !important;
  gap: 1.8mm !important;
  padding: 2.5mm !important;
}}
.allergen-tile {{
  background: #F4F8F6 !important;
  border: 1px solid #D5E2DC !important;
  padding: 1.6mm 1mm !important;
}}
.allergen-tile span {{
  font-size: 7.2pt !important;
  color: #17221D !important;
}}
.allergen-tile[style*="justify-content:center"] {{
  background: #17231E !important;
  border-color: #17231E !important;
}}
.allergen-tile[style*="justify-content:center"] span:first-child {{
  color: #D7EFE3 !important;
}}
.allergen-tile[style*="justify-content:center"] span:last-child {{
  color: #FDFBF7 !important;
}}
.allergen-poster-foot {{
  background: #EAF2EE !important;
  color: #3E6B58 !important;
  font-size: 7.4pt !important;
  padding: 1.8mm !important;
  border-top: 1px solid #D5E2DC !important;
}}

/* Date Comparison Cards stacked full-width */
.stb-date-compare {{
  display: grid !important;
  grid-template-columns: 1fr !important;
  gap: 3mm !important;
  margin-top: 4mm !important;
  break-inside: avoid;
}}
.stb-date-pill {{
  padding: 3.8mm 4.2mm !important;
  font-size: 9.4pt !important;
  line-height: 1.4 !important;
}}
.stb-date-danger {{
  background: #FCEBEC !important;
  border: 1.5px solid #C0322B !important;
}}
.stb-date-danger .stb-date-tag {{ background: #C0322B !important; }}
.stb-date-quality {{
  background: #FEF4E2 !important;
  border: 1.5px solid #B86E08 !important;
}}
.stb-date-quality .stb-date-tag {{ background: #B86E08 !important; }}
.stb-date-tag {{
  font-size: 8.2pt !important;
  padding: 0.9mm 2.6mm !important;
}}

/* Fridge Shelf Diagram adapted for mobile */
.stb-shelf-diagram {{
  background: #FFFFFF !important;
  border: 1.5px solid #1C2B25 !important;
  border-radius: 8px;
  overflow: hidden;
  margin-top: 4.5mm !important;
  break-inside: avoid;
}}
.stb-shelf-title {{
  background: #17231E !important;
  color: #D7EFE3 !important;
  font-size: 8.2pt !important;
  padding: 2.6mm 3.8mm !important;
}}
.stb-shelf-row {{
  display: grid !important;
  grid-template-columns: 23mm 1fr !important;
  grid-template-rows: auto auto !important;
  gap: 0.8mm 2.8mm !important;
  padding: 2.6mm 3.4mm !important;
  border-top: 1px solid #D5E2DC !important;
  align-items: center;
}}
.stb-shelf-row span {{
  grid-row: 1 / span 2;
  font-size: 7pt !important;
  padding: 1.2mm 1.5mm !important;
}}
.stb-shelf-row.s-rte span {{ background: #147852 !important; }}
.stb-shelf-row.s-dairy span {{ background: #225E8A !important; }}
.stb-shelf-row.s-cooked span {{ background: #2E6F56 !important; }}
.stb-shelf-row.s-raw span {{ background: #C0322B !important; }}
.stb-shelf-row.s-veg span {{ background: #4C6158 !important; }}
.stb-shelf-row strong {{
  grid-column: 2;
  font-size: 9.4pt !important;
  color: #17221D !important;
}}
.stb-shelf-row em {{
  grid-column: 2;
  font-size: 8.5pt !important;
  color: #4C6158 !important;
  line-height: 1.3;
}}

/* Scotland Critical Temps Card */
.stb-temp-card {{
  background: #FFFFFF !important;
  border: 1.5px solid #1C2B25 !important;
  border-radius: 8px;
  overflow: hidden;
  margin-top: 3mm !important;
  break-inside: avoid;
}}
.stb-temp-card-title {{
  background: #17231E !important;
  color: #D7EFE3 !important;
  font-size: 7.8pt !important;
  padding: 2mm 3.4mm !important;
}}
.stb-temp-rows {{
  padding: 2.2mm 3mm !important;
  gap: 1.6mm !important;
}}
.stb-temp-row {{
  font-size: 8.8pt !important;
  gap: 2.4mm !important;
  color: #17221D;
}}
.t-badge {{
  min-width: 18.5mm !important;
  font-size: 7.8pt !important;
  padding: 0.8mm 1.8mm !important;
  flex-shrink: 0;
}}
.t-reheat {{ background: #8C2318 !important; }}
.t-cook   {{ background: #B86E08 !important; }}
.t-hot    {{ background: #2E6F56 !important; }}
.t-danger {{ background: #C0322B !important; }}
.t-chill  {{ background: #225E8A !important; }}
.t-freeze {{ background: #1D3028 !important; }}

/* Hygiene 4 Badges Row: 2x2 Grid */
.stb-hygiene-row {{
  display: grid !important;
  grid-template-columns: repeat(2, 1fr) !important;
  gap: 3.5mm !important;
  margin-top: 4.5mm !important;
  background: #F4F8F6;
  border: 1px solid #D5E2DC;
  border-radius: 8px;
  padding: 3.5mm;
  break-inside: avoid;
}}
.stb-hygiene-item span {{
  font-size: 8.8pt !important;
  color: #17221D !important;
}}

/* Screen preview spacing inside mobile card */
@media screen {{
  .stb-spread {{
    padding: 5mm 5.5mm 6mm 5.5mm;
    background: #FFFFFF !important;
    border-top: 1px solid #D5E2DC;
  }}
}}

@media print {{
  html, body {{
    background: #FFFFFF !important;
    margin: 0 !important;
    padding: 0 !important;
  }}
  .stb-screen-toolbar {{
    display: none !important;
  }}
  .stb-handbook-root {{
    width: auto !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #FFFFFF !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    overflow: visible !important;
  }}
  .stb-cover-right {{
    padding: 0 !important;
    min-height: 185mm;
    background: #FFFFFF !important;
  }}
  .stb-spread {{
    padding: 0 !important;
    background: transparent !important;
    border-top: none !important;
  }}
}}
"""


def build_standalone_mobile_html(
    quick_ref: dict[str, str] | None = None,
    staff_name: str = "",
    issue_date: str = "",
    branch: str = "Battlefield",
    toc_page_map: dict[str, str] | None = None,
) -> str:
    """Return a mobile-friendly portrait (115mm x 204mm) HTML/PDF edition with 100% identical content."""
    import re as _re

    cfg = _branch_config(branch)
    pages = build_handbook_pages_html(
        quick_ref=quick_ref,
        staff_name=staff_name,
        issue_date=issue_date,
        branch=branch,
    )

    # Default accurate mobile TOC page markers (clickable internal PDF links to each module)
    toc_labels = toc_page_map or {
        "pp. 2–3": "pp. 3–8 ›",
        "pp. 4–5": "pp. 9–14 ›",
        "pp. 6–8": "pp. 15–21 ›",
        "pp. 9–11": "pp. 22–28 ›",
        "pp. 12–13": "pp. 29–33 ›",
        "pp. 14–15": "pp. 34–38 ›",
    }

    # Enhance cover TOC items into clickable internal links (#mod-1 .. #mod-6)
    cover_html = pages[0]["html"]
    for mod_idx, (old_pg, new_lbl) in enumerate(toc_labels.items(), start=1):
        cover_html = cover_html.replace(
            f'<div class="stb-toc-pg">{old_pg}</div>',
            f'<div class="stb-toc-pg">{_esc(new_lbl)}</div>',
        )
    # Turn each <div class="stb-toc-item">...</div> block into a clickable <a href="#mod-X" class="stb-toc-item">...</a>
    mod_counter = {"n": 0}

    def _linkify_toc(match: Any) -> str:
        mod_counter["n"] += 1
        inner = match.group(1)
        return f'<a class="stb-toc-item" href="#mod-{mod_counter["n"]}">{inner}</a>'

    cover_html = _re.sub(
        r'<div class="stb-toc-item">(.*?<div class="stb-toc-pg">[^<]*</div>\s*)</div>',
        _linkify_toc,
        cover_html,
        flags=_re.S,
    )
    pages[0]["html"] = cover_html

    # Add id="mod-X" anchor to the first spread of each module so TOC links jump right there
    seen_mods: set[str] = set()
    for p in pages[1:]:
        mod_id = p.get("module", "")
        if mod_id and mod_id not in seen_mods:
            seen_mods.add(mod_id)
            p["html"] = p["html"].replace(
                '<section class="stb-page stb-spread"',
                f'<section id="{_esc(mod_id)}" class="stb-page stb-spread"',
                1,
            )

    pages_markup = "\n".join(p["html"] for p in pages)
    branch_label = f" ({cfg['name']})" if cfg["is_shawlands"] else ""
    doc_title = f"Spill The Beans{branch_label} — Staff Food Hygiene & Safety Handbook (Mobile Edition)"
    if staff_name and staff_name.strip():
        doc_title += f" · {staff_name.strip()}"
    mobile_css = _build_mobile_handbook_css(branch=branch)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{_esc(doc_title)}</title>
<style>
  {HANDBOOK_CSS}
  {SHAWLANDS_THEME_CSS}
  {mobile_css}
</style>
</head>
<body>
  <div class="stb-screen-toolbar">
    <div><strong>Spill The Beans{_esc(branch_label)}</strong> · Staff Food Hygiene &amp; Safety Handbook (Mobile Portrait Edition)</div>
    <button type="button" onclick="window.print()">📱 Print / Save Mobile PDF</button>
  </div>
  <main class="stb-handbook-root">
    {pages_markup}
  </main>
</body>
</html>
"""


def build_standalone_html(
    quick_ref: dict[str, str] | None = None,
    staff_name: str = "",
    issue_date: str = "",
    branch: str = "Battlefield",
) -> str:
    """Return a complete, self-contained, print-ready HTML document."""
    cfg = _branch_config(branch)
    pages = build_handbook_pages_html(
        quick_ref=quick_ref,
        staff_name=staff_name,
        issue_date=issue_date,
        branch=branch,
    )
    pages_markup = "\n".join(p["html"] for p in pages)
    branch_label = f" ({cfg['name']})" if cfg["is_shawlands"] else ""
    doc_title = f"Spill The Beans{branch_label} — Staff Food Hygiene & Safety Handbook (Level 2)"
    if staff_name and staff_name.strip():
        doc_title += f" · {staff_name.strip()}"
    branch_css = SHAWLANDS_THEME_CSS

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{_esc(doc_title)}</title>
<style>
  html, body {{
    margin: 0;
    padding: 0;
    background: #2C221D;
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
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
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
  .stb-handbook-root {{
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    padding: 20px 0 36px;
  }}
  .stb-page {{
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.36);
  }}
  {HANDBOOK_CSS}
  {branch_css}
  @media print {{
    html, body {{
      background: #FFF !important;
      margin: 0 !important;
      padding: 0 !important;
    }}
    .stb-screen-toolbar {{ display: none !important; }}
    .stb-handbook-root {{
      display: block !important;
      padding: 0 !important;
      gap: 0 !important;
    }}
    .stb-page {{
      box-shadow: none !important;
      margin: 0 !important;
    }}
  }}
</style>
</head>
<body>
  <div class="stb-screen-toolbar">
    <div><strong>Spill The Beans{_esc(branch_label)}</strong> · Staff Food Hygiene &amp; Safety Handbook (Level 2 · 15 Landscape A4 Pages)</div>
    <button type="button" onclick="window.print()">🖨️ Print / Save as PDF (Landscape A4)</button>
  </div>
  <main class="stb-handbook-root">
    {pages_markup}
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


def _safe_slug(text: str) -> str:
    import re
    cleaned = re.sub(r"[^A-Za-z0-9]+", "_", (text or "").strip()).strip("_")
    return cleaned[:40]


def generate_handbook(
    staff_name: str = "",
    issue_date: str = "",
    quick_ref: dict[str, str] | None = None,
    generate_pdf: bool = True,
    branch: str = "Battlefield",
    mobile: bool = False,
) -> dict[str, Any]:
    """
    Writes the standalone Spill The Beans Staff Handbook HTML (and optionally PDF via Edge headless)
    into 05_Health_and_Safety/exports/. Set mobile=True for the portrait phone-friendly edition.
    """
    cfg = _branch_config(branch)
    EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    slug = _safe_slug(staff_name)
    prefix = f"Spill_The_Beans_{cfg['slug']}_" if cfg["slug"] else "Spill_The_Beans_"
    mobile_suffix = "_Mobile" if mobile else ""
    if slug:
        html_name = f"{prefix}Food_Hygiene_Safety_Handbook_{slug}{mobile_suffix}.html"
        pdf_name = f"{prefix}Food_Hygiene_Safety_Handbook_{slug}{mobile_suffix}.pdf"
    else:
        html_name = f"{prefix}Food_Hygiene_Safety_Handbook{mobile_suffix}.html"
        pdf_name = f"{prefix}Food_Hygiene_Safety_Handbook{mobile_suffix}.pdf"

    html_path = EXPORTS_DIR / html_name
    pdf_path = EXPORTS_DIR / pdf_name

    if mobile:
        html_content = build_standalone_mobile_html(
            quick_ref=quick_ref,
            staff_name=staff_name,
            issue_date=issue_date,
            branch=branch,
        )
    else:
        html_content = build_standalone_html(
            quick_ref=quick_ref,
            staff_name=staff_name,
            issue_date=issue_date,
            branch=branch,
        )
    tmp_html = html_path.with_suffix(".html.tmp")
    tmp_html.write_text(html_content, encoding="utf-8")
    tmp_html.replace(html_path)

    result: dict[str, Any] = {
        "ok": True,
        "mobile": mobile,
        "html_path": str(html_path),
        "html_filename": html_name,
        "pdf_path": None,
        "pdf_filename": None,
        "pdf_ok": False,
        "pdf_error": None,
    }

    if generate_pdf:
        browser = _find_edge_or_chrome()
        if not browser:
            result["pdf_error"] = "Microsoft Edge or Google Chrome not found for PDF conversion."
            return result
        file_url = html_path.resolve().as_uri()
        tmp_profile = tempfile.mkdtemp(prefix="stb_edge_pdf_")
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
            f"--print-to-pdf={pdf_path.resolve()}",
            file_url,
        ]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
            if pdf_path.exists() and pdf_path.stat().st_size > 10_000:
                result["pdf_path"] = str(pdf_path)
                result["pdf_filename"] = pdf_name
                result["pdf_ok"] = True
            else:
                cmd[1] = "--headless"
                subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
                if pdf_path.exists() and pdf_path.stat().st_size > 10_000:
                    result["pdf_path"] = str(pdf_path)
                    result["pdf_filename"] = pdf_name
                    result["pdf_ok"] = True
                else:
                    result["pdf_error"] = (proc.stderr or proc.stdout or "Edge failed to write PDF").strip()[:300]
        except Exception as exc:
            result["pdf_error"] = str(exc)
        finally:
            shutil.rmtree(tmp_profile, ignore_errors=True)

    return result


def sync_handbook_into_template() -> dict[str, Any]:
    """Inject HANDBOOK_CSS and STB_HANDBOOK_PAGES into 98_Automation/dashboard_template.html."""
    template_path = ROOT / "98_Automation" / "dashboard_template.html"
    if not template_path.exists():
        return {"ok": False, "error": f"Template not found: {template_path}"}

    text = template_path.read_text(encoding="utf-8")
    css_start = "/*__STB_HANDBOOK_CSS_START__*/"
    css_end = "/*__STB_HANDBOOK_CSS_END__*/"
    pg_start = "/*__STB_HANDBOOK_PAGES_START__*/"
    pg_end = "/*__STB_HANDBOOK_PAGES_END__*/"

    for marker in (css_start, css_end, pg_start, pg_end):
        if marker not in text:
            return {"ok": False, "error": f"Marker not found in template: {marker}"}

    # Strip @page from scoped dashboard CSS so normal financial sheet printing stays untouched;
    # @page is injected inside standalone HTML/PDF and @media print for handbook!
    combined_css = HANDBOOK_CSS + "\n" + SHAWLANDS_THEME_CSS
    scoped_css = combined_css.replace("@page {\n  size: 297mm 210mm;\n  margin: 0;\n}", "")

    pages = build_handbook_pages_html(staff_name="", issue_date="")
    pages_json = json.dumps(pages, ensure_ascii=False).replace("</", "<\\/")
    css_json = json.dumps(combined_css, ensure_ascii=False).replace("</", "<\\/")

    c1 = text.index(css_start) + len(css_start)
    c2 = text.index(css_end)
    text = text[:c1] + "\n" + scoped_css + "\n  " + text[c2:]

    p1 = text.index(pg_start) + len(pg_start)
    p2 = text.index(pg_end)
    js_block = f"\nconst STB_HANDBOOK_PAGES = {pages_json};\nconst STB_HANDBOOK_CSS_RAW = {css_json};\n"
    text = text[:p1] + js_block + text[p2:]

    tmp = template_path.with_suffix(".html.tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(template_path)
    return {"ok": True, "pages": len(pages), "template": str(template_path)}


if __name__ == "__main__":
    import sys
    raw_args = sys.argv[1:]
    flags = set(raw_args)
    if "--sync-template" in flags:
        print(json.dumps(sync_handbook_into_template(), indent=2))
    mobile_only = "--mobile" in flags
    all_formats = "--all-formats" in flags
    formats = [False, True] if all_formats else [mobile_only]
    if "--all-branches" in flags:
        outs = [
            generate_handbook(generate_pdf=True, branch=b, mobile=m)
            for b in ("Battlefield", "Shawlands")
            for m in formats
        ]
        print(json.dumps(outs, indent=2))
    else:
        branch_arg = "Battlefield"
        if "--branch" in raw_args:
            idx = raw_args.index("--branch")
            if idx + 1 < len(raw_args):
                branch_arg = raw_args[idx + 1]
        elif "--shawlands" in flags:
            branch_arg = "Shawlands"
        outs = [generate_handbook(generate_pdf=True, branch=branch_arg, mobile=m) for m in formats]
        print(json.dumps(outs[0] if len(outs) == 1 else outs, indent=2))
