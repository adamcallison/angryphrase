// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalStoragePort } from '../../src/ports/localStoragePort';
import { PuzzleKey } from '../../src/domain/puzzle/PuzzleKey';

const KEY_A = PuzzleKey.try('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')!;
const KEY_B = PuzzleKey.try('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')!;

function createInMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string): string | null {
      return store.get(String(key)) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(String(key), String(value));
    },
    removeItem(key: string): void {
      store.delete(String(key));
    },
    clear(): void {
      store.clear();
    },
  } as unknown as Storage;
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: Storage }).localStorage = createInMemoryStorage();
  localStorage.clear();
});

describe('localStoragePort', () => {
  it('localStoragePort: loadBuilder returns absent when nothing saved', () => {
    const port = createLocalStoragePort();
    expect(port.loadBuilder()).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: saveBuilder then loadBuilder returns the saved blob', () => {
    const port = createLocalStoragePort();
    port.saveBuilder('snapshot-v1');
    expect(port.loadBuilder()).toEqual({ kind: 'loaded', value: 'snapshot-v1' });
  });

  it('localStoragePort: clearBuilder removes the saved blob', () => {
    const port = createLocalStoragePort();
    port.saveBuilder('snapshot-v1');
    port.clearBuilder();
    expect(port.loadBuilder()).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: loadPlayerProgress returns absent when nothing saved for that key', () => {
    const port = createLocalStoragePort();
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: savePlayerProgress then loadPlayerProgress returns the saved blob', () => {
    const port = createLocalStoragePort();
    port.savePlayerProgress(KEY_A, 'progress-v1');
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'loaded', value: 'progress-v1' });
  });

  it('localStoragePort: savePlayerProgress with different keys produces different slots', () => {
    const port = createLocalStoragePort();
    port.savePlayerProgress(KEY_A, 'progress-a');
    port.savePlayerProgress(KEY_B, 'progress-b');
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'loaded', value: 'progress-a' });
    expect(port.loadPlayerProgress(KEY_B)).toEqual({ kind: 'loaded', value: 'progress-b' });
  });

  it('localStoragePort: clearPlayerProgress removes only that key (other keys preserved)', () => {
    const port = createLocalStoragePort();
    port.savePlayerProgress(KEY_A, 'progress-a');
    port.savePlayerProgress(KEY_B, 'progress-b');
    port.clearPlayerProgress(KEY_A);
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'absent' });
    expect(port.loadPlayerProgress(KEY_B)).toEqual({ kind: 'loaded', value: 'progress-b' });
  });

  it('localStoragePort: clearBuilder does not affect player progress; clearPlayerProgress does not affect builder', () => {
    const port = createLocalStoragePort();
    port.saveBuilder('snapshot-v1');
    port.savePlayerProgress(KEY_A, 'progress-a');
    port.clearBuilder();
    expect(port.loadBuilder()).toEqual({ kind: 'absent' });
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'loaded', value: 'progress-a' });
    port.saveBuilder('snapshot-v2');
    port.clearPlayerProgress(KEY_A);
    expect(port.loadBuilder()).toEqual({ kind: 'loaded', value: 'snapshot-v2' });
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: saveBuilder returns an Error when localStorage.setItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const result = port.saveBuilder('snapshot-v1');
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('QuotaExceededError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    setItemSpy.mockRestore();
  });

  it('localStoragePort: saveBuilder coerces a thrown non-Error value into an Error', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw 'boom';
    });
    const result = port.saveBuilder('snapshot-v1');
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('boom');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    setItemSpy.mockRestore();
  });

  it('localStoragePort: loadBuilder returns failed when localStorage.getItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const getItemSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const result = port.loadBuilder();
    expect(result).toEqual({ kind: 'failed', error: new Error('SecurityError') });
    expect(warnSpy).toHaveBeenCalledOnce();
    warnSpy.mockRestore();
    getItemSpy.mockRestore();
  });

  it('localStoragePort: loadPlayerSession returns absent when nothing saved', () => {
    const port = createLocalStoragePort();
    expect(port.loadPlayerSession()).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: savePlayerSession then loadPlayerSession returns the saved blob', () => {
    const port = createLocalStoragePort();
    port.savePlayerSession('session-v1');
    expect(port.loadPlayerSession()).toEqual({ kind: 'loaded', value: 'session-v1' });
  });

  it('localStoragePort: clearPlayerSession removes the saved blob', () => {
    const port = createLocalStoragePort();
    port.savePlayerSession('session-v1');
    port.clearPlayerSession();
    expect(port.loadPlayerSession()).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: clearPlayerSession does not affect builder or player progress slots', () => {
    const port = createLocalStoragePort();
    port.saveBuilder('snapshot-v1');
    port.savePlayerProgress(KEY_A, 'progress-a');
    port.savePlayerSession('session-v1');
    port.clearPlayerSession();
    expect(port.loadBuilder()).toEqual({ kind: 'loaded', value: 'snapshot-v1' });
    expect(port.loadPlayerProgress(KEY_A)).toEqual({ kind: 'loaded', value: 'progress-a' });
    expect(port.loadPlayerSession()).toEqual({ kind: 'absent' });
  });

  it('localStoragePort: savePlayerSession returns an Error when localStorage.setItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const result = port.savePlayerSession('session-v1');
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('QuotaExceededError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    setItemSpy.mockRestore();
  });

  it('localStoragePort: loadPlayerSession returns failed when localStorage.getItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const getItemSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const result = port.loadPlayerSession();
    expect(result).toEqual({ kind: 'failed', error: new Error('SecurityError') });
    expect(warnSpy).toHaveBeenCalledOnce();
    warnSpy.mockRestore();
    getItemSpy.mockRestore();
  });

  it('localStoragePort: clearPlayerSession returns an Error when localStorage.removeItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const removeItemSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const result = port.clearPlayerSession();
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('SecurityError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    removeItemSpy.mockRestore();
  });

  it('localStoragePort: savePlayerProgress returns an Error when localStorage.setItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const result = port.savePlayerProgress(KEY_A, 'progress-v1');
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('QuotaExceededError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    setItemSpy.mockRestore();
  });

  it('localStoragePort: clearBuilder returns an Error when localStorage.removeItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const removeItemSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const result = port.clearBuilder();
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('SecurityError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    removeItemSpy.mockRestore();
  });

  it('localStoragePort: clearPlayerProgress returns an Error when localStorage.removeItem throws (graceful failure)', () => {
    const port = createLocalStoragePort();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const removeItemSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const result = port.clearPlayerProgress(KEY_A);
    expect(() => result).not.toThrow();
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toBe('SecurityError');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    removeItemSpy.mockRestore();
  });
});
