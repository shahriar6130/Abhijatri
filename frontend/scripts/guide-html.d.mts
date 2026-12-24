export interface PrerenderGuide {
  id: string;
  name_bn: string;
  name_en: string;
  summary_bn: string | null;
  summary_en: string | null;
}
export function escapeHtml(text: unknown): string;
export function guidePageHtml(indexHtml: string, guide: PrerenderGuide): string;
export function fetchGuides(apiBase: string, fetchImpl?: typeof fetch): Promise<PrerenderGuide[]>;
export function safeId(id: unknown): boolean;
