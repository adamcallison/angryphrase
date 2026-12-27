<script lang="ts">
  import type { GridVM, CellHilite, BoundaryColor } from '../bindings/viewmodels/gridVM';

  let {
    vm,
    onCellClick,
    allCellsClickable = false,
  }: {
    vm: GridVM;
    onCellClick: (row: number, col: number) => void;
    allCellsClickable?: boolean;
  } = $props();

  function cellColor(hilite: CellHilite): string {
    switch (hilite) {
      case 'selected': return 'bg-hilite-selected';
      case 'in-word': return 'bg-hilite-word';
      case 'none':
      default: return 'bg-grid-paper';
    }
  }

  function rightBorderClass(color: BoundaryColor): string {
    switch (color) {
      case 'black': return 'border-r-black';
      case 'gray':
      default: return 'border-r-gray-600';
    }
  }

  function bottomBorderClass(color: BoundaryColor): string {
    switch (color) {
      case 'black': return 'border-b-black';
      case 'gray':
      default: return 'border-b-gray-600';
    }
  }

  function frameClass(color: BoundaryColor): string {
    switch (color) {
      case 'black': return 'border-black';
      case 'gray':
      default: return 'border-gray-600';
    }
  }
</script>

<div
  role="grid"
  aria-label="Crossword grid"
  class="inline-grid @container aspect-square w-[min(100%,calc(var(--grid-size)*var(--grid-cell-pitch)))] grid-cols-[repeat(var(--grid-size),minmax(0,var(--grid-cell-pitch)))] grid-rows-[repeat(var(--grid-size),minmax(0,var(--grid-cell-pitch)))] border-t border-l {frameClass(vm.frame)}"
  style="--grid-size: {vm.size}">
  {#each vm.cells as row}
    <div role="row" class="contents">
      {#each row as cell}
        <div
          role="gridcell"
          aria-label={cell.label}
          class="relative border-b border-r {bottomBorderClass(cell.borderBottom)} {rightBorderClass(cell.borderRight)} {cell.black ? 'bg-black' : cellColor(cell.hilite)}">
          {#if cell.number !== null}
            <span class="absolute left-0 top-0 px-0.5 text-[calc(var(--grid-number-font-ratio)*1cqi/var(--grid-size))] leading-none font-medium text-grid-ink">{cell.number}</span>
          {/if}
          {#if !cell.black && cell.letter !== null}
            <span class="absolute inset-0 flex items-center justify-center text-[calc(var(--grid-letter-font-ratio)*1cqi/var(--grid-size))] font-bold text-grid-ink">{cell.letter}</span>
          {/if}
          {#if cell.separatorRight === 'space'}
            <div class="absolute right-0 top-0 z-grid-decor h-full w-0.5 translate-x-[calc(50%_+_1px)] bg-grid-space"></div>
          {:else if cell.separatorRight === 'hyphen'}
            <div class="absolute right-0 top-0 z-grid-decor h-full w-5 translate-x-1/2 translate-y-[-3px] flex items-center justify-center text-5xl leading-none text-grid-ink">-</div>
          {/if}
          {#if cell.separatorBottom === 'space'}
            <div class="absolute bottom-0 left-0 z-grid-decor h-0.5 w-full translate-y-[calc(50%_+_1px)] bg-grid-space"></div>
          {:else if cell.separatorBottom === 'hyphen'}
            <div class="absolute bottom-0 left-0 z-grid-decor h-5 w-full translate-y-1/2 translate-x-[3px] flex items-center justify-center rotate-90 text-5xl leading-none text-grid-ink">-</div>
          {/if}
          {#if !cell.black || allCellsClickable}
            <button
              type="button"
              tabindex="-1"
              aria-label={cell.label}
              class="absolute inset-0 z-grid-decor {allCellsClickable || cell.selectable ? 'cursor-pointer' : ''}"
              onclick={() => (allCellsClickable || cell.selectable) && onCellClick(cell.row, cell.col)}></button>
          {/if}
        </div>
      {/each}
    </div>
  {/each}
</div>

<div class="sr-only" role="status">{vm.cursorAnnouncement}</div>
