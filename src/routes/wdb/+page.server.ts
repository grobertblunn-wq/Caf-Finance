import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import {
	getWeekStartFromEndingISO,
	parseNumeric,
	round2,
	snapToSundayISO
} from '#lib/domain/calculations';
import {
	DAY_KEYS,
	type DayKey,
	type DayNumberMap,
	type WdbCategorySales,
	type WdbDailyFigures,
	type WdbHourlySales
} from '#lib/domain/types';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, settingsStore, wdbStore, type WdbGoodsRowInput } from '#lib/server/stores';
import {
	isValidWdbTab,
	normalizeCategorySales,
	normalizeDailyFigures,
	normalizeDayNumberMap,
	normalizeHourlySales,
	type WdbTabId
} from './_components/wdb-constants';
import type { Actions, PageServerLoad } from './$types';

const dayKeySchema = z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

const dayNumberMapSchema = z.object({
	Mon: z.coerce.number().finite().default(0),
	Tue: z.coerce.number().finite().default(0),
	Wed: z.coerce.number().finite().default(0),
	Thu: z.coerce.number().finite().default(0),
	Fri: z.coerce.number().finite().default(0),
	Sat: z.coerce.number().finite().default(0),
	Sun: z.coerce.number().finite().default(0)
});

const dailyFiguresSchema = z.object({
	salesVat: dayNumberMapSchema,
	salesNonVat: dayNumberMapSchema,
	voucherSales: dayNumberMapSchema,
	cardTakings: dayNumberMapSchema,
	discountsTill: dayNumberMapSchema,
	vouchersRedeemed: dayNumberMapSchema,
	actualCashBanked: dayNumberMapSchema,
	forecastSales: dayNumberMapSchema,
	complimentaryDrinks: dayNumberMapSchema,
	noSalesCount: dayNumberMapSchema,
	disc10Count: dayNumberMapSchema,
	disc10Value: dayNumberMapSchema,
	disc20Count: dayNumberMapSchema,
	disc20Value: dayNumberMapSchema,
	disc25Count: dayNumberMapSchema,
	disc25Value: dayNumberMapSchema,
	staffDrinksCount: dayNumberMapSchema
});

const matrixMapSchema = z.record(z.string(), dayNumberMapSchema);

const goodsPayloadSchema = z.array(
	z.object({
		supplier: z.string().trim().min(1).max(120),
		supplierGroup: z.enum(['food', 'nonfood']),
		openingStock: z.coerce.number().finite().min(0).default(0),
		deliveries: dayNumberMapSchema,
		stockTransfer: z.coerce.number().finite().default(0),
		closingStock: z.coerce.number().finite().min(0).default(0)
	})
);

const pettyCashSchema = z.object({
	weekEnding: z.string().min(8),
	dayKey: dayKeySchema,
	entryDate: z.string().optional().default(''),
	receiptNo: z.string().max(60).optional().default(''),
	description: z.string().trim().min(1, 'Description is required').max(200),
	category: z.string().max(80).optional().default(''),
	foodStock: z.enum(['Yes', 'No'], { message: 'Select Food Stock (Yes or No).' }),
	cost: z.coerce.number().finite().positive('Cost must be greater than £0.00')
});

const wastageSchema = z.object({
	weekEnding: z.string().min(8),
	dayKey: dayKeySchema,
	product: z.string().trim().min(1, 'Item name is required').max(160),
	category: z.string().trim().max(80).optional().default('Other'),
	reason: z.string().trim().max(160).optional().default('End of Day / Unsold'),
	qty: z.coerce.number().finite().min(1, 'Quantity must be at least 1'),
	salesValue: z.coerce.number().finite().min(0).default(0),
	opsCost: z.coerce.number().finite().min(0).default(0)
});

const refundSchema = z.object({
	weekEnding: z.string().min(8),
	dayKey: dayKeySchema,
	receiptRef: z.string().trim().max(80).optional().default(''),
	product: z.string().trim().min(1, 'Item / refund detail is required').max(160),
	reason: z.string().trim().min(1, 'Reason is required').max(160),
	authorisedBy: z.string().trim().max(100).optional().default(''),
	value: z.coerce.number().finite().positive('Refund value must be greater than £0.00')
});

