// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
export type StatementDirection = 'credit' | 'debit';

export type StatementFormat = 'ofx' | 'qif' | 'csv' | 'pdf';

export type AccountUsageScope = 'business' | 'personal_mixed';

export type MerchantTriageScope = 'business' | 'personal_excluded';

export interface StatementColumnMapping {
	dateCol?: string | null;
	descriptionCol?: string | null;
	counterpartyCol?: string | null;
	referenceCol?: string | null;
	amountCol?: string | null;
	creditCol?: string | null;
	debitCol?: string | null;
	balanceCol?: string | null;
	typeCol?: string | null;
	externalIdCol?: string | null;
}

export interface StatementTransactionRow {
	/** Strict ISO-8601 calendar date YYYY-MM-DD, or null if unparseable (never wall-clock fallback). */
	date: string | null;
	description: string;
	counterparty: string | null;
	reference: string | null;
	/** Always non-negative integer minor units (pence). */
	amountPence: number;
	direction: StatementDirection;
	/** Signed integer minor units (pence) when present on the statement. */
	runningBalancePence: number | null;
	/** Stable bank-issued identifier such as OFX <FITID> or Monzo Transaction ID. */
	externalId: string | null;
	needsReview: boolean;
	warning: string | null;
	rawRow?: Record<string, string>;
}

export interface StatementParseOutput {
	bankName: string;
	format: StatementFormat;
	periodStart: string | null;
	periodEnd: string | null;
	openingBalancePence: number | null;
	closingBalancePence: number | null;
	/**
	 * True when opening/closing or running balances reconcile to 0p;
	 * false when balances exist and mismatch; null when the format carries no balances.
	 */
	reconciledExact: boolean | null;
	discrepancyPence: number;
	rows: StatementTransactionRow[];
	warnings: string[];
	detectedHeaders: string[];
}

export interface PdfPositionedToken {
	page: number;
	x: number;
	y: number;
	text: string;
}

export interface PdfPageInput {
	page: number;
	tokens: PdfPositionedToken[];
}

export interface StatementCoverageAccount {
	id: string;
	name: string;
	type?: string;
}

export interface StatementPeriodRange {
	accountId: string;
	startDate: string; // YYYY-MM-DD
	endDate: string; // YYYY-MM-DD
}

export interface StatementTransactionDateRecord {
	accountId: string;
	date: string; // YYYY-MM-DD
}

export interface StatementCoverageGap {
	startDate: string; // YYYY-MM-DD
	endDate: string; // YYYY-MM-DD
	label: string;
	type: 'internal_gap' | 'tail_gap';
}

export interface StatementAccountCoverage {
	accountId: string;
	accountName: string;
	accountType: string;
	transactionCount: number;
	statementRangeCount: number;
	earliestDate: string | null;
	latestDate: string | null;
	status: 'up_to_date' | 'needs_update' | 'has_gaps' | 'empty';
	gaps: StatementCoverageGap[];
	suggestedAction: string;
}

export interface ExistingLedgerTransaction {
	id: string;
	accountId: string;
	date: string; // YYYY-MM-DD
	description: string;
	amountPence: number;
	direction: StatementDirection;
	externalId?: string | null;
	tags?: string[] | null;
	notes?: string | null;
}

export interface DeduplicatedStatementRow extends StatementTransactionRow {
	isExisting: boolean;
	existingId?: string;
	matchedAccountId?: string;
	existingTags: string[];
	existingNotes?: string;
}

export interface DeduplicationSummary {
	rows: DeduplicatedStatementRow[];
	totalCount: number;
	existingCount: number;
	newCount: number;
	allExisting: boolean;
	matchedAccountId?: string;
}

export type MerchantCardNetDirection = 'credit' | 'debit' | 'mixed';

export interface MerchantTriageCard {
	merchantKey: string;
	merchantDisplayName: string;
	rowIndices: number[];
	transactionCount: number;
	creditCount: number;
	debitCount: number;
	totalDebitPence: number;
	totalCreditPence: number;
	netDirection: MerchantCardNetDirection;
	defaultScope: MerchantTriageScope;
	confidenceReason: string;
}

export interface StatementTaxYearSummary {
	primaryTaxYear: string;
	taxYears: string[];
	spansMultipleTaxYears: boolean;
}
