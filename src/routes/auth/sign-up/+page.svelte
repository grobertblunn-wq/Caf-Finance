<script lang="ts">
	import { enhance } from '$app/forms';
	import { AlertCircle, Coffee, Lock, Mail, MapPin, ShieldCheck, User } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	let submitting = $state(false);
	let selectedBranch = $state<'battlefield' | 'shawlands'>('battlefield');

	$effect(() => {
		if (form?.branchAccess === 'shawlands' || form?.branchAccess === 'battlefield') {
			selectedBranch = form.branchAccess;
		}
	});
</script>

<svelte:head>
	<title>Create Account — Spill The Beans</title>
</svelte:head>

<div class="grid min-h-screen bg-canvas lg:grid-cols-12">
	<!-- Brand Panel -->
	<div
		class="relative hidden flex-col justify-between overflow-hidden bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-12 text-white lg:col-span-5 lg:flex"
	>
		<div>
			<div class="inline-flex items-center gap-3">
				<div
					class="flex size-12 items-center justify-center rounded-2xl border border-sage-bright/40 bg-white/10 text-mint-light shadow-lg"
				>
					<Coffee class="size-6" />
				</div>
				<div>
					<p class="text-xl font-bold tracking-tight text-white">Spill The Beans</p>
					<p class="text-xs font-medium tracking-wider text-mint-soft uppercase">Team Onboarding</p>
				</div>
			</div>

			<div class="mt-16 max-w-md space-y-4">
				<span
					class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/40 bg-sage-accent/25 px-3 py-1 text-xs font-semibold text-mint-light"
				>
					<ShieldCheck class="size-3.5" />
					Role-Protected Registration
				</span>
				<h1 class="text-4xl leading-tight font-bold tracking-tight text-white">
					Join your branch team workspace.
				</h1>
				<p class="text-sm leading-relaxed text-mint-soft/90">
					Self-registered accounts automatically start with branch-scoped Staff permissions (Fridge
					&amp; Freezer checks, H&amp;S Handbook &amp; Quizzes, Induction Sign-Off, and Read-Only
					Rota).
				</p>
			</div>
		</div>

		<p class="border-t border-white/15 pt-5 text-xs text-mint-soft/80">
			Need Manager or Finance privileges? Sign up first and ask a Director to upgrade your role in
			Team &amp; Roles.
		</p>
	</div>

	<!-- Form Column -->
	<div class="flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
		<div class="w-full max-w-md">
			<div class="mb-8 flex items-center justify-center gap-3 lg:hidden">
				<div
					class="flex size-11 items-center justify-center rounded-2xl bg-pine-dark text-mint-light shadow-md"
				>
					<Coffee class="size-6" />
				</div>
				<div>
					<p class="text-lg font-bold tracking-tight text-pine-dark">Spill The Beans</p>
					<p class="text-xs font-medium text-sage-muted">Team Onboarding</p>
				</div>
			</div>

			<div class="rounded-2xl border border-border-sage bg-white p-6 shadow-sm sm:p-8">
				<div class="mb-6">
					<p class="text-xs font-semibold tracking-wider text-sage-accent uppercase">
						Staff Registration
					</p>
					<h2 class="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
						Create your team account
					</h2>
					<p class="mt-1 text-sm text-ink-muted">
						Select your home branch and set a password of at least 8 characters.
					</p>
				</div>

				{#if form?.error}
					<div
						class="mb-5 flex items-start gap-2.5 rounded-xl border border-status-danger/30 bg-status-danger-soft p-3.5 text-sm text-status-danger"
						role="alert"
					>
						<AlertCircle class="mt-0.5 size-4 shrink-0" />
						<span>{form.error}</span>
					</div>
				{/if}

				<form
					method="POST"
					use:enhance={() => {
						submitting = true;
						return async ({ update }) => {
							await update();
							submitting = false;
						};
					}}
					class="space-y-4"
				>
					<div class="space-y-1.5">
						<Label for="name" class="text-ink-primary">Full name</Label>
						<div class="relative">
							<User
								class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
							/>
							<Input
								id="name"
								name="name"
								type="text"
								autocomplete="name"
								required
								value={form?.name ?? ''}
								placeholder="e.g. Jamie Campbell"
								class="border-border-mid bg-surface-subtle pl-9 focus-visible:border-sage-accent"
							/>
						</div>
					</div>

					<div class="space-y-1.5">
						<Label for="email" class="text-ink-primary">Email address</Label>
						<div class="relative">
							<Mail
								class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
							/>
							<Input
								id="email"
								name="email"
								type="email"
								autocomplete="email"
								required
								value={form?.email ?? ''}
								placeholder="you@spillthebeans.co.uk"
								class="border-border-mid bg-surface-subtle pl-9 focus-visible:border-sage-accent"
							/>
						</div>
					</div>

					<div class="space-y-1.5">
						<Label class="text-ink-primary">Preferred branch</Label>
						<input type="hidden" name="branchAccess" value={selectedBranch} />
						<div class="grid grid-cols-2 gap-2.5">
							{#each ['battlefield', 'shawlands'] as const as branchId (branchId)}
								{@const active = selectedBranch === branchId}
								<button
									type="button"
									onclick={() => {
										selectedBranch = branchId;
									}}
									class={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all ${
										active
											? 'border-sage-accent bg-surface-tint text-pine-dark ring-1 ring-sage-accent'
											: 'border-border-sage bg-surface-subtle text-ink-muted hover:border-border-strong'
									}`}
								>
									<MapPin class="size-4 text-sage-accent" />
									<span>{branchId === 'battlefield' ? 'Battlefield' : 'Shawlands'}</span>
								</button>
							{/each}
						</div>
					</div>

					<div class="grid gap-4 sm:grid-cols-2">
						<div class="space-y-1.5">
							<Label for="password" class="text-ink-primary">Password</Label>
							<div class="relative">
								<Lock
									class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
								/>
								<Input
									id="password"
									name="password"
									type="password"
									autocomplete="new-password"
									minlength={8}
									required
									placeholder="Min 8 chars"
									class="border-border-mid bg-surface-subtle pl-9 focus-visible:border-sage-accent"
								/>
							</div>
						</div>

						<div class="space-y-1.5">
							<Label for="confirmPassword" class="text-ink-primary">Confirm password</Label>
							<div class="relative">
								<Lock
									class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
								/>
								<Input
									id="confirmPassword"
									name="confirmPassword"
									type="password"
									autocomplete="new-password"
									minlength={8}
									required
									placeholder="Repeat password"
									class="border-border-mid bg-surface-subtle pl-9 focus-visible:border-sage-accent"
								/>
							</div>
						</div>
					</div>

					<Button
						type="submit"
						disabled={submitting}
						class="mt-2 h-11 w-full bg-sage-accent text-sm font-semibold text-white hover:bg-sage-hover"
					>
						{submitting ? 'Creating account…' : 'Create Staff Account'}
					</Button>
				</form>

				<div class="mt-6 border-t border-border-sage pt-5 text-center text-sm text-ink-muted">
					Already have an account?
					<a
						href="/auth/sign-in"
						class="font-semibold text-sage-accent underline-offset-4 hover:text-sage-hover hover:underline"
					>
						Sign in here
					</a>
				</div>
			</div>
		</div>
	</div>
</div>
