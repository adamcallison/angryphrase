import type { PuzzleKey } from '../puzzle/PuzzleKey';

export type LoadResult<T> =
  | { kind: 'loaded'; value: T }    // bytes successfully read
  | { kind: 'absent' }              // nothing stored under this key — silent
  | { kind: 'failed'; error: Error }; // the underlying primitive threw

export interface StoragePort {
  loadBuilder(): LoadResult<string>;
  saveBuilder(blob: string): Error | null;            // null = success; Error = write failed (silent; appStore warns/toasts)
  clearBuilder(): Error | null;                       // null = success; Error = write failed (silent; appStore warns/toasts)
  loadPlayerProgress(key: PuzzleKey): LoadResult<string>;
  savePlayerProgress(key: PuzzleKey, blob: string): Error | null;  // null = success; Error = write failed (silent; appStore warns/toasts)
  clearPlayerProgress(key: PuzzleKey): Error | null;  // null = success; Error = write failed (silent; appStore warns/toasts)
  loadPlayerSession(): LoadResult<string>;
  savePlayerSession(blob: string): Error | null;  // null = success; Error = write failed (silent; appStore warns/toasts)
  clearPlayerSession(): Error | null;             // null = success; Error = write failed (silent; appStore warns/toasts)
  loadAppSettings(): LoadResult<string>;
  saveAppSettings(blob: string): Error | null;    // null = success; Error = write failed (silent; appStore warns)
  // No clear method: nothing ever clears settings (§8).
}

export interface DownloadPort {
  download(filename: string, content: string): Error | null; // null = success; Error = failure
}

export type PickResult =
  | { kind: 'picked'; text: string }
  | { kind: 'cancelled' }
  | { kind: 'failed'; error: Error };

export type DroppedFileResult =
  | { kind: 'read'; text: string }
  | { kind: 'failed'; error: Error };

export interface FilePickPort {
  pickFile(): Promise<PickResult>;
  readDroppedFile(file: File): Promise<DroppedFileResult>; // drag-and-drop read; a 2-way union — a drop has no cancel path
}

export type UrlLoadResult =
  | { kind: 'loaded'; text: string }
  | { kind: 'failed'; error: Error };

export interface UrlLoadPort {
  load(url: string): Promise<UrlLoadResult>; // user-supplied puzzle URL; 2-way union — no cancel path
}
