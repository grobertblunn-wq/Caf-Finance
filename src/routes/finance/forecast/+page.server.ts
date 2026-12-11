import { fail } from '@sveltejs/kit';
import { parseNumeric, round2 } from '#lib/domain/calculations';
import type { ForecastScenarioConfig } from '#lib/domain/types';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore, settingsStore } from '#lib/server/stores';
import { DEFAULT_FORECAST_LEVERS, type ForecastBaseMonth, type ForecastLevers } from '../finance-meta';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'forecast', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [data, orgSettings] = await Promise.all([
		financeStore.getForecastData(actor, 'forecast'),
		settingsStore.getOrganisationSettings()
	]);

	const defaultLevers: ForecastLevers = {
		...DEFAULT_FORECAST_LEVERS,
		...(orgSettings.defaultForecastLevers as Partial<ForecastLevers>)
	};

	const baseMonths: ForecastBaseMonth[] = data.months.map((m) => ({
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

	const activeDebtMonthly = round2(
		data.debts
			.filter((d) => d.includeInForecast)
			.reduce((sum, d) => sum + parseNumeric(d.monthlyPayment), 0)
	);

	const savedScenarios = data.scenarios.map((s) => ({
		id: s.id,
		name: s.name,
		configJson: s.configJson,
		overridesJson: s.overridesJson,
		updatedAt: s.updatedAt.toISOString()
	}));

	return {
		baseMonths,
		activeDebtMonthly,
		savedScenarios,
		defaultLevers
	};
};

export const actions: Actions = {
	saveScenario: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'forecast');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const name = String(fd.get('name') ?? '').trim();
		const configRaw = String(fd.get('configJson') ?? '{}');
		const overridesRaw = String(fd.get('overridesJson') ?? '{}');

		if (!name) {
			return fail(400, { error: 'Please provide a scenario name before saving.' });
		}

		let configJson: ForecastScenarioConfig;
		let overridesJson: Record<string, number>;
		try {
			configJson = JSON.parse(configRaw) as ForecastScenarioConfig;
			overridesJson = JSON.parse(overridesRaw) as Record<string, number>;
		} catch {
			return fail(400, { error: 'Invalid forecast settings.' });
		}

		await financeStore.saveForecastScenario(actor, {
			name,
			modelType: 'forecast',
			configJson,
			overridesJson
		});

		return { success: `Saved forecast scenario "${name}".` };
	}
};
