<script lang="ts">
	import {
		AlertTriangle,
		ArrowRight,
		Award,
		BookOpen,
		Building2,
		CheckCircle2,
		ClipboardCheck,
		Clock,
		Flame,
		Info,
		Phone,
		Search,
		ShieldAlert,
		Thermometer,
		Wrench
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Input } from '#lib/components/ui/input';
	import { Progress } from '#lib/components/ui/progress';
	import * as Tabs from '#lib/components/ui/tabs';
	import { CRITICAL_TEMPS } from '#lib/domain/calculations';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let activeTab = $state<'handbook' | 'allergens'>('handbook');
	let tabSynced = $state(false);
	$effect(() => {
		if (!tabSynced) {
			activeTab = data.initialTab;
			tabSynced = true;
		}
	});

	let searchQuery = $state('');
	let statusFilter = $state<'all' | 'passed' | 'remaining'>('all');

	const branchName = $derived(data.branch?.name ?? data.branchId);

	const totalSections = $derived(data.sections.length);
	const passedSections = $derived(data.sections.filter((s) => s.passed).length);
	const passProgressPct = $derived(
		totalSections > 0 ? Math.round((passedSections / totalSections) * 100) : 0
	);

	const filteredSections = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return data.sections.filter((sec) => {
			if (statusFilter === 'passed' && !sec.passed) return false;
			if (statusFilter === 'remaining' && sec.passed) return false;
			if (!q) return true;
			const hay =
				`${sec.code} ${sec.title} ${sec.subtitle} ${sec.category} ${sec.standard}`.toLowerCase();
			return hay.includes(q);
		});
	});

	interface AllergenInfo {
		num: number;
		name: string;
		examples: string;
		cafeWatch: string;
	}

	const ukFourteenAllergens: readonly AllergenInfo[] = [
		{
			num: 1,
			name: 'Celery',
			examples: 'Celery stalks, leaves, seeds, celeriac, celery salt.',
			cafeWatch: 'Check soups, stock cubes, savoury fillings, and spice blends.'
		},
		{
			num: 2,
			name: 'Cereals containing Gluten',
			examples: 'Wheat (spelt, Khorasan), rye, barley, oats.',
			cafeWatch: 'Bread, pastries, scones, cakes, oat milk (unless certified GF), breadcrumbs.'
		},
		{
			num: 3,
			name: 'Crustaceans',
			examples: 'Prawns, crab, lobster, crayfish, shrimp paste.',
			cafeWatch: 'Seafood sandwich fillings, prawn Marie Rose, Asian sauces.'
		},
		{
			num: 4,
			name: 'Eggs',
			examples: 'Whole egg, mayonnaise, glazes, meringues, quiche.',
			cafeWatch: 'Breakfast dishes, mayo-based fillings, cakes, brioche, hollandaise.'
		},
		{
			num: 5,
			name: 'Fish',
			examples: 'Salmon, tuna, anchovies, Worcestershire sauce, fish oils.',
			cafeWatch: 'Tuna mayo, smoked salmon bagels, Caesar dressing.'
		},
		{
			num: 6,
			name: 'Lupin',
			examples: 'Lupin seeds and flour used in specialty European baking.',
			cafeWatch: 'Imported pastries, gluten-free flours, specialty bread rolls.'
		},
		{
			num: 7,
			name: 'Milk',
			examples: 'Cow/goat/sheep milk, butter, cheese, cream, yoghurt, whey.',
			cafeWatch: 'Espresso steam wands (use dedicated plant-milk pitchers & wipe/purge), bakes.'
		},
		{
			num: 8,
			name: 'Molluscs',
			examples: 'Mussels, oysters, squid, octopus, clams, oyster sauce.',
			cafeWatch: 'Check specialty sauces and seasonal deli items.'
		},
		{
			num: 9,
			name: 'Mustard',
			examples: 'Liquid mustard, mustard powder, mustard seeds, wholegrain.',
			cafeWatch: 'Ham & cheese toasties, vinaigrettes, chutneys, piccalilli.'
		},
		{
			num: 10,
			name: 'Tree Nuts',
			examples: 'Almonds, hazelnuts, walnuts, cashews, pecans, pistachios, macadamia.',
			cafeWatch: 'Almond milk, praline/hazelnut syrups, pesto, brownies, granola, marzipan.'
		},
		{
			num: 11,
			name: 'Peanuts',
			examples: 'Groundnuts, peanut butter, satay, arachis oil.',
			cafeWatch: 'Traybakes, energy balls, nut-bar toppings — strict cross-contact controls.'
		},
		{
			num: 12,
			name: 'Sesame Seeds',
			examples: 'Sesame seeds, tahini, hummus, seeded bagels & burger buns.',
			cafeWatch: 'Hummus wraps, seeded bread, dukkah, bakery trays.'
		},
		{
			num: 13,
			name: 'Soya',
			examples: 'Soya beans, soya milk, tofu, soy sauce, soya lecithin.',
			cafeWatch: 'Barista soya milk, vegan spreads, chocolate coatings, vegan pastries.'
		},
		{
			num: 14,
			name: 'Sulphur Dioxide (>10mg/kg)',
			examples: 'Preservatives in dried fruit, vinegars, wine, cider, lemon juice.',
			cafeWatch: 'Raisins/sultanas in scones, balsamic glaze, bottled fruit juices, chutneys.'
		}
	];

	function mapTempTone(
		tone: 'info' | 'pass' | 'warn' | 'danger'
	): 'info' | 'pass' | 'caution' | 'critical' {
		if (tone === 'warn') return 'caution';
		if (tone === 'danger') return 'critical';
		return tone;
	}
