import type { ChatMessage } from '../../api/tours';

/** The chat in the reader's language: the server sends its automatic lines in both, and members' words stay as written (#235). */
export function chatLines(items: ChatMessage[], t: (bn: string, en: string) => string): ChatMessage[] {
  return items.map((item) => (item.body && item.body_bn ? { ...item, body: t(item.body_bn, item.body) } : item));
}
