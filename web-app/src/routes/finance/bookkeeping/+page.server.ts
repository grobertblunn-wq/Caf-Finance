import { fail } from '@sveltejs/kit';
import {
	fromPence,
	parseNumeric,
	toPence,
	validateBalancedJournalLines
} from '$lib/domain/calculations';
import { hasPermission } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'bookkeeping', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const book: 'cash' | 'accrual' = url.searchParams.get('book') === 'cash' ? 'cash' : 'accrual';
	const pageParam = Number(url.searchParams.get('page') ?? '1');
	const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
	const pageSize = 40;
	const selectedAccountCode = url.searchParams.get('account')?.trim() || '1000';
	const subTab = url.searchParams.get('tab')?.trim() || 'verification';

	const [bkData, tAccountLines] = await Promise.all([
		financeStore.getBookkeepingData(actor, { book, page, pageSize }),
		financeStore.getAccountLedgerLines(actor, selectedAccountCode, book)
	]);

	// Compute running balance for T-Account
	const accountMeta = bkData.accounts.find((a) => a.code === selectedAccountCode) ?? null;
	let runningPence = 0;
	const tAccountRows = tAccountLines.map((line) => {
		const delta =
			accountMeta?.normalBalance === 'CR'
				? line.creditPence - line.debitPence
				: line.debitPence - line.creditPence;
		runningPence += delta;
		return {
			lineId: line.lineId,
			journalCode: line.journalCode,
			entryDate: line.entryDate,
			source: line.source,
			reference: line.reference,
			description: line.description,
			debit: fromPence(line.debitPence),
			credit: fromPence(line.creditPence),
			runningBalance: fromPence(runningPence)
		};
	});

	return {
		book,
		subTab,
		page,
		pageSize,
		totalPages: Math.max(1, Math.ceil(bkData.totalJournalCount / pageSize)),
		totalJournalCount: bkData.totalJournalCount,
		canPostManualJe: hasPermission(ctx.user, 'finance', 'bookkeepingPost'),
		accounts: bkData.accounts,
		checks: bkData.checks.map((c) => ({
			id: c.id,
			category: c.category,
			name: c.name,
			status: c.status,
			detail: c.detail,
			expected: parseNumeric(c.expected),
			actual: parseNumeric(c.actual),
			variance: parseNumeric(c.variance)
		})),
		trialBalance: bkData.trialBalance,
		totalDebitPounds: bkData.totalDebitPounds,
		totalCreditPounds: bkData.totalCreditPounds,
		journalEntries: bkData.journalEntries.map((je) => ({
			id: je.id,
			journalCode: je.journalCode,
			entryDate: je.entryDate,
			source: je.source,
			book: je.book,
			reference: je.reference,
			memo: je.memo,
			isManual: je.isManual,
			lines: je.lines
		})),
		selectedAccountCode,
		selectedAccountMeta: accountMeta,
		tAccountRows
	};
};

interface RawManualLine {
	accountCode: string;
	description: string;
	debit: number;
	credit: number;
}

export const actions: Actions = {
	postManualJe: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'bookkeepingPost');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const entryDate = String(fd.get('entryDate') ?? '').trim();
		const bookRaw = String(fd.get('book') ?? 'accrual').trim();
		const book: 'cash' | 'accrual' | 'both' =
			bookRaw === 'cash' || bookRaw === 'both' ? bookRaw : 'accrual';
		const reference = String(fd.get('reference') ?? '').trim();
		const memo = String(fd.get('memo') ?? '').trim();
		const linesJson = String(fd.get('linesJson') ?? '[]');

		if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
			return fail(400, { error: 'Valid entry date (YYYY-MM-DD) is required.' });
		}

		let rawLines: RawManualLine[];
		try {
			rawLines = JSON.parse(linesJson) as RawManualLine[];
		} catch {
			return fail(400, { error: 'Invalid journal lines payload.' });
		}

		const lines = rawLines
			.filter((l) => l.accountCode && (Number(l.debit) > 0 || Number(l.credit) > 0))
			.map((l) => ({
				accountCode: String(l.accountCode).trim(),
				description: String(l.description ?? '').trim(),
				debitPence: toPence(Number(l.debit) || 0),
				creditPence: toPence(Number(l.credit) || 0)
			}));

		const validation = validateBalancedJournalLines(lines);
		if (!validation.valid) {
			return fail(400, { error: validation.error ?? 'Journal entry is not balanced.' });
		}

		const posted = await financeStore.postManualJournalEntry(actor, {
			entryDate,
			book,
			reference,
			memo,
			lines
		});

		return {
			success: `Posted balanced manual journal ${posted.journalCode} (DR = CR = £${fromPence(validation.totalDebitPence).toFixed(2)}).`
		};
	}
};
