-- SOP-11: Daily Till Z-Report & Close-Up Sync (Handbook Section + 4 Chapters + 5-Question Quiz)
-- Idempotent seed migration (safe to re-run via ON CONFLICT DO UPDATE)

INSERT INTO "manual_sections" (
	"id",
	"code",
	"title",
	"subtitle",
	"category",
	"standard",
	"version",
	"effective_date",
	"next_review_date",
	"read_minutes",
	"pass_mark",
	"mandatory_roles",
	"sort_order"
)
VALUES (
	'sec-11-till-zreport-sop',
	'SOP-11',
	'Daily Till Z-Report & Close-Up Sync',
	'End-of-day Samtouch Z-read sync, automated validation checks, cash drawer reconciliation, and zero-block error recovery for Battlefield & Shawlands.',
	'Cash & Till Operations',
	'Spill The Beans Financial Control & HMRC Record-Keeping',
	'v1.0',
	'2026-12-17',
	'2027-12-17',
	8,
	80,
	'["manager", "admin"]'::jsonb,
	11
)
ON CONFLICT ("id") DO UPDATE SET
	"code" = EXCLUDED."code",
	"title" = EXCLUDED."title",
	"subtitle" = EXCLUDED."subtitle",
	"category" = EXCLUDED."category",
	"standard" = EXCLUDED."standard",
	"version" = EXCLUDED."version",
	"effective_date" = EXCLUDED."effective_date",
	"next_review_date" = EXCLUDED."next_review_date",
	"read_minutes" = EXCLUDED."read_minutes",
	"pass_mark" = EXCLUDED."pass_mark",
	"mandatory_roles" = EXCLUDED."mandatory_roles",
	"sort_order" = EXCLUDED."sort_order";

