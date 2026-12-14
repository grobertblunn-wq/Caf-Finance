// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
import type {
	AccountUsageScope,
	DeduplicatedStatementRow,
	DeduplicationSummary,
	ExistingLedgerTransaction,
	MerchantTriageCard,
	MerchantTriageScope,
	StatementTransactionRow
} from './types';

export function normalizeMerchantDescription(desc: string): string {
	return desc.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Extracts a stable merchant grouping key from noisy bank statement narratives
 * (stripping card suffixes, dates, reference digits, and payment rails prefixes).
 */
export function extractMerchantGroupKey(
	row: Pick<StatementTransactionRow, 'counterparty' | 'description'>
): {
	merchantKey: string;
	merchantDisplayName: string;
} {
	const rawSource = (row.counterparty || row.description || 'Unknown Merchant').trim();
	let cleaned = rawSource
		.replace(
			/^(?:CARD PAYMENT TO|FASTER PAYMENT TO|FASTER PAYMENT FROM|DIRECT DEBIT TO|VIS|POS|BGC|FPO|FPI|DDR|TFR)\s+/i,
			''
		)
		.replace(/\bON\s+\d{1,2}\s+[A-Z]{3}(?:\s+\d{2,4})?\b/gi, '')
		.replace(/\s+-\s+.*$/, '')
		.replace(/\*\d{3,}/g, '')
		.replace(/\b\d{6,}\b/g, '')
		.replace(/\s+/g, ' ')
		.trim();

	if (!cleaned) cleaned = rawSource;
	const key = cleaned.toLowerCase();
	return {
		merchantKey: key,
		merchantDisplayName: cleaned
	};
}

/**
 * 1-to-1 cardinality-safe duplicate detector matching externalId (e.g. OFX FITID) first,
 * then exact (date, amountPence, direction, normalizedDescription) so two identical coffees
 * on the same day do not both collapse onto one existing row.
 */
export function detectStatementDuplicates(
	parsedRows: StatementTransactionRow[],
	existingTransactions: ExistingLedgerTransaction[],
	targetAccountId?: string
): DeduplicationSummary {
	const matchedDbIds = new Set<string>();
	const accountMatchCounts = new Map<string, number>();

	const rows: DeduplicatedStatementRow[] = parsedRows.map((row) => {
		const rowDesc = normalizeMerchantDescription(row.description);

		const match = existingTransactions.find((dbTx) => {
			if (matchedDbIds.has(dbTx.id)) return false;
			if (targetAccountId && dbTx.accountId !== targetAccountId) return false;

			if (row.externalId && dbTx.externalId && row.externalId === dbTx.externalId) {
				return true;
			}

			if (!row.date || dbTx.date !== row.date) return false;
			if (dbTx.amountPence !== row.amountPence) return false;
			if (dbTx.direction !== row.direction) return false;

			return normalizeMerchantDescription(dbTx.description) === rowDesc;
		});

		if (match) {
			matchedDbIds.add(match.id);
			accountMatchCounts.set(match.accountId, (accountMatchCounts.get(match.accountId) ?? 0) + 1);

			return {
				...row,
				isExisting: true,
				existingId: match.id,
				matchedAccountId: match.accountId,
				existingTags: Array.isArray(match.tags) ? [...match.tags] : [],
				existingNotes: match.notes ?? undefined
			};
		}

		return {
			...row,
			isExisting: false,
			existingTags: []
		};
	});

	const existingCount = rows.filter((r) => r.isExisting).length;
	const totalCount = rows.length;
	const newCount = totalCount - existingCount;
	const allExisting = totalCount > 0 && existingCount === totalCount;

	let matchedAccountId: string | undefined;
	let maxMatches = 0;
	for (const [accId, count] of accountMatchCounts.entries()) {
		if (count > maxMatches) {
			maxMatches = count;
			matchedAccountId = accId;
		}
	}

	return {
		rows,
		totalCount,
		existingCount,
		newCount,
		allExisting,
		matchedAccountId
	};
}

const OBVIOUS_PERSONAL_MERCHANT_RE =
	/\b(?:tesco|sainsbury|asda|morrisons|waitrose|aldi|lidl|ocado|marks\s*&\s*spencer|deliveroo|just\s*eat|uber\s*eats|netflix|spotify|disney\s*plus|prime\s*video|playstation|nintendo|xbox|council\s*tax|nhs|boots|superdrug|primark|zara|vinted|klarna|clearpay|hmrc\s*self\s*assessment)\b/i;

const HIGH_CONFIDENCE_BUSINESS_MERCHANT_RE =
	/\b(?:adobe|canva|capcut|xero|freeagent|quickbooks|dext|sage|stripe|sumup|zettle|square|paypal\s*payout|onlyfans\s*payout|fenix\s*international|patreon|substack|spotlight|equity|backstage|musicians\s*union|companies\s*house|google\s*workspace|cloudflare|netlify|github|aws|openai|anthropic|trainline|national\s*rail|tfl|uber\s*trip|bolt)\b/i;

/**
 * Groups statement rows into Merchant Triage Cards.
 * - On dedicated `business` accounts: defaults to `business` except obvious personal merchants.
 * - On `personal_mixed` accounts: INVERTS default to `personal_excluded`, pre-selecting `business`
 *   only for previously approved business merchants or high-confidence business tools/payouts so
 *   personal supermarket/streaming transactions never pollute the Accountant's Review Queue.
 */
export function groupIntoMerchantCards(
	rows: StatementTransactionRow[],
	options: {
		accountScope: AccountUsageScope;
		approvedBusinessMerchants?: string[];
		excludedPersonalMerchants?: string[];
	}
): MerchantTriageCard[] {
	const approvedSet = new Set(
		(options.approvedBusinessMerchants ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean)
	);
	const excludedSet = new Set(
		(options.excludedPersonalMerchants ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean)
	);

	const cardMap = new Map<string, MerchantTriageCard>();

	rows.forEach((row, index) => {
		const { merchantKey, merchantDisplayName } = extractMerchantGroupKey(row);
		let card = cardMap.get(merchantKey);
		if (!card) {
			let defaultScope: MerchantTriageScope;
			let confidenceReason: string;

			if (approvedSet.has(merchantKey)) {
				defaultScope = 'business';
				confidenceReason = 'Previously approved business merchant';
			} else if (excludedSet.has(merchantKey)) {
				defaultScope = 'personal_excluded';
				confidenceReason = 'Previously excluded personal merchant';
			} else if (options.accountScope === 'personal_mixed') {
				if (HIGH_CONFIDENCE_BUSINESS_MERCHANT_RE.test(merchantDisplayName)) {
					defaultScope = 'business';
					confidenceReason = 'Recognised business platform or travel merchant';
				} else {
					defaultScope = 'personal_excluded';
					confidenceReason = 'Excluded by default on Personal / Mixed account';
				}
			} else if (OBVIOUS_PERSONAL_MERCHANT_RE.test(merchantDisplayName)) {
				defaultScope = 'personal_excluded';
				confidenceReason = 'Likely personal household spend';
			} else {
				defaultScope = 'business';
				confidenceReason = 'Included by default on dedicated Business account';
			}

			card = {
				merchantKey,
				merchantDisplayName,
				rowIndices: [],
				transactionCount: 0,
				creditCount: 0,
				debitCount: 0,
				totalDebitPence: 0,
				totalCreditPence: 0,
				netDirection: 'debit',
				defaultScope,
				confidenceReason
			};
			cardMap.set(merchantKey, card);
		}

		card.rowIndices.push(index);
		card.transactionCount += 1;
		if (row.direction === 'debit') {
			card.debitCount += 1;
			card.totalDebitPence += row.amountPence;
		} else {
			card.creditCount += 1;
			card.totalCreditPence += row.amountPence;
		}
		card.netDirection =
			card.totalCreditPence > 0 && card.totalDebitPence === 0
				? 'credit'
				: card.totalDebitPence > 0 && card.totalCreditPence === 0
					? 'debit'
					: 'mixed';
	});

	return Array.from(cardMap.values()).sort((a, b) => {
		if (a.defaultScope !== b.defaultScope) {
			return a.defaultScope === 'business' ? -1 : 1;
		}
		return b.totalDebitPence + b.totalCreditPence - (a.totalDebitPence + a.totalCreditPence);
	});
}
