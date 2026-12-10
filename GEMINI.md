# Spill The Beans — Default Brand & Visual Identity Rules

## Default Colour Scheme: Deep Espresso-Pine & Botanical Sage

Going forward, **all Spill The Beans documents, dashboards, printable PDFs, HTML reports, and Google Sheets** (for both **Battlefield** and **Shawlands** branches, unless explicitly overridden) **MUST** use the **Spill The Beans Deep Espresso-Pine & Botanical Sage** palette as their default colour scheme.

### Core Colour Tokens

| Role | Hex | Usage |
| :--- | :--- | :--- |
| **Deep Forest / Pine (Primary Dark)** | `#17231E` | Primary dark banners, cover panels, top gradient start, spreadsheet title bars |
| **Deep Pine Mid** | `#23372F` | Header gradient midpoint, secondary dark headers |
| **Deep Pine Light** | `#2E4A3E` | Header gradient end, dark hover states, table sub-banners |
| **Dark Table Header** | `#1C2B25` / `#1D3028` | Print table `thead`, emblem boxes, dark badges |
| **Botanical Sage Accent (Light BG)** | `#2E6F56` | Primary accent on light surfaces, buttons, active borders, section kickers, links |
| **Botanical Sage Accent Hover** | `#235844` | Hover/pressed state for primary buttons |
| **Bright Sage Accent (Dark BG)** | `#4A9477` | Borders, accents, and badges on dark forest surfaces |
| **Muted Sage Text** | `#3E6B58` | Subtitles/secondary accent text on light backgrounds |
| **Soft Mint / Sage Highlight (Dark BG)** | `#C9E0D3` / `#B4DEC9` / `#D7EFE3` | Eyebrows, kickers, subtitles, and pill text on dark forest headers |
| **Page / Canvas Background** | `#F2F6F4` | Dashboard background, neutral canvas |
| **Subtle Sage Surface** | `#F4F8F6` | Secondary card surfaces, total rows, focus boxes |
| **Soft Sage Tint / Callout** | `#EAF2EE` | Callout strips, section banners, active soft pills |
| **Sage-Neutral Border** | `#D5E2DC` | Standard card and table borders |
| **Strong Sage Border** | `#7BB59D` / `#BACDC4` | Emphasised input boxes, divider lines, meta boxes |
| **Primary Ink (Body Text)** | `#17221D` | High-contrast dark forest body copy |
| **Muted Ink** | `#4C6158` | Secondary labels and table metadata |
| **Light Ink** | `#748A80` | Captions, placeholders, subtle helper copy |

### Semantic Status Colours (Preserve for Financial & Safety Clarity)
- **Positive / Pass / Compliant**: `#147852` (soft `#E6F5EE`)
- **Negative / Danger / Critical**: `#C0322B` (soft `#FCEBEC`)
- **Warning / Amber Caution**: `#B86E08` (soft `#FEF4E2`)
- **Info / Chilled / Editable Input**: `#225E8A` (soft `#E8F2FA` / `#EEF5FF` for spreadsheet input cells)

### Application Guidelines
- **HTML / Dashboards**: Use CSS custom properties mapped to the Deep Espresso-Pine & Botanical Sage palette above; avoid legacy brown/terracotta coffee accents (`#B45F2D`, `#B8602E`, `#231915`, `#2A1C16`) in chrome, headers, buttons, and branding.
- **Printable PDFs & H&S Generators**: Apply the Deep Espresso-Pine & Botanical Sage styling to all branches by default (differentiate branches by location name/premises text rather than reverting Battlefield to terracotta).
- **Google Sheets / Excel Workbooks**: Use `#17231E` title banners, `#23372F` / `#2E6F56` column headers, `#DDECE4` section banners, `#F4F8F6` total rows, `#C4D9CE` borders, and soft `#EEF5FF` highlights for user-editable cells.
