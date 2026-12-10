import { fail } from '@sveltejs/kit';
import { DEFAULT_WDB_HOUR_SLOTS, parseNumeric, round2 } from '$lib/domain/calculations';
import { DAY_KEYS, type ForecastScenarioConfig } from '$lib/domain/types';
import { hasPermission } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { ForecastBaseMonth } from '../finance-meta';
import type { Actions, PageServerLoad } from './$types';

export interface HourlyProfitBand {
	slot: string;
	hourIndex: number;
	avgDailySales: number;
	weeklySales: number;
}

const FALLBACK_HOURLY_SALES: readonly number[] = [
	28, 122, 178, 215, 245, 290, 260, 185, 130, 74, 42, 22, 10
];

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'hypothetical', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [forecastData, wdbData] = await Promise.all([
		financeStore.getForecastData(actor, 'hypothetical'),
		hasPermission(ctx.user, 'finance', 'wdbAnalytics')
			? financeStore.getHistoricalWdbAnalytics(actor)
			: Promise.resolve(null)
	]);

	const baseMonths: ForecastBaseMonth[] = forecastData.months.map((m) => ({
		month: m.month,
		seasonalityIdx: parseNumeric(m.seasonalityIdx),
		openingBalance: parseNumeric(m.openingBalance),
		projectedRevenue: parseNumeric(m.projectedRevenue),
		cogsAndPackaging: parseNumeric(m.cogsAndPackaging),
		payroll: parseNumeric(m.payroll),
		rent: parseNumeric(m.rent),
		utilitiesAndWaste: parseNumeric(m.utilitiesAndWaste),
		hmrcAndVat: parseNumeric(m.hmrcAndVat),
		feesAndOpEx: parseNumeric(m.feesAndOpEx),
		directorTakeHome: parseNumeric(m.directorTakeHome)
	}));

	// Aggregate real hourly WDB profile across all historical weeks with hourly data
	const slotSums = new Map<string, number>();
	const slotDays = new Map<string, number>();
	for (const slot of DEFAULT_WDB_HOUR_SLOTS) {
		slotSums.set(slot, 0);
		slotDays.set(slot, 0);
	}

	let weeksWithHourly = 0;
	if (wdbData) {
		for (const w of wdbData.weeks) {
			if (!w.hourlySales) continue;
			let weekHasAny = false;
			for (const slot of DEFAULT_WDB_HOUR_SLOTS) {
				const dayMap = w.hourlySales[slot];
				if (!dayMap) continue;
				for (const d of DAY_KEYS) {
					const v = Number(dayMap[d] ?? 0);
					if (v > 0) {
						slotSums.set(slot, (slotSums.get(slot) ?? 0) + v);
						slotDays.set(slot, (slotDays.get(slot) ?? 0) + 1);
						weekHasAny = true;
					}
				}
			}
			if (weekHasAny) weeksWithHourly++;
		}
	}

	const hourlyProfile: HourlyProfitBand[] = DEFAULT_WDB_HOUR_SLOTS.map((slot, idx) => {
		const days = slotDays.get(slot) ?? 0;
		const avgDailySales =
			days > 0 ? round2((slotSums.get(slot) ?? 0) / days) : (FALLBACK_HOURLY_SALES[idx] ?? 0);
		return {
			slot,
			hourIndex: 7 + idx,
			avgDailySales,
			weeklySales: round2(avgDailySales * 7)
		};
	});

	return {
		baseMonths,
		hourlyProfile,
		weeksWithHourly,
		savedScenarios: forecastData.scenarios.map((s) => ({
			id: s.id,
			name: s.name,
			configJson: s.configJson
		}))
	};
};

export const actions: Actions = {
	saveHypothetical: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'hypothetical');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const name = String(fd.get('name') ?? '').trim();
		const configRaw = String(fd.get('configJson') ?? '{}');
		if (!name) return fail(400, { error: 'Scenario name is required.' });

		let configJson: ForecastScenarioConfig;
		try {
			configJson = JSON.parse(configRaw) as ForecastScenarioConfig;
		} catch {
			return fail(400, { error: 'Invalid scenario JSON payload.' });
		}

		await financeStore.saveForecastScenario(actor, {
			name,
			modelType: 'hypothetical',
			configJson,
			overridesJson: {}
		});

		return { success: `Saved hypothetical scenario "${name}".` };
	}
};
