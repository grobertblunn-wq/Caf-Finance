<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import AppShell from '#lib/components/AppShell.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	onMount(() => {
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('/sw.js').catch(() => undefined);
		}
	});

	const isAuthRoute = $derived(
		page.url.pathname.startsWith('/auth/') || page.url.pathname === '/login'
	);
	const isPrintRoute = $derived(
		page.url.pathname.endsWith('/print') || page.url.pathname.includes('/print/')
	);
	const showShell = $derived(Boolean(data.user) && !isAuthRoute && !isPrintRoute);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{data.org.orgName} — {data.org.tagline}</title>
</svelte:head>

{#if showShell && data.user}
	<AppShell
		user={data.user}
		activeBranch={data.activeBranch}
		org={data.org}
		branches={data.branches}
		fridgeAlertCount={data.fridgeAlertCount}
		openIssues={data.openIssues}
		andonNavCounts={data.andon.navCounts}
		navPermissions={data.navPermissions}
	>
		{@render children()}
	</AppShell>
{:else}
	{@render children()}
{/if}
