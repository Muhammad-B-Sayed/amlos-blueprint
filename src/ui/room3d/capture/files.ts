// Scan files the Capture panel accepts, and plain words about them. Pure.

export const SCAN_EXTENSIONS = ['spz', 'sog', 'ply', 'splat'] as const;
export type ScanExtension = (typeof SCAN_EXTENSIONS)[number];

/** Above this the panel asks before loading. */
export const HUGE_BYTES = 150 * 1024 * 1024;

/** Spark's file type names (SplatFileType values) for each extension. */
export const SPARK_FILE_TYPE: Record<ScanExtension, string> = { spz: 'spz', sog: 'pcsogszip', ply: 'ply', splat: 'splat' };

export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function isScanFile(name: string): boolean {
  return (SCAN_EXTENSIONS as readonly string[]).includes(extensionOf(name));
}

/** Why a file cannot be read, or null when it can. */
export function fileProblem(name: string, bytes: number): string | null {
  const ext = extensionOf(name);
  if (!isScanFile(name)) return `AMLOS Blueprint reads .spz, .sog, .ply and .splat scan files. ${ext ? `This is a .${ext} file.` : 'This file has no extension.'}`;
  if (bytes === 0) return 'This file is empty.';
  return null;
}

export function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / 1024 / 1024)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function countText(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} million`;
  if (n >= 1000) return `${Math.round(n / 1000)} thousand`;
  return String(n);
}

/** "26 by 20 ft" */
export function roomSizeText(room: { widthFt: number; depthFt: number }): string {
  const f = (v: number) => String(Math.round(v * 10) / 10);
  return `${f(room.widthFt)} by ${f(room.depthFt)} ft`;
}