INSERT INTO "manual_chapters" (
	"id",
	"section_id",
	"sort_order",
	"title",
	"summary",
	"specs",
	"steps",
	"callout"
)
VALUES
(
	'ch-11-1',
	'sec-11-till-zreport-sop',
	1,
	'Standard Close-Up Flow (Z-Read to Daily Close)',
	'How end-of-day till figures flow automatically from the Sam4s Sapphire S660 (Samtouch) till into the Weekly Day Book (WDB) with human cash-count sign-off.',
	'[
		{"label": "Sync Direction", "value": "Outbound HTTPS PUSH (Till -> App)"},
		{"label": "Expected Arrival", "value": "Within 60s of running Z-Read"},
		{"label": "Primary Sign-Off", "value": "Closing Manager / Shift Lead"},
		{"label": "Branch Routing", "value": "Automatic via Branch-Locked Token"}
	]'::jsonb,
	'[
		"At close of service, run the normal daily End-of-Day Z-Read on the Samtouch till and keep the printed Z-read slip with the cash bag.",
		"Within 60 seconds, the till background watcher detects the new Z-report and pushes it securely to the web app Staging Queue (Pending Review) — nothing overwrites WDB automatically.",
		"Open Daily Close (/wdb) on the café tablet, phone, or PC. Confirm the active branch header matches your café (Battlefield or Shawlands).",
		"Click Review & Pre-fill on the incoming Till Z-Report banner to populate VAT sales, Non-VAT sales, vouchers, discounts, and card takings for today.",
		"Count the physical cash drawer (excluding float) and enter Actual Cash Counted in Daily Close.",
		"Check the live Cash Variance badge. If everything reconciles, click Save Daily Close to commit the day to WDB and clear the Focus Queue notification."
	]'::jsonb,
	'{
		"type": "tip",
		"title": "Why you still enter Cash Counted",
		"text": "The till knows expected cash from sales minus card takings, but only a human can count the physical notes and coins in the drawer. Entering Actual Cash Counted alongside pre-filled till totals catches PDQ batch errors and cash variances before lock-up."
	}'::jsonb
),
(
	'ch-11-2',
	'sec-11-till-zreport-sop',
	2,
	'Automated Validation Gate & Warning Badges',
	'Every Z-report pushed from a till passes through a 4-layer validation gate before it can be approved into WDB.',
	'[
		{"label": "Branch Protection", "value": "SHA-256 Token + Header Match (409 on Mismatch)"},
		{"label": "Arithmetic Tolerance", "value": "VAT + Non-VAT + Vouchers - Discounts within +/- £0.05"},
		{"label": "Outlier Guard", "value": "Flags > 2.5x typical daily gross or Card > Gross"},
		{"label": "Overwrite Guard", "value": "Side-by-side diff if day already has saved figures"}
	]'::jsonb,
	'[
		"Branch Identity Check: Each till uses a unique API token locked to either Battlefield or Shawlands. If a receipt header contradicts the token branch, the server rejects it (409 Conflict) and alerts Admin.",
		"Arithmetic & Sanity Checks: The server verifies Gross/VAT totals, rejects negative figures, and flags £0 trading days, Card > Gross, or unusually high totals (e.g. an accidental weekly Z-read).",
		"Duplicate & Already-Closed Day Protection: Re-sending the same Z-report is safely deduplicated. If the trading day already has saved WDB figures, the app never silently overwrites — it highlights the difference for review.",
		"Reviewing Amber/Red Warnings: Warnings do not lock you out. If a warning is genuine (for example, a bumper Saturday exceeding 2.5x normal sales), verify the slip, adjust if needed, and click Save Daily Close — the override is recorded in the Audit Log.",
		"Next-Morning Escalation: If a Z-report is still Pending Review the next morning (e.g. closer forgot to save), it automatically escalates to the Owner / Admin Focus Queue."
	]'::jsonb,
	'{
		"type": "legal",
		"title": "HMRC & Financial Audit Trail",
		"text": "Every till sync, manager approval, warning override, and dismissal is logged with timestamp, branch, and user identity in Settings -> Audit Log to maintain clean VAT and cash-control records."
	}'::jsonb
),
(
	'ch-11-3',
	'sec-11-till-zreport-sop',
	3,
	'Error Recovery Plan (Zero-Block Fallbacks)',
	'No technical issue may ever block a closer from finishing Daily Close on time. Follow the exact recovery action for each failure mode below.',
	'[
		{"label": "No Push After 2 Mins", "value": "Use Scan Till Report (Camera) or Manual Entry"},
		{"label": "401 / 409 Token Error", "value": "Closer uses Camera/Manual; Admin fixes token"},
		{"label": "Accidental Weekly Read", "value": "Click Dismiss, then run real Daily Z-Read"},
		{"label": "Wi-Fi Outage", "value": "Till queues locally & retries automatically"}
	]'::jsonb,
	'[
		"Scenario A — No banner appears within 2 minutes (Wi-Fi blip or till watcher stopped): Do not wait. Click Scan Till Report on /wdb to photograph the paper Z-read slip (or type the 6 figures manually), enter Cash Counted, and click Save Daily Close. The till will retry automatically once Wi-Fi returns and the server will reconcile it without duplicating.",
		"Scenario B — 401 Unauthorized or 409 Branch Mismatch: The closer still finishes tonight via Scan Till Report or manual entry. Admin checks Settings -> Till Sync the next day, revokes or replaces the misconfigured token on that till, and verifies with the GET connection test.",
		"Scenario C — Bad, Test, or Weekly Z-Read received: Click Dismiss on the staged banner (this discards only the bad payload and leaves WDB untouched). Then run the correct daily Z-Read on Samtouch (arrives in ~60s) or use Scan Till Report.",
		"Scenario D — Closer forgot to approve before locking up: The staged Z-report stays safely queued overnight and escalates to the Owner / Admin Focus Queue the next morning for sign-off alongside morning banking."
	]'::jsonb,
	'{
		"type": "hazard",
		"title": "Never Leave a Trading Day Unclosed",
		"text": "If auto-sync fails for any reason at close-up, always complete Daily Close using Scan Till Report (camera) or manual entry before leaving. Report repeat sync failures to Admin so they can check Settings -> Till Sync."
	}'::jsonb
),
(
	'ch-11-4',
	'sec-11-till-zreport-sop',
	4,
	'Admin Setup: Branch Tokens & Till Onboarding',
	'How Admins register Battlefield and Shawlands tills, run the read-only Recon USB, and rotate or revoke tokens securely.',
	'[
		{"label": "Token Management", "value": "Settings -> Till Sync (/settings?tab=tills)"},
		{"label": "Recon USB Kit", "value": "98_Automation/till_recon_usb (100% Read-Only)"},
		{"label": "Token Format", "value": "stb_till_... (Shown Once, SHA-256 Hashed)"},
		{"label": "API Endpoint", "value": "GET / POST /api/integrations/till/z-report"}
	]'::jsonb,
	'[
		"In the web app, open Settings -> Till Sync (/settings?tab=tills) as an Admin.",
		"Register one till for Battlefield (e.g. Battlefield Main Till - Sapphire S660) and copy the one-time token immediately.",
		"Repeat for Shawlands (e.g. Shawlands Main Till - Sapphire S660) to issue a completely separate token.",
		"Test each token with GET /api/integrations/till/z-report to confirm the response returns the exact expected branchId and branchName.",
		"When onboarding a new till, run 1_inspect_till.bat from the Recon USB (~15 seconds, read-only) before deploying the background sync task.",
		"If a till is repaired, replaced, or its token is ever exposed, click Revoke in Settings -> Till Sync immediately and issue a fresh token."
	]'::jsonb,
	'{
		"type": "tip",
		"title": "One Till, One Token, One Branch",
		"text": "Never reuse a Battlefield token on a Shawlands till (or vice versa). Dedicated per-till tokens let you see exact Last Sync status per machine and revoke one till without affecting the other café."
	}'::jsonb
)
ON CONFLICT ("id") DO UPDATE SET
	"section_id" = EXCLUDED."section_id",
	"sort_order" = EXCLUDED."sort_order",
	"title" = EXCLUDED."title",
	"summary" = EXCLUDED."summary",
	"specs" = EXCLUDED."specs",
	"steps" = EXCLUDED."steps",
	"callout" = EXCLUDED."callout";

