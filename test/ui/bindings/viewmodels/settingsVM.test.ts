import { describe, it, expect } from 'vitest';
import { deriveSettingsVM } from '../../../../src/ui/bindings/viewmodels/settingsVM';

describe('settingsVM', () => {
  it('deriveSettingsVM: carries the light theme selection', () => {
    expect(deriveSettingsVM({ theme: 'light' })).toEqual({ theme: 'light' });
  });

  it('deriveSettingsVM: carries the dark theme selection', () => {
    expect(deriveSettingsVM({ theme: 'dark' })).toEqual({ theme: 'dark' });
  });

  it('deriveSettingsVM: carries the system theme selection', () => {
    expect(deriveSettingsVM({ theme: 'system' })).toEqual({ theme: 'system' });
  });
});
