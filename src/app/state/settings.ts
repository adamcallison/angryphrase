export type ThemePreference = 'light' | 'dark' | 'system';

export type SettingsState = { theme: ThemePreference };

export const DEFAULT_SETTINGS: SettingsState = { theme: 'system' };

export function resolveTheme(pref: ThemePreference, systemPrefersDark: boolean): 'light' | 'dark' {
  if (pref === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return pref;
}
