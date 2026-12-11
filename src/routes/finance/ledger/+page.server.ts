import { parseNumeric } from '$lib/domain/calculations';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'ledger', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const q = url.searchParams.get('q')?.trim() || '';
	const month = url.searchParams.get('month')?.trim() || '';
	const category = url.searchParams.get('category')?.trim() || '';
	const supplier = url.searchParams.get('supplier')?.trim() || '';
	const direction = url.searchParams.get('direction')?.trim() || '';
	let flowType = url.searchParams.get('flowType')?.trim() || '';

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
		category: category || undefined,
		flowType: flowType || undefined,
		supplier: supplier || undefined,
		page,
		pageSize
	});

	return {
		filters: {
			q,
			month,
			category,
			flowType,
			supplier,
			direction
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
