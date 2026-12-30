<script lang="ts">
  import type { AnagramModalVM } from '../bindings/viewmodels/anagramVM';
  import type { PlayerAnagramActions } from '../bindings/playerFacade';
  import OverlayDialog from '../shared/OverlayDialog.svelte';

  let { vm, actions }: { vm: AnagramModalVM | null; actions: PlayerAnagramActions } = $props();

  function onInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    actions.input(target.value);
  }
</script>

<OverlayDialog
  open={vm !== null}
  labelId="anagram-dialog-title"
  widthClass="max-w-3xl"
  initialFocusId="anagram-input"
  onClose={actions.close}
>
  {#if vm !== null}
    <div class="mb-4 flex items-center justify-between">
      <h2 id="anagram-dialog-title" class="text-lg font-bold text-strong">Anagram Helper</h2>
      <button
        type="button"
        class="text-2xl text-muted hover:text-body focus-ring"
        onclick={() => actions.close()}
        aria-label="Close"
      >
        ×
      </button>
    </div>

    <p class="mb-4 text-base text-strong">{vm.clueText}</p>

    <!-- Tile row: outer div is the full-dialog cqi source; the pitch cap is
         per-tile; the -1px keeps a full-length word from exact-fitting its
         wrap context. The bordered run keeps w-fit so its frame spans only
         the cell run. -->
    <div
      class="mb-4 @container w-full"
      style="--anagram-grid-size: {vm.gridSize}"
    >
      <div class="flex w-fit flex-wrap border-t border-l border-gray-600">
        {#each vm.tiles as tile}
          <div
            class="relative aspect-square w-[min(calc((100cqi-1px)/var(--anagram-grid-size)),var(--grid-cell-pitch))] border-b border-r border-gray-600 bg-grid-paper"
          >
            <span
              class="absolute inset-0 flex items-center justify-center text-[calc(var(--grid-letter-font-ratio)*1cqi/var(--anagram-grid-size))] font-bold {tile.fixed
                ? 'text-muted'
                : 'text-grid-ink'}"
            >
              {tile.letter ?? ''}
            </span>
            {#if tile.separatorAfter === 'space'}
              <div class="absolute right-0 top-0 z-grid-decor h-full w-0.5 translate-x-[calc(50%_+_1px)] bg-grid-space"></div>
            {:else if tile.separatorAfter === 'hyphen'}
              <div class="absolute right-0 top-0 z-grid-decor h-full w-5 translate-x-1/2 translate-y-[-3px] flex items-center justify-center text-5xl leading-none text-grid-ink">-</div>
            {/if}
          </div>
        {/each}
      </div>
    </div>

    <!-- Input -->
    <label for="anagram-input" class="mb-1 block text-sm font-semibold text-body">Your attempt:</label>
    <input
      id="anagram-input"
      type="text"
      value={vm.input}
      oninput={onInput}
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      maxlength={vm.wordLength}
      class="w-full rounded border border-line px-3 py-2 text-lg uppercase tracking-widest focus-ring"
    />
    <div class="mt-1 text-xs text-muted">Entered: {vm.input.length} / {vm.wordLength}</div>

    {#if vm.errorMessage !== null}
      <div class="mt-2 text-xs text-danger">{vm.errorMessage}</div>
    {/if}

    <!-- Expected unique letter counts -->
    <div class="mt-3 text-xs text-muted">
      Expected letters:
      {#each vm.expectedUniqueLetterCounts as c}
        <span class="mx-1 font-mono">{c.letter}×{c.count}</span>
      {/each}
    </div>

    <!-- Actions -->
    <div class="mt-4 flex justify-end gap-2">
      <button
        type="button"
        class="btn btn-md btn-tool"
        disabled={!vm.scrambleEnabled}
        onclick={() => actions.scramble()}>Scramble</button>
      <button
        type="button"
        class="btn btn-md btn-secondary"
        onclick={() => actions.close()}>Close</button>
    </div>
  {/if}
</OverlayDialog>
