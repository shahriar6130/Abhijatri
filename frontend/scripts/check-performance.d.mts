export const BUDGET: { shellBytes: number; entryJsGzip: number; entryCssGzip: number; guideVisibleMs: number };
export const SLOW_3G: { rttMs: number; bytesPerSecond: number };
export function globToRegExp(glob: string): RegExp;
export function shellFiles(dist: string): string[];
export function staticImports(code: string, from: string): string[];
export function guideVisibleMs(htmlGzipBytes: number, bootGzipBytes: number, net?: { rttMs: number; bytesPerSecond: number }): number;
export function check(dist: string): { problems: string[]; numbers: Record<string, number> };
