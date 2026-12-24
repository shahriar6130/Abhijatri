/**
 * Ledger screens 3, 4, 5, 5b, 7, 9, 10, 11 and 12 (Features/Cost-Splitter-System-Design.md 8.5 to 8.14).
 * Writes that work offline (15.1) are queued when the server cannot be reached; the rest need the server.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import {
  addLedgerExpense, addParticipant, answerCorrection, answerSettlement, closeLedger, createInvitation, editLedgerExpense, exportUrl,
  flagExpense, getActivity, getBalanceBreakdown, getComparison, getExpense, getReport, linkTour, listCorrections, listExpenses, listInvitations, listSettlements,
  patchParticipant, recordSettlement, reopenLedger, requestCorrection, revokeInvitation, savePlan, sendFeedback,
  type Comparison, type CorrectionView, type ExpenseBody, type ExpenseView, type SettlementBody, type SettlementView,
} from '../../api/ledgers';
import { listAllTripBriefs } from '../../api/tripBriefs';
import { Notice, primaryButtonClass } from '../../components/auth/AccountUi';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/StatusViews';
import { useLanguage } from '../../context/LanguageContext';
import { currentDisplayDate, formatCalendarDate, formatDateTime, formatTimestamp } from '../../utils/format';
import { changeRows, factsOf, proposedFacts, snapshotFacts, type ChangeRow } from './changes';
import { ExpenseForm, field } from './ExpenseForm';
import { BalanceWords, Provisional, Waiting, panel, queuedAmount, useLedgerContext } from './LedgerView';
import { digits, formatTaka, moneyProblem, parseMoney } from './money';
import { askForPersistence, discardOp, exportOps, importOps, persistenceState, queueOp, resendOp, type PersistState } from './offlineStore';
import { CATEGORIES, CATEGORY_LABELS, METHOD_LABELS, NEVER_MOVES_MONEY, SPLIT_LABELS, actionLabel, activityText, codeLabel, fieldMessage, ledgerError, term } from './text';
import { repeatedNames } from './names';

const offline = (error: unknown) => error instanceof ApiError && error.status === 0;
const pill = 'rounded-full border border-surface-muted/40 px-4 min-h-11 inline-flex items-center gap-2 text-sm';

function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(() => load().then((value) => { setData(value); setError(null); }).catch(setError), deps);
  useEffect(() => { void run(); }, [run]);
  return { data, error, reload: run };
}

// ---------------------------------------------------------------- screen 4: expenses

export const ExpensesScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const [category, setCategory] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [group, setGroup] = useState<'day' | 'category' | 'person'>('day');
  const me = ctx.summary?.you.participant_id ?? '';
  const { data, error, reload } = useLoad(async () => {
    // Every page, so the group totals are whole.
    const items: ExpenseView[] = [];
    let after: string | undefined;
    do {
      const page = await listExpenses(ctx.ledgerId, { category: category || undefined, participant: mineOnly ? me : undefined, include_deleted: deleted || undefined, limit: '100', after });
      items.push(...page.items);
      after = page.next ?? undefined;
    } while (after);
    return { items };
  }, [ctx.ledgerId, category, mineOnly, deleted, ctx.summary?.ledger.seq]);
  const cached = ctx.copy ? (Object.values(ctx.copy.expenses) as unknown as ExpenseView[]).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) : [];
  const items = data?.items ?? (error ? cached.filter((e) => (deleted || !e.deleted) && (!category || e.category === category) && (!mineOnly || e.payers.some((p) => p.participant_id === me) || e.split.shares.some((s) => s.participant_id === me))) : []);
  const queued = ctx.ops.filter((op) => op.kind === 'expense.create' && (!category || op.body.category === category));
  const [params] = useSearchParams();
  const asked = useLoad(async () => (ctx.summary?.open_corrections ? (await listCorrections(ctx.ledgerId, 'PENDING')).items : []), [ctx.ledgerId, ctx.summary?.open_corrections]);
  const openCorrections = new Set((asked.data ?? []).map((c) => c.expense_id));
  const keyOf = (e: ExpenseView) => (group === 'day' ? e.incurred_on ?? '' : group === 'category' ? e.category : e.payers[0]?.participant_id ?? '');
  const groups = new Map<string, ExpenseView[]>();
  items.forEach((e) => groups.set(keyOf(e), [...(groups.get(keyOf(e)) ?? []), e]));
  const heading = (key: string) => (group === 'day' ? (key ? formatCalendarDate(key, language) : '—') : group === 'category' ? t(CATEGORY_LABELS[key]?.[0] ?? key, CATEGORY_LABELS[key]?.[1] ?? key) : ctx.name(key));
  return (
    <section className={panel}>
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <h2 className="text-lg font-bold">{t('সব খরচ', 'All expenses')}</h2>
        <a className="underline text-sm min-h-11 inline-flex items-center" href={exportUrl(ctx.ledgerId)} download>{t('CSV এক্সপোর্ট', 'Export CSV')}</a>
      </div>
      <div role="radiogroup" aria-label={t('সাজানো', 'Group by')} className="flex flex-wrap gap-1">
        {(['day', 'category', 'person'] as const).map((g) => (
          <button key={g} role="radio" aria-checked={group === g} className={`${pill} ${group === g ? 'bg-primary text-primary-foreground' : ''}`} onClick={() => setGroup(g)}>
            {g === 'day' ? t('দিন অনুযায়ী', 'By day') : g === 'category' ? t('ধরন অনুযায়ী', 'By category') : t('যিনি দিয়েছেন', 'By person')}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 items-center text-sm">
        <select className={`${field} max-w-56`} value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('ধরন', 'Category')}>
          <option value="">{t('সব ধরন', 'All categories')}</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{t(CATEGORY_LABELS[c][0], CATEGORY_LABELS[c][1])}</option>)}
        </select>
        <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />{t('আমার ভাগ আছে', 'Includes me')}</label>
        <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={deleted} onChange={(e) => setDeleted(e.target.checked)} />{t('মুছে ফেলা সহ', 'Show deleted')}</label>
      </div>
      {Boolean(error) && !offline(error) && <ErrorState error={error} onRetry={() => void reload()} />}
      {!data && !error && <LoadingState />}
      {asked.data && asked.data.length > 0 && (
        <details open={params.has('corrections')} className="rounded-xl border border-amber-600 px-3 py-2 text-sm">
          <summary className="cursor-pointer min-h-11 flex items-center font-semibold underline">{t(`খোলা সংশোধনের অনুরোধ: ${digits(asked.data.length, language)}`, `Open correction requests: ${asked.data.length}`)}</summary>
          <ul>{asked.data.map((c) => (
            <li key={c.id}><Link className="underline min-h-11 inline-flex items-center" to={`${ctx.base}/expenses/${c.expense_id}`}>
              {(items.find((e) => e.id === c.expense_id) ?? cached.find((e) => e.id === c.expense_id))?.description ?? t('খরচ', 'Expense')} · {c.requested_by_name}{c.you_can_answer ? t(' · আপনার উত্তর দরকার', ' · needs your answer') : ''}
            </Link></li>
          ))}</ul>
        </details>
      )}
      {queued.length > 0 && (
        <ul className="divide-y divide-surface-muted/30">
          {queued.map((op) => (
            <li key={op.op_id} className="py-2 min-h-11 flex justify-between items-center gap-3"><span>{String(op.body.description ?? '')} <Waiting>{term(t, 'waitingToSync')}</Waiting></span><span className="tabular-nums">{queuedAmount(op.body.amount, language)}</span></li>
          ))}
        </ul>
      )}
      {items.length === 0 && queued.length === 0 && (data || Boolean(error)) && <EmptyState title={category || mineOnly ? t('এই ফিল্টারে কোনো খরচ নেই', 'No expenses match these filters') : t('এখনো কোনো খরচ নেই', 'No expenses yet')} />}
      {[...groups.entries()].map(([key, rows]) => (
        <div key={key}>
          <h3 className="sticky top-16 z-10 bg-card py-1 font-semibold text-sm">{heading(key)} · {formatTaka(rows.reduce((s, e) => s + (e.deleted ? 0 : e.amount_paisa), 0), language)}</h3>
          <ul className="divide-y divide-surface-muted/30">
            {rows.map((e) => (
              <li key={e.id}>
                <Link to={`${ctx.base}/expenses/${e.id}`} className="flex justify-between gap-3 py-2 min-h-11 items-center">
                  <span className={e.deleted ? 'line-through' : ''}>{e.description}<span className="block text-xs text-muted-foreground">{e.payers.map((p) => p.name).join(', ')} · {t(e.category_label.bn, e.category_label.en)}{e.flag_state === 'OPEN' ? t(' · প্রশ্ন আছে', ' · flagged') : ''}{openCorrections.has(e.id) ? t(' · সংশোধনের অনুরোধ', ' · correction requested') : ''}</span></span>
                  <span className="tabular-nums">{formatTaka(e.amount_paisa, language, { alwaysPaisa: true })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {ctx.can('expense.add') && <Link className={`${primaryButtonClass} px-5 self-start`} to={`${ctx.base}/expenses/new`}>{t('খরচ যোগ করুন', 'Add expense')}</Link>}
    </section>
  );
};

// ---------------------------------------------------------------- screens 5, 5b: add, edit, correction

export const ExpenseEditorScreen: React.FC<{ mode: 'create' | 'edit' | 'correction' }> = ({ mode }) => {
  const ctx = useLedgerContext();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { expenseId } = useParams();
  const [current, setCurrent] = useState<ExpenseView | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [key] = useState(() => crypto.randomUUID()); // one save, one key, every retry (B2)
  const [clientId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (mode === 'create' || !expenseId) return;
    getExpense(ctx.ledgerId, expenseId).then((d) => setCurrent(d.expense)).catch((error) => {
      const copy = ctx.copy?.expenses[expenseId] as unknown as ExpenseView | undefined;
      if (copy) setCurrent(copy);
      else setLoadError(error);
    });
  }, [ctx.ledgerId, ctx.copy, expenseId, mode]);
  const summary = ctx.summary;
  if (!summary) return null;
  if (mode !== 'create' && !current) return loadError ? <ErrorState error={loadError} /> : <LoadingState />;

  const submit = async (body: ExpenseBody, extra: { justification?: string }) => {
    if (mode === 'correction' && current) {
      const changed: Partial<ExpenseBody> = {};
      (Object.keys(body) as (keyof ExpenseBody)[]).forEach((k) => { (changed as Record<string, unknown>)[k] = body[k]; });
      await requestCorrection(ctx.ledgerId, current.id, { base_version: current.version, justification: extra.justification ?? '', changes: changed }, key);
      await ctx.reload();
      navigate(`${ctx.base}/expenses/${current.id}`);
      return;
    }
    // #243: the saved expense shows as soon as the server answers; the ledger is brought up to date once, in the
    // background (one ledger read and the change feed), instead of three reloads before anything moved.
    const refreshLater = () => { void (ctx.userId ? ctx.syncNow() : ctx.reload()); };
    try {
      if (mode === 'create') {
        const result = await addLedgerExpense(ctx.ledgerId, { ...body, client_id: clientId, currency: 'BDT' }, key);
        navigate(`${ctx.base}/expenses/${result.expense.id}`, { state: { justSaved: result.expense } });
        refreshLater();
      } else if (current) {
        const result = await editLedgerExpense(ctx.ledgerId, current.id, { ...body, expected_version: current.version }, key);
        navigate(`${ctx.base}/expenses/${current.id}`, { state: { justSaved: result.expense } });
        refreshLater();
      }
    } catch (error) {
      if (!offline(error) || !ctx.userId) throw error;
      // Saved on this phone; the stored key and client_id make the later send safe (15.4).
      if (mode === 'create') await queueOp(ctx.userId, ctx.ledgerId, { kind: 'expense.create', body: { ...body, currency: 'BDT' } as unknown as Record<string, unknown>, client_id: clientId, idempotency_key: key });
      else if (current) await queueOp(ctx.userId, ctx.ledgerId, { kind: 'expense.edit', target_id: current.id, base_version: current.version, body: { ...body, expected_version: current.version } as unknown as Record<string, unknown>, idempotency_key: key });
      await ctx.reload();
      setSaved(t('এই ফোনে রাখা হয়েছে, ইন্টারনেট ফিরলে পাঠানো হবে।', 'Saved on this phone, will sync.'));
    }
  };

  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{mode === 'create' ? t('খরচ যোগ করুন', 'Add expense') : mode === 'edit' ? t('খরচ বদলান', 'Edit expense') : term(t, 'correction')}</h2>
      {mode === 'correction' && <p className="text-sm">{t(`অনুমোদন হলে খরচটি বদলাবে; ${current?.author_name ?? ''} প্রথমে দেখবেন।`, `If approved, the expense changes; ${current?.author_name ?? ''} reviews it first.`)}</p>}
      {saved ? (
        <><Notice tone="info">{saved}</Notice><Link className="underline" to={ctx.base}>{t('খাতায় ফিরুন', 'Back to the ledger')}</Link></>
      ) : (
        <ExpenseForm people={summary.participants} me={summary.you.participant_id} rotation={current ? current.split.rotation ?? 0 : (summary.totals.next_rotation ?? summary.totals.expense_count) + ctx.ops.filter((op) => op.kind === 'expense.create').length} initial={current} mode={mode} trip={{ start: summary.ledger.start_date, end: summary.ledger.end_date }} onSubmit={submit} onCancel={() => navigate(-1)} />
      )}
    </section>
  );
};

// ---------------------------------------------------------------- screen 10: detail and history

export const ExpenseDetailScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { expenseId = '' } = useParams();
  const { data: loaded, error, reload } = useLoad(() => getExpense(ctx.ledgerId, expenseId), [ctx.ledgerId, expenseId]);
  // #243: just saved: draw the expense from the save's own answer while its history and permissions load.
  // Nothing is assumed meanwhile: no revisions, flags or corrections, and no edit buttons until the server says so.
  const justSaved = (useLocation().state as { justSaved?: ExpenseView } | null)?.justSaved;
  const data = loaded ?? (justSaved?.id === expenseId ? { expense: justSaved, revisions: [], corrections: [], flags: [], can_edit: false, can_request_correction: false } : null);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [reason, setReason] = useState('');
  const [answerReason, setAnswerReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState error={error} onRetry={() => void reload()} />;
  if (!data) return <LoadingState />;
  const e = data.expense;
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      setNotice({ tone: 'success', text: done });
      await Promise.all([reload(), ctx.reload()]);
    } catch (problem) {
      setNotice({ tone: 'error', text: ledgerError(t, problem) });
    } finally {
      setBusy(false);
    }
  };
  const remove = (restore: boolean) => run(async () => {
    const key = crypto.randomUUID();
    try {
      await editLedgerExpense(ctx.ledgerId, e.id, { expected_version: e.version, ...(restore ? { restore: true } : { delete: true }) }, key);
    } catch (problem) {
      if (!offline(problem) || !ctx.userId) throw problem;
      await queueOp(ctx.userId, ctx.ledgerId, { kind: restore ? 'expense.restore' : 'expense.delete', target_id: e.id, base_version: e.version, body: { expected_version: e.version, ...(restore ? { restore: true } : { delete: true }) }, idempotency_key: key });
    }
  }, restore ? t('ফিরিয়ে আনা হয়েছে।', 'Restored.') : t('মুছে ফেলা হয়েছে; চাইলে ফিরিয়ে আনা যায়।', 'Deleted; it can be restored.'));
  const pending = data.corrections.filter((c) => c.state === 'PENDING');
  // Who may flag and who may resolve follow the server (CS-B8): anyone in the expense, its author, or an organiser.
  const me = ctx.summary?.you.participant_id;
  const organiser = ['OWNER', 'ORGANISER'].includes(ctx.summary?.you.role ?? '');
  const affected = e.payers.some((p) => p.participant_id === me) || e.split.shares.some((s) => s.participant_id === me);
  const flagged = e.flag_state === 'OPEN';
  const deletion = [...data.revisions].reverse().find((r) => r.action === 'DELETED');
  const openFlag = [...data.flags].reverse().find((f) => f.kind === 'expense.flagged');
  const rowsBetween = (before: ReturnType<typeof snapshotFacts>, after: ReturnType<typeof snapshotFacts>) =>
    (before && after ? changeRows(before, after, t, language, ctx.name) : []);
  /** A correction is read against the version it was made for, so an old one still says what it proposed. */
  const proposalRows = (c: CorrectionView) => {
    const base = snapshotFacts(data.revisions.find((r) => r.version === c.base_version)?.snapshot) ?? (c.base_version === e.version ? factsOf(e) : null);
    return base ? rowsBetween(base, proposedFacts(base, c.changes)) : [];
  };
  const answer = (c: CorrectionView, decision: 'APPROVE' | 'REJECT', done: string) =>
    run(() => answerCorrection(ctx.ledgerId, c.id, decision, answerReason.trim() || null, crypto.randomUUID()).then(() => setAnswerReason('')), done);
  return (
    <div className="flex flex-col gap-4">
      <section className={panel}>
        <div className="flex justify-between gap-3 flex-wrap">
          <h2 className={`text-xl font-bold ${e.deleted ? 'line-through' : ''}`}>{e.description}</h2>
          <strong className="text-xl tabular-nums">{formatTaka(e.amount_paisa, language, { alwaysPaisa: true })}</strong>
        </div>
        <p className="text-sm">{t(e.category_label.bn, e.category_label.en)}{e.incurred_on ? ` · ${formatCalendarDate(e.incurred_on, language)}` : ''} · {t(`লিখেছেন ${e.author_name}`, `Added by ${e.author_name}`)} · {t(`সংস্করণ ${digits(e.version, language)}`, `Version ${e.version}`)}</p>
        {e.original && <p className="text-sm">{t(`মূল: ${e.original.currency} ${e.original.amount_minor / 10 ** e.original.exponent}, হার ${e.original.rate} (স্থির)`, `Original: ${e.original.currency} ${e.original.amount_minor / 10 ** e.original.exponent} at ${e.original.rate} (frozen)`)}</p>}
        {e.deleted && <Notice tone="info">{deletion?.actor_name && deletion.created_at
          ? t(`${deletion.actor_name} ${formatTimestamp(deletion.created_at, language)} তারিখে মুছেছেন; মোটে ধরা হয় না।`, `Deleted by ${deletion.actor_name} on ${formatTimestamp(deletion.created_at, language)}; not counted in the totals.`)
          : t('মুছে ফেলা হয়েছে; মোটে ধরা হয় না।', 'Deleted; not counted in the totals.')}</Notice>}
        {pending.length > 0 && <Waiting>{t(`${pending[0].requested_by_name} সংশোধনের অনুরোধ করেছেন`, `Correction requested by ${pending[0].requested_by_name}`)}</Waiting>}
        <h3 className="font-semibold">{term(t, 'paidBy')}</h3>
        <ul>{e.payers.map((p) => <li key={p.participant_id} className="flex justify-between"><span>{p.name}</span><span className="tabular-nums">{formatTaka(p.amount_paisa, language, { alwaysPaisa: true })}</span></li>)}</ul>
        <h3 className="font-semibold">{term(t, 'split')}: {t(SPLIT_LABELS[e.split.method][0], SPLIT_LABELS[e.split.method][1])}</h3>
        <ul>{e.split.shares.map((s) => <li key={s.participant_id} className="flex justify-between"><span>{s.name}{s.input && e.split.method !== 'EXACT' ? ` (${digits(Number(s.input), language)}${e.split.method === 'PERCENT' ? '%' : ''})` : ''}</span><span className="tabular-nums">{formatTaka(s.share_paisa, language, { alwaysPaisa: true })}</span></li>)}</ul>
        {e.split.extra_paisa_to.length > 0 && <p className="text-sm text-muted-foreground">{t(`ভাগ মেলাতে ${e.split.extra_paisa_to.map(ctx.name).join(', ')} এক পয়সা বেশি পেয়েছেন।`, `${e.split.extra_paisa_to.map(ctx.name).join(', ')} got one extra paisa so the shares add up.`)}</p>}
        {e.note && <p className="whitespace-pre-wrap">{e.note}</p>}
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <div className="flex flex-wrap gap-2">
          {data.can_edit && !e.deleted && <Link className={pill} to={`${ctx.base}/expenses/${e.id}/edit`}>{t('বদলান', 'Edit')}</Link>}
          {data.can_edit && !e.deleted && <button disabled={busy} className={`${pill} text-error-alert`} onClick={() => void remove(false)}>{t('মুছুন', 'Delete')}</button>}
          {data.can_edit && e.deleted && <button disabled={busy} className={pill} onClick={() => void remove(true)}>{t('ফিরিয়ে আনুন', 'Restore')}</button>}
          {data.can_request_correction && !e.deleted && <Link className={pill} to={`${ctx.base}/expenses/${e.id}/correction`}>{t('সংশোধনের অনুরোধ', 'Request a correction')}</Link>}
          <button className={pill} onClick={() => navigate(`${ctx.base}/expenses`)}>{t('সব খরচ', 'All expenses')}</button>
        </div>
        {flagged && (
          <div className="flex flex-col gap-2 items-start">
            <Waiting>{openFlag?.actor_name ? t(`${openFlag.actor_name} প্রশ্ন তুলেছেন`, `Flagged by ${openFlag.actor_name}`) : t('প্রশ্ন আছে', 'Flagged')}{openFlag?.reason ? `: ${openFlag.reason}` : ''}</Waiting>
            {(e.author_is_you || organiser) && <button disabled={busy} className={pill} onClick={() => void run(() => flagExpense(ctx.ledgerId, e.id, 'RESOLVE', null), t('প্রশ্নের সমাধান হয়েছে।', 'Flag resolved.'))}>{t('প্রশ্নের সমাধান হয়েছে', 'Resolve flag')}</button>}
          </div>
        )}
        {!flagged && !e.deleted && !e.author_is_you && ctx.can('expense.flag') && (affected || organiser) && (
          <form className="flex flex-wrap gap-2" onSubmit={(ev) => { ev.preventDefault(); void run(() => flagExpense(ctx.ledgerId, e.id, 'FLAG', reason.trim()).then(() => setReason('')), t('জানানো হয়েছে।', 'Sent.')); }}>
            <input className={`${field} max-w-xs`} value={reason} minLength={3} maxLength={500} required onChange={(ev) => setReason(ev.target.value)} aria-label={t('কী ভুল মনে হচ্ছে?', 'What looks wrong?')} placeholder={t('কী ভুল মনে হচ্ছে?', 'What looks wrong?')} />
            <button disabled={busy || reason.trim().length < 3} className={pill}>{t('প্রশ্ন তুলুন', 'Flag')}</button>
          </form>
        )}
      </section>
      {data.corrections.map((c) => (
        <section key={c.id} className={panel} aria-label={term(t, 'correction')}>
          <h3 className="font-semibold">{term(t, 'correction')} · {c.requested_by_name} · {codeLabel(t, c.state)}</h3>
          <p className="whitespace-pre-wrap">{c.justification}</p>
          <ProposedChanges rows={proposalRows(c)} />
          {c.preview.changed_balances.length > 0 && <h4 className="text-sm font-semibold">{t('হিসাবে প্রভাব', 'Effect on balances')}</h4>}
          {c.preview.changed_balances.length > 0 && (
            <ul className="text-sm">{c.preview.changed_balances.map((b) => <li key={b.participant_id}>{ctx.name(b.participant_id)}: {formatTaka(b.before_paisa, language, { signed: true })} → {formatTaka(b.after_paisa, language, { signed: true })}</li>)}</ul>
          )}
          {c.approval_rule === 'FALLBACK' && <p className="text-sm">{t('লেখক নেই বা ৭ দিন উত্তর দেননি: মালিক ও আরেকজন মিলে অনুমোদন করবেন।', 'The author is gone or did not answer in 7 days: the owner and one other person approve.')}</p>}
          {c.state === 'SUPERSEDED' && <p className="text-sm">{t('খরচটি এর মধ্যে বদলেছে; আবার অনুরোধ করুন।', 'The expense changed; ask again.')}</p>}
          {c.approvals.filter((a) => a.reason).map((a) => <p key={a.participant_id} className="text-sm">{a.name}: {a.reason}</p>)}
          {c.you_can_answer && <input className={`${field} max-w-md`} value={answerReason} maxLength={500} onChange={(ev) => setAnswerReason(ev.target.value)} aria-label={t('উত্তরের কারণ (ঐচ্ছিক)', 'Reason for your answer (optional)')} placeholder={t('উত্তরের কারণ (ঐচ্ছিক)', 'Reason for your answer (optional)')} />}
          <div className="flex flex-wrap gap-2">
            {c.you_can_answer && <>
              <button disabled={busy} className={`${primaryButtonClass} px-4`} onClick={() => void answer(c, 'APPROVE', t('অনুমোদিত।', 'Approved.'))}>{t('অনুমোদন', 'Approve')}</button>
              <button disabled={busy} className={pill} onClick={() => void answer(c, 'REJECT', t('প্রত্যাখ্যাত।', 'Rejected.'))}>{t('প্রত্যাখ্যান', 'Reject')}</button>
            </>}
            {c.you_can_withdraw && <button disabled={busy} className={pill} onClick={() => void run(() => answerCorrection(ctx.ledgerId, c.id, 'WITHDRAW', null, crypto.randomUUID()), t('তুলে নেওয়া হয়েছে।', 'Withdrawn.'))}>{t('তুলে নিন', 'Withdraw')}</button>}
          </div>
        </section>
      ))}
      <section className={panel}>
        <h3 className="font-semibold">{t('খরচের ইতিহাস', 'Expense history')}</h3>
        <ol className="flex flex-col gap-1 text-sm">
          {data.revisions.map((r, index) => (
            <li key={r.version}>{t(`সংস্করণ ${digits(r.version, language)}`, `Version ${r.version}`)} · {actionLabel(t, r.action)}{r.actor_name ? ` · ${r.actor_name}` : ''}{r.migrated ? t(' · পুরোনো বাজেট থেকে', ' · from the old budget') : ''}{r.created_at ? ` · ${formatDateTime(r.created_at, language)}` : ''}
              {index > 0 && rowsBetween(snapshotFacts(data.revisions[index - 1].snapshot), snapshotFacts(r.snapshot)).map((row) => (
                <span key={row.key} className="block pl-4 text-muted-foreground">{row.label}: {row.before} → {row.after}</span>
              ))}
              {r.correction_id && <span className="block pl-4 text-muted-foreground">{t('কারণ', 'Reason')}: {data.corrections.find((c) => c.id === r.correction_id)?.justification}</span>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};

/** Screen 5b: the current and the proposed value side by side. */
const ProposedChanges: React.FC<{ rows: ChangeRow[] }> = ({ rows }) => {
  const { t } = useLanguage();
  if (!rows.length) return null;
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3" scope="col">{t('ঘর', 'Field')}</th><th className="py-1 pr-3" scope="col">{t('এখন', 'Current')}</th><th className="py-1" scope="col">{t('প্রস্তাবিত', 'Proposed')}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key} className="align-top"><th className="py-1 pr-3 text-left font-normal" scope="row">{r.label}</th><td className="py-1 pr-3">{r.before}</td><td className="py-1 font-semibold">{r.after}</td></tr>)}</tbody>
    </table>
  );
};

// ---------------------------------------------------------------- screen 3: people and invitations

export const PeopleScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const summary = ctx.summary!;
  const standalone = summary.ledger.kind === 'STANDALONE';
  const invites = useLoad(() => (standalone && ctx.can('ledger.invite') ? listInvitations(ctx.ledgerId) : Promise.resolve({ items: [] })), [ctx.ledgerId, standalone]);
  const [label, setLabel] = useState('');
  // Everyone who has been in the ledger keeps their name in history, so a new name must differ from all (#184).
  const nameTaken = repeatedNames([label], summary.participants.map((p) => p.label)).length > 0;
  const [kind, setKind] = useState<'PLACEHOLDER' | 'COMPANION'>('PLACEHOLDER');
  const [link, setLink] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      setNotice({ tone: 'success', text: done });
      await Promise.all([ctx.reload(), invites.reload()]);
    } catch (problem) {
      setNotice({ tone: 'error', text: ledgerError(t, problem) });
    } finally {
      setBusy(false);
    }
  };
  const invite = (placeholder?: string) => run(async () => {
    const made = await createInvitation(ctx.ledgerId, placeholder ? { kind: 'PERSONAL', placeholder_participant_id: placeholder } : { kind: 'LINK', max_uses: 10 });
    // The token travels in the URL fragment, never to a server log (14.7).
    const url = `${window.location.origin}/ledgers/join#${made.token}`;
    setLink(url);
    if (navigator.share) await navigator.share({ title: summary.ledger.title, url }).catch(() => undefined);
  }, t('আমন্ত্রণ লিংক তৈরি হয়েছে। এটি একবারই দেখানো হবে।', 'Invitation link made. It is shown only once.'));
  return (
    <div className="flex flex-col gap-4">
      <section className={panel}>
        <h2 className="text-lg font-bold">{t('মানুষ', 'People')}</h2>
        {!standalone && <p className="text-sm">{t('ট্যুরের মাধ্যমে মানুষ যোগ হন।', 'People join through the tour.')} <Link className="underline" to={`/tours/${summary.ledger.tour_public_id}/tourmates`}>{t('ট্যুরমেটস', 'Tourmates')}</Link></p>}
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        {ctx.provisional?.provisional && <Provisional />}
        <ul className="divide-y divide-surface-muted/30">
          {summary.participants.map((p) => (
            <li key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
              <Link className="min-h-11 flex flex-col justify-center" to={`${ctx.base}/people/${p.id}`}>
                <span className="font-semibold">{p.label}{p.is_you ? t(' (আপনি)', ' (you)') : ''}</span>
                <span className="text-xs text-muted-foreground">
                  {p.role === 'OWNER' ? t('মালিক', 'Owner') : p.role === 'ORGANISER' ? t('আয়োজক', 'Organiser') : t('অংশগ্রহণকারী', 'Participant')}
                  {p.kind === 'PLACEHOLDER' ? t(' · এখনো যোগ দেননি', ' · not joined yet') : p.kind === 'COMPANION' ? t(` · ${ctx.name(String(p.responsible_participant_id))}-এর সঙ্গী`, ` · companion of ${ctx.name(String(p.responsible_participant_id))}`) : ''}
                  {p.former ? t(' · প্রাক্তন অংশগ্রহণকারী', ' · former participant') : ''}
                </span>
              </Link>
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <span className="tabular-nums"><BalanceWords paisa={ctx.provisional?.balances[p.id] ?? p.confirmed_balance_paisa} you={p.is_you} name={p.label} /></span>
                {ctx.can('ledger.participants') && p.active && (
                  <label className="flex items-center gap-1 min-h-11"><input type="checkbox" checked={p.include_in_new} disabled={busy} onChange={(e) => void run(() => patchParticipant(ctx.ledgerId, p.id, { include_in_new: e.target.checked }), t('হালনাগাদ হয়েছে।', 'Updated.'))} />{t('নতুন খরচে', 'In new expenses')}</label>
                )}
                {ctx.can('ledger.roles') && standalone && p.kind === 'MEMBER' && p.active && !p.is_you && (
                  <button disabled={busy} className="underline min-h-11" onClick={() => void run(() => patchParticipant(ctx.ledgerId, p.id, { role: p.role === 'ORGANISER' ? 'PARTICIPANT' : 'ORGANISER' }), t('হালনাগাদ হয়েছে।', 'Updated.'))}>{p.role === 'ORGANISER' ? t('আয়োজক থেকে সরান', 'Remove organiser') : t('আয়োজক করুন', 'Make organiser')}</button>
                )}
                {standalone && p.kind === 'PLACEHOLDER' && ctx.can('ledger.invite') && <button disabled={busy} className="underline min-h-11" onClick={() => void invite(p.id)}>{t('ব্যক্তিগত লিংক', 'Personal link')}</button>}
                {standalone && p.active && ((p.is_you && p.role !== 'OWNER') || (ctx.can('ledger.participants') && !p.is_you)) && (
                  <button disabled={busy} className="underline min-h-11 text-error-alert" onClick={() => void run(() => patchParticipant(ctx.ledgerId, p.id, { remove: true }), t('সরানো হয়েছে; হিসাব থাকল।', 'Removed; their balance is kept.'))}>{p.is_you ? t('খাতা ছাড়ুন', 'Leave') : t('সরান', 'Remove')}</button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {ctx.can('ledger.participants') && (
          <form className="flex flex-wrap gap-2 items-end" onSubmit={(e) => { e.preventDefault(); if (nameTaken) return; void run(() => addParticipant(ctx.ledgerId, { kind, label: label.trim(), ...(kind === 'COMPANION' ? { responsible_participant_id: summary.you.participant_id } : {}) }), t('যোগ হয়েছে।', 'Added.')).then(() => setLabel('')); }}>
            {standalone && <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('কে', 'Who')}</span><select className={`${field} max-w-48`} value={kind} onChange={(e) => setKind(e.target.value as 'PLACEHOLDER' | 'COMPANION')}><option value="PLACEHOLDER">{t('নাম (পরে যোগ দেবেন)', 'Name (joins later)')}</option><option value="COMPANION">{t('আমার সঙ্গী (শিশু ইত্যাদি)', 'My companion (child etc.)')}</option></select></label>}
            <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('নাম', 'Name')}</span><input className={`${field} max-w-xs`} value={label} minLength={1} maxLength={60} onChange={(e) => setLabel(e.target.value)} required aria-invalid={nameTaken} aria-describedby={nameTaken ? 'name-taken' : undefined} /></label>
            <button disabled={busy || !label.trim() || nameTaken} className={pill}>{t('যোগ করুন', 'Add')}</button>
            {nameTaken && <p id="name-taken" role="alert" className="basis-full text-sm text-error-alert">{t(`"${label.trim()}" নামে এই খাতায় আগেই একজন আছেন। আলাদা করে চেনা যায় এমন নাম দিন, যেমন "${label.trim()} (ঢাকা)"।`, `Someone in this ledger is already called "${label.trim()}". Use a name that tells them apart, such as "${label.trim()} (Dhaka)".`)}</p>}
          </form>
        )}
      </section>
      {standalone && ctx.can('ledger.invite') && (
        <section className={panel}>
          <h3 className="font-semibold">{t('আমন্ত্রণ', 'Invitations')}</h3>
          <button disabled={busy} className={`${primaryButtonClass} px-4 self-start`} onClick={() => void invite()}>{t('নতুন আমন্ত্রণ লিংক', 'New invite link')}</button>
          {link && (
            <div className="flex flex-wrap gap-2 items-center">
              <input className={`${field} flex-1`} readOnly value={link} aria-label={t('আমন্ত্রণ লিংক', 'Invite link')} onFocus={(e) => e.target.select()} />
              <button className={pill} onClick={() => void navigator.clipboard?.writeText(link)}>{t('কপি', 'Copy')}</button>
            </div>
          )}
          <ul className="text-sm divide-y divide-surface-muted/30">
            {(invites.data?.items ?? []).map((i) => (
              <li key={i.id} className="py-2 flex justify-between gap-2 items-center">
                <span>{i.kind === 'PERSONAL' ? t(`${i.placeholder_label}-এর জন্য`, `For ${i.placeholder_label}`) : t('লিংক', 'Link')} · {digits(i.uses, language)}/{digits(i.max_uses, language)} · {codeLabel(t, i.state)}</span>
                {i.state === 'ACTIVE' && <button disabled={busy} className="underline min-h-11" onClick={() => void run(() => revokeInvitation(ctx.ledgerId, i.id), t('বাতিল হয়েছে।', 'Revoked.'))}>{t('বাতিল', 'Revoke')}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <LedgerAdmin />
    </div>
  );
};

/** Close, reopen, link to a tour, and the consented feedback offer (Phase 5). */
const LedgerAdmin: React.FC = () => {
  const ctx = useLedgerContext();
  const { t } = useLanguage();
  const summary = ctx.summary!;
  const [notice, setNotice] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [tourId, setTourId] = useState('');
  const run = async (work: () => Promise<unknown>, done: string) => {
    setNotice(null);
    try {
      await work();
      setNotice({ tone: 'success', text: done });
      await ctx.reload();
    } catch (problem) {
      if (problem instanceof ApiError && problem.code === 'INVALID_TRANSITION' && problem.details?.remaining) {
        setNotice({ tone: 'info', text: t('এখনো দেনা-পাওনা বাকি আছে। তবুও বন্ধ করতে নিচের বোতাম চাপুন।', 'There are still unsettled balances. Press the button below to close anyway.') });
        setConfirm(true);
      } else setNotice({ tone: 'error', text: ledgerError(t, problem) });
    }
  };
  const [confirm, setConfirm] = useState(false);
  const open = summary.ledger.state === 'OPEN';
  if (!summary.permissions.some((p) => p === 'ledger.close' || p === 'ledger.reopen')) return null;
  return (
    <section className={panel}>
      <h3 className="font-semibold">{t('খাতা পরিচালনা', 'Manage ledger')}</h3>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        {open && ctx.can('ledger.close') && <button className={pill} onClick={() => void run(() => closeLedger(ctx.ledgerId, confirm), t('খাতা বন্ধ হয়েছে।', 'Ledger closed.'))}>{confirm ? t('তবুও বন্ধ করুন', 'Close anyway') : t('খাতা বন্ধ করুন', 'Close ledger')}</button>}
        {!open && summary.permissions.includes('ledger.reopen') && <button className={pill} onClick={() => void run(() => reopenLedger(ctx.ledgerId), t('আবার খোলা হয়েছে।', 'Reopened.'))}>{t('আবার খুলুন', 'Reopen')}</button>}
        {!open && summary.permissions.includes('ledger.close') && <button className={pill} onClick={() => void run(() => sendFeedback(ctx.ledgerId, 'OFFER'), t('সবাইকে জিজ্ঞেস করা হয়েছে।', 'Everyone has been asked.'))}>{t('খরচের তথ্য পরিকল্পনায় দিতে সবার সম্মতি চান', 'Ask everyone to share totals with the planner')}</button>}
      </div>
      {!open && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span>{t('পরিকল্পনাকারীকে নামহীন মোট খরচ দিতে আপনি রাজি?', 'Share anonymous totals with the planner?')}</span>
          <button className="underline min-h-11" onClick={() => void run(() => sendFeedback(ctx.ledgerId, 'AGREE'), t('ধন্যবাদ।', 'Thank you.'))}>{t('রাজি', 'Agree')}</button>
          <button className="underline min-h-11" onClick={() => void run(() => sendFeedback(ctx.ledgerId, 'DECLINE'), t('ঠিক আছে।', 'OK.'))}>{t('না', 'Decline')}</button>
        </div>
      )}
      {open && summary.ledger.kind === 'STANDALONE' && summary.you.role === 'OWNER' && (
        <form className="flex flex-wrap gap-2 items-end" onSubmit={(e) => { e.preventDefault(); void run(() => linkTour(ctx.ledgerId, tourId.trim(), summary.ledger.version), t('ট্যুরের সাথে যুক্ত হয়েছে।', 'Linked to the tour.')); }}>
          <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('ট্যুরের পাবলিক আইডি', 'Tour public ID')}</span><input className={`${field} max-w-xs`} value={tourId} onChange={(e) => setTourId(e.target.value)} placeholder="TR-0001" /></label>
          <button className={pill} disabled={!tourId.trim()}>{t('ট্যুরের সাথে যুক্ত করুন', 'Link to a tour')}</button>
        </form>
      )}
    </section>
  );
};

// ---------------------------------------------------------------- screen 7: one person's balance

export const BalanceScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const { participantId = '' } = useParams();
  const { data, error, reload } = useLoad(() => getBalanceBreakdown(ctx.ledgerId, participantId), [ctx.ledgerId, participantId, ctx.summary?.ledger.seq]);
  if (error) return <ErrorState error={error} onRetry={() => void reload()} />;
  if (!data) return <LoadingState />;
  const eq = data.equation;
  const tk = (v: number) => formatTaka(v, language, { alwaysPaisa: true });
  const summaryText = `${data.participant.label}: ${t('দিয়েছেন', 'paid')} ${tk(eq.paid_paisa)} − ${t('ভাগ', 'share')} ${tk(eq.share_paisa)} + ${t('পাঠিয়েছেন', 'sent')} ${tk(eq.sent_paisa)} − ${t('পেয়েছেন', 'received')} ${tk(eq.received_paisa)} = ${formatTaka(eq.net_paisa, language, { signed: true, alwaysPaisa: true })}`;
  return (
    <div className="flex flex-col gap-4">
      <section className={panel}>
        <h2 className="text-lg font-bold">{data.participant.label}</h2>
        <p className="text-xl font-bold"><BalanceWords paisa={eq.net_paisa} you={data.participant.is_you} name={data.participant.label} /></p>
        <p role="group" className="flex flex-col min-[400px]:flex-row flex-wrap gap-x-2 tabular-nums" aria-label={t('হিসাবের সমীকরণ', 'Balance equation')}>
          <span>{t('দিয়েছেন', 'Paid')} {tk(eq.paid_paisa)}</span><span>− {t('ভাগ', 'Share')} {tk(eq.share_paisa)}</span>
          <span>+ {t('নিশ্চিত পাঠানো', 'Confirmed sent')} {tk(eq.sent_paisa)}</span><span>− {t('নিশ্চিত পাওয়া', 'Confirmed received')} {tk(eq.received_paisa)}</span>
          <strong>= {formatTaka(eq.net_paisa, language, { signed: true, alwaysPaisa: true })}</strong>
        </p>
        {data.participant.pending_incoming_paisa > 0 && <Waiting>{t(`নিশ্চিতকরণের অপেক্ষায়: ${tk(data.participant.pending_incoming_paisa)} আসার কথা`, `Waiting for confirmation: ${tk(data.participant.pending_incoming_paisa)} incoming`)}</Waiting>}
        {data.participant.pending_outgoing_paisa > 0 && <Waiting>{t(`নিশ্চিতকরণের অপেক্ষায়: ${tk(data.participant.pending_outgoing_paisa)} পাঠানো`, `Waiting for confirmation: ${tk(data.participant.pending_outgoing_paisa)} sent`)}</Waiting>}
        <div className="flex flex-wrap gap-2">
          {!data.participant.is_you && ctx.can('settlement.record_self') && <Link className={pill} to={`${ctx.base}/settle?with=${data.participant.id}`}>{t('এঁর সাথে হিসাব মেটান', 'Settle up with this person')}</Link>}
          <button className={pill} onClick={() => void navigator.clipboard?.writeText(summaryText)}>{t('সারাংশ কপি', 'Copy summary')}</button>
        </div>
      </section>
      <section className={panel}>
        <h3 className="font-semibold">{t('যেসব খরচে ভাগ আছে', 'Expenses that make up the share')}</h3>
        <ul className="text-sm divide-y divide-surface-muted/30">
          {data.expenses.map((e) => (
            <li key={e.expense_id} className="py-2 flex justify-between gap-2">
              <Link to={`${ctx.base}/expenses/${e.expense_id}`} className="underline">{e.description}</Link>
              <span className="tabular-nums">{t('দিয়েছেন', 'paid')} {tk(e.paid_paisa)} · {t('ভাগ', 'share')} {tk(e.share_paisa)}{e.got_extra_paisa ? ' *' : ''}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className={panel}>
        <h3 className="font-semibold">{t('পরিশোধ', 'Settlements')}</h3>
        <ul className="text-sm">{data.settlements.map((s) => <SettlementLine key={s.id} s={s} />)}</ul>
      </section>
    </div>
  );
};

const SettlementLine: React.FC<{ s: SettlementView }> = ({ s }) => {
  const { t, language } = useLanguage();
  return (
    <li className="py-1 flex flex-wrap justify-between gap-2">
      <span>{s.from_name} → {s.to_name} · {formatTaka(s.amount_paisa, language, { alwaysPaisa: true })}{s.method_label ? ` · ${t(METHOD_LABELS[s.method_label]?.[0] ?? s.method_label, METHOD_LABELS[s.method_label]?.[1] ?? s.method_label)}` : ''}</span>
      {s.state === 'PENDING' ? <Waiting>{s.to_you ? t('আপনার নিশ্চিতকরণের অপেক্ষায়', 'Waiting for you to confirm') : t(`${s.to_name}-এর নিশ্চিতকরণের অপেক্ষায়`, `Waiting for ${s.to_name} to confirm`)}</Waiting>
        : <span>{s.state === 'CONFIRMED' ? t('নিশ্চিত', 'Confirmed') : s.state === 'REJECTED' ? t('পাওয়া যায়নি বলা হয়েছে', 'Marked not received') : t('বাতিল', 'Cancelled')}</span>}
    </li>
  );
};

// ---------------------------------------------------------------- screen 9: record a settlement

export const SettleScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const summary = ctx.summary!;
  const me = summary.you.participant_id;
  const closed = summary.ledger.state !== 'OPEN';
  const [direction, setDirection] = useState<'PAID' | 'RECEIVED'>(() => {
    if (closed) return 'RECEIVED'; // a closed ledger only takes "I received" (13.11)
    const owes = summary.transfers.some((tr) => tr.from === me);
    return (params.get('direction') as 'PAID' | 'RECEIVED') || (!owes && summary.transfers.some((tr) => tr.to === me) ? 'RECEIVED' : 'PAID');
  });
  const [other, setOther] = useState(params.get('with') ?? summary.transfers.map((tr) => (direction === 'PAID' ? (tr.from === me ? tr.to : null) : tr.to === me ? tr.from : null)).find(Boolean) ?? summary.participants.find((p) => p.id !== me && p.kind !== 'COMPANION')?.id ?? '');
  const suggest = (way: 'PAID' | 'RECEIVED', who: string) => {
    const row = summary.transfers.find((tr) => (way === 'PAID' ? tr.from === me && tr.to === who : tr.to === me && tr.from === who));
    return row ? (row.amount_paisa / 100).toFixed(2) : '';
  };
  const [typed, setTyped] = useState(false); // once typed, the amount is the member's, not a suggestion
  const [amount, setAmount] = useState(params.get('amount') ?? suggest(direction, other));
  const [method, setMethod] = useState<SettlementBody['method_label']>('BKASH');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(currentDisplayDate());
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [owed, setOwed] = useState<number | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [clientId] = useState(() => crypto.randomUUID());
  const otherName = ctx.name(other);
  const problem = amount ? moneyProblem(amount) : 'REQUIRED';
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (problem || !other) return;
    const body: SettlementBody = { client_id: clientId, direction, counterparty_id: other, amount: (parseMoney(amount) / 100).toFixed(2), method_label: method, paid_on: day, note: note.trim() || null, acknowledge_overpay: ack };
    setBusy(true);
    setNotice(null);
    try {
      await recordSettlement(ctx.ledgerId, body, key);
      await ctx.reload();
      navigate(ctx.base);
    } catch (error) {
      if (offline(error) && ctx.userId) {
        await queueOp(ctx.userId, ctx.ledgerId, { kind: 'settlement.create', body: body as unknown as Record<string, unknown>, client_id: clientId, idempotency_key: key });
        await ctx.reload();
        setNotice({ tone: 'info', text: t('এই ফোনে রাখা হয়েছে, পরে পাঠানো হবে।', 'Saved on this phone, will sync.') });
      } else {
        if (error instanceof ApiError && error.code === 'OVERPAY_NOT_ACKNOWLEDGED') setOwed(Number(error.details?.owed_paisa ?? 0));
        setKey(crypto.randomUUID()); // the body will change (acknowledgement), so a new key
        setNotice({ tone: 'error', text: ledgerError(t, error) });
      }
    } finally {
      setBusy(false);
    }
  };
  const extra = owed !== null && !problem ? parseMoney(amount) - owed : 0;
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{term(t, 'settleUp')}</h2>
      <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
        <div role="radiogroup" className="flex gap-2">
          {(closed ? ['RECEIVED'] as const : ['PAID', 'RECEIVED'] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={direction === d} className={`${pill} ${direction === d ? 'bg-primary text-primary-foreground' : ''}`} onClick={() => { setDirection(d); if (!typed) setAmount(suggest(d, other)); setOwed(null); setAck(false); }}>
              {d === 'PAID' ? t('আমি দিয়েছি', 'I paid') : t('আমি পেয়েছি', 'I received')}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1"><span className="font-semibold">{direction === 'PAID' ? t('কাকে', 'To whom') : t('কার কাছ থেকে', 'From whom')}</span>
          <select className={field} value={other} onChange={(e) => { setOther(e.target.value); if (!typed) setAmount(suggest(direction, e.target.value)); setOwed(null); setAck(false); }}>
            {summary.participants.filter((p) => p.id !== me && p.kind !== 'COMPANION').map((p) => <option key={p.id} value={p.id}>{p.label}{p.kind === 'PLACEHOLDER' ? t(' (যোগ দেওয়ার পর নিশ্চিত করতে পারবেন)', ' (can confirm after joining)') : ''}{p.former ? t(' (প্রাক্তন)', ' (former)') : ''}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1"><span className="font-semibold">{t('পরিমাণ (৳)', 'Amount (৳)')}</span>
          <input className={`${field} text-xl tabular-nums`} inputMode="decimal" value={amount} onChange={(e) => { setTyped(true); setAmount(e.target.value); setOwed(null); setAck(false); }} />
          {amount && problem && <span className="text-sm text-error-alert">{fieldMessage(t, problem)}</span>}
        </label>
        <fieldset><legend className="font-semibold mb-1">{t('কীভাবে', 'How')}</legend>
          <div className="flex flex-wrap gap-2">{Object.entries(METHOD_LABELS).map(([k, [bn, en]]) => (
            <label key={k} className={`${pill} cursor-pointer ${method === k ? 'border-primary bg-primary/10 font-semibold' : ''}`}><input type="radio" className="sr-only" checked={method === k} onChange={() => setMethod(k as SettlementBody['method_label'])} />{t(bn, en)}</label>
          ))}</div>
        </fieldset>
        <label className="flex flex-col gap-1"><span className="font-semibold">{t('তারিখ', 'Date')}</span><input type="date" className={field} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="font-semibold">{t('নোট (ঐচ্ছিক)', 'Note (optional)')}</span>
          <input className={field} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} />
          <span className="text-xs text-muted-foreground">{t('অ্যাকাউন্ট বা পিন নম্বর লিখবেন না।', "Don't write account or PIN numbers.")}</span>
        </label>
        <p className="text-sm">{direction === 'PAID'
          ? t(`${otherName}-কে নিশ্চিত করতে বলা হবে। তার আগে আপনার হিসাব বদলাবে না।`, `${otherName} will be asked to confirm. Until then your balance does not change.`)
          : t('এতে নিশ্চিত হয় যে আপনি টাকা পেয়েছেন।', 'This confirms that you received the money.')}</p>
        {owed !== null && extra > 0 && (
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            {t(`এটি আপনার দেনার চেয়ে ${formatTaka(extra, language, { alwaysPaisa: true })} বেশি। নিশ্চিত হলে ${otherName} আপনাকে ${formatTaka(extra, language, { alwaysPaisa: true })} দেবেন।`, `This is ${formatTaka(extra, language, { alwaysPaisa: true })} more than you owe ${otherName}. Once confirmed, they will owe you ${formatTaka(extra, language, { alwaysPaisa: true })}.`)}
          </label>
        )}
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <Notice tone="info">{t(NEVER_MOVES_MONEY[0], NEVER_MOVES_MONEY[1])}</Notice>
        <button disabled={busy || Boolean(problem) || !other} className={`${primaryButtonClass} px-6 self-start`}>{busy ? t('সংরক্ষণ হচ্ছে…', 'Saving…') : t('সংরক্ষণ', 'Save')}</button>
      </form>
    </section>
  );
};

// ---------------------------------------------------------------- settlement history

export const SettlementsScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const { data, error, reload } = useLoad(() => listSettlements(ctx.ledgerId), [ctx.ledgerId, ctx.summary?.ledger.seq]);
  const [notice, setNotice] = useState<string | null>(null);
  const me = ctx.summary?.you.participant_id;
  const [filter, setFilter] = useState<'' | SettlementView['state']>('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  // When the other side of my payment has no account (placeholder, companion or deleted account), nobody could ever
  // agree, so the server lets me cancel alone, whoever recorded it (#120). Same test as the server: no user id.
  const noAccount = (id: string) => { const p = ctx.summary?.participants.find((x) => x.id === id); return Boolean(p && (p.kind !== 'MEMBER' || p.account_deleted)); };
  const mineAlone = (s: SettlementView) => (s.from === me && noAccount(s.to)) || (s.to === me && noAccount(s.from));
  const waiting = new Set(ctx.ops.filter((op) => op.kind === 'settlement.answer').map((op) => String(op.target_id)));
  const answer = async (s: SettlementView, kind: 'CONFIRM' | 'REJECT' | 'VOID' | 'KEEP', reason: string | null = null) => {
    const key = crypto.randomUUID();
    setNotice(null);
    try {
      await answerSettlement(ctx.ledgerId, s.id, kind, s.version, reason, key);
      setRejecting(null);
      setWhy('');
      await Promise.all([reload(), ctx.reload()]);
    } catch (problem) {
      if (offline(problem) && ctx.userId) {
        await queueOp(ctx.userId, ctx.ledgerId, { kind: 'settlement.answer', target_id: s.id, body: { answer: kind, expected_version: s.version, ...(reason ? { reason } : {}) }, idempotency_key: key });
        await ctx.reload();
      } else setNotice(ledgerError(t, problem));
    }
  };
  if (error && !offline(error)) return <ErrorState error={error} onRetry={() => void reload()} />;
  const all = data?.items ?? (ctx.copy ? (Object.values(ctx.copy.settlements) as unknown as SettlementView[]) : []);
  const items = filter ? all.filter((s) => s.state === filter) : all;
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t('পরিশোধের ইতিহাস', 'Settlement history')}</h2>
      {notice && <Notice tone="error">{notice}</Notice>}
      {all.length > 0 && (
        <select className={`${field} max-w-xs`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label={t('অবস্থা অনুযায়ী দেখুন', 'Filter by status')}>
          <option value="">{t('সব', 'All')}</option>
          <option value="PENDING">{t('নিশ্চিতকরণের অপেক্ষায়', 'Waiting for confirmation')}</option>
          <option value="CONFIRMED">{t('নিশ্চিত', 'Confirmed')}</option>
          <option value="REJECTED">{t('পাওয়া যায়নি বলা হয়েছে', 'Marked not received')}</option>
          <option value="VOIDED">{t('বাতিল', 'Cancelled')}</option>
        </select>
      )}
      {all.length > 0 && items.length === 0 && <p className="text-sm">{t('এই অবস্থায় কোনো পরিশোধ নেই।', 'No payments with this status.')}</p>}
      {!data && !error && <LoadingState />}
      {all.length === 0 && (data || Boolean(error)) && <EmptyState title={t('এখনো কোনো পরিশোধ লেখা হয়নি', 'No payments recorded yet')} />}
      <ul className="flex flex-col divide-y divide-surface-muted/30">
        {items.map((s) => (
          <li key={s.id} className="py-3 flex flex-col gap-1">
            <SettlementLine s={s} />
            {waiting.has(s.id) && <Waiting>{t('আপনার উত্তর পাঠানো হবে', 'Your answer will be sent')}</Waiting>}
            {s.state === 'PENDING' && s.to === me && !waiting.has(s.id) && (
              <div className="flex gap-2">
                <button className={`${primaryButtonClass} px-4`} onClick={() => void answer(s, 'CONFIRM')}>{t('নিশ্চিত করুন', 'Confirm')}</button>
                <button className={pill} onClick={() => setRejecting(rejecting === s.id ? null : s.id)}>{t('পাইনি', 'Not received')}</button>
              </div>
            )}
            {rejecting === s.id && s.state === 'PENDING' && (
              <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void answer(s, 'REJECT', why.trim() || null); }}>
                <input className={`${field} max-w-sm`} value={why} maxLength={500} onChange={(e) => setWhy(e.target.value)} aria-label={t('কারণ (ঐচ্ছিক)', 'Reason (optional)')} placeholder={t('কারণ (ঐচ্ছিক)', 'Reason (optional)')} />
                <button className={pill}>{t('পাইনি বলে জানান', 'Say it was not received')}</button>
              </form>
            )}
            {s.state === 'CONFIRMED' && s.void_requested_by && !mineAlone(s) && <Waiting>{s.void_requested_by === me
              ? t(`${s.from === me ? s.to_name : s.from_name} রাজি হলে এটি বাতিল হবে। তার আগে এটি হিসাবে থাকবে।`, `Waiting for ${s.from === me ? s.to_name : s.from_name} to agree to cancel. Until then it still counts.`)
              : t(`${ctx.name(s.void_requested_by)} এটি বাতিল করতে চান`, `${ctx.name(s.void_requested_by)} asks to cancel this`)}</Waiting>}
            {s.state === 'CONFIRMED' && s.void_requested_by && (s.from === me || s.to === me) && !mineAlone(s) && (
              <button className="underline text-sm self-start min-h-11" onClick={() => void answer(s, 'KEEP')}>
                {s.void_requested_by === me ? t('বাতিলের অনুরোধ তুলে নিন', 'Withdraw the cancel request') : t('বাতিল করবেন না, রেখে দিন', 'Keep it, do not cancel')}
              </button>
            )}
            {((s.state === 'PENDING' && s.recorded_by === me) || (s.state === 'CONFIRMED' && (s.from === me || s.to === me) && (s.void_requested_by !== me || mineAlone(s)))) && (
              <button className="underline text-sm self-start min-h-11" onClick={() => void answer(s, 'VOID')}>
                {s.state === 'PENDING' || mineAlone(s) ? t('বাতিল করুন', 'Cancel it') : s.void_requested_by ? t('বাতিলে সম্মতি দিন', 'Agree to cancel') : t('বাতিলের অনুরোধ (দুজনেরই সম্মতি লাগবে)', 'Ask to cancel (both must agree)')}
              </button>
            )}
            {s.history && s.history.length > 0 && (
              <ol className="text-xs text-muted-foreground">{s.history.map((h, i) => <li key={i}>{formatDateTime(h.at, language)} · {actionLabel(t, h.action)}{h.actor_name ? ` · ${h.actor_name}` : ''}{h.reason ? ` · ${h.reason}` : ''}</li>)}</ol>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

// ---------------------------------------------------------------- screen 11: budget versus actual

export const PlanScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const summary = ctx.summary!;
  const { data, error, reload } = useLoad<Comparison>(() => getComparison(ctx.ledgerId), [ctx.ledgerId, summary.ledger.seq]);
  const report = useLoad(() => getReport(ctx.ledgerId), [ctx.ledgerId, summary.ledger.seq]);
  const [source, setSource] = useState<'MANUAL' | 'TRIP_BRIEF' | 'TOUR_RANGE' | 'NONE'>((summary.plan?.source as 'MANUAL' | 'TRIP_BRIEF' | 'TOUR_RANGE' | null) ?? 'MANUAL');
  const [basis, setBasis] = useState(summary.plan?.source === 'MANUAL' && summary.plan.basis ? summary.plan.basis : 'PER_PERSON_PER_DAY');
  const [min, setMin] = useState(summary.plan?.source === 'MANUAL' ? summary.plan.min ?? '' : '');
  const [max, setMax] = useState(summary.plan?.source === 'MANUAL' ? summary.plan.max ?? '' : '');
  const [briefId, setBriefId] = useState('');
  const [briefs, setBriefs] = useState<{ id: string; title: string }[]>([]);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  useEffect(() => { if (source === 'TRIP_BRIEF') void listAllTripBriefs().then((items) => setBriefs(items.map((b) => ({ id: b.id, title: b.title })))).catch(() => setBriefs([])); }, [source]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    try {
      await savePlan(ctx.ledgerId, {
        expected_version: summary.ledger.version, source,
        ...(source === 'MANUAL' ? { basis, min, max } : {}), ...(source === 'TRIP_BRIEF' ? { brief_id: briefId } : {}),
      });
      setNotice({ tone: 'success', text: t('বাজেট সংরক্ষিত।', 'Budget saved.') });
      await Promise.all([reload(), ctx.reload()]);
    } catch (problem) {
      setNotice({ tone: 'error', text: ledgerError(t, problem) });
    }
  };
  const status = (s: string | null) => (s === 'above_range' ? t('পরিকল্পনার বেশি', 'Above the plan') : s === 'below_range' ? t('পরিকল্পনার কম', 'Below the plan') : s === 'within_range' ? t('পরিকল্পনার মধ্যে', 'Within the plan') : '');
  const tk = (text: string | null | undefined) => (text ? formatTaka(Math.round(Number(text) * 100), language) : '—');
  const comparison = data ?? (ctx.copy?.comparison as unknown as Comparison | null) ?? null;
  return (
    <div className="flex flex-col gap-4">
      <section className={panel}>
        <h2 className="text-lg font-bold">{t('বাজেট বনাম খরচ', 'Budget versus actual')}</h2>
        {!comparison && !error && <LoadingState />}
        {Boolean(error) && !comparison && <ErrorState error={error} onRetry={() => void reload()} />}
        {comparison && !comparison.normalised && <p>{t('এখনো কোনো বাজেট ঠিক করা হয়নি।', 'No budget has been set yet.')} {t('মোট খরচ', 'Spent')}: {tk(comparison.actual.group_total)}</p>}
        {comparison?.normalised && (
          <>
            <p className="font-semibold">{status(comparison.status)}</p>
            <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
              <dt>{t('পুরো দলের পরিকল্পনা', 'Group plan')}</dt><dd>{tk(comparison.normalised.group_total?.low)} – {tk(comparison.normalised.group_total?.high)}</dd>
              <dt>{t('জনপ্রতি পুরো ভ্রমণ', 'Per person, whole trip')}</dt><dd>{tk(comparison.normalised.per_person_trip?.low)} – {tk(comparison.normalised.per_person_trip?.high)}</dd>
              <dt>{t('জনপ্রতি দৈনিক', 'Per person per day')}</dt><dd>{comparison.normalised.per_person_day ? `${tk(comparison.normalised.per_person_day.low)} – ${tk(comparison.normalised.per_person_day.high)}` : '—'}</dd>
              <dt>{t('খরচ হয়েছে', 'Spent')}</dt><dd>{tk(comparison.actual.group_total)}</dd>
              {comparison.remaining && (Number(comparison.remaining.against_high) < 0
                ? <><dt>{t('সর্বোচ্চ সীমার বেশি খরচ', 'Over the top of the plan by')}</dt><dd className="font-semibold">{tk(String(-Number(comparison.remaining.against_high)))}</dd></>
                : <><dt>{t('সর্বোচ্চ সীমা পর্যন্ত বাকি', 'Left before the top of the plan')}</dt><dd>{tk(comparison.remaining.against_high)}</dd></>)}
            </dl>
            {comparison.warnings.includes('party_differs') && <p className="text-sm">{t('পরিকল্পনার দলের আকার আর এখনকার মানুষের সংখ্যা আলাদা।', 'The planned party size differs from the people in the ledger now.')}</p>}
            {comparison.warnings.includes('demo_data') && <p className="text-sm">{t('পরিকল্পনাটি নমুনা দামের ওপর ভিত্তি করে।', 'The plan used sample prices.')}</p>}
            {comparison.by_category && (
              <ul className="flex flex-col gap-2" aria-label={t('ধরন অনুযায়ী', 'By category')}>
                {comparison.by_category.map((row) => {
                  const high = Number(row.planned.high) || 0;
                  const spent = Number(row.actual) || 0;
                  const width = high > 0 ? Math.min(100, Math.round((spent / high) * 100)) : spent > 0 ? 100 : 0;
                  return (
                    <li key={row.group} className="text-sm">
                      <div className="flex justify-between"><span>{t(row.label.bn, row.label.en)}</span><span className="tabular-nums">{tk(row.actual)} / {tk(row.planned.high)} · {status(row.status)}</span></div>
                      <div className="h-3 rounded-full bg-surface-container overflow-hidden" aria-hidden="true"><div className={`h-full ${row.status === 'above_range' ? 'bg-error-alert' : 'bg-primary'}`} style={{ width: `${width}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
      {report.data && report.data.total_paisa > 0 && !comparison?.by_category && (
        <section className={panel} aria-label={t('ধরন অনুযায়ী খরচ', 'Spending by category')}>
          <h3 className="font-semibold">{t('ধরন অনুযায়ী', 'By category')}</h3>
          <ul className="flex flex-col gap-2 text-sm">{report.data.by_category.map((c) => (
            <li key={c.category}>
              <div className="flex justify-between"><span>{t(c.label.bn, c.label.en)}</span><span className="tabular-nums">{formatTaka(c.amount_paisa, language)}</span></div>
              <div className="h-3 rounded-full bg-surface-container overflow-hidden" aria-hidden="true"><div className="h-full bg-primary" style={{ width: `${Math.round((c.amount_paisa / (report.data?.total_paisa || 1)) * 100)}%` }} /></div>
            </li>
          ))}</ul>
        </section>
      )}
      {report.data && report.data.by_day.length > 0 && (
        <section className={panel} aria-label={t('দিন অনুযায়ী খরচ', 'Spending by day')}>
          <h3 className="font-semibold">{t('দিন অনুযায়ী', 'By day')}</h3>
          <ul className="text-sm">{report.data.by_day.map((d) => <li key={d.day} className="flex justify-between"><span>{formatCalendarDate(d.day, language)}</span><span className="tabular-nums">{formatTaka(d.amount_paisa, language)}</span></li>)}</ul>
        </section>
      )}
      {ctx.can('plan.set') && (
        <section className={panel}>
          <h3 className="font-semibold">{term(t, 'plannedBudget')}</h3>
          <form className="flex flex-col gap-3" onSubmit={(e) => void save(e)}>
            <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('বাজেট কোথা থেকে', 'Budget from')}</span><select className={field} value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              <option value="MANUAL">{t('নিজে লিখুন', 'Enter it myself')}</option>
              <option value="TRIP_BRIEF">{t('সংরক্ষিত ভ্রমণ পরিকল্পনা থেকে', 'From a saved Trip Brief')}</option>
              {summary.ledger.kind === 'TOUR' && <option value="TOUR_RANGE">{t('ট্যুরের বাজেট থেকে', "From the tour's budget")}</option>}
              <option value="NONE">{t('বাজেট নেই', 'No budget')}</option>
            </select></label>
            {source === 'MANUAL' && (
              <div className="grid sm:grid-cols-3 gap-2 items-end">
                <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('বাজেটের হিসাব', 'Budget basis')}</span><select className={field} value={basis} onChange={(e) => setBasis(e.target.value)}>
                  <option value="PER_PERSON_PER_DAY">{t('জনপ্রতি দৈনিক', 'Per person per day')}</option>
                  <option value="PER_PERSON_PER_TRIP">{t('জনপ্রতি পুরো ভ্রমণ', 'Per person, whole trip')}</option>
                  <option value="GROUP_PER_TRIP">{t('পুরো দল, পুরো ভ্রমণ', 'Whole group, whole trip')}</option>
                </select></label>
                <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('সর্বনিম্ন (৳)', 'Minimum (৳)')}</span><input className={field} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></label>
                <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('সর্বোচ্চ (৳)', 'Maximum (৳)')}</span><input className={field} inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></label>
              </div>
            )}
            {source === 'TRIP_BRIEF' && (
              <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t('সংরক্ষিত ভ্রমণ পরিকল্পনা', 'Saved Trip Brief')}</span><select className={field} value={briefId} onChange={(e) => setBriefId(e.target.value)}>
                <option value="">{t('একটি বেছে নিন', 'Choose one')}</option>
                {briefs.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
              </select></label>
            )}
            {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
            <button className={`${primaryButtonClass} px-5 self-start`}>{t('সংরক্ষণ', 'Save')}</button>
          </form>
        </section>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- screen 12: offline and sync

export const SyncScreen: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const [persist, setPersist] = useState<PersistState>('unknown');
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { void persistenceState().then(setPersist); }, []);
  const download = async () => {
    if (!ctx.userId) return;
    const data = await exportOps(ctx.userId);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `abhijatri-ledger-unsynced-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const upload = async (file: File) => {
    if (!ctx.userId) return;
    try {
      const added = await importOps(ctx.userId, JSON.parse(await file.text()));
      setNotice(t(`${digits(added, language)}টি এন্ট্রি আবার সারিতে রাখা হয়েছে।`, `${added} entries queued again.`));
      await ctx.syncNow();
    } catch {
      setNotice(t('ফাইলটি পড়া যায়নি।', 'That file could not be read.'));
    }
  };
  const attention = useMemo(() => ctx.ops.filter((op) => op.state === 'NEEDS_ATTENTION'), [ctx.ops]);
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">{t('অফলাইন ও সিঙ্ক', 'Offline and sync')}</h2>
      <p>{ctx.copy ? t(`শেষ সিঙ্ক: ${formatDateTime(ctx.copy.synced_at, language)}`, `Last synced: ${formatDateTime(ctx.copy.synced_at, language)}`) : t('এই ফোনে এখনো কপি নেই।', 'No copy on this phone yet.')}</p>
      <p className="text-sm">{persist === 'persisted' ? t('এই ব্রাউজার কপিটি স্থায়ীভাবে রাখবে।', 'This browser will keep the copy.') : persist === 'refused'
        ? t('ব্রাউজার জায়গা কম হলে এই কপি মুছে দিতে পারে। গুরুত্বপূর্ণ এন্ট্রি এক্সপোর্ট করে রাখুন।', 'The browser may clear this copy when space runs low. Export important entries.')
        : t('এই ব্রাউজার জানায় না কপিটি স্থায়ী কি না।', 'This browser does not say whether the copy is kept.')}
        {persist === 'refused' && <button className="underline ml-2 min-h-11" onClick={() => void askForPersistence().then(setPersist)}>{t('আবার চান', 'Ask again')}</button>}
      </p>
      <button className={`${primaryButtonClass} px-5 self-start`} onClick={() => void ctx.syncNow()}>{t('এখনই সিঙ্ক করুন', 'Sync now')}</button>
      {ctx.lastFlush?.discarded.map((d) => <Notice key={d.op.op_id} tone="info">{t('একটি নিশ্চিতকরণ বাদ দেওয়া হয়েছে: পরিশোধটি এর মধ্যে বাতিল হয়েছিল।', 'A confirmation was dropped: the payment had been cancelled meanwhile.')}</Notice>)}
      {notice && <Notice tone="info">{notice}</Notice>}
      <h3 className="font-semibold">{term(t, 'waitingToSync')}: {digits(ctx.ops.length, language)}</h3>
      <ul className="flex flex-col divide-y divide-surface-muted/30 text-sm">
        {ctx.ops.map((op) => (
          <li key={op.op_id} className="py-2 flex flex-col gap-1">
            <span>{codeLabel(t, op.kind)} · {String(op.body.description ?? op.body.amount ?? '')} · {op.state === 'NEEDS_ATTENTION' ? t('মনোযোগ দরকার', 'Needs attention') : op.state === 'SENDING' ? t('পাঠানো হচ্ছে', 'Sending') : term(t, 'waitingToSync')}</span>
            {op.last_error && <span className="text-error-alert">{ledgerError(t, new ApiError(409, op.last_error.code, op.last_error.message, undefined, [], undefined, op.last_error.details))}</span>}
            {op.state === 'NEEDS_ATTENTION' && (
              <span className="flex flex-wrap gap-3">
                <button className="underline min-h-11" onClick={() => void discardOp(op.op_id).then(ctx.syncNow)}>{t('ওদেরটা রাখুন (আমারটা বাদ)', 'Keep theirs (discard mine)')}</button>
                {op.last_error?.code === 'STALE_VERSION' && <button className="underline min-h-11" onClick={() => void resendOp(op, Number(op.last_error?.details?.current)).then(ctx.syncNow)}>{t('আমারটা আবার প্রয়োগ করুন', 'Apply mine again')}</button>}
              </span>
            )}
          </li>
        ))}
      </ul>
      {attention.length > 0 && <p className="text-sm">{t('এগুলো নিজে থেকে মেলানো হয় না; আপনি বেছে নিন।', 'These are never resolved automatically; you choose.')}</p>}
      <div className="flex flex-wrap gap-3">
        <button className={pill} onClick={() => void download()}>{t('না পাঠানো এন্ট্রি এক্সপোর্ট', 'Export unsynced entries')}</button>
        <label className={`${pill} cursor-pointer`}>{t('ইমপোর্ট', 'Import')}<input type="file" accept="application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} /></label>
      </div>
      <ActivityList />
    </section>
  );
};

const ActivityList: React.FC = () => {
  const ctx = useLedgerContext();
  const { t, language } = useLanguage();
  const [items, setItems] = useState<{ seq: number; kind: string; actor_name: string | null; at: string }[]>([]);
  useEffect(() => { void getActivity(ctx.ledgerId).then((r) => setItems(r.items)).catch(() => setItems([])); }, [ctx.ledgerId]);
  if (!items.length) return null;
  return (
    <details>
      <summary className="cursor-pointer min-h-11 inline-flex items-center font-semibold underline">{t('কার্যকলাপ', 'Activity')}</summary>
      <ol className="text-sm">{items.map((i) => <li key={i.seq}>{formatDateTime(i.at, language)} · {activityText(t, i.kind)}{i.actor_name ? ` · ${i.actor_name}` : ''}</li>)}</ol>
    </details>
  );
};
