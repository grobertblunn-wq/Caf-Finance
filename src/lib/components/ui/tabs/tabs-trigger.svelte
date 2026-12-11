<script lang="ts">
	import { Tabs as TabsPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: TabsPrimitive.TriggerProps = $props();
</script>

<TabsPrimitive.Trigger
	bind:ref
	data-slot="tabs-trigger"
	class={cn(
		"relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-transparent px-4 py-2 text-xs font-semibold whitespace-nowrap text-ink-muted transition-all hover:bg-surface-subtle hover:text-ink-primary focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-pine-dark data-[state=active]:text-white data-[state=active]:shadow-xs group-data-[variant=line]/tabs-list:rounded-none group-data-[variant=line]/tabs-list:data-[state=active]:border-b-2 group-data-[variant=line]/tabs-list:data-[state=active]:border-sage-accent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:text-pine-dark group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
		className
	)}
	{...restProps}
/>