</script>

<svelte:head>
	<title>H&amp;S Manual &amp; Quizzes ({branchName}) — Spill The Beans</title>
</svelte:head>

<div class="space-y-6">
	<!-- Deep Espresso-Pine Header & Overall Quiz Progress Banner -->
	<section
		class="relative overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-7"
	>
		<div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2.5">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
					>
						<BookOpen class="size-3.5" />
						FSS CookSafe &amp; UK H&amp;S Handbook v3.0
					</span>
					<span class="text-xs font-medium text-mint-soft">
						{totalSections} Compliance Sections · 180-Question Randomized Bank
					</span>
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Health &amp; Safety Manual &amp; Knowledge Checks
				</h1>
				<p class="max-w-2xl text-sm text-mint-soft">
					Read each operational chapter and pass the randomized 6-question Knowledge Check (≥80%)
					before completing your digital staff induction sign-off.
				</p>
			</div>

			<!-- Overall Quiz Pass Progress Card -->
			<div
				class="w-full rounded-2xl border border-white/15 bg-pine-dark/70 p-4 backdrop-blur-xs lg:w-80"
			>
				<div class="flex items-center justify-between gap-2">
					<span class="text-xs font-semibold text-mint-soft">Your Quiz Progress</span>
					<span class="text-sm font-bold text-white tabular-nums">
						{passedSections} / {totalSections} Passed ({passProgressPct}%)
					</span>
				</div>
				<div class="mt-2.5">
					<Progress value={passProgressPct} class="h-2.5 bg-white/15 [&>div]:bg-sage-bright" />
				</div>
				<div class="mt-3 flex items-center justify-between gap-2 text-xs">
					<span class="text-mint-soft">
						{passedSections >= totalSections && totalSections > 0
							? 'All sections passed!'
							: `${Math.max(0, totalSections - passedSections)} section${totalSections - passedSections === 1 ? '' : 's'} remaining`}
					</span>
					<a
						href="/signoff"
						class="inline-flex items-center gap-1 font-semibold text-mint-light underline-offset-4 hover:underline"
					>
						<ClipboardCheck class="size-3.5" />
						Sign-Off →
					</a>
				</div>
			</div>
		</div>
	</section>

	<!-- 2-Tab Navigation -->
	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List
			class="inline-flex h-auto w-full flex-wrap gap-1 rounded-2xl border border-border-sage bg-white p-1.5 shadow-xs sm:w-auto"
		>
			<Tabs.Trigger
				value="handbook"
				class="flex-1 rounded-xl px-4 py-2 text-xs font-semibold text-ink-muted transition-all data-[state=active]:bg-pine-dark data-[state=active]:text-white sm:flex-none"
			>
				10-Section Handbook
			</Tabs.Trigger>
			<Tabs.Trigger
				value="allergens"
				class="flex-1 rounded-xl px-4 py-2 text-xs font-semibold text-ink-muted transition-all data-[state=active]:bg-pine-dark data-[state=active]:text-white sm:flex-none"
			>
				Allergens &amp; Quick Ref
			</Tabs.Trigger>
		</Tabs.List>

		<!-- ================================================================== -->
		<!-- TAB 1: 10-Section Handbook                                         -->
		<!-- ================================================================== -->
		<Tabs.Content value="handbook" class="space-y-5">
			<!-- Search & Filter Bar -->
			<div
				class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
			>
				<div class="relative flex-1">
					<Search
						class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-light"
					/>
					<Input
						type="search"
						bind:value={searchQuery}
						placeholder="Search sections, CookSafe standards, HACCP, allergens, fire, COSHH..."
						class="h-10 rounded-xl border-border-mid bg-surface-subtle pl-10 text-sm"
					/>
				</div>

				<div class="inline-flex rounded-xl border border-border-sage bg-surface-subtle p-1">
					{#each [{ id: 'all', label: `All (${totalSections})` }, { id: 'passed', label: `Passed (${passedSections})` }, { id: 'remaining', label: `To Complete (${Math.max(0, totalSections - passedSections)})` }] as const as opt (opt.id)}
						<button
							type="button"
							onclick={() => (statusFilter = opt.id)}
							class={[
								'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
								statusFilter === opt.id
									? 'bg-pine-dark text-white'
									: 'text-ink-muted hover:text-ink-primary'
							]}
						>
							{opt.label}
						</button>
					{/each}
				</div>
			</div>

			{#if filteredSections.length === 0}
				<div class="rounded-2xl border border-border-sage bg-white p-10 text-center shadow-xs">
					<p class="text-sm font-bold text-ink-primary">No matching manual sections found</p>
					<p class="mt-1 text-xs text-ink-muted">
						Try clearing your search query or switching the status filter.
					</p>
				</div>
			{:else}
				<div class="grid gap-4 md:grid-cols-2">
					{#each filteredSections as sec (sec.id)}
						<article
							class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
						>
							<div>
								<div class="flex flex-wrap items-start justify-between gap-2">
									<div class="flex flex-wrap items-center gap-2">
										<span
											class="rounded-lg bg-pine-dark px-2.5 py-1 text-[11px] font-bold tracking-wide text-mint-light"
										>
											{sec.code}
										</span>
										<span
											class="rounded-lg border border-border-sage bg-surface-tint px-2.5 py-1 text-[11px] font-semibold text-ink-primary"
										>
											{sec.category}
										</span>
									</div>

									{#if sec.passed}
										<StatusPill tone="pass" dot label={`Passed · Best ${sec.bestPct ?? 100}%`} />
									{:else if sec.bestPct !== null}
										<StatusPill
											tone="caution"
											dot
											label={`Best ${sec.bestPct}% (Pass ${sec.passMark}%)`}
										/>
									{:else}
										<StatusPill tone="neutral" label="Not Started" />
									{/if}
								</div>

								<h2
									class="mt-3.5 text-base font-bold text-ink-primary transition-colors group-hover:text-sage-accent"
								>
									{sec.title}
								</h2>
								<p class="mt-1 text-xs leading-relaxed text-ink-muted">{sec.subtitle}</p>

								<div class="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
									<span class="inline-flex items-center gap-1 font-medium">
										<BookOpen class="size-3.5 text-sage-accent" />
										{sec.chapterCount} chapter{sec.chapterCount === 1 ? '' : 's'}
									</span>
									<span class="inline-flex items-center gap-1 font-medium">
										<Clock class="size-3.5 text-sage-accent" />
										~{sec.readMinutes} min read
									</span>
									<span class="inline-flex items-center gap-1 font-medium">
										<Award class="size-3.5 text-sage-accent" />
										{sec.questionCount}-Q bank (6 random · {sec.passMark}% pass)
									</span>
								</div>

								<p class="mt-2 text-[11px] text-ink-muted">
									Standard: {sec.standard} · {sec.version}
									{#if sec.lastAttemptAt}
										· Last quiz {formatUKDate(sec.lastAttemptAt)}
									{/if}
								</p>
							</div>

							<div
								class="mt-4 flex items-center justify-between gap-3 border-t border-border-sage/80 pt-3.5"
							>
								<span class="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
									{#if sec.passed}
										<CheckCircle2 class="size-4 text-status-pass" />
										<span class="text-status-pass">Knowledge check complete</span>
									{:else}
										<span>Read chapters &amp; pass quiz</span>
									{/if}
								</span>

								<a
									href={`/manual/${encodeURIComponent(sec.id)}`}
									class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sage-hover"
								>
									<span>Open Section &amp; Quiz</span>
									<ArrowRight class="size-3.5" />
								</a>
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</Tabs.Content>

		<!-- ================================================================== -->
		<!-- TAB 2: Allergens & Quick Reference                                 -->
		<!-- ================================================================== -->
		<Tabs.Content value="allergens" class="space-y-6">
			<!-- Scotland CookSafe 6 Critical Temperatures -->
			<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs sm:p-6">
				<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
					<div class="flex items-center gap-2.5">
						<div
							class="flex size-10 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
						>
							<Thermometer class="size-5" />
						</div>
						<div>
							<h2 class="text-base font-bold text-ink-primary">
								Scotland CookSafe — 6 Critical Temperatures
							</h2>
							<p class="text-xs text-ink-muted">
								Food Standards Scotland legal temperature limits for chilled, frozen, cooking &amp;
								hot-holding controls
							</p>
						</div>
					</div>
					<StatusPill tone="info" label="CCP-04 / CCP-06" />
				</div>

				<div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
					{#each CRITICAL_TEMPS as item (item.label)}
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-4">
							<div class="flex items-start justify-between gap-2">
								<p class="text-xs font-bold text-ink-muted">{item.label}</p>
								{#if item.tone === 'danger'}
									<AlertTriangle class="size-4 text-status-danger" />
								{:else if item.tone === 'warn'}
									<Flame class="size-4 text-status-warn" />
								{:else}
									<Info class="size-4 text-sage-accent" />
								{/if}
							</div>
							<p class="mt-1.5 text-xl font-bold tracking-tight text-pine-dark tabular-nums">
								{item.value}
							</p>
							<p class="mt-2 text-xs leading-relaxed text-ink-muted">{item.detail}</p>
							<div class="mt-2.5">
								<StatusPill
									tone={mapTempTone(item.tone)}
									label={item.tone === 'danger'
										? 'Danger Zone'
										: item.tone === 'warn'
											? 'Hot Hold Min'
											: item.tone === 'pass'
												? 'Kill Step'
												: 'Cold Chain'}
								/>
							</div>
						</div>
					{/each}
				</div>
			</section>

			<!-- All 14 UK Legal Allergens (Natasha's Law / UK FIC Regs) -->
			<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs sm:p-6">
				<div
					class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border-sage pb-4"
				>
					<div class="flex items-center gap-2.5">
						<div
							class="flex size-10 items-center justify-center rounded-xl border border-status-danger/45 bg-status-danger-soft text-ink-primary"
						>
							<ShieldAlert class="size-5 text-status-danger" />
						</div>
						<div>
							<h2 class="text-base font-bold text-ink-primary">
								14 UK Legal Allergens (Food Information Regulations &amp; Natasha&apos;s Law)
							</h2>
							<p class="text-xs text-ink-muted">
								Never guess! Always consult the live Allergen Matrix &amp; packaging labels before
								confirming any dish or drink is safe.
							</p>
						</div>
					</div>
					<StatusPill tone="critical" dot label="Zero-Guess Policy" />
				</div>

				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
					{#each ukFourteenAllergens as allergen (allergen.num)}
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<div class="flex items-center gap-2">
								<span
									class="flex size-6 shrink-0 items-center justify-center rounded-lg bg-pine-dark text-[11px] font-bold text-mint-light tabular-nums"
								>
									{allergen.num}
								</span>
								<h3 class="text-xs font-bold text-ink-primary">{allergen.name}</h3>
							</div>
							<p class="mt-2 text-[11px] leading-relaxed text-ink-muted">
								<strong class="text-ink-primary">Sources:</strong>
								{allergen.examples}
							</p>
							<p
								class="mt-1.5 rounded-lg bg-surface-tint px-2.5 py-1.5 text-[11px] leading-snug text-pine-dark"
							>
								<strong>Café check:</strong>
								{allergen.cafeWatch}
							</p>
						</div>
					{/each}
				</div>
			</section>

			<!-- Active Branch Site & Emergency Contacts -->
			{#if data.branch}
				<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs sm:p-6">
					<div
						class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-sage pb-3.5"
					>
						<div class="flex items-center gap-2.5">
							<div
								class="flex size-10 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark"
							>
								<Building2 class="size-5" />
							</div>
							<div>
								<h2 class="text-base font-bold text-ink-primary">
									{data.branch.name} Branch — Site &amp; Emergency Quick Reference
								</h2>
								<p class="text-xs text-ink-muted">
									{data.branch.companyName} · {data.branch.location}
								</p>
							</div>
						</div>
						<StatusPill tone="pass" label="Active Branch Contacts" />
					</div>

					<div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								Premises Address
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.premises}</p>
						</div>

						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								Appointed First Aider
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.firstAider}</p>
						</div>

						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								Fire Assembly Point
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.fireAssembly}</p>
						</div>

						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<p
								class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase"
							>
								<Wrench class="size-3.5" />
								Utility Shut-Off Locations
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.shutoffs}</p>
						</div>

						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
							<p
								class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase"
							>
								<Phone class="size-3.5" />
								Local EHO &amp; Nearest A&amp;E
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.localEho}</p>
							<p class="mt-1 text-xs text-ink-muted">Nearest A&amp;E: {data.branch.nearestAe}</p>
						</div>

						<div class="rounded-xl border border-status-danger/45 bg-status-danger-soft/60 p-3.5">
							<p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-primary uppercase">
								<span class="size-2 rounded-full bg-status-danger"></span>
								Gas Emergency &amp; 999
							</p>
							<p class="mt-1 text-sm font-bold text-ink-primary">{data.branch.gasEmergency}</p>
							<p class="mt-1 text-xs text-ink-muted">
								Police / Fire / Ambulance: Dial 999 · NHS 24 Scotland: 111
							</p>
						</div>
					</div>
				</section>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</div>
