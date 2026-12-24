/**
 * Screens 5, 5b and 6 (design 8.7, 8.8): add or edit an expense, or propose a correction to someone
 * else's. Amount first, Bangla or Latin digits; the split updates live with the shared engine, so the
 * preview is what the server will store. The save button is disabled while saving (15.4 rule 3) and the
 * same idempotency key is reused for retries of one save (B2).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import type { ExpenseBody, ExpenseView, ParticipantView } from '../../api/ledgers';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { useLanguage } from '../../context/LanguageContext';
import { currentDisplayDate } from '../../utils/format';
import { changeRows, factsOf, proposedFacts } from './changes';
import { InputError, split, type SplitMethod } from './engine';
import { digits, formatTaka, moneyProblem, parseMoney } from './money';
import { CATEGORIES, CATEGORY_LABELS, SPLIT_LABELS, fieldMessage, ledgerError, term } from './text';

export const field = 'w-full rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm min-h-11';

export interface ExpenseFormProps {
  people: ParticipantView[];
  me: string;
  rotation: number;
  initial?: ExpenseView | null;
  mode: 'create' | 'edit' | 'correction';
  /** The ledger's trip dates, when it has any: an expense date must be within 7 days of them (CS-B2). */
  trip?: { start: string | null; end: string | null };
  onSubmit: (body: ExpenseBody, extra: { justification?: string }) => Promise<void>;
  onCancel?: () => void;
}

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
const expenseWindow = (trip?: { start: string | null; end: string | null }): { min?: string; max?: string } =>
  trip?.start && trip.end ? { min: shift(trip.start, -7), max: shift(trip.end, 7) } : { max: shift(currentDisplayDate(), 1) };
/** Today, or the nearest allowed day when the trip is not near (a ticket bought weeks before). */
export function expenseDay(trip?: { start: string | null; end: string | null }, today = currentDisplayDate()): string {
  const { min, max } = expenseWindow(trip);
  return min && today < min ? min : max && today > max ? max : today;
}

type Row = { participant_id: string; on: boolean; value: string };

