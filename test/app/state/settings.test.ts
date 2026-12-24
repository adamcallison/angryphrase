import { describe, it, expect } from 'vitest';
import { resolveTheme, DEFAULT_SETTINGS } from '../../../src/app/state/settings';

describe('settings', () => {
  it('resolveTheme: light ignores the system preference when it is dark', () => {
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('resolveTheme: light ignores the system preference when it is light', () => {
    expect(resolveTheme('light', false)).toBe('light');
  });

  it('resolveTheme: dark ignores the system preference when it is dark', () => {
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('resolveTheme: dark ignores the system preference when it is light', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it("resolveTheme: system defers to the system preference when it's dark", () => {
    expect(resolveTheme('system', true)).toBe('dark');
  });

  it("resolveTheme: system defers to the system preference when it's light", () => {
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('DEFAULT_SETTINGS.theme is system', () => {
    expect(DEFAULT_SETTINGS.theme).toBe('system');
  });
});
