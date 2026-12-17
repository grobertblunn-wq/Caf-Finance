import { parseNumeric } from '#lib/domain/calculations';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
import type { LedgerSortField, SortDirection } from '#lib/server/stores/types';
import type { PageServerLoad } from './$types';

const VALID_SORT_FIELDS = new Set<LedgerSortField>([
	'date',
	'paidIn',
	'withdrawn',
	'supplier',
	'category'
]);

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'ledger', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const q = url.searchParams.get('q')?.trim() || '';
	const month = url.searchParams.get('month')?.trim() || '';
	const monthFrom = url.searchParams.get('monthFrom')?.trim() || '';
	const monthTo = url.searchParams.get('monthTo')?.trim() || '';
	const category = url.searchParams.get('category')?.trim() || '';
	const subcat = url.searchParams.get('subcat')?.trim() || '';
	const supplier = url.searchParams.get('supplier')?.trim() || '';
	const direction = url.searchParams.get('direction')?.trim() || '';
	let flowType = url.searchParams.get('flowType')?.trim() || '';

	const rawSortBy = url.searchParams.get('sortBy')?.trim() || 'date';
	const sortBy: LedgerSortField = VALID_SORT_FIELDS.has(rawSortBy as LedgerSortField)
		? (rawSortBy as LedgerSortField)
		: 'date';
	const sortDir: SortDirection = url.searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';

	// Map convenience direction param to flowType when flowType is not explicitly chosen
	if (!flowType && direction === 'in') {
		flowType = 'Operating Income';
	} else if (!flowType && direction === 'out') {
		flowType = 'Operating Expense';
	}

	const pageParam = Number(url.searchParams.get('page') ?? '1');
	const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
	const pageSizeParam = Number(url.searchParams.get('pageSize') ?? '50');
	const pageSize =
		Number.isInteger(pageSizeParam) && pageSizeParam >= 10 && pageSizeParam <= 250
			? pageSizeParam
			: 50;

	const result = await financeStore.queryBankLedger(actor, {
		search: q || undefined,
		month: month || undefined,
		monthFrom: month ? undefined : monthFrom || undefined,
		monthTo: month ? undefined : monthTo || undefined,
		category: category || undefined,
		subcat: subcat || undefined,
		flowType: flowType || undefined,
		supplier: supplier || undefined,
		sortBy,
		sortDir,
		page,
		pageSize
	});

	return {
		filters: {
			q,
			month,
			monthFrom,
			monthTo,
			category,
			subcat,
			flowType,
			supplier,
			direction,
			sortBy,
			sortDir
		},
		items: result.items.map((t) => ({
			id: t.id,
			externalTxnId: t.externalTxnId,
			txnDate: t.txnDate,
			month: t.month,
			stmtLabel: t.stmtLabel,
			description: t.description,
			paidIn: parseNumeric(t.paidIn),
			withdrawn: parseNumeric(t.withdrawn),
			balance: parseNumeric(t.balance),
			flowType: t.flowType,
			category: t.category,
			subcat: t.subcat,
			supplier: t.supplier,
			costBehavior: t.costBehavior
		})),
		totalCount: result.totalCount,
		totalPaidIn: result.totalPaidIn,
		totalWithdrawn: result.totalWithdrawn,
		page: result.page,
		pageSize: result.pageSize,
		totalPages: Math.max(1, Math.ceil(result.totalCount / result.pageSize)),
		facets: result.facets
	};
};
