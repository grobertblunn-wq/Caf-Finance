<script lang="ts">
	import { fly, fade } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		Award,
		CheckCircle2,
		ChevronLeft,
		ChevronRight,
		ClipboardCheck,
		Clock,
		ShieldCheck,
		Sparkles,
		Thermometer,
		X
	} from '@lucide/svelte';
	import {
		DEFAULT_INSPECTION_TUTORIAL_STEPS,
		DEFAULT_TASK_TUTORIAL_STEPS,
		type InspectionPointDef,
		type TutorialStepDef,
		type TutorialStepIcon
	} from '#lib/domain/tasks';
	import { Button } from '#lib/components/ui/button';

	interface Props {
		open: boolean;
		mode: 'task' | 'inspection';
		templateId: string;
		templateTitle: string;
		isRefresher?: boolean;
		customSteps?: TutorialStepDef[];
		inspectionPoints?: InspectionPointDef[];
		onClose: () => void;
		onSeen?: (templateId: string, mode: 'task' | 'inspection') => void;
	}

	let {
		open = $bindable(),
		mode,
		templateId,
		templateTitle,
		isRefresher = false,
		customSteps = [],
		inspectionPoints = [],
		onClose,
		onSeen
	}: Props = $props();

	let stepIndex = $state(0);

	const steps = $derived.by<TutorialStepDef[]>(() => {
		if (customSteps && customSteps.length > 0) return customSteps;
		return mode === 'inspection'
			? [...DEFAULT_INSPECTION_TUTORIAL_STEPS]
			: [...DEFAULT_TASK_TUTORIAL_STEPS];
	});

	const currentStep = $derived(steps[stepIndex] ?? steps[0]);
	const isLastStep = $derived(stepIndex >= steps.length - 1);

	$effect(() => {
		if (open) {
			stepIndex = 0;
		}
	});

	function iconComponent(icon?: TutorialStepIcon) {
		switch (icon) {
			case 'shield':
				return ShieldCheck;
			case 'sparkles':
				return Sparkles;
			case 'clock':
				return Clock;
			case 'thermometer':
				return Thermometer;
			case 'award':
				return Award;
			default:
				return ClipboardCheck;
		}
	}

	function handleDismiss(markAsSeen: boolean): void {
		if (markAsSeen && onSeen) {
			onSeen(templateId, mode);
		}
		open = false;
		onClose();
	}

	function nextStep(): void {
		if (isLastStep) {
			handleDismiss(true);
		} else {
			stepIndex += 1;
		}
	}

	function prevStep(): void {
		if (stepIndex > 0) stepIndex -= 1;
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-pine-dark/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="tutorial-title"
		transition:fade={{ duration: 180 }}
	>
		<div
			class="relative w-full max-w-md overflow-hidden rounded-t-3xl border border-pine-light/40 bg-white shadow-2xl sm:rounded-3xl"
			transition:fly={{ y: 24, duration: 240, easing: cubicOut }}
		>
			<!-- Espresso-Pine Animated Header -->
			<div class="relative overflow-hidden bg-linear-to-br from-pine-dark via-pine-mid to-pine-light px-5 pt-5 pb-6 text-white">
				<!-- Subtle decorative rings positioned away from the close button -->
				<div
					class="pointer-events-none absolute -bottom-12 -left-12 size-36 rounded-full border border-sage-bright/20 motion-safe:animate-pulse"
				></div>
				<div
					class="pointer-events-none absolute -bottom-6 -left-6 size-24 rounded-full border border-mint-soft/15"
				></div>

				<div class="relative flex items-start justify-between gap-3">
					<div>
						<p class="text-[11px] font-semibold tracking-widest text-mint-soft uppercase">
							{#if isRefresher}
								Quick Refresher · {mode === 'inspection' ? 'Inspection' : 'Task'}
							{:else}
								First-Time Guide · {mode === 'inspection' ? 'Inspection' : 'Task'}
							{/if}
						</p>
						<h2 id="tutorial-title" class="mt-1 text-lg font-bold tracking-tight text-white">
							{templateTitle}
						</h2>
					</div>
					<button
						type="button"
						onclick={() => handleDismiss(true)}
						aria-label="Close guide"
						class="flex size-8 shrink-0 items-center justify-center rounded-lg text-mint-soft transition hover:text-white"
					>
						<X class="size-4" />
					</button>
				</div>

				<!-- Step progress pills -->
				<div class="mt-4 flex items-center gap-1.5">
					{#each steps as _, idx (idx)}
						<button
							type="button"
							aria-label={`Step ${idx + 1}`}
							onclick={() => (stepIndex = idx)}
							class="h-1.5 rounded-full transition-all duration-300 {idx === stepIndex
								? 'w-8 bg-mint-soft'
								: idx < stepIndex
									? 'w-4 bg-sage-bright'
									: 'w-4 bg-white/25'}"
						></button>
					{/each}
					<span class="ml-auto text-[11px] font-medium text-mint-soft tabular-nums">
						{stepIndex + 1} / {steps.length}
					</span>
				</div>
			</div>

			<!-- Animated Step Body -->
			<div class="px-5 py-5">
				{#key stepIndex}
					{@const IconComp = iconComponent(currentStep?.icon)}
					<div in:fly={{ x: 18, duration: 220, easing: cubicOut }} class="space-y-4">
						<div class="flex items-start gap-3.5">
							<div
								class="relative flex size-12 shrink-0 items-center justify-center rounded-2xl border border-border-strong/60 bg-surface-tint text-pine-dark shadow-xs"
							>
								<IconComp class="size-6" />
							</div>
							<div class="min-w-0 flex-1">
								<h3 class="text-base font-bold text-ink-primary">{currentStep?.title}</h3>
								<p class="mt-1 text-sm leading-relaxed text-ink-muted">
									{currentStep?.body}
								</p>
							</div>
						</div>

						{#if currentStep?.tip}
							<div class="rounded-xl border border-border-sage bg-surface-subtle px-3.5 py-2.5 text-xs text-ink-primary">
								<span class="font-semibold text-pine-dark">Pro tip: </span>
								{currentStep.tip}
							</div>
						{/if}

						{#if stepIndex === 0 && inspectionPoints.length > 0}
							<div class="rounded-xl border border-border-sage bg-surface-tint/60 p-3">
								<p class="text-[11px] font-semibold tracking-wider text-ink-primary uppercase">
									What gets inspected ({inspectionPoints.length} points)
								</p>
								<ul class="mt-2 space-y-1.5">
									{#each inspectionPoints.slice(0, 4) as pt (pt.id)}
										<li class="flex items-center gap-2 text-xs text-ink-primary">
											<CheckCircle2 class="size-3.5 shrink-0 text-sage-accent" />
											<span>{pt.label}</span>
										</li>
									{/each}
									{#if inspectionPoints.length > 4}
										<li class="text-[11px] text-ink-muted">
											+ {inspectionPoints.length - 4} more inspection points
										</li>
									{/if}
								</ul>
							</div>
						{/if}
					</div>
				{/key}
			</div>

			<!-- Touch-Friendly Footer Actions -->
			<div class="flex items-center justify-between gap-2 border-t border-border-sage bg-surface-subtle px-5 py-3.5">
				{#if stepIndex > 0}
					<Button
						type="button"
						variant="outline"
						onclick={prevStep}
						class="h-11 rounded-xl border-border-mid px-4 text-xs font-semibold"
					>
						<ChevronLeft class="mr-1 size-4" />
						Back
					</Button>
				{:else}
					<button
						type="button"
						onclick={() => handleDismiss(true)}
						class="px-2 py-2 text-xs font-medium text-ink-muted hover:text-ink-primary"
					>
						Skip guide
					</button>
				{/if}

				<Button
					type="button"
					onclick={nextStep}
					class="h-11 rounded-xl bg-sage-accent px-5 text-xs font-semibold text-white shadow-xs hover:bg-sage-hover"
				>
					{#if isLastStep}
						Got it — Let’s start
					{:else}
						Next
						<ChevronRight class="ml-1 size-4" />
					{/if}
				</Button>
			</div>
		</div>
	</div>
{/if}