function parseJsonField<T>(raw: FormDataEntryValue | null): T | null {
	if (typeof raw !== 'string' || !raw.trim()) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

function normalizeFoodStockFlag(value: string): '' | 'Yes' | 'No' {
	const v = value.trim().toLowerCase();
	if (v === 'yes') return 'Yes';
	if (v === 'no') return 'No';
	return '';
}

function normalizeDayMap(raw: Record<DayKey, number>): DayNumberMap {
	const out = {} as DayNumberMap;
	for (const d of DAY_KEYS) {
		out[d] = round2(parseNumeric(raw[d]));
	}
	return out;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'wdb', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);
	const currentSunday = snapToSundayISO();

	const [branch, savedWeekRows, orgSuppliers] = await Promise.all([
		branchesStore.getBranchById(actor, branchId),
		wdbStore.listWdbWeeks(actor, branchId, 120),
		settingsStore.listOrgSuppliers(true)
	]);

	const dateParamRaw = url.searchParams.get('date') ?? '';
	const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParamRaw) ? dateParamRaw : null;
	const weekParam = url.searchParams.get('week') ?? initialDate;
	const latestWithSales = savedWeekRows.find((w) => w.hasSales);
	const selectedWeekEnding = weekParam
		? snapToSundayISO(weekParam)
		: (latestWithSales?.weekEnding ?? currentSunday);

	const detail = await wdbStore.getWdbWeekDetail(actor, branchId, selectedWeekEnding);

	const tabParam = url.searchParams.get('tab');
	const initialTab: WdbTabId = isValidWdbTab(tabParam) ? tabParam : 'summary';
	const scanParam = url.searchParams.get('scan');
	const autoOpenScan = scanParam === '1' || scanParam === 'true';

	const savedWeeksMap = new Map(
		savedWeekRows.map((w) => [
			w.weekEnding,
			{
				weekEnding: w.weekEnding,
				weekStart: w.weekStart,
				grossSales: parseNumeric(w.grossSales),
				foodGpPct: parseNumeric(w.foodGpPct),
				hasSales: w.hasSales,
				source: w.source
			}
		])
	);
	if (!savedWeeksMap.has(detail.week.weekEnding)) {
		savedWeeksMap.set(detail.week.weekEnding, {
			weekEnding: detail.week.weekEnding,
			weekStart: detail.week.weekStart,
			grossSales: parseNumeric(detail.week.grossSales),
			foodGpPct: parseNumeric(detail.week.foodGpPct),
			hasSales: detail.week.hasSales,
			source: detail.week.source
		});
	}

	const savedWeeks = Array.from(savedWeeksMap.values()).sort((a, b) =>
		b.weekEnding.localeCompare(a.weekEnding)
	);

	const dailyFigures = normalizeDailyFigures(detail.week.dailyFigures);
	const categorySales = normalizeCategorySales(detail.week.categorySales);
	const hourlyNormalized = normalizeHourlySales(detail.week.hourlySales);

	return {
		branch: branch
			? {
					id: branch.id,
					name: branch.name,
					companyName: branch.companyName,
					location: branch.location
				}
			: {
					id: branchId,
					name: branchId,
					companyName: '',
					location: ''
				},
		activeBranch: branchId,
		weekEnding: detail.week.weekEnding,
		weekStart: getWeekStartFromEndingISO(detail.week.weekEnding),
		currentSunday,
		initialTab,
		initialDate,
		autoOpenScan,
		permissions: {
			canEdit: hasPermission(ctx.user, 'wdb', 'edit'),
			canReset: hasPermission(ctx.user, 'wdb', 'reset'),
			canExport: hasPermission(ctx.user, 'wdb', 'export'),
			canRota: hasPermission(ctx.user, 'rota', 'view')
		},
		weekMeta: {
			id: detail.week.id,
			source: detail.week.source,
			sourceFile: detail.week.sourceFile,
			completedBy: detail.week.completedBy,
			updatedAt: detail.week.updatedAt.toISOString()
		},
		dailyFigures,
		categorySales,
		hourlySlots: hourlyNormalized.slots,
		hourlySales: hourlyNormalized.sales,
		pettyCash: detail.pettyCash.map((p) => ({
			id: p.id,
			dayKey: p.dayKey,
			entryDate: p.entryDate,
			receiptNo: p.receiptNo,
			description: p.description,
			category: p.category,
			foodStock: normalizeFoodStockFlag(p.foodStock),
			cost: parseNumeric(p.cost)
		})),
		wastage: detail.wastage.map((w) => ({
			id: w.id,
			dayKey: w.dayKey,
			product: w.product,
			category: w.category,
			reason: w.reason,
			qty: w.qty,
			salesValue: parseNumeric(w.salesValue),
			opsCost: parseNumeric(w.opsCost)
		})),
		refunds: detail.refunds.map((r) => ({
			id: r.id,
			dayKey: r.dayKey,
			receiptRef: r.receiptRef,
			product: r.product,
			reason: r.reason,
			authorisedBy: r.authorisedBy,
			value: parseNumeric(r.value)
		})),
		goodsReceived: detail.goodsReceived.map((g) => ({
			id: g.id,
			supplier: g.supplier,
			supplierGroup: g.supplierGroup,
			openingStock: parseNumeric(g.openingStock),
			deliveries: normalizeDayNumberMap(g.deliveries),
			stockTransfer: parseNumeric(g.stockTransfer),
			closingStock: parseNumeric(g.closingStock)
		})),
		orgSuppliers: orgSuppliers.map((s) => ({
			name: s.name,
			supplierGroup: s.supplierGroup
		})),
		rotaEntries: detail.rotaEntries.map((r) => ({
			id: r.id,
			staffName: r.staffName,
			roleLabel: r.roleLabel,
			forecastHrs: normalizeDayNumberMap(r.forecastHrs),
			actualHrs: normalizeDayNumberMap(r.actualHrs)
		})),
		savedWeeks
	};
};

