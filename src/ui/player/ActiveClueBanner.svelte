<script lang="ts">
  import type { ActiveClueBannerVM } from '../bindings/viewmodels/playerVM';

  let { vm }: { vm: ActiveClueBannerVM } = $props();

  const label: string | null = $derived(
    vm.wordNumber !== null && vm.direction !== null
      ? `${vm.wordNumber} ${vm.direction === 'across' ? 'Across' : 'Down'}`
      : null
  );
  const clueText: string | null = $derived(
    vm.displayClue !== null
      ? vm.displayClue +
        (vm.lengthPatternLabel !== null ? ` ${vm.lengthPatternLabel}` : '')
      : null
  );
</script>

<div class="flex min-h-6 items-baseline gap-3 text-base text-gray-800">
  {#if label !== null && clueText !== null}
    <span class="font-bold shrink-0">{label}</span>
    <span class="min-w-0 flex-1">{clueText}</span>
  {/if}
</div>
