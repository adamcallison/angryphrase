<script lang="ts">
  import type { SettingsVM } from '../bindings/viewmodels/settingsVM';
  import type { SettingsActions } from '../bindings/appStore.svelte';
  import OverlayDialog from '../shared/OverlayDialog.svelte';

  let { vm, actions }: { vm: SettingsVM; actions: SettingsActions } = $props();
</script>

<OverlayDialog
  open={true}
  labelId="settings-dialog-title"
  widthClass="max-w-md"
  initialFocusId="settings-theme-light"
  onClose={() => actions.close()}
>
  <h2 id="settings-dialog-title" class="mb-3 text-lg font-bold text-strong">Settings</h2>
  <fieldset>
    <legend class="mb-2 text-sm font-semibold text-body">Appearance</legend>
    <div class="flex flex-col gap-2">
      <label for="settings-theme-light" class="flex items-center gap-2 text-body">
        <input
          id="settings-theme-light"
          type="radio"
          name="theme"
          checked={vm.theme === 'light'}
          onchange={() => actions.setTheme('light')}
        />
        Light
      </label>
      <label for="settings-theme-dark" class="flex items-center gap-2 text-body">
        <input
          id="settings-theme-dark"
          type="radio"
          name="theme"
          checked={vm.theme === 'dark'}
          onchange={() => actions.setTheme('dark')}
        />
        Dark
      </label>
      <label for="settings-theme-system" class="flex items-center gap-2 text-body">
        <input
          id="settings-theme-system"
          type="radio"
          name="theme"
          checked={vm.theme === 'system'}
          onchange={() => actions.setTheme('system')}
        />
        System
      </label>
    </div>
  </fieldset>
</OverlayDialog>
