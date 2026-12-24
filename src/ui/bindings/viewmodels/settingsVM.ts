import type { SettingsState, ThemePreference } from '../../../app/state/settings';

export type SettingsVM = { theme: ThemePreference };

export function deriveSettingsVM(settings: SettingsState): SettingsVM {
  return { theme: settings.theme };
}
