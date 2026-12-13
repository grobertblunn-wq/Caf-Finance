# 0001: Gemini Vision Z-Read Scanner with Line-by-Line Verification

**Date:** 2026-12-13
**Status:** Accepted

## Context

Staff closing the till at the end of a shift manually transcribe six Z-read figures (20% VAT sales, Zero-Rated/Non-VAT sales, Gift Vouchers Sold, Discounts Given, Card Takings/PDQ, and Vouchers Redeemed) into the **Close Day** flow (`src/routes/wdb/_components/WdbDailyCloseTab.svelte`). Manual transcription from thermal paper slips is slow and prone to transposition errors, yet blind OCR auto-population is risky because faded thermal prints or misread decimals can corrupt daily VAT and cash variance reconciliation.

We already solved receipt vision extraction in the sibling `Azawa` project using Google Gemini Vision, but `Azawa` includes multi-tenant SaaS machinery (Cloudflare R2 storage, scan credit billing, multi-provider fallbacks, Tesseract OCR, and HMRC sole-trader remittance heuristics) that would add unnecessary complexity to a two-branch café operations portal (~60–180 scans/month).

## Decision

1. **Direct Server-Side Gemini Vision Proxy**:
   - Add a SvelteKit endpoint (`POST /api/wdb/scan-zread`) gated by authenticated session + `wdb:edit` permission + a 10-requests/minute per-user rate limit + a 5 MB payload cap.
   - Call Google's Generative Language API (`v1beta`) via `fetch` with no extra SDK dependencies, authenticating via the `x-goog-api-key` request header (never `?key=` in the URL).
   - Target Google's rolling `gemini-flash-latest` alias with an automatic fallback to `gemini-flash-lite-latest` on transient `429`/`5xx` errors, avoiding manual model-version env var maintenance.
2. **Client-Side Image Compression**:
   - Resize camera/uploaded images to a maximum width of `1200px` at JPEG quality `0.72` in the browser before upload, while supporting PDFs up to 5 MB.
3. **Mandatory Line-by-Line Verification Checklist**:
   - Render the captured Z-read preview alongside an editable list of the 6 Z-read fields, each paired with a required **Verified** checkbox (`ZReadScannerDialog.svelte`).
   - Editing an extracted value automatically unchecks that row so the final number must be re-verified.
   - Keep **Apply Verified Figures** disabled until all 6 checkboxes are ticked, and never auto-save to the database—staff must still enter physical **Actual Cash Counted / Banked** and click **Save Till & Cash**.
   - Run non-blocking arithmetic sanity checks (Standard VAT + Non-VAT vs. printed gross total, and UK 1/6 VAT check) plus date-mismatch warnings against the selected WDB day.
4. **Omitted Complexity**:
   - Do not port Cloudflare R2 image persistence, SmartScan credit billing, cross-provider VLM cascades (Workers AI / OpenRouter), or local Tesseract OCR fallback.

## Consequences

- **Positive**: Zero new npm dependencies; minimal operating cost (<£1/month on Pay-As-You-Go); high accuracy on UK café Z-reads with human sign-off on every figure; physical cash count remains independent so variance checks stay authentic.
- **Negative / Trade-offs**: Depends on external Google AI Studio availability and a configured `GEMINI_SCANNER_API_KEY`; when offline or unconfigured, staff fall back to manual entry in the existing Close Day inputs.
- **Security & Privacy**: `GEMINI_SCANNER_API_KEY` is registered as a private server-only variable in `src/env.ts` and never sent to the browser or placed in URLs. For live till slips, Pay-As-You-Go billing in Google AI Studio is recommended so submitted images are governed by Paid Services data-privacy terms (not used for model training).

## Alternatives Considered

- **Porting Azawa's full multi-tier cascade + Tesseract**: Rejected as over-engineered for ~2 Z-reads/day and adds heavy binary/WASM dependencies (`tesseract.js`, `sharp`) plus extra provider accounts.
- **Auto-filling Close Day inputs without a verification modal**: Rejected because silent OCR misreads on thermal paper could introduce unnoticed VAT or card-split errors.
- **Local-only Tesseract OCR**: Rejected due to poor accuracy on thermal receipts and varied POS layouts.
