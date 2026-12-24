<script lang="ts">
  import type { DisplacedCluesPanelVM } from '../bindings/viewmodels/builderVM';
  import type { DisplacedCluesPanelActions } from '../bindings/builderFacade';

  let { vm, actions }: { vm: DisplacedCluesPanelVM; actions: DisplacedCluesPanelActions } = $props();
</script>

<aside class="rounded border border-line-soft p-3">
  <h2 class="text-sm font-semibold text-body mb-2">Displaced clues</h2>
  {#if vm.entries.length === 0}
    <p class="text-xs text-muted italic">{vm.emptyMessage}</p>
  {:else}
    <ul class="flex flex-col gap-2">
      {#each vm.entries as entry}
        <li class="flex flex-col gap-1 rounded p-2 {entry.isBeingReattached ? 'ring-2 ring-accent-reattach' : 'bg-surface'}">
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold text-muted uppercase">{entry.direction}</span>
            <span class="text-sm text-strong flex-1">{entry.clue || '(empty)'}</span>
          </div>
          <div class="flex gap-2">
            <button type="button" class="link text-primary"
                    onclick={() => actions.beginReattach(entry.id)}>Reattach</button>
            <button type="button" class="link text-danger"
                    onclick={() => actions.deleteDisplacedClue(entry.id)}>Delete</button>
            {#if entry.isBeingReattached}
              <span class="text-xs text-warning">(Reattaching…)</span>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</aside>
