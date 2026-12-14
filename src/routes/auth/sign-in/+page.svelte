<script lang="ts">
	import { enhance } from '$app/forms';
	import { AlertCircle, Coffee, Eye, EyeOff, Lock, Mail, ShieldCheck } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let showPassword = $state(false);
	let submitting = $state(false);

	const inactiveBanner = $derived(
		data.reason === 'inactive'
			? 'Your account has been deactivated. Please contact your café manager or director.'
			: ''
	);
</script>

<svelte:head>
	<title>Sign In — Spill The Beans</title>
</svelte:head>

<div class="grid min-h-screen bg-canvas lg:grid-cols-12">
	<!-- Brand Panel -->
	<div
		class="relative hidden flex-col justify-between overflow-hidden bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-12 text-white lg:col-span-5 lg:flex"
	>
		<div class="relative z-10">
			<div class="inline-flex items-center gap-3">
				<div
					class="flex size-12 items-center justify-center rounded-2xl border border-sage-bright/40 bg-white/10 text-mint-light shadow-lg"
				>
					<Coffee class="size-6" />
				</div>
				<div>
					<p class="text-xl font-bold tracking-tight text-white">Spill The Beans</p>
					<p class="text-xs font-medium tracking-wider text-mint-soft uppercase">
						Glasgow · Battlefield &amp; Shawlands
					</p>
				</div>
			</div>

			<div class="mt-16 max-w-md space-y-4">
				<span
					class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/40 bg-sage-accent/25 px-3 py-1 text-xs font-semibold text-mint-light"
				>
					<ShieldCheck class="size-3.5" />
					Unified Operations &amp; Finance Portal
				</span>
				<h1 class="text-4xl leading-tight font-bold tracking-tight text-white">
					Daily café compliance, rotas, and financial clarity in one workspace.
				</h1>
				<p class="text-sm leading-relaxed text-mint-soft/90">
					Sign in with your team account to log CookSafe fridge temperatures, review weekly rotas,
					manage the Weekly Day Book, or inspect live double-entry accounts.
				</p>
			</div>
		</div>

		<div class="relative z-10 grid grid-cols-2 gap-3 border-t border-white/15 pt-6 text-xs">
			<div class="rounded-xl border border-white/10 bg-white/5 p-3.5">
				<p class="font-semibold text-mint-light">Battlefield Branch</p>
				<p class="mt-0.5 text-mint-soft/80">Spill The Beans Battlefield Ltd</p>
			</div>
			<div class="rounded-xl border border-white/10 bg-white/5 p-3.5">
				<p class="font-semibold text-mint-light">Shawlands Branch</p>
				<p class="mt-0.5 text-mint-soft/80">Spill The Beans Shawlands Ltd</p>
			</div>
		</div>
	</div>

	<!-- Sign-In Form Column -->
	<div class="flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
		<div class="w-full max-w-md">
			<!-- Mobile Brand Header -->
			<div class="mb-8 flex items-center justify-center gap-3 lg:hidden">
				<div
					class="flex size-11 items-center justify-center rounded-2xl bg-pine-dark text-mint-light shadow-md"
				>
					<Coffee class="size-6" />
				</div>
				<div>
					<p class="text-lg font-bold tracking-tight text-pine-dark">Spill The Beans</p>
					<p class="text-xs font-medium text-sage-muted">Operations &amp; Finance Hub</p>
				</div>
			</div>

			<div class="rounded-2xl border border-border-sage bg-white p-6 shadow-sm sm:p-8">
				<div class="mb-6">
					<p class="text-xs font-semibold tracking-wider text-sage-accent uppercase">Team Access</p>
					<h2 class="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
						Sign in to your account
					</h2>
					<p class="mt-1 text-sm text-ink-muted">
						Enter your email address and password to continue.
					</p>
				</div>

				{#if inactiveBanner}
					<div
						class="mb-5 flex items-start gap-2.5 rounded-xl border border-status-warn/30 bg-status-warn-soft p-3.5 text-sm text-status-warn"
						role="alert"
					>
						<AlertCircle class="mt-0.5 size-4 shrink-0" />
						<span>{inactiveBanner}</span>
					</div>
				{/if}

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
					<input type="hidden" name="next" value={data.next} />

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
						<Label for="password" class="text-ink-primary">Password</Label>
						<div class="relative">
							<Lock
								class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
							/>
							<Input
								id="password"
								name="password"
								type={showPassword ? 'text' : 'password'}
								autocomplete="current-password"
								required
								placeholder="Enter your password"
								class="border-border-mid bg-surface-subtle pr-10 pl-9 focus-visible:border-sage-accent"
							/>
							<button
								type="button"
								onclick={() => {
									showPassword = !showPassword;
								}}
								class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-light hover:text-ink-primary"
								aria-label={showPassword ? 'Hide password' : 'Show password'}
							>
								{#if showPassword}
									<EyeOff class="size-4" />
								{:else}
									<Eye class="size-4" />
								{/if}
							</button>
						</div>
					</div>

					<Button
						type="submit"
						disabled={submitting}
						class="mt-2 h-11 w-full bg-sage-accent text-sm font-semibold text-white hover:bg-sage-hover"
					>
						{submitting ? 'Signing in…' : 'Sign In'}
					</Button>
				</form>

				<div class="mt-6 border-t border-border-sage pt-5 text-center text-sm text-ink-muted">
					New team member?
					<a
						href="/auth/sign-up"
						class="font-semibold text-sage-accent underline-offset-4 hover:text-sage-hover hover:underline"
					>
						Create a staff account
					</a>
				</div>
			</div>
		</div>
	</div>
</div>
