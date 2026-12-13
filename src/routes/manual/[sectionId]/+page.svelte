<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import {
		AlertCircle,
		AlertTriangle,
		ArrowLeft,
		ArrowRight,
		Award,
		BookOpen,
		CheckCircle2,
		Clock,
		Lightbulb,
		Printer,
		RefreshCw,
		Scale,
		ShieldAlert,
		XCircle
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type ClientQuizQuestion = PageProps['data']['quizQuestions'][number];

	// Local quiz interaction state
	let selectedAnswers = $state<Record<string, number>>({});
	let submittedQuestionSnapshot = $state<ClientQuizQuestion[]>([]);
	let showingReview = $state(false);
	let submitting = $state(false);
	let retaking = $state(false);

	// Reset selections cleanly whenever navigating to a different section
	let activeSectionId = $state('');
	$effect(() => {
		if (data.section.id !== activeSectionId) {
			activeSectionId = data.section.id;
			selectedAnswers = {};
			submittedQuestionSnapshot = [];
			showingReview = false;
		}
	});

	// Reveal graded review once server action responds with graded result
	const gradedResult = $derived(
		showingReview && form && 'graded' in form && form.graded ? form.graded : null
	);

	const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

	const answeredCount = $derived(
		data.quizQuestions.filter((q) => selectedAnswers[q.id] !== undefined).length
	);
	const allAnswered = $derived(
		data.quizQuestions.length > 0 && answeredCount === data.quizQuestions.length
	);

	const answersPayloadJson = $derived(
		JSON.stringify(
			data.quizQuestions
				.filter((q) => selectedAnswers[q.id] !== undefined)
				.map((q) => ({
					questionId: q.id,
					selectedIndex: selectedAnswers[q.id]
				}))
		)
	);

	const snapshotById = $derived.by(() => {
		const map: Record<string, ClientQuizQuestion> = {};
		for (const q of submittedQuestionSnapshot) {
			map[q.id] = q;
		}
		return map;
	});

	function selectOption(questionId: string, optionIdx: number) {
		selectedAnswers = {
			...selectedAnswers,
			[questionId]: optionIdx
		};
	}

	async function handleRetakeQuiz() {
		retaking = true;
		try {
			selectedAnswers = {};
			submittedQuestionSnapshot = [];
			showingReview = false;
			await invalidateAll();
		} finally {
			retaking = false;
		}
	}

	function calloutVariant(type: string): 'tip' | 'legal' | 'hazard' {
		const norm = type.trim().toLowerCase();
		if (norm === 'legal' || norm === 'law' || norm === 'regulation' || norm === 'info') {
			return 'legal';
		}
		if (norm === 'hazard' || norm === 'warning' || norm === 'danger' || norm === 'critical') {
			return 'hazard';
		}
		return 'tip';
	}
</script>

<svelte:head>
	<title>{data.section.code}: {data.section.title} — Spill The Beans H&amp;S Manual</title>
</svelte:head>

<div class="print-portrait space-y-6">
	<!-- Top Back & Print Toolbar -->
	<div class="no-print flex flex-wrap items-center justify-between gap-3">
		<a
			href="/manual"
			class="inline-flex items-center gap-2 rounded-xl border border-border-sage bg-white px-3.5 py-2 text-xs font-semibold text-ink-primary shadow-xs transition-colors hover:bg-surface-tint"
		>
			<ArrowLeft class="size-4 text-sage-accent" />
			<span>Back to 10-Section Handbook</span>
		</a>

		<div class="flex items-center gap-2">
			<a
				href="#knowledge-check"
				class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sage-hover"
			>
				<Award class="size-3.5" />
				<span>Jump to Quiz</span>
			</a>
			<button
				type="button"
				onclick={() => window.print()}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-sage bg-white px-3.5 py-2 text-xs font-semibold text-ink-primary shadow-xs transition-colors hover:bg-surface-tint"
			>
				<Printer class="size-3.5 text-sage-accent" />
				<span>Print Section</span>
			</button>
		</div>
	</div>

	<!-- Section Hero Header -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-7 print:rounded-xl print:bg-pine-dark print:p-5"
	>
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="rounded-full border border-sage-bright/50 bg-sage-accent/35 px-3 py-1 text-xs font-bold text-mint-light"
					>
						{data.section.code} · Section {data.sectionIndex} of {data.totalSections}
					</span>
					<span
						class="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-mint-soft"
					>
						{data.section.category}
					</span>
					{#if data.hasPassed}
						<span
							class="inline-flex items-center gap-1 rounded-full border border-status-pass/50 bg-status-pass/25 px-3 py-1 text-xs font-semibold text-mint-light"
						>
							<CheckCircle2 class="size-3.5" />
							Passed (Best {data.bestAttemptPct}%)
						</span>
					{/if}
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					{data.section.title}
				</h1>
				<p class="max-w-3xl text-sm text-mint-soft">{data.section.subtitle}</p>
			</div>

			<div
				class="rounded-2xl border border-white/15 bg-pine-dark/70 px-4 py-3 text-xs text-mint-soft"
			>
				<p><strong class="text-white">Standard:</strong> {data.section.standard}</p>
				<p class="mt-1">
					<strong class="text-white">Version:</strong>
					{data.section.version} · Effective {data.section.effectiveDate}
				</p>
				<p class="mt-1">
					<strong class="text-white">Next Review:</strong>
					{data.section.nextReviewDate} · Pass Mark
					{data.section.passMark}%
				</p>
			</div>
		</div>

		<!-- Chapter Quick Jump Strip -->
		{#if data.chapters.length > 0}
			<div class="no-print mt-5 flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-4">
				<span class="mr-1 text-[11px] font-semibold text-mint-soft uppercase">Chapters:</span>
				{#each data.chapters as ch, idx (ch.id)}
					<a
						href={`#chapter-${ch.id}`}
						class="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-mint-light transition-colors hover:bg-white/20"
					>
						{idx + 1}. {ch.title}
					</a>
				{/each}
			</div>
		{/if}
	</section>

	<!-- ====================================================================== -->
	<!-- CHAPTER READER                                                         -->
	<!-- ====================================================================== -->
	<div class="space-y-5">
		{#each data.chapters as chapter, idx (chapter.id)}
			<article
				id={`chapter-${chapter.id}`}
				class="print-avoid-break rounded-2xl border border-border-sage bg-white p-5 shadow-xs sm:p-6"
			>
				<div class="flex items-start gap-3 border-b border-border-sage pb-3.5">
					<span
						class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-pine-dark text-xs font-bold text-mint-light tabular-nums"
					>
						{idx + 1}
					</span>
					<div>
						<h2 class="text-lg font-bold text-ink-primary">{chapter.title}</h2>
						<p class="mt-1 text-sm leading-relaxed text-ink-muted">{chapter.summary}</p>
					</div>
				</div>

				<!-- Specifications Grid -->
				{#if chapter.specs && chapter.specs.length > 0}
					<div class="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
						{#each chapter.specs as spec (`${chapter.id}-${spec.label}`)}
							<div class="rounded-xl border border-border-sage bg-surface-subtle p-3">
								<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
									{spec.label}
								</p>
								<p class="mt-1 text-sm font-bold text-pine-dark">{spec.value}</p>
							</div>
						{/each}
					</div>
				{/if}

				<!-- Numbered Procedural Steps -->
				{#if chapter.steps && chapter.steps.length > 0}
					<div class="mt-5">
						<h3 class="mb-2.5 text-xs font-bold tracking-wider text-sage-muted uppercase">
							Operational Procedure
						</h3>
						<ol class="space-y-2">
							{#each chapter.steps as step, stepIdx (`${chapter.id}-step-${stepIdx}`)}
								<li
									class="flex items-start gap-3 rounded-xl bg-surface-subtle/70 px-3.5 py-2.5 text-sm"
								>
									<span
										class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-sage-accent text-[11px] font-bold text-white tabular-nums"
									>
										{stepIdx + 1}
									</span>
									<span class="leading-relaxed text-ink-primary">{step}</span>
								</li>
							{/each}
						</ol>
					</div>
				{/if}

				<!-- Styled Callout Box (Tip / Legal / Hazard) -->
				{#if chapter.callout}
					{@const variant = calloutVariant(chapter.callout.type)}
					<div
						class={[
							'mt-5 flex items-start gap-3 rounded-2xl border p-4',
							variant === 'hazard'
								? 'border-status-danger/35 bg-status-danger-soft/65'
								: variant === 'legal'
									? 'border-status-info/35 bg-status-info-soft/70'
									: 'border-sage-accent/30 bg-surface-tint'
						]}
					>
						<div class="mt-0.5 shrink-0">
							{#if variant === 'hazard'}
								<ShieldAlert class="size-5 text-status-danger" />
							{:else if variant === 'legal'}
								<Scale class="size-5 text-status-info" />
							{:else}
								<Lightbulb class="size-5 text-sage-accent" />
							{/if}
						</div>
						<div class="text-xs leading-relaxed">
							<p
								class={[
									'font-bold tracking-wide uppercase',
									variant === 'hazard'
										? 'text-status-danger'
										: variant === 'legal'
											? 'text-status-info'
											: 'text-sage-accent'
								]}
							>
								{chapter.callout.title}
							</p>
							<p class="mt-1 text-sm text-ink-primary">{chapter.callout.text}</p>
						</div>
					</div>
				{/if}
			</article>
		{/each}
	</div>

	<!-- ====================================================================== -->
	<!-- INTERACTIVE RANDOMIZED KNOWLEDGE CHECK QUIZ (Fixes Bug #11)            -->
	<!-- ====================================================================== -->
	<section
		id="knowledge-check"
		class="no-print rounded-3xl border border-border-strong bg-white p-5 shadow-sm sm:p-7"
	>
		<div class="flex flex-wrap items-start justify-between gap-4 border-b border-border-sage pb-4">
			<div class="flex items-start gap-3">
				<div
					class="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-pine-dark text-mint-light"
				>
					<Award class="size-5" />
				</div>
				<div>
					<h2 class="text-lg font-bold text-ink-primary">
						Knowledge Check Quiz — {data.section.code}
					</h2>
					<p class="mt-0.5 text-xs text-ink-muted">
						6 randomized questions drawn server-side from the full 18-question bank · Pass mark:
						<strong class="text-ink-primary">{data.section.passMark}%</strong>
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#if data.hasPassed}
					<StatusPill tone="pass" dot label={`Passed · Best ${data.bestAttemptPct}%`} />
				{:else if data.bestAttemptPct !== null}
					<StatusPill tone="caution" dot label={`Best Score ${data.bestAttemptPct}%`} />
				{:else}
					<StatusPill tone="info" label="Not Yet Attempted" />
				{/if}
			</div>
		</div>

		{#if form?.error && form.action === 'submitQuiz'}
			<div
				role="alert"
				class="mt-4 flex items-start gap-2.5 rounded-xl border border-status-danger/50 bg-status-danger-soft px-4 py-3 text-xs font-medium text-ink-primary"
			>
				<AlertCircle class="mt-0.5 size-4 shrink-0 text-status-danger" />
				<span>{form.error}</span>
			</div>
		{/if}

		{#if gradedResult}
			<!-- Graded Result Banner + Per-Question Explanations -->
			<div class="mt-5 space-y-5">
				<div
					class={[
						'flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between',
						gradedResult.attempt.passed
							? 'border-status-pass/40 bg-status-pass-soft'
							: 'border-status-danger/40 bg-status-danger-soft'
					]}
				>
					<div class="flex items-start gap-3">
						{#if gradedResult.attempt.passed}
							<CheckCircle2 class="mt-0.5 size-7 shrink-0 text-status-pass" />
						{:else}
							<AlertTriangle class="mt-0.5 size-7 shrink-0 text-status-danger" />
						{/if}
						<div>
							<p
								class={[
									'text-lg font-bold',
									gradedResult.attempt.passed ? 'text-status-pass' : 'text-status-danger'
								]}
							>
								{gradedResult.attempt.passed
									? `Passed! ${gradedResult.attempt.score} / ${gradedResult.attempt.total} (${gradedResult.attempt.pct}%)`
									: `Score ${gradedResult.attempt.score} / ${gradedResult.attempt.total} (${gradedResult.attempt.pct}%) — Pass Mark ${data.section.passMark}%`}
							</p>
							<p class="mt-1 text-xs text-ink-primary">
								{gradedResult.attempt.passed
									? 'Your passing score has been permanently saved to your staff training record.'
									: 'Review the explanations below and retake a freshly randomized 6-question quiz.'}
							</p>
						</div>
					</div>

					<Button
						type="button"
						disabled={retaking}
						onclick={handleRetakeQuiz}
						class="shrink-0 rounded-xl bg-pine-dark text-white hover:bg-pine-mid"
					>
						<RefreshCw class="size-4" />
						{retaking ? 'Drawing Questions...' : 'Retake New Random Quiz'}
					</Button>
				</div>

				<!-- Per-Question Review Breakdown -->
				<div class="space-y-3">
					<h3 class="text-xs font-bold tracking-wider text-sage-muted uppercase">
						Question-by-Question Review
					</h3>
					{#each gradedResult.review as rev, rIdx (rev.questionId)}
						{@const snap = snapshotById[rev.questionId]}
						<div
							class={[
								'rounded-2xl border p-4',
								rev.isCorrect
									? 'border-status-pass/30 bg-status-pass-soft/35'
									: 'border-status-danger/35 bg-status-danger-soft/35'
							]}
						>
							<div class="flex items-start justify-between gap-3">
								<p class="text-sm font-bold text-ink-primary">
									Q{rIdx + 1}. {rev.questionText}
								</p>
								{#if rev.isCorrect}
									<StatusPill tone="pass" label="Correct" />
								{:else}
									<StatusPill tone="critical" label="Incorrect" />
								{/if}
							</div>

							<div class="mt-2.5 space-y-1.5 text-xs">
								<p class="flex items-center gap-1.5">
									{#if rev.isCorrect}
										<CheckCircle2 class="size-3.5 shrink-0 text-status-pass" />
									{:else}
										<XCircle class="size-3.5 shrink-0 text-status-danger" />
									{/if}
									<span class="font-semibold text-ink-muted">Your answer:</span>
									<span class="font-semibold text-ink-primary">
										{snap?.options[rev.selectedIndex] ??
											`Option ${optionLetters[rev.selectedIndex] ?? rev.selectedIndex + 1}`}
									</span>
								</p>

								{#if !rev.isCorrect}
									<p class="flex items-center gap-1.5">
										<CheckCircle2 class="size-3.5 shrink-0 text-status-pass" />
										<span class="font-semibold text-status-pass">Correct answer:</span>
										<span class="font-semibold text-ink-primary">
											{snap?.options[rev.correctIndex] ??
												`Option ${optionLetters[rev.correctIndex] ?? rev.correctIndex + 1}`}
										</span>
									</p>
								{/if}

								<p
									class="mt-2 rounded-xl bg-white/85 px-3 py-2 text-xs leading-relaxed text-ink-primary"
								>
									<strong class="text-sage-accent">CookSafe Explanation:</strong>
									{rev.explanation}
								</p>
							</div>
						</div>
					{/each}
				</div>
			</div>
		{:else if data.canTakeQuiz}
			<!-- Active 6-Question Randomized Quiz Form -->
			<form
				method="POST"
				action="?/submitQuiz"
				use:enhance={() => {
					submitting = true;
					submittedQuestionSnapshot = [...data.quizQuestions];
					return async ({ result, update }) => {
						submitting = false;
						if (result.type === 'success') {
							showingReview = true;
						}
						await update({ reset: false });
					};
				}}
				class="mt-5 space-y-5"
			>
				<input type="hidden" name="answersJson" value={answersPayloadJson} />

				<div class="space-y-4">
					{#each data.quizQuestions as q, qIdx (q.id)}
						<fieldset class="rounded-2xl border border-border-sage bg-surface-subtle/60 p-4 sm:p-5">
							<legend class="text-sm font-bold text-ink-primary">
								<span class="mr-1.5 text-sage-accent">Q{qIdx + 1}.</span>
								{q.questionText}
							</legend>

							<div class="mt-3 grid gap-2">
								{#each q.options as opt, optIdx (`${q.id}-${optIdx}`)}
									{@const chosen = selectedAnswers[q.id] === optIdx}
									<button
										type="button"
										onclick={() => selectOption(q.id, optIdx)}
										class={[
											'flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all',
											chosen
												? 'border-sage-accent bg-surface-tint font-semibold text-pine-dark shadow-xs ring-1 ring-sage-accent'
												: 'border-border-sage bg-white text-ink-primary hover:border-border-strong hover:bg-surface-subtle'
										]}
									>
										<span
											class={[
												'flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-bold',
												chosen ? 'bg-sage-accent text-white' : 'bg-surface-tint text-ink-primary'
											]}
										>
											{optionLetters[optIdx] ?? optIdx + 1}
										</span>
										<span class="leading-relaxed">{opt}</span>
									</button>
								{/each}
							</div>
						</fieldset>
					{/each}
				</div>

				<div
					class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-surface-tint px-4 py-3.5"
				>
					<div class="text-xs text-ink-primary">
						<strong class="font-bold text-pine-dark tabular-nums">
							{answeredCount} / {data.quizQuestions.length}
						</strong>
						questions answered
					</div>

					<div class="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={retaking || submitting}
							onclick={handleRetakeQuiz}
							class="rounded-xl border-border-sage bg-white text-xs"
						>
							<RefreshCw class="size-3.5" />
							Shuffle New Set
						</Button>

						<Button
							type="submit"
							disabled={!allAnswered || submitting}
							class="rounded-xl bg-sage-accent text-white hover:bg-sage-hover"
						>
							<Award class="size-4" />
							{submitting ? 'Grading Quiz...' : 'Submit Quiz for Grading'}
						</Button>
					</div>
				</div>
			</form>
		{/if}

		<!-- Recent Attempt History -->
		{#if data.attempts.length > 0}
			<div class="mt-6 border-t border-border-sage pt-5">
				<h3
					class="mb-2.5 flex items-center gap-1.5 text-xs font-bold tracking-wider text-sage-muted uppercase"
				>
					<Clock class="size-3.5" />
					Your Recent Attempts ({data.attempts.length})
				</h3>
				<div class="flex flex-wrap gap-2">
					{#each data.attempts as att (att.id)}
						<div
							class="inline-flex items-center gap-2 rounded-xl border border-border-sage bg-surface-subtle px-3 py-1.5 text-xs"
						>
							<StatusPill
								tone={att.passed ? 'pass' : 'caution'}
								label={`${att.score}/${att.total} (${att.pct}%)`}
							/>
							<span class="text-ink-muted">
								{formatUKDate(att.completedAt, { includeTime: true })}
							</span>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</section>

	<!-- Prev / Next Section Navigation Footer -->
	<nav
		aria-label="Manual section navigation"
		class="no-print flex flex-wrap items-center justify-between gap-3 pt-2"
	>
		{#if data.prevSection}
			<a
				href={`/manual/${encodeURIComponent(data.prevSection.id)}`}
				class="inline-flex items-center gap-2 rounded-2xl border border-border-sage bg-white px-4 py-3 text-xs font-semibold text-ink-primary shadow-xs transition-colors hover:border-border-strong hover:bg-surface-tint"
			>
				<ArrowLeft class="size-4 text-sage-accent" />
				<div class="text-left">
					<span class="block text-[10px] font-medium text-ink-muted uppercase">Previous</span>
					<span>{data.prevSection.code}: {data.prevSection.title}</span>
				</div>
			</a>
		{:else}
			<div></div>
		{/if}

		{#if data.nextSection}
			<a
				href={`/manual/${encodeURIComponent(data.nextSection.id)}`}
				class="inline-flex items-center gap-2 rounded-2xl border border-border-sage bg-white px-4 py-3 text-xs font-semibold text-ink-primary shadow-xs transition-colors hover:border-border-strong hover:bg-surface-tint"
			>
				<div class="text-right">
					<span class="block text-[10px] font-medium text-ink-muted uppercase">Next Section</span>
					<span>{data.nextSection.code}: {data.nextSection.title}</span>
				</div>
				<ArrowRight class="size-4 text-sage-accent" />
			</a>
		{:else}
			<a
				href="/signoff"
				class="inline-flex items-center gap-2 rounded-2xl bg-sage-accent px-4 py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sage-hover"
			>
				<BookOpen class="size-4" />
				<span>Proceed to Staff Induction Sign-Off →</span>
			</a>
		{/if}
	</nav>
</div>