export const ExpenseForm: React.FC<ExpenseFormProps> = ({ people, me, rotation, initial, mode, trip, onSubmit, onCancel }) => {
  const { t, language } = useLanguage();
  const active = people.filter((p) => p.active || initial?.split.shares.some((s) => s.participant_id === p.id));
  const positions = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p.position])), [people]);
  const [amount, setAmount] = useState(initial ? initial.amount.amount : '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState(initial?.category && CATEGORIES.includes(initial.category) ? initial.category : 'food');
  const [day, setDay] = useState(initial?.incurred_on ?? expenseDay(trip));
  const allowed = expenseWindow(trip);
  const [note, setNote] = useState(initial?.note ?? '');
  const [payerMode, setPayerMode] = useState<'one' | 'many'>(initial && initial.payers.length > 1 ? 'many' : 'one');
  const [payer, setPayer] = useState(initial?.payers[0]?.participant_id ?? me);
  const [payerRows, setPayerRows] = useState<Record<string, string>>(
    Object.fromEntries((initial?.payers ?? []).map((p) => [p.participant_id, (p.amount_paisa / 100).toFixed(2)])),
  );
  const [method, setMethod] = useState<SplitMethod>((initial?.split.method as SplitMethod) ?? 'EQUAL');
  const [rows, setRows] = useState<Row[]>(() =>
    active.map((p) => {
      const share = initial?.split.shares.find((s) => s.participant_id === p.id);
      const value = share?.input ?? (initial?.split.method === 'EXACT' && share ? (share.share_paisa / 100).toFixed(2) : String(p.default_weight || 1));
      return { participant_id: p.id, on: initial ? Boolean(share) : p.active && p.include_in_new, value };
    }),
  );
  // The device copy can paint the form before the server's list arrives; add anyone who appears after that,
  // ticked as the first render would have ticked them, without touching rows the user already changed.
  const activeKey = active.map((p) => p.id).join(',');
  useEffect(() => {
    setRows((all) => {
      const known = new Set(all.map((r) => r.participant_id));
      const added = active.filter((p) => !known.has(p.id));
      if (!added.length) return all;
      return [...all, ...added.map((p) => ({ participant_id: p.id, on: !initial && p.active && p.include_in_new, value: String(p.default_weight || 1) }))];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);
  const [justification, setJustification] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const amountProblem = amount ? moneyProblem(amount) : null;
  const amountPaisa = amount && !amountProblem ? parseMoney(amount) : 0;
  const chosen = rows.filter((r) => r.on);
  const entries = chosen.map((r) => ({ participant_id: r.participant_id, value: method === 'EQUAL' ? null : r.value }));
  let preview: { shares: Record<string, number>; extra: string[] } | null = null;
  let splitProblem: string | null = null;
  if (amountPaisa > 0) {
    try {
      const result = split(amountPaisa, method, entries, positions, rotation);
      preview = { shares: result.shares, extra: result.extraPaisaTo };
    } catch (problem) {
      splitProblem = problem instanceof InputError ? fieldMessage(t, problem.code) : t('ভাগটি ঠিক নেই।', 'The split is not valid.');
    }
  }
  const assigned = method === 'EXACT' ? chosen.reduce((sum, r) => sum + (moneyProblem(r.value, { allowZero: true }) ? 0 : parseMoney(r.value, 'x', { allowZero: true })), 0) : null;
  const payersTotal = payerMode === 'many' ? Object.values(payerRows).reduce((sum, v) => sum + (v && !moneyProblem(v) ? parseMoney(v) : 0), 0) : amountPaisa;
  const name = (id: string) => people.find((p) => p.id === id)?.label ?? '';
  const descriptionOk = description.trim().length >= 2 && description.trim().length <= 200;
  const buildBody = (): ExpenseBody => ({
    description: description.trim(),
    amount: (amountPaisa / 100).toFixed(2),
    category,
    incurred_on: day || null,
    note: note.trim() || null,
    payers: payerMode === 'many'
      ? Object.entries(payerRows).filter(([, v]) => v && !moneyProblem(v)).map(([participant_id, v]) => ({ participant_id, amount: (parseMoney(v) / 100).toFixed(2) }))
      : [{ participant_id: payer, amount: (amountPaisa / 100).toFixed(2) }],
    split: { method, entries: entries.map((e) => (method === 'EQUAL' ? { participant_id: e.participant_id } : { participant_id: e.participant_id, value: String(e.value ?? '') })) },
  });
  // Screen 5b: what the request would change, and whose balance it moves, before it is sent.
  const proposal = mode === 'correction' && initial && preview && payersTotal === amountPaisa ? buildBody() : null;
  const proposedRows = proposal && initial ? changeRows(factsOf(initial), proposedFacts(factsOf(initial), proposal as unknown as Record<string, unknown>), t, language, name) : [];
  const moved = proposal && initial && preview ? people.map((p) => {
    const before = (initial.payers.find((x) => x.participant_id === p.id)?.amount_paisa ?? 0) - (initial.split.shares.find((x) => x.participant_id === p.id)?.share_paisa ?? 0);
    const paid = proposal.payers?.find((x) => x.participant_id === p.id);
    return { id: p.id, label: p.label, delta: (paid ? parseMoney(paid.amount) : 0) - (preview?.shares[p.id] ?? 0) - before };
  }).filter((x) => x.delta !== 0) : [];
  const reasonOk = mode !== 'correction' || (justification.trim().length >= 10 && justification.trim().length <= 500);
  const valid = amountPaisa > 0 && descriptionOk && preview !== null && payersTotal === amountPaisa && reasonOk && (mode !== 'correction' || proposedRows.length > 0);

  const setRow = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.participant_id === id ? { ...r, ...patch } : r)));
  const fillRestEqually = () => {
    const blank = chosen.filter((r) => !r.value || moneyProblem(r.value, { allowZero: true }));
    if (!blank.length || assigned === null) return;
    const left = amountPaisa - assigned;
    if (left <= 0) return;
    const each = split(left, 'EQUAL', blank.map((r) => ({ participant_id: r.participant_id })), positions, rotation).shares;
    setRows((all) => all.map((r) => (each[r.participant_id] !== undefined ? { ...r, value: (each[r.participant_id] / 100).toFixed(2) } : r)));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid) {
      setError(amountProblem ? fieldMessage(t, amountProblem) : !descriptionOk ? t('বিবরণ ২ থেকে ২০০ অক্ষরের মধ্যে লিখুন।', 'Write a description of 2 to 200 characters.') : splitProblem ?? t('যিনি দিয়েছেন তাঁদের মোট খরচের সমান হতে হবে।', 'The payers must add up to the amount.'));
      amountRef.current?.focus();
      return;
    }
    const body = buildBody();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body, { justification: justification.trim() });
    } catch (problem) {
      setError(problem instanceof ApiError && problem.code === 'STALE_VERSION'
        ? t(`এর মধ্যে খরচটি বদলেছে (এখন সংস্করণ ${digits(String(problem.details?.current ?? ''), language)})। পাতাটি নতুন করে খুলে আবার চেষ্টা করুন।`, `This expense changed meanwhile (now version ${String(problem.details?.current ?? '')}). Reopen it and try again.`)
        : ledgerError(t, problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
      {mode === 'edit' && initial && <p className="text-sm text-muted-foreground">{t(`সংস্করণ ${digits(initial.version, language)}`, `Version ${initial.version}`)}</p>}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('পরিমাণ (৳)', 'Amount (৳)')}</span>
        <input ref={amountRef} className={`${field} text-2xl font-bold tabular-nums`} inputMode="decimal" autoComplete="off" value={amount}
          aria-invalid={Boolean(amountProblem)} aria-describedby={amountProblem ? 'amount-problem' : undefined}
          onChange={(e) => setAmount(e.target.value)} placeholder={t('যেমন ১২০০', 'e.g. 1200')} required />
        {amountProblem && <span id="amount-problem" className="text-sm text-error-alert">{fieldMessage(t, amountProblem)}</span>}
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('বিবরণ', 'Description')}</span>
        <input className={field} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder={t('বাস, হোটেল, রাতের খাবার…', 'Bus, hotel, dinner…')} required />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold mb-1">{t('ধরন', 'Category')}</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <label key={c} className={`rounded-full border px-3 py-2 min-h-11 flex items-center cursor-pointer text-sm ${category === c ? 'border-primary bg-primary/10 font-semibold' : 'border-surface-muted/40'}`}>
              <input type="radio" className="sr-only" name="category" checked={category === c} onChange={() => setCategory(c)} />
              {t(CATEGORY_LABELS[c][0], CATEGORY_LABELS[c][1])}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{term(t, 'paidBy')}</span>
          <select className={field} value={payerMode === 'many' ? '*' : payer} onChange={(e) => { if (e.target.value === '*') setPayerMode('many'); else { setPayerMode('one'); setPayer(e.target.value); } }}>
            {active.map((p) => <option key={p.id} value={p.id}>{p.is_you ? t(`আমি (${p.label})`, `Me (${p.label})`) : p.label}</option>)}
            <option value="*">{t('কয়েকজন মিলে', 'Several people')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('তারিখ', 'Date')}</span>
          <input className={field} type="date" min={allowed.min} max={allowed.max} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      {payerMode === 'many' && (
        <fieldset className="flex flex-col gap-2 rounded-xl border border-surface-muted/30 p-3">
          <legend className="font-semibold px-1">{t('কে কত দিয়েছেন', 'Who paid how much')}</legend>
          {active.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <span className="flex-1">{p.label}</span>
              <input className={`${field} max-w-36 tabular-nums`} inputMode="decimal" value={payerRows[p.id] ?? ''} onChange={(e) => setPayerRows({ ...payerRows, [p.id]: e.target.value })} aria-label={t(`${p.label} কত দিয়েছেন`, `${p.label} paid`)} />
            </label>
          ))}
          <p className={`text-sm ${payersTotal === amountPaisa ? '' : 'text-amber-700 dark:text-amber-400 font-semibold'}`}>
            {formatTaka(payersTotal, language, { alwaysPaisa: true })} / {formatTaka(amountPaisa, language, { alwaysPaisa: true })}
          </p>
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-2 rounded-xl border border-surface-muted/30 p-3">
        <legend className="font-semibold px-1">{term(t, 'split')}</legend>
        <div role="tablist" className="flex flex-wrap gap-1">
          {(['EQUAL', 'EXACT', 'PERCENT', 'SHARES'] as SplitMethod[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={method === m} className={`rounded-full px-3 min-h-11 text-sm ${method === m ? 'bg-primary text-primary-foreground font-semibold' : 'border border-surface-muted/40'}`}
              onClick={() => { setMethod(m); if (m === 'PERCENT') setRows((all) => all.map((r) => ({ ...r, value: '' }))); if (m === 'EXACT') setRows((all) => all.map((r) => ({ ...r, value: '' }))); if (m === 'SHARES') setRows((all) => all.map((r) => ({ ...r, value: String(people.find((p) => p.id === r.participant_id)?.default_weight || 1) }))); }}>
              {t(SPLIT_LABELS[m][0], SPLIT_LABELS[m][1])}
            </button>
          ))}
        </div>
        {rows.map((r) => {
          const person = people.find((p) => p.id === r.participant_id);
          return (
            <div key={r.participant_id} className="flex items-center gap-2 min-h-11">
              <label className="flex items-center gap-2 flex-1">
                <input type="checkbox" className="size-5" checked={r.on} onChange={(e) => setRow(r.participant_id, { on: e.target.checked })} />
                <span>{person?.label}{person?.kind === 'COMPANION' ? t(' (সঙ্গী)', ' (companion)') : ''}</span>
              </label>
              {method !== 'EQUAL' && r.on && (
                <input className={`${field} max-w-28 tabular-nums`} inputMode={method === 'SHARES' ? 'numeric' : 'decimal'} value={r.value}
                  aria-label={t(`${person?.label ?? ''}-এর ভাগ`, `${person?.label ?? ''}'s part`)} onChange={(e) => setRow(r.participant_id, { value: e.target.value })} />
              )}
              <span className="w-28 text-right tabular-nums text-sm">{preview && r.on ? formatTaka(preview.shares[r.participant_id] ?? 0, language, { alwaysPaisa: true }) : ''}</span>
            </div>
          );
        })}
        {method === 'EXACT' && assigned !== null && amountPaisa > 0 && (
          <p className={`text-sm ${assigned === amountPaisa ? '' : 'text-amber-700 dark:text-amber-400 font-semibold'}`}>
            {assigned === amountPaisa
              ? `${formatTaka(assigned, language, { alwaysPaisa: true })} / ${formatTaka(amountPaisa, language, { alwaysPaisa: true })}`
              : t(`${formatTaka(amountPaisa - assigned, language, { alwaysPaisa: true })} এখনো ভাগ করা বাকি`, `${formatTaka(amountPaisa - assigned, language, { alwaysPaisa: true })} left to assign`)}
            {assigned < amountPaisa && <button type="button" className="ml-2 underline" onClick={fillRestEqually}>{t('বাকিটা সমান ভাগ করুন', 'Fill the rest equally')}</button>}
          </p>
        )}
        {preview && preview.extra.length > 0 && (
          <p className="text-sm text-muted-foreground">{t(`ভাগ মেলাতে ${preview.extra.map(name).join(', ')} এক পয়সা বেশি পেয়েছেন।`, `${preview.extra.map(name).join(', ')} got one extra paisa so the shares add up.`)}</p>
        )}
        {splitProblem && <p role="alert" className="text-sm text-error-alert">{splitProblem}</p>}
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('নোট (ঐচ্ছিক)', 'Note (optional)')}</span>
        <textarea className={field} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {mode === 'correction' && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t('কারণ (আবশ্যক)', 'Reason (required)')}</span>
          <textarea className={field} minLength={10} maxLength={500} value={justification} onChange={(e) => setJustification(e.target.value)}
            placeholder={t('কেন ভুল তা লিখুন, যেমন রসিদে ৳৩,২০০ লেখা আছে', 'Explain why this is wrong, e.g. the receipt says ৳3,200')} required />
          {justification && justification.trim().length < 10 && <span className="text-sm text-error-alert">{fieldMessage(t, 'TOO_SHORT')}</span>}
        </label>
      )}
      {mode === 'correction' && (proposedRows.length === 0
        ? <p className="text-sm text-muted-foreground">{t('এখনো কিছু বদলাননি।', 'You have not changed anything yet.')}</p>
        : (
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">{t('অনুমোদন হলে যা বদলাবে', 'If approved, this changes')}</span>
            {proposedRows.map((r) => <span key={r.key}>{r.label}: {r.before} → <strong>{r.after}</strong></span>)}
            {moved.length > 0 && <span>{t('হিসাবে প্রভাব', 'Effect on balances')}: {moved.map((x) => `${x.label} ${formatTaka(x.delta, language, { signed: true, alwaysPaisa: true })}`).join(', ')}</span>}
          </div>
        ))}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="sticky bottom-0 z-10 bg-card py-2 flex gap-3">
        <button type="submit" disabled={busy || !valid} className={`${primaryButtonClass} px-6`}>
          {busy ? t('সংরক্ষণ হচ্ছে…', 'Saving…') : mode === 'correction' ? t('অনুমোদনের জন্য পাঠান', 'Send for approval') : t('সংরক্ষণ', 'Save')}
        </button>
        {onCancel && <button type="button" className="underline min-h-11" onClick={onCancel}>{t('বাতিল', 'Cancel')}</button>}
      </div>
    </form>
  );
};
