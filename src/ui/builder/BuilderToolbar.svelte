<script lang="ts">
  import type { BuilderToolbarActions } from '../bindings/builderFacade';
  import type { BuilderToolbarVM } from '../bindings/viewmodels/builderVM';
  import type { SymmetryKind } from '../../domain/grid/Symmetry';
  import FilePicker from '../shared/FilePicker.svelte';
  import GridSizeControl from './GridSizeControl.svelte';

  let {
    vm,
    title,
    author,
    actions,
    pick,
  }: {
    vm: BuilderToolbarVM;
    title: string;
    author: string;
    actions: BuilderToolbarActions;
    pick: () => Promise<string | null>;
  } = $props();

  let titleDraft = $state<string | null>(null);
  let authorDraft = $state<string | null>(null);

  const markerButtons: { axis: 'right' | 'bottom'; separator: 'space' | 'hyphen'; label: string }[] = [
    { axis: 'right', separator: 'space', label: 'Space right' },
    { axis: 'bottom', separator: 'space', label: 'Space bottom' },
    { axis: 'right', separator: 'hyphen', label: 'Hyphen right' },
    { axis: 'bottom', separator: 'hyphen', label: 'Hyphen bottom' },
  ];

  const symmetryButtons: { kind: SymmetryKind; label: string }[] = [
    { kind: 'rot-180', label: '180°' },
    { kind: 'rot-90', label: '90°' },
    { kind: 'mirror-horizontal', label: 'Horizontal mirror' },
    { kind: 'mirror-vertical', label: 'Vertical mirror' },
    { kind: 'mirror-diagonal', label: 'Diagonal mirror' },
    { kind: 'mirror-anti-diagonal', label: 'Anti-diagonal mirror' },
  ];

</script>

<div class="flex flex-col gap-4 p-4">
  <!-- Title / author row -->
  <div class="flex flex-wrap items-center gap-4">
    <label class="flex items-center gap-2 text-sm text-gray-700">
      Title
      <input
        type="text"
        value={titleDraft ?? title}
        oninput={(e) => {
          titleDraft = e.currentTarget.value;
        }}
        onchange={() => {
          actions.editTitle(titleDraft ?? title);
          titleDraft = null;
        }}
        class="rounded border border-gray-300 px-2 py-1 text-sm focus-ring"
      />
    </label>
    <label class="flex items-center gap-2 text-sm text-gray-700">
      Author
      <input
        type="text"
        value={authorDraft ?? author}
        oninput={(e) => {
          authorDraft = e.currentTarget.value;
        }}
        onchange={() => {
          actions.editAuthor(authorDraft ?? author);
          authorDraft = null;
        }}
        class="rounded border border-gray-300 px-2 py-1 text-sm focus-ring"
      />
    </label>
  </div>

  <!-- Mode toggle -->
  <div class="flex items-center gap-2">
    <span class="text-sm text-gray-700">Mode:</span>
    <button
      type="button"
      class="btn btn-sm {vm.mode === 'design' ? 'btn-primary' : 'btn-secondary'}"
      aria-pressed={vm.mode === 'design'}
      onclick={() => actions.requestSwitchToDesign()}
    >
      Design
    </button>
    <button
      type="button"
      class="btn btn-sm {vm.mode === 'fill' ? 'btn-primary' : 'btn-secondary'}"
      aria-pressed={vm.mode === 'fill'}
      onclick={() => actions.switchToFill()}
    >
      Fill
    </button>
  </div>

  <!-- Grid size -->
  <GridSizeControl
    value={vm.gridSizeInput}
    min={vm.minGridSize}
    max={vm.maxGridSize}
    disabled={!vm.canChangeGridSize}
    onCommit={(n) => actions.changeGridSize(n)}
  />

  <!-- Symmetry -->
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-sm text-gray-700">Symmetry:</span>
    {#each symmetryButtons as b}
      <button
        type="button"
        disabled={!vm.symmetry.canChange || vm.symmetry.locked.includes(b.kind)}
        class="btn btn-sm {vm.symmetry.active.includes(b.kind) ? 'btn-primary' : 'btn-secondary'}"
        aria-pressed={vm.symmetry.active.includes(b.kind)}
        onclick={() => actions.toggleSymmetry(b.kind)}
      >
        {b.label}
      </button>
    {/each}
    {#if !vm.symmetry.canChange}
      <span class="text-xs text-gray-500">Disabled — clear the grid first.</span>
    {/if}
  </div>

  <!-- Marker toolbar -->
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-sm text-gray-700">Markers:</span>
    {#each markerButtons as { axis, separator, label }}
      <button
        type="button"
        disabled={!vm.cellSelected}
        class="btn btn-sm {vm.markerFlags[axis] === separator ? 'btn-primary' : 'btn-secondary'}"
        aria-pressed={vm.markerFlags[axis] === separator}
        onclick={() => actions.setMarker(axis, separator)}
      >
        {label}
      </button>
    {/each}
  </div>

  <!-- Import / export / reset -->
  <div class="flex flex-wrap items-center gap-2">
    <FilePicker label="Import" pick={pick} onpick={(text) => actions.requestImportPuzzle(text)} ondropfile={(file) => actions.importDroppedFile(file)} />
    <button
      type="button"
      class="btn btn-sm btn-secondary"
      onclick={() => actions.exportIncomplete()}
    >
      Export Incomplete
    </button>
    <button
      type="button"
      disabled={!vm.canExportComplete}
      class="btn btn-sm {vm.canExportComplete
        ? 'btn-success'
        : 'bg-gray-200 text-gray-400'}"
      onclick={() => actions.exportComplete()}
    >
      Export Complete
    </button>
    {#if vm.violationSummary.length > 0}
      <div class="flex flex-col gap-1">
        {#each vm.violationSummary as item}
          <p class="text-sm text-danger">{item.label}</p>
        {/each}
      </div>
    {/if}
    <div class="sr-only" role="status">{vm.violationAnnouncement}</div>
    <button
      type="button"
      class="btn btn-sm btn-danger"
      onclick={() => actions.requestResetBuilder()}
    >
      Reset
    </button>
  </div>
</div>