export const actions: Actions = {
	saveWbd: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'saveWbd', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);
		const completedBy = String(formData.get('completedBy') ?? '').trim();

		const dailyJson = parseJsonField<unknown>(formData.get('dailyFigures'));
		const categoryJson = parseJsonField<unknown>(formData.get('categorySales'));

		const parsedDaily = dailyFiguresSchema.safeParse(dailyJson);
		if (!parsedDaily.success) {
			return fail(400, {
				action: 'saveWbd',
				error: 'Invalid daily sales or cash reconciliation figures.'
			});
		}

		const parsedCats = matrixMapSchema.safeParse(categoryJson ?? {});
		if (!parsedCats.success) {
			return fail(400, {
				action: 'saveWbd',
				error: 'Invalid category sales breakdown.'
			});
		}

		const normalizedDaily: WdbDailyFigures = normalizeDailyFigures(parsedDaily.data);
		const normalizedCats: WdbCategorySales = {};
		for (const [k, v] of Object.entries(parsedCats.data)) {
			normalizedCats[k] = normalizeDayMap(v);
		}

		await wdbStore.saveWdbDailyFigures(
			actor,
			ctx.activeBranch,
			weekEnding,
			normalizedDaily,
			completedBy
		);
		await wdbStore.saveWdbCategorySales(actor, ctx.activeBranch, weekEnding, normalizedCats);

		return {
			success: true,
			action: 'saveWbd',
			message: `Saved WBD sales, cash recon & categories for W/E ${weekEnding}.`
		};
	},

	saveHourly: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'saveHourly', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		const hourlyJson = parseJsonField<unknown>(formData.get('hourlySales'));
		const forecastJson = parseJsonField<unknown>(formData.get('forecastSales'));

		const parsedHourly = matrixMapSchema.safeParse(hourlyJson);
		const parsedForecast = dayNumberMapSchema.safeParse(forecastJson);

		if (!parsedHourly.success || !parsedForecast.success) {
			return fail(400, {
				action: 'saveHourly',
				error: 'Invalid hourly figures or daily forecast values.'
			});
		}

		const hourlySales: WdbHourlySales = {};
		for (const [slot, dayMap] of Object.entries(parsedHourly.data)) {
			hourlySales[slot] = normalizeDayMap(dayMap);
		}

		const currentDetail = await wdbStore.getWdbWeekDetail(actor, ctx.activeBranch, weekEnding);
		const mergedDaily: WdbDailyFigures = {
			...normalizeDailyFigures(currentDetail.week.dailyFigures),
			forecastSales: normalizeDayMap(parsedForecast.data)
		};

		await wdbStore.saveWdbDailyFigures(actor, ctx.activeBranch, weekEnding, mergedDaily);
		await wdbStore.saveWdbHourlySales(actor, ctx.activeBranch, weekEnding, hourlySales);

		return {
			success: true,
			action: 'saveHourly',
			message: `Saved hourly figures & sales forecast for W/E ${weekEnding}.`
		};
	},

	addPettyCash: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = pettyCashSchema.safeParse({
			weekEnding: formData.get('weekEnding'),
			dayKey: formData.get('dayKey'),
			entryDate: formData.get('entryDate') ?? '',
			receiptNo: formData.get('receiptNo') ?? '',
			description: formData.get('description'),
			category: formData.get('category') ?? '',
			foodStock: formData.get('foodStock') ?? '',
			cost: formData.get('cost')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'addPettyCash',
				error: parsed.error.issues[0]?.message ?? 'Invalid petty cash receipt.'
			});
		}

		const v = parsed.data;
		await wdbStore.addPettyCashItem(actor, {
			branchId: ctx.activeBranch,
			weekEnding: snapToSundayISO(v.weekEnding),
			dayKey: v.dayKey,
			entryDate: v.entryDate.trim() || null,
			receiptNo: v.receiptNo,
			description: v.description,
			category: v.category,
			foodStock: v.foodStock,
			cost: round2(v.cost)
		});

		return {
			success: true,
			action: 'addPettyCash',
			message: `Added petty cash receipt "${v.description}".`
		};
	},

	updatePettyCash: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const itemId = String(formData.get('id') ?? '').trim();
		if (!itemId) {
			return fail(400, { action: 'updatePettyCash', error: 'Missing receipt ID.' });
		}

		const parsed = pettyCashSchema.safeParse({
			weekEnding: formData.get('weekEnding'),
			dayKey: formData.get('dayKey'),
			entryDate: formData.get('entryDate') ?? '',
			receiptNo: formData.get('receiptNo') ?? '',
			description: formData.get('description'),
			category: formData.get('category') ?? '',
			foodStock: formData.get('foodStock') ?? '',
			cost: formData.get('cost')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'updatePettyCash',
				error: parsed.error.issues[0]?.message ?? 'Invalid petty cash update.'
			});
		}

		const v = parsed.data;
		await wdbStore.addPettyCashItem(actor, {
			branchId: ctx.activeBranch,
			weekEnding: snapToSundayISO(v.weekEnding),
			dayKey: v.dayKey,
			entryDate: v.entryDate.trim() || null,
			receiptNo: v.receiptNo,
			description: v.description,
			category: v.category,
			foodStock: v.foodStock,
			cost: round2(v.cost)
		});
		await wdbStore.deletePettyCashItem(actor, ctx.activeBranch, itemId);

		return {
			success: true,
			action: 'updatePettyCash',
			message: `Updated petty cash receipt "${v.description}".`
		};
	},

	deletePettyCash: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const itemId = String(formData.get('id') ?? '').trim();

		if (!itemId) {
			return fail(400, { action: 'deletePettyCash', error: 'Missing receipt ID.' });
		}

		await wdbStore.deletePettyCashItem(actor, ctx.activeBranch, itemId);
		return {
			success: true,
			action: 'deletePettyCash',
			message: 'Removed petty cash receipt.'
		};
	},

	addWastage: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = wastageSchema.safeParse({
			weekEnding: formData.get('weekEnding'),
			dayKey: formData.get('dayKey'),
			product: formData.get('product'),
			category: formData.get('category') || 'Other',
			reason: formData.get('reason') || 'End of Day / Unsold',
			qty: formData.get('qty'),
			salesValue: formData.get('salesValue') ?? 0,
			opsCost: formData.get('opsCost') ?? 0
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'addWastage',
				error: parsed.error.issues[0]?.message ?? 'Invalid wastage entry.'
			});
		}

		const v = parsed.data;
		await wdbStore.addWastageItem(actor, {
			branchId: ctx.activeBranch,
			weekEnding: snapToSundayISO(v.weekEnding),
			dayKey: v.dayKey,
			product: v.product,
			category: v.category,
			reason: v.reason,
			qty: Math.max(1, Math.round(v.qty)),
			salesValue: round2(v.salesValue),
			opsCost: round2(v.opsCost)
		});

		return {
			success: true,
			action: 'addWastage',
			message: `Logged wastage item "${v.product}".`
		};
	},

	deleteWastage: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const itemId = String(formData.get('id') ?? '').trim();

		if (!itemId) {
			return fail(400, { action: 'deleteWastage', error: 'Missing wastage ID.' });
		}

		await wdbStore.deleteWastageItem(actor, ctx.activeBranch, itemId);
		return {
			success: true,
			action: 'deleteWastage',
			message: 'Removed wastage entry.'
		};
	},

	addRefund: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = refundSchema.safeParse({
			weekEnding: formData.get('weekEnding'),
			dayKey: formData.get('dayKey'),
			receiptRef: formData.get('receiptRef') ?? '',
			product: formData.get('product'),
			reason: formData.get('reason'),
			authorisedBy: formData.get('authorisedBy') ?? '',
			value: formData.get('value')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'addRefund',
				error: parsed.error.issues[0]?.message ?? 'Invalid refund entry.'
			});
		}

		const v = parsed.data;
		await wdbStore.addRefundItem(actor, {
			branchId: ctx.activeBranch,
			weekEnding: snapToSundayISO(v.weekEnding),
			dayKey: v.dayKey,
			receiptRef: v.receiptRef,
			product: v.product,
			reason: v.reason,
			authorisedBy: v.authorisedBy || ctx.user.displayName || ctx.user.name,
			value: round2(v.value)
		});

		return {
			success: true,
			action: 'addRefund',
			message: `Logged refund for "${v.product}".`
		};
	},

	deleteRefund: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const itemId = String(formData.get('id') ?? '').trim();

		if (!itemId) {
			return fail(400, { action: 'deleteRefund', error: 'Missing refund ID.' });
		}

		await wdbStore.deleteRefundItem(actor, ctx.activeBranch, itemId);
		return {
			success: true,
			action: 'deleteRefund',
			message: 'Removed refund entry.'
		};
	},

	saveGoods: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'edit');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'saveGoods', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		const goodsJson = parseJsonField<unknown>(formData.get('goodsRows'));
		const parsedGoods = goodsPayloadSchema.safeParse(goodsJson);

		if (!parsedGoods.success) {
			return fail(400, {
				action: 'saveGoods',
				error: 'Invalid goods received or stock valuation rows.'
			});
		}

		const rows: WdbGoodsRowInput[] = parsedGoods.data.map((r) => ({
			supplier: r.supplier,
			supplierGroup: r.supplierGroup,
			openingStock: round2(r.openingStock),
			deliveries: normalizeDayMap(r.deliveries),
			stockTransfer: round2(r.stockTransfer),
			closingStock: round2(r.closingStock)
		}));

		const computed = await wdbStore.saveGoodsReceived(actor, ctx.activeBranch, weekEnding, rows);

		return {
			success: true,
			action: 'saveGoods',
			message: `Saved goods received & stock valuation (True Food GP ${computed.foodGpPct.toFixed(1)}%).`
		};
	},

	resetWeek: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'wdb', 'reset');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'resetWeek', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		await wdbStore.resetWdbWeek(actor, ctx.activeBranch, weekEnding);
		return {
			success: true,
			action: 'resetWeek',
			message: `Reset WDB figures, logs, and goods received for W/E ${weekEnding}.`
		};
	}
};