INSERT INTO "manual_quiz_questions" (
	"section_id",
	"question_index",
	"question_text",
	"options",
	"correct_option_index",
	"explanation"
)
VALUES
(
	'sec-11-till-zreport-sop',
	1,
	'How does the web app guarantee that a pushed Z-report is filed under Battlefield rather than Shawlands?',
	'[
		"Staff manually type the branch name on the till every night",
		"Each till is issued its own branch-locked API token hashed in the database, plus receipt header mismatch checking",
		"The web app guesses the branch from the total sales amount",
		"Both cafés share a single combined WDB sheet"
	]'::jsonb,
	1,
	'Each physical till has its own unique Bearer token bound to either Battlefield or Shawlands in till_devices, and any contradicting branchHint is rejected with 409 Conflict.'
),
(
	'sec-11-till-zreport-sop',
	2,
	'At close-up, the Wi-Fi drops and no Till Z-Report banner appears in Daily Close after 2 minutes. What should the closer do?',
	'[
		"Leave Daily Close blank until the Wi-Fi comes back tomorrow",
		"Restart the router and wait 30 minutes before locking up",
		"Use Scan Till Report (camera photo of the Z-read slip) or manual entry on /wdb and click Save Daily Close",
		"Re-run the Z-Read on Samtouch three times"
	]'::jsonb,
	2,
	'Auto-sync must never block close-up. The closer immediately completes Daily Close using Scan Till Report or manual entry, while the till watcher retries safely in the background.'
),
(
	'sec-11-till-zreport-sop',
	3,
	'Why does the closer still enter Actual Cash Counted even when till figures pre-fill automatically?',
	'[
		"Because the till cannot physically count the notes and coins in the cash drawer, so manual entry is required to calculate Cash Variance",
		"Because Samtouch does not record card takings",
		"Because WDB ignores cash sales",
		"Only Admin users are allowed to see cash totals"
	]'::jsonb,
	0,
	'The till calculates expected cash from sales minus card takings, but physical cash counted must be entered by the closer to verify real Cash Variance before banking.'
),
(
	'sec-11-till-zreport-sop',
	4,
	'Someone accidentally runs a weekly Z-read instead of a daily Z-read, triggering a high-sales outlier warning in Daily Close. What is the right action?',
	'[
		"Approve it anyway and fix it next month",
		"Click Dismiss to discard only the bad staged payload, then run the real daily Z-Read (or scan the real daily slip)",
		"Delete the entire WDB week",
		"Revoke the till token immediately"
	]'::jsonb,
	1,
	'Dismiss clears only the bad staged payload without touching WDB, allowing the closer to submit the real daily Z-read cleanly.'
),
(
	'sec-11-till-zreport-sop',
	5,
	'What happens if a closer runs Z-Read on the till but forgets to approve the staged Z-report in Daily Close before going home?',
	'[
		"The Z-report data is permanently lost",
		"It automatically overwrites WDB at midnight with £0 cash counted",
		"It stays safely in the Staging Queue and escalates to the Owner / Admin Focus Queue the next morning",
		"The till locks out until an Admin signs in on Windows"
	]'::jsonb,
	2,
	'Unapproved Z-reports remain safely in the Staging Queue overnight and escalate to the Owner / Admin Focus Queue the next morning so nothing is ever lost or silently overwritten.'
)
ON CONFLICT ("section_id", "question_index") DO UPDATE SET
	"question_text" = EXCLUDED."question_text",
	"options" = EXCLUDED."options",
	"correct_option_index" = EXCLUDED."correct_option_index",
	"explanation" = EXCLUDED."explanation";
