/**
 * Participant names must tell people apart (#184): two "Rafi"s make balances, the payer picker, settlements and
 * the CSV ambiguous. Names are compared as the issue proposes for the server: NFC, trimmed, inner spaces
 * collapsed, case-folded. The server check (409 DUPLICATE_NAME) is the backend half of #184.
 */
export const nameKey = (label: string): string => label.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** Indexes of typed names that repeat an earlier typed name or a name already in the ledger; empty boxes are skipped. */
export function repeatedNames(typed: string[], existing: string[] = []): number[] {
  const seen = new Set(existing.map(nameKey).filter(Boolean));
  const repeated: number[] = [];
  typed.forEach((label, index) => {
    const key = nameKey(label);
    if (!key) return;
    if (seen.has(key)) repeated.push(index);
    else seen.add(key);
  });
  return repeated;
}
