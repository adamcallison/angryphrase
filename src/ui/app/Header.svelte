<script lang="ts">
  import type { HeaderActions } from '../bindings/appStore.svelte';
  import appIconUrl from '../../assets/app-icon.png';

  let { actions }: { actions: HeaderActions } = $props();
</script>

<header class="border-b border-line-soft bg-surface">
  <div class="mx-auto flex max-w-7xl items-center px-4 py-3">
    <button type="button" aria-label="Back to landing page" onclick={() => actions.home()}>
      <img src={appIconUrl} alt="" class="h-11 w-auto" />
    </button>
    <div class="ml-3">
      <h1 class="text-lg font-bold text-strong">angryphrase</h1>
      <p class="text-xs text-muted">Build and solve crossword puzzles</p>
    </div>
    <button
      type="button"
      class="btn btn-secondary btn-sm ml-auto"
      onclick={() => actions.openSettings()}>
      Settings
    </button>
  </div>
</header>
