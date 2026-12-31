<script lang="ts">
  import type { CellSeparator } from '../../domain/grid/CellSeparator';

  let {
    letter,
    inkClass,
    sizeVar,
    separatorRight = 'none',
    separatorBottom = 'none',
  }: {
    letter: string | null;
    inkClass: string;
    sizeVar: '--grid-size' | '--anagram-grid-size';
    separatorRight?: CellSeparator;
    separatorBottom?: CellSeparator;
  } = $props();

  // One formula, two deliberately distinct dynamic vars: kept distinct so a
  // missing declaration cannot silently inherit the other container's value.
  // Both literals appear in full because Tailwind's scanner needs complete
  // class strings.
  const fontClass = $derived(
    sizeVar === '--grid-size'
      ? 'text-[calc(var(--grid-letter-font-ratio)*1cqi/var(--grid-size))]'
      : 'text-[calc(var(--grid-letter-font-ratio)*1cqi/var(--anagram-grid-size))]',
  );
</script>

{#if letter !== null}
  <span class="absolute inset-0 flex items-center justify-center {fontClass} font-bold {inkClass}">{letter}</span>
{/if}
{#if separatorRight === 'space'}
  <div class="absolute right-0 top-0 z-grid-decor h-full w-0.5 translate-x-[calc(50%_+_1px)] bg-grid-space"></div>
{:else if separatorRight === 'hyphen'}
  <div class="absolute right-0 top-0 z-grid-decor h-full w-5 translate-x-1/2 translate-y-[-3px] flex items-center justify-center text-5xl leading-none text-grid-ink">-</div>
{/if}
{#if separatorBottom === 'space'}
  <div class="absolute bottom-0 left-0 z-grid-decor h-0.5 w-full translate-y-[calc(50%_+_1px)] bg-grid-space"></div>
{:else if separatorBottom === 'hyphen'}
  <div class="absolute bottom-0 left-0 z-grid-decor h-5 w-full translate-y-1/2 translate-x-[3px] flex items-center justify-center rotate-90 text-5xl leading-none text-grid-ink">-</div>
{/if}
